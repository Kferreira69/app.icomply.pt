import { randomInt, scrypt } from 'crypto';

export const RECOVERY_CODE_COUNT = 10;
const LENGTH = 10;
// No 0/O, 1/I/L: the codes are copied from paper.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** What was typed, without spaces, hyphens or case. */
export const normalizeCode = (input: string): string => String(input ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export const looksLikeRecoveryCode = (normalized: string): boolean => normalized.length === LENGTH;

export function newRecoveryCodes(): string[] {
  const codes = new Set<string>();
  while (codes.size < RECOVERY_CODE_COUNT) {
    const raw = Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    codes.add(`${raw.slice(0, 5)}-${raw.slice(5)}`);
  }
  return [...codes];
}

/** Slow on purpose, salted with the account: one computation is compared with all the codes of that account. */
export const hashRecoveryCode = (userId: string, code: string): Promise<string> =>
  new Promise((resolve, reject) => {
    scrypt(normalizeCode(code), `recovery:${userId}`, 32, (error, key) => (error ? reject(error) : resolve(key.toString('hex'))));
  });
