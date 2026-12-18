import {
  BillingError, addPeriod, billingAnchor, buildInvoiceLines, invoiceTotals, modulesAfterPlanChange, periodEnd, toCycle,
} from './billing-lines';
import { ADDON_CATALOGUE, LicensingService, MODULE_CATALOGUE, PLANS } from './licensing.service';

const list = { plans: PLANS as any, modules: MODULE_CATALOGUE, addons: ADDON_CATALOGUE };
const planModules = (plan: string) => modulesAfterPlanChange([], 'FREE', plan, list);
const licence = (plan: string, extra: any = {}) => ({ plan, billingCycle: 'MONTHLY', modules: planModules(plan), addons: [], ...extra });
const refs = (l: any) => buildInvoiceLines(l, list).lines.map(x => x.reference);

describe('linhas da fatura', () => {
  it.each([['STARTER', 149, 1490], ['PROFESSIONAL', 399, 3990], ['ENTERPRISE', 999, 9990]])(
    '%s: uma linha, ao preço anunciado', (plan, monthly, annual) => {
      expect(buildInvoiceLines(licence(plan), list)).toMatchObject({ subtotal: monthly, lines: [{ qty: 1, unitPrice: monthly }] });
      expect(buildInvoiceLines(licence(plan, { billingCycle: 'ANNUAL' }), list).subtotal).toBe(annual);
    });

  it('o preço negociado do ciclo substitui o de tabela; zero é um preço', () => {
    const negotiated = { negotiatedMonthlyPrice: 120, negotiatedAnnualPrice: 1100 };
    expect(buildInvoiceLines(licence('STARTER', negotiated), list).subtotal).toBe(120);
    expect(buildInvoiceLines(licence('STARTER', { ...negotiated, billingCycle: 'ANNUAL' }), list).subtotal).toBe(1100);
    expect(buildInvoiceLines(licence('STARTER', { negotiatedMonthlyPrice: 0 }), list).lines).toEqual([]);
  });

  it('módulo extra e add-ons: cada um é uma linha, ao preço escrito', () => {
    const own = MODULE_CATALOGUE.find(m => m.monthlyPrice > 0 && !PLANS.STARTER.modules.includes(m.key))!;
    const l = licence('STARTER', {
      modules: [...planModules('STARTER'), { module: own.key, enabled: true, monthlyPrice: 33, annualPrice: 330 }],
      addons: [
        { addonKey: 'api_access', enabled: true, price: 40 },
        { addonKey: 'multi_entity', enabled: false, price: 99 },
        { addonKey: 'dpia_wizard', enabled: true, price: 50, expiresAt: '2020-01-01' },
      ],
    });
    const { lines, subtotal } = buildInvoiceLines(l, list);
    expect(lines.map(x => x.unitPrice)).toEqual([149, 33, 40]);
    expect(subtotal).toBe(222);
    expect(lines[2].reference).toBe('ICY-ADDON-API-M');
  });

  it('add-on anual: preço escrito, senão o de tabela, senão 10 mensalidades', () => {
    const item = ADDON_CATALOGUE.find(a => a.key === 'api_access')!;
    const yearly = (addon: any) => buildInvoiceLines(
      { plan: 'CUSTOM', billingCycle: 'ANNUAL', addons: [{ addonKey: 'api_access', enabled: true, ...addon }] }, list).subtotal;
    expect(yearly({ price: item.monthlyPrice, annualPrice: 111 })).toBe(111);
    expect(yearly({ price: item.monthlyPrice })).toBe(item.annualPrice);
    expect(yearly({ price: 10 })).toBe(100);
  });

  it('verificação de identidade com mensalidade escrita: usa o artigo da mensalidade', () => {
    const addons = [{ addonKey: 'identity_verification', enabled: true, price: 15 }];
    expect(buildInvoiceLines({ plan: 'CUSTOM', billingCycle: 'MONTHLY', addons }, list).lines).toMatchObject([{ reference: 'ICY-KYC-MENSAL', unitPrice: 15 }]);
    expect(buildInvoiceLines({ plan: 'CUSTOM', billingCycle: 'ANNUAL', addons }, list).subtotal).toBe(180);
  });

  it('verificação de identidade: fatura a mensalidade do pack em vigor, não a de um pack ainda por começar', () => {
    const history = [
      { version: 1, monthlyFee: 30, includedAmount: 30, acceptedAt: '2026-01-10T00:00:00Z' },
      { version: 2, monthlyFee: 45, includedAmount: 45, acceptedAt: '2026-02-10T00:00:00Z', effectiveFrom: '2026-03-01T00:00:00Z' },
    ];
    const addons = [{ addonKey: 'identity_verification', enabled: true, price: 15, metadata: { kycCommercial: { history } } }];
    const at = (date: string, billingCycle = 'MONTHLY') =>
      buildInvoiceLines({ plan: 'CUSTOM', billingCycle, addons }, list, new Date(date)).subtotal;
    expect(at('2026-02-20T00:00:00Z')).toBe(30);
    expect(at('2026-03-02T00:00:00Z')).toBe(45);
    expect(at('2026-03-02T00:00:00Z', 'ANNUAL')).toBe(540);
  });

  it('um add-on retirado não entra na fatura', () => {
    const addons = [{ addonKey: 'white_label', enabled: true, price: 199 }];
    expect(buildInvoiceLines(licence('ENTERPRISE', { addons }), list)).toMatchObject({ subtotal: 999, lines: [{ reference: 'ICY-PLANO-ENT-M' }] });
  });

  it('Custom: sem linha de plano, uma por módulo ativo', () => {
    const modules = [
      { module: 'risk', enabled: true, monthlyPrice: 10, annualPrice: 100 },
      { module: 'incidents', enabled: true, monthlyPrice: 20, annualPrice: 200 },
      { module: 'audits', enabled: false, monthlyPrice: 30, annualPrice: 300 },
    ];
    expect(buildInvoiceLines({ plan: 'CUSTOM', billingCycle: 'MONTHLY', modules }, list).subtotal).toBe(30);
    expect(refs({ plan: 'CUSTOM', billingCycle: 'ANNUAL', modules })).toEqual(['ICY-MOD-RISK-A', 'ICY-MOD-INCIDENTS-A']);
  });

  it('só há mensal e anual; o antigo plurianual fatura ano a ano', () => {
    expect(toCycle('MULTI_YEAR')).toBe('ANNUAL');
    expect(() => toCycle('QUARTERLY')).toThrow(BillingError);
    expect(buildInvoiceLines(licence('PROFESSIONAL', { billingCycle: 'MULTI_YEAR' }), list))
      .toMatchObject({ subtotal: 3990, lines: [{ reference: 'ICY-PLANO-PRO-A' }] });
  });

  it('IVA sobre a soma das linhas', () => {
    expect(invoiceTotals([{ unitPrice: 399 }], 23)).toEqual({ subtotal: 399, taxAmount: 91.77, total: 490.77 });
    // VAT is rounded on each line: on the subtotal these two would come to 115,66
    expect(invoiceTotals([{ unitPrice: 70.97 }, { unitPrice: 23.06 }], 23)).toEqual({ subtotal: 94.03, taxAmount: 21.62, total: 115.65 });
    // half a cent goes up
    expect(invoiceTotals([{ unitPrice: 32.5 }], 23)).toEqual({ subtotal: 32.5, taxAmount: 7.48, total: 39.98 });
    expect(invoiceTotals([{ unitPrice: 70.97 }, { unitPrice: 23.06 }], 0)).toEqual({ subtotal: 94.03, taxAmount: 0, total: 94.03 });
  });
});

describe('mudança de plano', () => {
  it('entram os módulos do novo, saem os do antigo e os extras mantêm-se', () => {
    const extra = MODULE_CATALOGUE.find(m => !PLANS.PROFESSIONAL.modules.includes(m.key) && !PLANS.STARTER.modules.includes(m.key))!;
    const current = [...planModules('PROFESSIONAL'), { module: extra.key, enabled: true, monthlyPrice: 12, annualPrice: 120 }];
    const on = modulesAfterPlanChange(current, 'PROFESSIONAL', 'STARTER', list).filter(m => m.enabled).map(m => m.module).sort();
    expect(on).toEqual([...PLANS.STARTER.modules, extra.key].sort());
  });
});

describe('períodos', () => {
  const d = (s: string) => new Date(`${s}T00:00:00Z`);
  const day = (x: Date) => x.toISOString().slice(0, 10);

  it('mês e ano seguintes, sem saltar meses curtos nem perder o dia', () => {
    expect(day(addPeriod(d('2027-01-31'), 'MONTHLY'))).toBe('2027-02-28');
    expect(day(addPeriod(d('2027-02-28'), 'MONTHLY', billingAnchor(d('2027-02-28'), d('2027-01-31'))))).toBe('2027-03-31');
    expect(day(addPeriod(d('2026-12-02'), 'ANNUAL'))).toBe('2027-12-02');
    expect(day(periodEnd(d('2026-12-02'), 'MONTHLY'))).toBe('2027-01-01');
  });
});

describe('faturação do que venceu', () => {
  const due = (over: any = {}) => ({
    id: 'lic-1', organizationId: 'org-1', billingCycle: 'MONTHLY', startDate: new Date('2026-01-02T00:00:00Z'),
    nextBillingDate: new Date('2026-12-02T00:00:00Z'), organization: { name: 'ACME' }, ...over,
  });
  function setup(rows: any[]) {
    const prisma = {
      license: { findMany: jest.fn(async () => rows), updateMany: jest.fn(async () => ({ count: 1 })), update: jest.fn() },
      licenseInvoice: { findFirst: jest.fn(async () => null) },
      subscriptionEvent: { create: jest.fn(async () => ({})) },
    } as any;
    const service = new LicensingService(prisma, { get: () => undefined } as any, {} as any);
    const create = jest.spyOn(service, 'createInvoice').mockResolvedValue({ id: 'inv-1', totalAmount: 183.27 } as any);
    return { prisma, service, create };
  }
  const now = new Date('2026-12-02T07:00:00Z');

  it('fatura o período que começa e avança a data um mês', async () => {
    const { prisma, service, create } = setup([due()]);
    const res = await service.runDueBilling(now);
    expect(res.billed).toEqual([{ organization: 'ACME', invoiceId: 'inv-1', total: 183.27, moloni: undefined }]);
    expect(prisma.license.updateMany.mock.calls[0][0].data.nextBillingDate.toISOString()).toBe('2027-01-02T00:00:00.000Z');
    expect(create.mock.calls[0][1]).toMatchObject({ periodStart: due().nextBillingDate, sendToMoloni: true });
  });

  it('não fatura datas antigas de uma só vez', async () => {
    const { service, create } = setup([due({ nextBillingDate: new Date('2026-06-02T00:00:00Z') })]);
    expect((await service.runDueBilling(now)).skipped).toHaveLength(1);
    expect(create).not.toHaveBeenCalled();
  });

  it('se a fatura falhar, a data volta atrás', async () => {
    const { prisma, service, create } = setup([due()]);
    create.mockRejectedValue(new Error('Nada a faturar'));
    expect((await service.runDueBilling(now)).skipped).toEqual([{ organization: 'ACME', reason: 'Nada a faturar' }]);
    expect(prisma.license.update).toHaveBeenCalledWith({ where: { id: 'lic-1' }, data: { nextBillingDate: due().nextBillingDate } });
  });
});

describe('anular fatura', () => {
  const invoice = (over: any = {}) => ({
    id: 'inv-1', status: 'DRAFT', totalAmount: 183.27, moloniId: null, moloniDocNo: null, moloniReceiptId: null, stripeInvoiceId: null,
    periodStart: new Date('2026-12-02T00:00:00Z'),
    license: { id: 'lic-1', billingCycle: 'MONTHLY', startDate: new Date('2026-12-02T00:00:00Z'), nextBillingDate: new Date('2027-01-02T00:00:00Z') },
    ...over,
  });
  function setup(row: any) {
    const prisma = {
      licenseInvoice: { findUnique: jest.fn(async () => row), updateMany: jest.fn(async () => ({ count: 1 })), update: jest.fn() },
      license: { updateMany: jest.fn(async () => ({ count: 1 })) },
      subscriptionEvent: { create: jest.fn(async () => ({})) },
    } as any;
    return { prisma, service: new LicensingService(prisma, { get: () => undefined } as any, {} as any) };
  }

  it('anula o rascunho, devolve o período e avisa que fica o rascunho no Moloni', async () => {
    const { prisma, service } = setup(invoice({ moloniId: '123' }));
    const result = await service.cancelInvoice('inv-1', 'user-1');
    expect(result).toEqual({ ok: true, moloniDraft: true, nextBillingDate: new Date('2026-12-02T00:00:00Z') });
    expect(prisma.licenseInvoice.updateMany).toHaveBeenCalledWith({ where: { id: 'inv-1', status: 'DRAFT' }, data: { status: 'CANCELLED' } });
  });

  it('não mexe na próxima faturação se a fatura não a tinha avançado', async () => {
    const { prisma, service } = setup(invoice({ periodStart: new Date('2026-10-02T00:00:00Z') }));
    expect((await service.cancelInvoice('inv-1')).nextBillingDate).toBeNull();
    expect(prisma.license.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    ['paga', { status: 'PAID' }],
    ['finalizada no Moloni', { status: 'SENT' }],
    ['com número de documento', { moloniDocNo: 'ICY/1' }],
    ['de um pagamento Stripe', { stripeInvoiceId: 'cs_1' }],
    ['já anulada', { status: 'CANCELLED' }],
  ])('recusa uma fatura %s', async (_name, over) => {
    const { prisma, service } = setup(invoice(over));
    await expect(service.cancelInvoice('inv-1')).rejects.toThrow();
    expect(prisma.licenseInvoice.updateMany).not.toHaveBeenCalled();
  });

  it('uma fatura anulada não vai para o Moloni nem se marca como paga', async () => {
    const { prisma, service } = setup(invoice({ status: 'CANCELLED' }));
    await expect(service.markPaid('inv-1')).rejects.toThrow('anulada');
    expect(prisma.licenseInvoice.update).not.toHaveBeenCalled();
  });
});
