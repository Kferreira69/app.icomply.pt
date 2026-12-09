import { BadRequestException } from '@nestjs/common';
import { text } from './input';

// For request bodies typed `any`. The text helpers of input.ts turn anything into a string, so a list or an object
// sent by mistake (or on purpose) would be stored as "[object Object]": these check the type first.

/** Text typed by a person: only a string (or nothing) goes through; anything else is a 400. */
export const plain = (value: unknown, label: string): string | null | undefined => {
  if (value != null && typeof value !== 'string') throw new BadRequestException(`${label} inválido`);
  return value as string | null | undefined;
};

export const EMAIL_PATTERN = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

/** An optional email, lowercase; empty means none. */
export const optionalEmail = (value: unknown, label: string): string | null => {
  const s = text(plain(value, label), 254);
  if (s && !EMAIL_PATTERN.test(s)) throw new BadRequestException(`${label} inválido`);
  return s ? s.toLowerCase() : null;
};
