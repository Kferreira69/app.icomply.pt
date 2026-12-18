// Image label and marker inspector. Everything runs in the browser: the file never leaves the device.

export type LabelKind = 'GENERATED' | 'MODIFIED' | 'BASIC';
export type Corner = 'TR' | 'TL' | 'BR' | 'BL';
export type Tone = 'DARK' | 'LIGHT';

const DIGITAL_SOURCE: Record<LabelKind, string> = {
  GENERATED: 'trainedAlgorithmicMedia',
  MODIFIED: 'compositeWithTrainedAlgorithmicMedia',
  BASIC: 'trainedAlgorithmicMedia',
};

/** Draws the image and, on one corner, "AI" with the words under the image maker's control. */
export function drawLabel(
  canvas: HTMLCanvasElement,
  image: CanvasImageSource & { width: number; height: number },
  options: { words: string; corner: Corner; tone: Tone },
) {
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.drawImage(image, 0, 0);

  const side = Math.min(image.width, image.height);
  const big = Math.max(14, Math.round(side * 0.06));
  const small = Math.max(10, Math.round(big * 0.55));
  const pad = Math.round(big * 0.45);
  const margin = Math.round(big * 0.6);
  const family = 'Montserrat, Arial, sans-serif';

  ctx.font = `700 ${big}px ${family}`;
  const main = ctx.measureText('AI').width;
  ctx.font = `600 ${small}px ${family}`;
  const rest = options.words ? ctx.measureText(options.words).width + pad : 0;
  const width = Math.round(main + rest + pad * 2);
  const height = Math.round(big + pad * 1.4);
  const x = options.corner.endsWith('L') ? margin : image.width - width - margin;
  const y = options.corner.startsWith('T') ? margin : image.height - height - margin;

  const dark = options.tone === 'DARK';
  ctx.fillStyle = dark ? 'rgba(0,0,0,0.82)' : 'rgba(255,255,255,0.92)';
  const r = Math.round(height * 0.22);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = dark ? '#ffffff' : '#000000';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${big}px ${family}`;
  ctx.fillText('AI', x + pad, y + height / 2);
  if (options.words) {
    ctx.font = `600 ${small}px ${family}`;
    ctx.fillText(options.words, x + pad * 2 + main, y + height / 2);
  }
}

// ── Official EU icons (public/eu-ai-labels, from the European Commission) ──

const ICON_NAME: Record<LabelKind, string> = { BASIC: 'ai', GENERATED: 'ai-generated', MODIFIED: 'ai-modified' };

/** DARK is the black icon, LIGHT the white one. */
export const officialIconPath = (kind: LabelKind, tone: Tone) =>
  `/eu-ai-labels/${ICON_NAME[kind]}-${tone === 'DARK' ? 'black' : 'white'}.svg`;

/** The files carry a viewBox only, and some browsers cannot draw an SVG that has no size of its own. */
export function sizedSvg(svg: string): string {
  const box = /viewBox="\s*[\d.]+\s+[\d.]+\s+([\d.]+)\s+([\d.]+)\s*"/.exec(svg);
  return box ? svg.replace('<svg ', `<svg width="${box[1]}" height="${box[2]}" `) : svg;
}

export async function loadOfficialIcon(path: string): Promise<HTMLImageElement> {
  const response = await fetch(path);
  if (!response.ok) throw new Error('icon');
  const url = URL.createObjectURL(new Blob([sizedSvg(await response.text())], { type: 'image/svg+xml' }));
  try {
    const icon = new Image();
    icon.src = url;
    await icon.decode();
    return icon;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Draws the image and the official icon on one corner. */
export function drawOfficialLabel(
  canvas: HTMLCanvasElement,
  image: CanvasImageSource & { width: number; height: number },
  icon: CanvasImageSource & { width: number; height: number },
  corner: Corner,
) {
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.drawImage(image, 0, 0);

  const side = Math.min(image.width, image.height);
  const margin = Math.round(side * 0.03);
  const ratio = icon.width / icon.height;
  // a readable size, never wider than the picture
  const height = Math.min(Math.max(24, Math.round(side * 0.09)), (image.width - margin * 2) / ratio);
  const width = height * ratio;
  const x = corner.endsWith('L') ? margin : image.width - width - margin;
  const y = corner.startsWith('T') ? margin : image.height - height - margin;
  ctx.drawImage(icon, x, y, width, height);
}

// ── PNG with the IPTC "digital source type" in XMP ────────────

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export const xmpFor = (kind: LabelKind) =>
  '<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>' +
  '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
  '<rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" ' +
  `Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/${DIGITAL_SOURCE[kind]}"/>` +
  '</rdf:RDF></x:xmpmeta><?xpacket end="w"?>';

/** Inserts an iTXt chunk with the XMP right after the header of a PNG. */
export function withXmp(png: Uint8Array, kind: LabelKind): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  // keyword, null, not compressed, compression method, empty language, empty translated keyword, text
  const head = encoder.encode('XML:com.adobe.xmp');
  const text = encoder.encode(xmpFor(kind));
  const data = new Uint8Array(head.length + 5 + text.length);
  data.set(head, 0);
  data.set(text, head.length + 5);
  const chunk = new Uint8Array(data.length + 12);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(encoder.encode('iTXt'), 4);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
  const afterHeader = 8 + 25; // signature + IHDR
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, afterHeader), 0);
  out.set(chunk, afterHeader);
  out.set(png.subarray(afterHeader), afterHeader + chunk.length);
  return out;
}

// ── What a file already says about AI ─────────────────────────

export type Marker = 'C2PA' | 'SOURCE_TYPE' | 'AI_SOURCE';

/**
 * Looks for the usual traces of machine-readable marking. It reads text in the file: it does not check signatures
 * and cannot see invisible watermarks, so finding nothing proves nothing.
 */
export function findMarkers(bytes: Uint8Array): Marker[] {
  const text = new TextDecoder('latin1').decode(bytes).toLowerCase();
  const found: Marker[] = [];
  if (text.includes('c2pa')) found.push('C2PA');
  if (text.includes('digitalsourcetype')) found.push('SOURCE_TYPE');
  if (text.includes('trainedalgorithmicmedia')) found.push('AI_SOURCE');
  return found;
}
