// Antivirus check with ClamAV (clamd, INSTREAM): the file is sent to the scanner, nothing is written to disk.
// CLAMAV_HOST names the scanner. A file that cannot be checked is not accepted.
import { BadRequestException, Logger, ServiceUnavailableException } from '@nestjs/common';
import * as net from 'net';

const INFECTED = 'O ficheiro contém software malicioso e não foi aceite.';
const UNAVAILABLE = 'De momento não é possível verificar anexos. Envie a mensagem sem ficheiros ou tente mais tarde.';
const CHUNK = 64 * 1024;
const TIMEOUT_MS = 60_000;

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

export async function assertNoVirus(data: Buffer): Promise<void> {
  const host = process.env.CLAMAV_HOST;
  if (!host) {
    logger.error('Attachment not checked: CLAMAV_HOST is not set');
    throw new ServiceUnavailableException(UNAVAILABLE);
  }
  let answer = '';
  try {
    answer = await ask(host, Number(process.env.CLAMAV_PORT) || 3310, data);
  } catch (e: any) {
    logger.error(`Attachment not checked: ${e?.message}`);
    throw new ServiceUnavailableException(UNAVAILABLE);
  }
  if (answer.endsWith(' FOUND')) {
    logger.warn(`Attachment refused: ${answer.replace(/^stream: /, '')}`);
    throw new BadRequestException(INFECTED);
  }
  // Anything else, such as a size limit of the scanner, is not a clean bill.
  if (!answer.endsWith(' OK')) {
    logger.error(`Attachment not checked: unexpected answer "${answer}"`);
    throw new ServiceUnavailableException(UNAVAILABLE);
  }
}
