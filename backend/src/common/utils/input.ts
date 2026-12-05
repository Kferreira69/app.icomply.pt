import { BadRequestException } from '@nestjs/common';

// Tiny parsers for request bodies that are typed `any` (the global ValidationPipe cannot
// whitelist those): pick the fields you accept, coerce them, reject garbage. Never hand a raw
// body to Prisma — `{ organizationId, ...dto }` lets a caller overwrite organizationId.

// Over the limit is a 400, never a silent cut: what a person typed is not thrown away.
export const text = (v: unknown, max = 20_000): string | null => {
  if (v === undefined || v === null) return null;
  // The database does not store the NUL character.
  const s = String(v).replace(/\u0000/g, '').trim();
  if (s.length > max) throw new BadRequestException(`Texto demasiado longo (máximo ${max} caracteres)`);
  return s || null;
};

// A web address typed by a person: "www.site.pt" is read as https. Other schemes are refused.
export const webUrl = (v: unknown, label: string, max = 2000): string | null => {
  const s = text(v, max);
  if (!s) return null;
  const url = /^[a-z][a-z0-9+.-]*:/i.test(s) || !/^[^/\s]+\.[^/\s]+/.test(s) ? s : `https://${s}`;
  if (!/^https?:\/\/[^\s"'<>]+$/i.test(url)) throw new BadRequestException(`${label} deve ser um endereço http(s) válido`);
  return url;
};

export const required = (v: unknown, label: string, max = 500): string => {
  const s = text(v, max);
  if (!s) throw new BadRequestException(`${label} é obrigatório`);
  return s;
};

export const oneOf = <T extends string>(v: unknown, allowed: readonly T[], label: string): T => {
  if (!allowed.includes(v as T)) throw new BadRequestException(`${label} inválido. Permitidos: ${allowed.join(', ')}`);
  return v as T;
};

export const intBetween = (v: unknown, min: number, max: number, label: string): number => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new BadRequestException(`${label} deve ser um inteiro entre ${min} e ${max}`);
  }
  return n;
};

export const num = (v: unknown, label: string): number | null => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new BadRequestException(`${label} deve ser numérico`);
  return n;
};

export const date = (v: unknown, label: string): Date | null => {
  if (v === undefined || v === null || v === '') return null;
  const d = new Date(String(v));
  if (isNaN(d.getTime())) throw new BadRequestException(`${label} inválida`);
  return d;
};

// ── G6 additions (append-only) ──────────────────────────────────────────────────────────────
// Strict boolean: accepts true/false (and the strings 'true'/'false'); anything else is a 400.
export const boolStrict = (v: unknown, label: string): boolean => {
  if (v === true || v === 'true') return true;
  if (v === false || v === 'false') return false;
  throw new BadRequestException(`${label} deve ser verdadeiro ou falso`);
};

// Array of trimmed non-empty strings with a cap on the number and length of the items.
export const textList = (v: unknown, label: string, maxItems = 50, maxLen = 200): string[] => {
  if (!Array.isArray(v)) throw new BadRequestException(`${label} deve ser uma lista`);
  if (v.length > maxItems) throw new BadRequestException(`${label}: no máximo ${maxItems} itens`);
  return v.map(x => text(x, maxLen)).filter((x): x is string => !!x);
};
