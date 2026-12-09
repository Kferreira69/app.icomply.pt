import express = require('express');
import { createServer } from 'http';
import type { AddressInfo } from 'net';
import { isCloudflare, useVisitorIp, visitorIp } from './client-ip';

describe('visitor address behind Cloudflare', () => {
  it('knows which addresses are Cloudflare', () => {
    for (const ip of ['104.21.39.163', '172.67.146.194', '::ffff:162.158.1.1', '2606:4700:3030::1'])
      expect(isCloudflare(ip)).toBe(true);
    for (const ip of ['141.227.188.110', '127.0.0.1', '2001:db8::1', 'not-an-ip', ''])
      expect(isCloudflare(ip)).toBe(false);
  });

  it('believes the header only when Cloudflare sent it', () => {
    expect(visitorIp('172.67.1.1', '203.0.113.9')).toBe('203.0.113.9');
    expect(visitorIp('198.51.100.7', '203.0.113.9')).toBe('198.51.100.7');
    expect(visitorIp('172.67.1.1', 'nonsense')).toBe('172.67.1.1');
    expect(visitorIp('172.67.1.1', ['203.0.113.9'])).toBe('172.67.1.1');
    expect(visitorIp(undefined, '203.0.113.9')).toBeUndefined();
  });

  it('replaces req.ip in an Express app behind one reverse proxy', async () => {
    const app = express();
    app.set('trust proxy', 1);
    app.use(useVisitorIp);
    app.get('/', (req, res) => { res.send(req.ip); });
    const server = createServer(app);
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    const ipFor = async (forwarded: string) =>
      (await fetch(url, { headers: { 'x-forwarded-for': forwarded, 'cf-connecting-ip': '203.0.113.9' } })).text();
    try {
      expect(await ipFor('172.67.1.1')).toBe('203.0.113.9');
      expect(await ipFor('198.51.100.7')).toBe('198.51.100.7');
      // Only the address added by our own proxy (the last one) counts.
      expect(await ipFor('172.67.1.1, 198.51.100.7')).toBe('198.51.100.7');
    } finally {
      server.close();
    }
  });
});
