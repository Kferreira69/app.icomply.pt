import * as argon2 from 'argon2';
import * as bcrypt from 'bcryptjs';

/** New passwords are stored with Argon2id. */
export const hashPassword = (plain: string): Promise<string> => argon2.hash(plain, { type: argon2.argon2id });

/** Accepts both what is stored today (Argon2) and the older bcrypt hashes. */
export const verifyPassword = (plain: string, stored: string): Promise<boolean> =>
  stored.startsWith('$argon2') ? argon2.verify(stored, plain) : bcrypt.compare(plain, stored);
