import { lookup as dnsLookup } from 'dns';
import * as http from 'http';
import * as https from 'https';
import { isIP } from 'net';

// Outgoing calls to an address a customer chose: only public http(s) endpoints, checked again on the address
// actually connected to, and redirects are not followed.

const PRIVATE_V4 = /^(0\.|10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|192\.0\.0\.|198\.1[89]\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|22[4-9]\.|2[3-5]\d\.)/;
const PRIVATE_V6 = /^(::1?$|f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:|ff[0-9a-f]{2}:|::ffff:|64:ff9b:)/;

export const isPrivateAddress = (address: string) => {
  const a = address.toLowerCase();
  if (isIP(a) === 4) return PRIVATE_V4.test(a);
  if (isIP(a) === 6) return PRIVATE_V6.test(a);
  return false;
};

// Only for trying webhooks against a receiver on a developer machine.
const allowPrivate = () => process.env.NODE_ENV === 'development' && process.env.WEBHOOK_ALLOW_PRIVATE === '1';

export const isInternalHost = (hostname: string) => {
  if (allowPrivate()) return false;
  // `localhost.` (a trailing dot) is the same name; so is the address of a literal IPv6 in brackets.
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  return host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')
    || isPrivateAddress(host);
};

export function postPublic(url: string, headers: Record<string, string>, body: string, timeoutMs = 10_000): Promise<number> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    if (!['http:', 'https:'].includes(target.protocol) || isInternalHost(target.hostname)) {
      reject(new Error('Endereço não permitido'));
      return;
    }
    const send = target.protocol === 'https:' ? https.request : http.request;
    const request = send(target, {
      method: 'POST',
      headers: { ...headers, 'Content-Length': Buffer.byteLength(body).toString() },
      timeout: timeoutMs,
      lookup: ((hostname: string, options: any, callback: any) => {
        dnsLookup(hostname, { ...options, all: true }, (error, addresses: any) => {
          if (error) return callback(error);
          if (!allowPrivate() && addresses.some((a: any) => isPrivateAddress(a.address))) {
            return callback(new Error('Endereço não permitido'));
          }
          if (options?.all) return callback(null, addresses);
          return callback(null, addresses[0].address, addresses[0].family);
        });
      }) as any,
    }, (response) => {
      response.resume(); // the answer body is not kept
      clearTimeout(deadline);
      resolve(response.statusCode ?? 0);
    });
    const deadline = setTimeout(() => request.destroy(new Error('Tempo esgotado')), timeoutMs);
    request.on('timeout', () => request.destroy(new Error('Tempo esgotado')));
    request.on('error', (e) => { clearTimeout(deadline); reject(e); });
    request.end(body);
  });
}
