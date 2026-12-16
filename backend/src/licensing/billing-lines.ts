/*
 * O que entra numa fatura de subscrição (decisões de 2026-12-02):
 *  - só há faturação mensal e anual, sempre pré-paga no início do período; um contrato de vários anos é faturação
 *    anual com um compromisso de fidelização (uma fatura por ano);
 *  - Starter, Professional e Enterprise: uma linha com o preço do plano (o negociado, se houver; senão o de tabela);
 *    os módulos do plano estão incluídos;
 *  - cada módulo extra e cada add-on ativo é uma linha própria, com o preço escrito no backoffice;
 *  - Custom: sem linha de plano, uma linha por módulo ativo.
 * Cada linha corresponde a um artigo do Moloni, pela referência.
 */

import { addonInForce } from './addon-validity';
import { planInEffect } from '../identity-verification/kyc-billing';

export type Cycle = 'MONTHLY' | 'ANNUAL';

export interface InvoiceLine { reference: string; name: string; qty: number; unitPrice: number }

export interface ListItem { key: string; label: string; monthlyPrice: number; annualPrice: number }
export interface PlanItem { label: string; monthlyPrice: number; annualPrice: number; modules: string[] }
export interface PriceList { plans: Record<string, PlanItem>; modules: ListItem[]; addons: ListItem[] }

export interface ModuleRow { module: string; enabled: boolean; monthlyPrice: any; annualPrice: any }
export interface AddonRow { addonKey: string; enabled: boolean; price: any; annualPrice?: any; expiresAt?: Date | string | null; metadata?: any }

export interface BillableLicence {
  plan: string;
  billingCycle: string;
  negotiatedMonthlyPrice?: any;
  negotiatedAnnualPrice?: any;
  modules?: ModuleRow[];
  addons?: AddonRow[];
}

export class BillingError extends Error {
  constructor(message: string) { super(message); this.name = 'BillingError'; }
}

/** Planos com preço de tabela e artigo próprio. */
export const PLAN_CODES: Record<string, string> = { STARTER: 'STARTER', PROFESSIONAL: 'PRO', ENTERPRISE: 'ENT' };

const ADDON_CODES: Record<string, string> = {
  ai_copilot: 'AICOPILOT', api_access: 'API', multi_entity: 'MULTIENTIDADE', advanced_reporting: 'RELATORIOS',
  regulatory_monitoring: 'MONITORREG', dpia_wizard: 'DPIA', dsar_workflows: 'DSAR', cookie_governance: 'COOKIES',
  vulnerability_tracking: 'VULN', vendor_security: 'VENDORSEC', ai_inventory: 'AIINV', fria_engine: 'FRIA',
  model_monitoring: 'MODMON', signed_evidence: 'EVIDASS', ai_labelling: 'AILABEL',
};

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const code = (key: string) => key.replace(/[^a-z0-9]/gi, '').toUpperCase();
const suffix = (cycle: Cycle) => (cycle === 'ANNUAL' ? 'A' : 'M');
export const cycleLabel = (cycle: Cycle) => (cycle === 'ANNUAL' ? 'anual' : 'mensal');

export function planReference(plan: string, cycle: Cycle): string {
  const c = PLAN_CODES[plan];
  if (!c) throw new BillingError(`O plano ${plan} não tem artigo próprio.`);
  return `ICY-PLANO-${c}-${suffix(cycle)}`;
}
export const moduleReference = (key: string, cycle: Cycle) => `ICY-MOD-${code(key)}-${suffix(cycle)}`;
/** A verificação de identidade tem um artigo próprio para a mensalidade; o consumo fatura-se à parte. */
const PER_USE_FEE: Record<string, string> = { identity_verification: 'ICY-KYC-MENSAL' };
export const addonReference = (key: string, cycle: Cycle) => PER_USE_FEE[key] ?? `ICY-ADDON-${ADDON_CODES[key] ?? code(key)}-${suffix(cycle)}`;

export function toCycle(value: string | null | undefined): Cycle {
  const v = String(value || 'MONTHLY').toUpperCase();
  if (v === 'MONTHLY') return 'MONTHLY';
  if (v === 'ANNUAL' || v === 'MULTI_YEAR') return 'ANNUAL'; // MULTI_YEAR (antigo): fatura-se ano a ano
  throw new BillingError(`A faturação ${v} não existe: escolha mensal ou anual na licença.`);
}

const given = (v: unknown) => v !== null && v !== undefined && v !== '';

export function buildInvoiceLines(licence: BillableLicence, list: PriceList, now = new Date()) {
  const cycle = toCycle(licence.billingCycle);
  const annual = cycle === 'ANNUAL';
  const lines: InvoiceLine[] = [];
  const add = (reference: string, label: string, unitPrice: number) => {
    if (unitPrice > 0) lines.push({ reference, name: `iComply: ${label} (${cycleLabel(cycle)})`, qty: 1, unitPrice: round2(unitPrice) });
  };

  const plan = list.plans[licence.plan];
  const fixedPlan = !!PLAN_CODES[licence.plan] && !!plan;
  if (fixedPlan) {
    const negotiated = annual ? licence.negotiatedAnnualPrice : licence.negotiatedMonthlyPrice;
    const price = given(negotiated) ? Number(negotiated) : annual ? plan.annualPrice : plan.monthlyPrice;
    add(planReference(licence.plan, cycle), `Plano ${plan.label}`, price);
  }

  // módulos: os do plano fixo estão incluídos; os restantes (todos, no Custom) são uma linha cada
  const included = new Set(fixedPlan ? plan.modules : []);
  for (const m of licence.modules ?? []) {
    if (!m.enabled || included.has(m.module)) continue;
    const label = list.modules.find(x => x.key === m.module)?.label ?? m.module;
    add(moduleReference(m.module, cycle), `Módulo ${label}`, Number(annual ? m.annualPrice : m.monthlyPrice));
  }

  for (const a of licence.addons ?? []) {
    if (!addonInForce(a, now)) continue;
    const item = list.addons.find(x => x.key === a.addonKey);
    if (!item) continue; // add-on que já não se vende (o registo no cliente mantém-se, mas não se fatura)
    // verificação de identidade: a mensalidade é a do pack acordado e em vigor (15, 30, 45 € ou à medida)
    const pack = a.addonKey === 'identity_verification' ? planInEffect(a.metadata?.kycCommercial?.history, now) : null;
    const monthly = pack ? pack.monthlyFee : Number(a.price);
    // sem preço anual escrito: o de tabela se o mensal é o de tabela; senão 10 mensalidades (2 meses grátis).
    // Mensalidade com consumo incluído (verificação de identidade): 12 mensalidades.
    const yearly = pack ? monthly * 12
      : given(a.annualPrice) ? Number(a.annualPrice)
      : PER_USE_FEE[a.addonKey] ? monthly * 12
      : monthly === item.monthlyPrice ? item.annualPrice : monthly * 10;
    add(addonReference(a.addonKey, cycle), item.label, annual ? yearly : monthly);
  }

  return { cycle, lines, subtotal: round2(lines.reduce((s, l) => s + l.qty * l.unitPrice, 0)) };
}

/** O IVA de uma linha, em cêntimos. Em inteiros, para que o meio cêntimo arredonde sempre para cima. */
export function lineVatCents(net: number, rate: number): number {
  return Math.round((Math.round(net * 100) * rate) / 100);
}

/**
 * Os totais de uma fatura com estas linhas. O IVA arredonda-se linha a linha e soma-se: é assim que o Moloni calcula
 * o documento que emite e é assim que o Stripe cobra (cada linha com o seu IVA). Arredondar sobre o subtotal dá, às
 * vezes, um cêntimo diferente de ambos.
 */
export function invoiceTotals(lines: { qty?: number; unitPrice: number }[], rate: number) {
  let net = 0;
  let tax = 0;
  for (const l of lines) {
    const line = Math.round((l.qty ?? 1) * l.unitPrice * 100);
    net += line;
    tax += lineVatCents(line / 100, rate);
  }
  return { subtotal: net / 100, taxAmount: tax / 100, total: (net + tax) / 100 };
}

/**
 * Os módulos depois de mudar de plano: entram os do plano novo e saem os que só existiam por causa do antigo
 * (senão passavam a ser cobrados como extras). Os extras contratados à parte mantêm-se; quem deixa o Custom fica só
 * com os do plano.
 */
export function modulesAfterPlanChange(current: ModuleRow[], oldPlan: string, newPlan: string, list: PriceList) {
  const next = list.plans[newPlan]?.modules ?? [];
  const previous = list.plans[oldPlan]?.modules ?? [];
  const rows = new Map(current.map(m => [m.module, {
    module: m.module, enabled: m.enabled, monthlyPrice: Number(m.monthlyPrice), annualPrice: Number(m.annualPrice),
  }]));
  if (oldPlan !== newPlan) {
    for (const row of rows.values()) {
      if (!next.includes(row.module) && (oldPlan === 'CUSTOM' || previous.includes(row.module))) row.enabled = false;
    }
  }
  for (const key of next) {
    const item = list.modules.find(x => x.key === key);
    const row = rows.get(key);
    if (row) row.enabled = true;
    else rows.set(key, { module: key, enabled: true, monthlyPrice: item?.monthlyPrice ?? 0, annualPrice: item?.annualPrice ?? 0 });
  }
  return [...rows.values()];
}

/** O mesmo dia no mês/ano seguinte (31 de janeiro → 28/29 de fevereiro). `anchorDay` evita que o dia vá recuando. */
export function addPeriod(from: Date, cycle: Cycle, anchorDay = from.getUTCDate()): Date {
  const months = cycle === 'ANNUAL' ? 12 : 1;
  const y = from.getUTCFullYear();
  const m = from.getUTCMonth() + months;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(anchorDay, last), from.getUTCHours(), from.getUTCMinutes()));
}

/** O dia de faturação a manter: o do início do contrato quando a data atual foi encurtada por o mês ser mais curto. */
export function billingAnchor(current: Date, start?: Date | null): number {
  const day = current.getUTCDate();
  const isLast = new Date(current.getTime() + 86_400_000).getUTCDate() === 1;
  return isLast && start && start.getUTCDate() > day ? start.getUTCDate() : day;
}

export const periodEnd = (start: Date, cycle: Cycle) => new Date(addPeriod(start, cycle).getTime() - 86_400_000);
