// Everything written or attached in the whistleblowing channel is stored encrypted: AES-256-GCM, one random IV per
// value, tied to the organisation. The key is derived from APP_ENCRYPTION_KEY, which lives only in the server's
// environment: without it nothing is stored, and what is stored cannot be read. Losing it loses the content.
import { ServiceUnavailableException } from '@nestjs/common';
import * as crypto from 'crypto';
import { open as openSecret, parseEncryptionKey, seal as sealSecret } from '../common/crypto/secret-box';

/** Marks an encrypted text; what does not start with it was stored before encryption and reads as it is. */
export const SEALED = 'wbx1:';
const FILE_MARK = Buffer.from('WBX1');
const HASHED = 'sha256:';

const UNAVAILABLE = 'O canal de denúncias está temporariamente indisponível. Tente mais tarde.';

export const vaultReady = () => !!parseEncryptionKey(process.env.APP_ENCRYPTION_KEY);

/** A key of its own for the channel, so that it is not the one other secrets are stored with. */
function channelKey(): Buffer {
  const master = parseEncryptionKey(process.env.APP_ENCRYPTION_KEY);
  if (!master) throw new ServiceUnavailableException(UNAVAILABLE);
  return Buffer.from(crypto.hkdfSync('sha256', master, Buffer.alloc(0), 'whistleblow-channel', 32));
}

export function seal(organizationId: string, value: string): string;
export function seal(organizationId: string, value: string | null | undefined): string | null | undefined;
export function seal(organizationId: string, value: string | null | undefined) {
  if (value === null || value === undefined || value === '') return value;
  return SEALED + sealSecret(channelKey(), value, organizationId);
}

export function open<T extends string | null | undefined>(organizationId: string, value: T): T {
  if (typeof value !== 'string' || !value.startsWith(SEALED)) return value;
  return openSecret(channelKey(), value.slice(SEALED.length), organizationId) as T;
}

/** A copy of the record with these fields sealed; fields it does not have stay absent. */
export function sealFields<T extends object>(organizationId: string, record: T, fields: readonly string[]): T {
  const out: any = { ...record };
  for (const field of fields) if (typeof out[field] === 'string') out[field] = seal(organizationId, out[field]);
  return out;
}

export function openFields<T extends object>(organizationId: string, record: T, fields: readonly string[]): T {
  const out: any = { ...record };
  for (const field of fields) if (typeof out[field] === 'string') out[field] = open(organizationId, out[field]);
  return out;
}

export function sealFile(organizationId: string, data: Buffer): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', channelKey(), iv, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(organizationId));
  const sealed = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([FILE_MARK, iv, cipher.getAuthTag(), sealed]);
}

export function openFile(organizationId: string, data: Buffer): Buffer {
  if (!data.subarray(0, 4).equals(FILE_MARK)) return data;
  const decipher = crypto.createDecipheriv('aes-256-gcm', channelKey(), data.subarray(4, 16), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(organizationId));
  decipher.setAuthTag(data.subarray(16, 32));
  return Buffer.concat([decipher.update(data.subarray(32)), decipher.final()]);
}

/**
 * The reporter's code is kept only as a hash: who reads the database cannot use it to open the case through the
 * application. It is 32 random bytes, so a plain hash is enough.
 */
export const hashToken = (token: string) => HASHED + crypto.createHash('sha256').update(token).digest('hex');
export const isHashedToken = (value: string) => value.startsWith(HASHED);

/** The fields that hold what people wrote, per table. */
export const SEALED_FIELDS = {
  report: [
    'subject', 'description', 'incidentLocation', 'witnesses', 'reporterName', 'reporterEmail', 'reporterPhone',
    'reporterDept', 'reporterRelation', 'conclusionSummary', 'actionsTaken', 'internalNotes', 'extensionReason',
  ],
  person: ['name', 'jobTitle', 'department', 'notes'],
  timeline: ['description'],
  member: ['reason'],
  thread: ['subject'],
  message: ['body'],
  file: ['name'],
} as const;
