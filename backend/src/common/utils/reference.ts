import { BadRequestException } from '@nestjs/common';
import { nextMinorVersion } from '../storage/upload-rules';

const NO_REFERENCE = 'Não foi possível gerar uma referência; tente novamente.';

/** The database refused a value that has to be unique (another record has it). */
export const isUniqueClash = (error: unknown): boolean => (error as { code?: string })?.code === 'P2002';

/**
 * A reference such as CHG-482913 that no other record of the organisation has. The old way (the last six digits
 * of the clock) repeated every 17 minutes, so two records could end up with the same code. `taken` answers
 * whether the organisation already has that reference; after a few misses the number gets two more digits.
 */
export const freeReference = async (prefix: string, taken: (reference: string) => Promise<boolean>): Promise<string> => {
  for (let attempt = 0; attempt < 8; attempt++) {
    const digits = attempt < 5 ? 6 : 8;
    const n = Math.floor(Math.random() * 10 ** digits);
    const reference = `${prefix}-${String(n).padStart(digits, '0')}`;
    if (!(await taken(reference))) return reference;
  }
  throw new BadRequestException(NO_REFERENCE);
};

/**
 * Creates a record with a free reference. Two requests can draw the same one at the same moment: the database accepts
 * the first and the other draws again.
 */
export const createWithReference = async <T>(
  prefix: string,
  taken: (reference: string) => Promise<boolean>,
  create: (reference: string) => Promise<T>,
): Promise<T> => {
  for (let attempt = 1; ; attempt++) {
    const reference = await freeReference(prefix, taken);
    try {
      return await create(reference);
    } catch (error) {
      if (!isUniqueClash(error)) throw error;
      if (attempt >= 5) throw new BadRequestException(NO_REFERENCE);
    }
  }
};

/** The first number after `current` that is not in use: 1.1 → 1.2, or 1.3 when 1.2 already exists. */
export const nextFreeVersion = (current: string, used: string[]): string => {
  let version = nextMinorVersion(current);
  while (used.includes(version)) version = nextMinorVersion(version);
  return version;
};

/**
 * Writes a version of a document. With `used` (the number was chosen by the system) a number taken in the meantime
 * is replaced by the next free one; without it (typed by the person) the answer is that it already exists.
 */
export const writeVersion = async <T>(
  version: string,
  write: (version: string) => Promise<T>,
  used?: () => Promise<string[]>,
): Promise<T> => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await write(version);
    } catch (error) {
      if (!isUniqueClash(error)) throw error;
      if (!used || attempt >= 5) throw new BadRequestException(`A versão ${version} já existe`);
      version = nextFreeVersion(version, await used());
    }
  }
};
