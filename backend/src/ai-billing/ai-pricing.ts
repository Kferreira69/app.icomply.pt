/*
 * What an AI request costs the platform and what is taken from the customer's prepaid balance for it.
 * Providers price per million tokens, in dollars; the balance is in euros, without VAT.
 */

export interface ModelPrice {
  /** Beginning of the model id as the provider returns it ("gpt-4o-mini" also covers "gpt-4o-mini-2024-07-18"). "*" is any other model. */
  model: string;
  /** USD per million input tokens. */
  input: number;
  /** USD per million output tokens. */
  output: number;
}

export interface AiBillingConfig {
  enabled: boolean;
  /** Applied to the provider's cost: 1.5 takes 1,50 € from the balance for 1 € of AI. */
  multiplier: number;
  eurPerUsd: number;
  /** Packs on sale, in euros without VAT. */
  packs: number[];
  validityMonths: number;
  /** Given once, when the charging is switched on, to organisations that already use the AI. */
  courtesyEur: number;
  prices: ModelPrice[];
}

export const ANY_MODEL = '*';

/** Used until the operator saves their own values in the backoffice. List prices and ECB rate of December 2026. */
export const DEFAULT_CONFIG: AiBillingConfig = {
  enabled: false,
  multiplier: 1.5,
  eurPerUsd: 0.9317,
  packs: [25, 50, 100],
  validityMonths: 12,
  courtesyEur: 25,
  prices: [
    { model: 'gpt-4o-mini', input: 0.15, output: 0.6 },
    { model: 'gpt-4o', input: 2.5, output: 10 },
    { model: 'claude-haiku-4-5', input: 1, output: 5 },
    { model: 'claude-sonnet-4-5', input: 3, output: 15 },
    { model: 'claude-haiku-5-5', input: 0.1, output: 0.5 },
    { model: 'claude-sonnet-5-5', input: 2, output: 10 },
    { model: 'claude-opus-5-5', input: 4, output: 20 },
    // a model nobody priced yet must not come out cheap
    { model: ANY_MODEL, input: 10, output: 50 },
  ],
};

export function priceOf(model: string, prices: ModelPrice[]): ModelPrice {
  let best: ModelPrice | undefined;
  for (const p of prices) {
    if (p.model !== ANY_MODEL && model.startsWith(p.model) && (!best || p.model.length > best.model.length)) best = p;
  }
  return best ?? prices.find((p) => p.model === ANY_MODEL) ?? DEFAULT_CONFIG.prices[DEFAULT_CONFIG.prices.length - 1];
}

/** Amounts are kept to the millionth, the precision of the columns. */
export const micro = (n: number) => Math.round(n * 1_000_000) / 1_000_000;

export function costUsd(model: string, inputTokens: number, outputTokens: number, prices: ModelPrice[]): number {
  const p = priceOf(model, prices);
  return micro((inputTokens * p.input + outputTokens * p.output) / 1_000_000);
}

export function chargeEur(usd: number, config: Pick<AiBillingConfig, 'multiplier' | 'eurPerUsd'>): number {
  return micro(usd * config.eurPerUsd * config.multiplier);
}

/** Below half a cent there is nothing left to spend. */
export const EMPTY_BELOW_EUR = 0.005;

export type BalanceLevel = 0 | 80 | 95 | 100;

/** How far the balance has gone, against what it was right after the last top-up. */
export function levelFor(available: number, baseline: number): BalanceLevel {
  if (available < EMPTY_BELOW_EUR || baseline <= 0) return 100;
  const used = (1 - available / baseline) * 100;
  if (used >= 95) return 95;
  if (used >= 80) return 80;
  return 0;
}

export function percentUsed(available: number, baseline: number): number {
  if (baseline <= 0) return 100;
  return Math.min(100, Math.max(0, Math.floor((1 - available / baseline) * 100)));
}

export function addMonths(from: Date, months: number): Date {
  const d = new Date(from);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d;
}

const inRange = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

/** What is wrong with values typed in the backoffice, or null. */
export function configProblem(c: Partial<AiBillingConfig>): string | null {
  if (c.enabled !== undefined && typeof c.enabled !== 'boolean') return 'Indique se a cobrança está ligada ou desligada.';
  if (c.multiplier !== undefined && !inRange(c.multiplier, 1, 10)) return 'O multiplicador tem de estar entre 1 e 10.';
  if (c.eurPerUsd !== undefined && !inRange(c.eurPerUsd, 0.1, 5)) return 'O câmbio tem de estar entre 0,1 e 5 euros por dólar.';
  if (c.validityMonths !== undefined && !(inRange(c.validityMonths, 1, 60) && Number.isInteger(c.validityMonths))) return 'A validade tem de ser um número de meses entre 1 e 60.';
  if (c.courtesyEur !== undefined && !inRange(c.courtesyEur, 0, 10_000)) return 'O saldo de cortesia tem de estar entre 0 e 10 000 euros.';
  if (c.packs !== undefined) {
    const ok = Array.isArray(c.packs) && c.packs.length >= 1 && c.packs.length <= 6
      && c.packs.every((p) => inRange(p, 5, 10_000) && Number.isInteger(p)) && new Set(c.packs).size === c.packs.length;
    if (!ok) return 'Os packs são de 1 a 6 valores diferentes, em euros inteiros, entre 5 e 10 000.';
  }
  if (c.prices !== undefined) {
    const ok = Array.isArray(c.prices) && c.prices.length >= 1 && c.prices.length <= 100
      && c.prices.every((p) => !!p && typeof p.model === 'string' && p.model.trim().length > 0 && p.model.length <= 100 && inRange(p.input, 0, 10_000) && inRange(p.output, 0, 10_000));
    if (!ok) return 'Cada modelo tem de ter nome e dois preços em dólares por milhão de tokens.';
    if (!c.prices.some((p) => p.model === ANY_MODEL && (p.input > 0 || p.output > 0))) return 'Falta o preço para os restantes modelos (*), e não pode ser zero.';
    if (new Set(c.prices.map((p) => p.model)).size !== c.prices.length) return 'Há um modelo repetido na tabela de preços.';
  }
  return null;
}
