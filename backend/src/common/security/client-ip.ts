import { BlockList, isIP } from 'net';
import type { NextFunction, Request, Response } from 'express';

// https://www.cloudflare.com/ips/
const CLOUDFLARE_RANGES = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18',
  '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
  '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29',
  '2c0f:f248::/32',
];

const cloudflare = new BlockList();
for (const range of CLOUDFLARE_RANGES) {
  const [address, bits] = range.split('/');
  cloudflare.addSubnet(address, Number(bits), address.includes(':') ? 'ipv6' : 'ipv4');
}

const plain = (ip: string) => ip.replace(/^::ffff:(?=\d+\.)/i, '');

export function isCloudflare(ip: string): boolean {
  const address = plain(ip);
  const family = isIP(address);
  return family !== 0 && cloudflare.check(address, family === 6 ? 'ipv6' : 'ipv4');
}

/**
 * The visitor's address when the request came through Cloudflare. `peer` is what our own reverse proxy saw; the
 * header is believed only when that peer is Cloudflare, so nobody connecting directly can choose their address.
 */
export function visitorIp(peer: string | undefined, header: unknown): string | undefined {
  if (!peer || typeof header !== 'string' || !isIP(header) || !isCloudflare(peer)) return peer;
  return header;
}

/** Makes `req.ip` (audit trail, rate limits, signature receipts) the visitor's address behind Cloudflare. */
export function useVisitorIp(req: Request, _res: Response, next: NextFunction): void {
  const peer = req.ip;
  const visitor = visitorIp(peer, req.headers['cf-connecting-ip']);
  if (visitor !== peer) Object.defineProperty(req, 'ip', { configurable: true, get: () => visitor });
  next();
}
