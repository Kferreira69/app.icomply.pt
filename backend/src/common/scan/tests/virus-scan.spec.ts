// Against a stand-in that speaks the protocol of the scanner.
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import * as net from 'net';
import { assertNoVirus } from '../virus-scan';

describe('the antivirus check', () => {
  let server: net.Server;
  let answer = 'stream: OK\0';
  let received = Buffer.alloc(0);

  beforeAll((done) => {
    server = net.createServer((socket) => {
      let buffer = Buffer.alloc(0);
      socket.on('data', (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);
        // Command, then chunks of <size><bytes> until a size of zero.
        let at = 'zINSTREAM\0'.length;
        const parts: Buffer[] = [];
        while (at + 4 <= buffer.length) {
          const size = buffer.readUInt32BE(at);
          if (!size) {
            received = Buffer.concat(parts);
            return void socket.end(answer);
          }
          if (at + 4 + size > buffer.length) return;
          parts.push(buffer.subarray(at + 4, at + 4 + size));
          at += 4 + size;
        }
      });
    });
    server.listen(0, '127.0.0.1', () => {
      process.env.CLAMAV_HOST = '127.0.0.1';
      process.env.CLAMAV_PORT = String((server.address() as net.AddressInfo).port);
      done();
    });
  });

  afterAll((done) => {
    delete process.env.CLAMAV_HOST;
    delete process.env.CLAMAV_PORT;
    server.close(() => done());
  });

  it('sends the whole file and lets a clean one through', async () => {
    const file = Buffer.alloc(200_000, 7);
    answer = 'stream: OK\0';
    await expect(assertNoVirus(file)).resolves.toBeUndefined();
    expect(received.equals(file)).toBe(true);
  });

  it('refuses an infected file', async () => {
    answer = 'stream: Eicar-Test-Signature FOUND\0';
    await expect(assertNoVirus(Buffer.from('x'))).rejects.toThrow(BadRequestException);
  });

  it('accepts nothing it could not check', async () => {
    answer = 'INSTREAM size limit exceeded. ERROR\0';
    await expect(assertNoVirus(Buffer.from('x'))).rejects.toThrow(ServiceUnavailableException);
    const host = process.env.CLAMAV_HOST;
    delete process.env.CLAMAV_HOST;
    await expect(assertNoVirus(Buffer.from('x'))).rejects.toThrow(ServiceUnavailableException);
    process.env.CLAMAV_HOST = host;
  });
});
