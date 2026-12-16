import { PriceList, PLAN_CODES, planReference, moduleReference, addonReference, cycleLabel, Cycle } from '../billing-lines';

/*
 * A lista de artigos a existir no Moloni, derivada dos preços da app. O preço do artigo é o de tabela (útil quando
 * se fatura à mão); nas faturas automáticas o preço vai escrito na linha.
 */
export interface Article { reference: string; name: string; price: number; group: string }

const CYCLES: Cycle[] = ['MONTHLY', 'ANNUAL'];

/** Vendidos mas sem preço de tabela na app (preçário do site, serviços e verificação de identidade). */
const OTHER: Article[] = [
  { reference: 'ICY-ADDON-SSO-M', name: 'iComply: SSO / SCIM (mensal)', price: 99, group: 'Add-on' },
  { reference: 'ICY-ADDON-SSO-A', name: 'iComply: SSO / SCIM (anual)', price: 990, group: 'Add-on' },
  { reference: 'ICY-EXTRA-DOMINIO-M', name: 'iComply: Domínio de governação adicional (mensal)', price: 79, group: 'Extra' },
  { reference: 'ICY-EXTRA-DOMINIO-A', name: 'iComply: Domínio de governação adicional (anual)', price: 790, group: 'Extra' },
  { reference: 'ICY-EXTRA-UTILIZADOR-M', name: 'iComply: Utilizador adicional (mensal)', price: 15, group: 'Extra' },
  { reference: 'ICY-EXTRA-UTILIZADOR-A', name: 'iComply: Utilizador adicional (anual)', price: 150, group: 'Extra' },
  { reference: 'ICY-SERV-IMPLEMENTACAO', name: 'iComply: Implementação e parametrização (dia)', price: 550, group: 'Serviço' },
  { reference: 'ICY-SERV-FORMACAO', name: 'iComply: Formação (dia)', price: 650, group: 'Serviço' },
  { reference: 'ICY-SERV-MIGRACAO', name: 'iComply: Migração de dados (dia)', price: 450, group: 'Serviço' },
  { reference: 'ICY-SERV-CONSULTORIA', name: 'iComply: Consultoria de conformidade (dia)', price: 750, group: 'Serviço' },
  { reference: 'ICY-IA-PACK', name: 'iComply: Pack pré-pago de IA', price: 25, group: 'IA' },
  { reference: 'ICY-KYC-ARRANQUE', name: 'iComply: Verificação de identidade, taxa de arranque', price: 0, group: 'Verificação de identidade' },
  { reference: 'ICY-KYC-MENSAL', name: 'iComply: Verificação de identidade, mensalidade', price: 15, group: 'Verificação de identidade' },
  { reference: 'ICY-KYC-VERIF', name: 'iComply: Verificação de pessoa (KYC)', price: 2.5, group: 'Verificação de identidade' },
  { reference: 'ICY-KYB-VERIF', name: 'iComply: Verificação de empresa (KYB)', price: 9, group: 'Verificação de identidade' },
  { reference: 'ICY-AML-VERIF', name: 'iComply: Rastreio de sanções/PEP (AML)', price: 0.75, group: 'Verificação de identidade' },
];

export function articleCatalogue(list: PriceList): Article[] {
  const out: Article[] = [];
  const both = (group: string, label: string, reference: (c: Cycle) => string, monthly: number, annual: number) => {
    for (const c of CYCLES) {
      out.push({ reference: reference(c), name: `iComply: ${label} (${cycleLabel(c)})`, price: c === 'ANNUAL' ? annual : monthly, group });
    }
  };
  for (const [key, plan] of Object.entries(list.plans)) {
    if (PLAN_CODES[key]) both('Plano', `Plano ${plan.label}`, c => planReference(key, c), plan.monthlyPrice, plan.annualPrice);
  }
  for (const m of list.modules) {
    if (m.monthlyPrice > 0) both('Módulo', `Módulo ${m.label}`, c => moduleReference(m.key, c), m.monthlyPrice, m.annualPrice);
  }
  for (const a of list.addons) {
    // a verificação de identidade fatura-se por mensalidade e consumo (artigos próprios, abaixo)
    if (a.key !== 'identity_verification') both('Add-on', a.label, c => addonReference(a.key, c), a.monthlyPrice, a.annualPrice);
  }
  return [...out, ...OTHER];
}
