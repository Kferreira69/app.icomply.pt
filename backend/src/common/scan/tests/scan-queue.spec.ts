// The scanner has little memory: a server never has more than two files with it at once.
import * as net from 'net';
import { isClean } from '../virus-scan';

describe('how many files the scanner gets at once', () => {
  let server: net.Server;
  let open = 0;
  let most = 0;
  let checked = 0;

  beforeAll((done) => {
    server = net.createServer((socket) => {
      // From the first bytes to the answer: what the scanner is working on.
      socket.once('data', () => { open++; most = Math.max(most, open); });
      let buffer = Buffer.alloc(0);
      socket.on('data', (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);
        // The command, then a single chunk and the closing zero (the files here are small).
        if (buffer.length >= 'zINSTREAM\0'.length + 4 + 1 + 4 && buffer.subarray(-4).equals(Buffer.alloc(4))) {
          setTimeout(() => { checked++; open--; socket.end('stream: OK\0'); }, 40);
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

  it('checks them all, two at a time', async () => {
    const results = await Promise.all(Array.from({ length: 7 }, (_, i) => isClean(Buffer.from(`file ${i}`))));
    expect(results).toEqual(Array(7).fill(true));
    expect(checked).toBe(7);
    expect(most).toBe(2);
  });
});
