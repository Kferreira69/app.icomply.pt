// What may be attached in the whistleblowing conversation. The content has to match the extension, and every file
// loses what it says about who made it (place, time, device, author): a reporter may not know it is there.
import { BadRequestException } from '@nestjs/common';
import { cleanOffice } from './office-cleaning';
import { cleanPdf } from './pdf-cleaning';

const NOT_ACCEPTED = 'Tipo de ficheiro não aceite. Envie PDF, imagens (JPG ou PNG), texto, Word, Excel ou OpenDocument.';
const DAMAGED = 'O ficheiro não corresponde ao seu tipo, está protegido ou está danificado.';

const startsWith = (data: Buffer, bytes: string) => data.subarray(0, bytes.length).toString('latin1') === bytes;

/** Which segments of a JPEG are part of the picture. Everything else describes it, or who took it. */
function keepsJpegSegment(marker: number, content: Buffer): boolean {
  if (marker === 0xfe) return false; // comment
  if (marker < 0xe0 || marker > 0xef) return true; // tables, frame and scan headers
  if (marker === 0xe0) return startsWith(content, 'JFIF\0');
  if (marker === 0xe2) return startsWith(content, 'ICC_PROFILE\0'); // colours
  return marker === 0xee && startsWith(content, 'Adobe'); // colours
}

/** `null` when it is not a JPEG. Whatever follows the end of the picture is dropped. */
function cleanJpeg(data: Buffer): Buffer | null {
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) return null;
  const kept = [data.subarray(0, 2)];
  const done = () => Buffer.concat(kept);
  let at = 2;
  while (at + 1 < data.length) {
    if (data[at] !== 0xff) return null;
    const marker = data[at + 1];
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xd9) {
      kept.push(data.subarray(at, at + 2));
      return done();
    }
    if (at + 4 > data.length) return null;
    const length = data.readUInt16BE(at + 2);
    let end = at + 2 + length;
    if (length < 2 || end > data.length) return null;
    if (marker === 0xda) {
      // The picture itself, up to the next marker (FF00 and the restart markers belong to it).
      const inScan = (next: number) => next === 0x00 || (next >= 0xd0 && next <= 0xd7);
      while (end + 1 < data.length && (data[end] !== 0xff || inScan(data[end + 1]))) end += 1;
      if (end + 1 >= data.length) {
        kept.push(data.subarray(at));
        return done();
      }
    }
    if (keepsJpegSegment(marker, data.subarray(at + 4, at + 2 + length))) kept.push(data.subarray(at, end));
    at = end;
  }
  return null;
}

const PNG_SIGNATURE = '\x89PNG\r\n\x1a\n';
// The picture, its colours, its size and its animation.
const PNG_CHUNKS = new Set([
  'IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'cHRM', 'gAMA', 'iCCP', 'sBIT', 'sRGB', 'bKGD', 'pHYs',
  'acTL', 'fcTL', 'fdAT',
]);

function cleanPng(data: Buffer): Buffer | null {
  if (!startsWith(data, PNG_SIGNATURE)) return null;
  const kept = [data.subarray(0, 8)];
  let at = 8;
  while (at + 12 <= data.length) {
    const end = at + 12 + data.readUInt32BE(at);
    if (end > data.length) return null;
    const type = data.subarray(at + 4, at + 8).toString('latin1');
    if (PNG_CHUNKS.has(type)) kept.push(data.subarray(at, end));
    if (type === 'IEND') return Buffer.concat(kept);
    at = end;
  }
  return null;
}

const same = (test: (data: Buffer) => boolean) => (data: Buffer) => (test(data) ? data : null);
/** A picture inside a document, told by its content: the name it was given may not match. */
const picture = (data: Buffer) => cleanJpeg(data) ?? cleanPng(data) ?? data;

const office = async (data: Buffer) => (startsWith(data, 'PK\x03\x04') ? cleanOffice(data, picture) : null);
const pdf = async (data: Buffer) => (startsWith(data, '%PDF-') ? cleanPdf(data, cleanJpeg) : null);

// By extension: what is stored, or `null` when the content is something else. Formats that can carry macros are out.
const ACCEPTED: Record<string, (data: Buffer) => Buffer | null | Promise<Buffer | null>> = {
  pdf,
  jpg: cleanJpeg,
  jpeg: cleanJpeg,
  png: cleanPng,
  txt: same((data) => !data.includes(0)),
  docx: office,
  xlsx: office,
  odt: office,
  ods: office,
};

export async function cleanFile(file: { originalname: string; buffer: Buffer }): Promise<{ ext: string; data: Buffer }> {
  const ext = (file.originalname.split('.').pop() ?? '').toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(ACCEPTED, ext)) throw new BadRequestException(NOT_ACCEPTED);
  let data: Buffer | null = null;
  try {
    if (file.buffer.length) data = await ACCEPTED[ext](file.buffer);
  } catch {
    // Damaged, protected by a password or not something we can clean: never stored as it came.
    throw new BadRequestException(DAMAGED);
  }
  if (!data) throw new BadRequestException(DAMAGED);
  return { ext, data };
}
