/*
 * Subscriptions paid through Stripe renew on the 1st of the month. Whatever is bought in between is charged for the
 * days left until the renewal date, and whatever is cancelled can be used until the day before it.
 * All days are calendar days in Lisbon.
 */
import { addonReference, buildInvoiceLines, lineVatCents, round2, type BillableLicence, type Cycle, type InvoiceLine, type PriceList } from '../billing-lines';
import { addonExpired } from '../addon-validity';
import { stripeStatus } from './stripe.config';

const DAY_MS = 86_400_000;
const ZONE = 'Europe/Lisbon';

/** On with a test key; with a live key only when it is switched on by name. */
export function alignedBilling(get: (key: string) => string | undefined): boolean {
  const s = stripeStatus(get);
  return s.ok && (s.mode === 'test' || get('STRIPE_ALIGNED_BILLING') === '1');
}

/** A calendar date, as YYYY-MM-DD. */
export type Day = string;

const parts = new Intl.DateTimeFormat('en-GB', {
  timeZone: ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});
function inLisbon(at: Date) {
  const p = Object.fromEntries(parts.formatToParts(at).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, s: +p.second };
}
const iso = (utcMs: number): Day => new Date(utcMs).toISOString().slice(0, 10);
const utc = (day: Day) => Date.parse(`${day}T00:00:00.000Z`);

export function dayOf(at: Date): Day {
  const { y, m, d } = inLisbon(at);
  return iso(Date.UTC(y, m - 1, d));
}
export const addDays = (day: Day, n: number): Day => iso(utc(day) + n * DAY_MS);

/** The instant a calendar day starts in Lisbon. */
export function startOf(day: Day): Date {
  const guess = utc(day);
  const p = inLisbon(new Date(guess));
  const offset = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - guess;
  return new Date(guess - offset);
}

export function nextFirst(today: Day): Day {
  const [y, m] = today.split('-').map(Number);
  return iso(Date.UTC(y, m, 1));
}

/** The same date one period earlier (31 March → 28 February). */
function periodBefore(renewal: Day, cycle: Cycle): Day {
  const [y, m, d] = renewal.split('-').map(Number);
  const month = m - 1 - (cycle === 'ANNUAL' ? 12 : 1);
  const last = new Date(Date.UTC(y, month + 1, 0)).getUTCDate();
  return iso(Date.UTC(y, month, Math.min(d, last)));
}

export interface Part {
  /** First day of use. */
  from: Day;
  /** Last day of use. */
  to: Day;
  renewsOn: Day;
  /** Days charged, out of the days of the whole period. */
  days: number;
  of: number;
}

export function partUntil(from: Day, renewsOn: Day, cycle: Cycle): Part {
  const of = Math.round((utc(renewsOn) - utc(periodBefore(renewsOn, cycle))) / DAY_MS);
  const days = Math.min(of, Math.max(0, Math.round((utc(renewsOn) - utc(from)) / DAY_MS)));
  return { from, to: addDays(renewsOn, -1), renewsOn, days, of };
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** «de 10 a 31 de janeiro de 2027», as written on invoices. */
export function rangeText(from: Day, to: Day): string {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const end = `${td} de ${MONTHS[tm - 1]} de ${ty}`;
  if (from === to) return `dia ${end}`;
  if (fy !== ty) return `de ${fd} de ${MONTHS[fm - 1]} de ${fy} a ${end}`;
  if (fm !== tm) return `de ${fd} de ${MONTHS[fm - 1]} a ${end}`;
  return `de ${fd} a ${end}`;
}

export function partText(p: Part): string {
  return p.days === p.of ? rangeText(p.from, p.to) : `${rangeText(p.from, p.to)} (${p.days} de ${p.of} dias)`;
}

/** The lines of a period, for part of it, saying on each line which days are being charged. */
export function partLines(lines: InvoiceLine[], p: Part): InvoiceLine[] {
  return lines
    .map((l) => ({ ...l, name: `${l.name}, ${partText(p)}`, unitPrice: round2((l.unitPrice * p.days) / p.of) }))
    .filter((l) => l.unitPrice > 0);
}

/**
 * A first payment. `renews` is what the subscription will charge at each renewal. An add-on whose end date comes before
 * the first renewal is not part of that: it is charged once, until its last day (`once`). `now` is everything paid today.
 */
export function firstPayment(licence: BillableLicence, list: PriceList, p: Part) {
  const { lines, cycle } = buildInvoiceLines(licence, list, startOf(p.from));
  const ending = new Map((licence.addons ?? [])
    .filter((a) => a.expiresAt && addonExpired(a, startOf(p.renewsOn)))
    .map((a) => [addonReference(a.addonKey, cycle), { key: a.addonKey, to: dayOf(new Date(a.expiresAt!)) }]));
  const renews = lines.filter((l) => !ending.has(l.reference));
  const short = lines.filter((l) => ending.has(l.reference));
  const once = short.flatMap((l) => {
    const { to } = ending.get(l.reference)!;
    const days = Math.min(p.days, Math.max(0, Math.round((utc(to) - utc(p.from)) / DAY_MS) + 1));
    return partLines([l], { ...p, to, days });
  });
  return { renews, once, untilEnd: short.map((l) => ending.get(l.reference)!.key), now: [...partLines(renews, p), ...once] };
}

/** What Stripe charges for one line: the same cents that line has on the invoice. */
export const centsWithVat = (net: number, rate: number) => Math.round(net * 100) + lineVatCents(net, rate);
export const productName = (lineName: string, rate: number) => (rate ? `${lineName}, IVA ${rate} % incluído` : lineName);
