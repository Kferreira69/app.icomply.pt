import { BadRequestException } from '@nestjs/common';
import { oneOf } from './input';

// Filters that arrive in the query string. Express (qs) turns `?status[contains]=x` into an object and
// `?status=a&status=b` into an array: a filter built from one of those would reach Prisma as an operator
// (or make it fail with a 500). Only a plain string is a filter; anything else is a 400.

/** A text filter: undefined when it was not sent (or is empty), a 400 when it is not a plain string. */
export const queryString = (v: unknown, label: string, max = 200): string | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string') throw new BadRequestException(`${label} inválido`);
  const s = v.replace(/\u0000/g, '').trim();
  if (s.length > max) throw new BadRequestException(`Texto demasiado longo (máximo ${max} caracteres)`);
  return s || undefined;
};

/** A filter that must be one of the listed values. */
export const queryEnum = <T extends string>(v: unknown, allowed: readonly T[], label: string): T | undefined => {
  const s = queryString(v, label, 100);
  return s === undefined ? undefined : oneOf(s, allowed, label);
};

/** A year from the query string (defaults to the current one). */
export const queryYear = (v: unknown, label: string, min = 2000, max = 2100): number => {
  const s = queryString(v, label, 10);
  if (s === undefined) return new Date().getFullYear();
  const n = Number(s);
  if (!/^\d{4}$/.test(s) || n < min || n > max) throw new BadRequestException(`${label} inválido`);
  return n;
};

/** Page and page size that can never reach Prisma as a negative skip, zero/NaN take or a huge page. */
export const pageWindow = (page: unknown, limit: unknown, defaults = { page: 1, limit: 20 }, maxLimit = 200) => {
  const whole = (v: unknown, fallback: number) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? n : fallback;
  };
  const p = Math.min(100_000, Math.max(1, whole(page, defaults.page)));
  const l = Math.min(maxLimit, Math.max(1, whole(limit, defaults.limit)));
  return { page: p, limit: l, skip: (p - 1) * l };
};
