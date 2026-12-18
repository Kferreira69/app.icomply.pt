// Antivirus check with ClamAV (clamd, INSTREAM): the file is sent to the scanner, nothing is written to disk.
// CLAMAV_HOST names the scanner. Uploads are checked by the pipe next to this file.
import { BadRequestException, Logger, ServiceUnavailableException } from '@nestjs/common';
import * as net from 'net';

const INFECTED = 'O ficheiro contém software malicioso e não foi aceite.';
const UNAVAILABLE = 'De momento não é possível verificar anexos. Envie a mensagem sem ficheiros ou tente mais tarde.';
const CHUNK = 64 * 1024;
// Without an answer for this long, the file counts as not checked. It is silence, not the total time of the check.
const TIMEOUT_MS = 60_000;
// The scanner is shared by the three environments and has little memory: each server sends it this many files at once.
const AT_ONCE = 2;

const logger = new Logger('VirusScan');

/** The answer of the scanner: `stream: OK`, or `stream: <name> FOUND`. */
function ask(host: string, port: number, data: Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    const answer: Buffer[] = [];
    socket.setTimeout(TIMEOUT_MS, () => {
      logger.error('The scanner did not answer in time.');
      resolve('');
      socket.destroy();
    });
    socket.on('error', reject);
    socket.on('data', (chunk) => answer.push(chunk));
    socket.on('close', () => resolve(Buffer.concat(answer).toString('utf8').replace(/\0/g, '').trim()));
    socket.on('connect', () => {
      socket.write('zINSTREAM\0');
      for (let at = 0; at < data.length; at += CHUNK) {
        const part = data.subarray(at, at + CHUNK);
        const size = Buffer.alloc(4);
        size.writeUInt32BE(part.length);
        socket.write(size);
        socket.write(part);
      }
      socket.write(Buffer.alloc(4));
    });
  });
}

let running = 0;
const waiting: Array<() => void> = [];

/** Runs the job when one of the places is free; the one that finishes hands its place to the next in line. */
async function inTurn<T>(job: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  else running++;
  try {
    return await job();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

// Buffers the scanner has already passed, so that a second check of the same upload does not send it again.
const passed = new WeakSet<Buffer>();

/** True when the scanner passed the file, false when it could not say. An infected file throws. */
export async function isClean(data: Buffer): Promise<boolean> {
  if (passed.has(data)) return true;
  const host = process.env.CLAMAV_HOST;
  if (!host) {
    logger.error('File not checked: CLAMAV_HOST is not set');
    return false;
  }
  let answer = '';
  try {
    answer = await inTurn(() => ask(host, Number(process.env.CLAMAV_PORT) || 3310, data));
  } catch (e: any) {
    logger.error(`File not checked: ${e?.message}`);
    return false;
  }
  if (answer.endsWith(' FOUND')) {
    logger.warn(`File refused: ${answer.replace(/^stream: /, '')}`);
    throw new BadRequestException(INFECTED);
  }
  // Anything else, such as a size limit of the scanner, is not a clean bill.
  if (!answer.endsWith(' OK')) {
    logger.error(`File not checked: unexpected answer "${answer}"`);
    return false;
  }
  passed.add(data);
  return true;
}

/** For what must never be stored unchecked. */
export async function assertNoVirus(data: Buffer): Promise<void> {
  if (!(await isClean(data))) throw new ServiceUnavailableException(UNAVAILABLE);
}
