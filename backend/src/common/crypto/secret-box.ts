import * as crypto from 'crypto';

/**
 * Encryption at rest for secrets customers give us (e.g. their AI API key): AES-256-GCM, one random IV per value.
 * `context` (the organisation id) is authenticated with the data, so a ciphertext copied to another row does not open.
 * The key comes from APP_ENCRYPTION_KEY (32 random bytes, base64) and lives only in the server's environment.
 */
const VERSION = 'v1';
const TAG_BYTES = 16;

export function parseEncryptionKey(raw?: string): Buffer | null {
  if (!raw) return null;
  const key = Buffer.from(raw.trim(), 'base64');
  return key.length === 32 ? key : null;
}

export function seal(key: Buffer, plain: string, context: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(context));
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [VERSION, iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

/** Throws if the value was changed, belongs to another context, or was sealed with another key. */
export function open(key: Buffer, sealed: string, context: string): string {
  const [version, iv, tag, data] = sealed.split(':');
  if (version !== VERSION || !iv || !tag || !data) throw new Error('Formato de segredo desconhecido');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'), { authTagLength: TAG_BYTES });
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
}
