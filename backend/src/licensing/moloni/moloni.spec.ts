import { MoloniClient } from './moloni.client';
import { MoloniBilling, vatTreatment } from './moloni.billing';
import { articleCatalogue } from './moloni.articles';
import { moduleReference, addonReference } from '../billing-lines';
import { MODULE_CATALOGUE, ADDON_CATALOGUE, PLANS } from '../licensing.service';

const ok = (data: any) => ({ ok: true, status: 200, json: async () => data });

function fakeFetch(routes: Record<string, any>) {
  const calls: { url: string; init: any }[] = [];
  const fn = async (url: string, init: any) => {
    calls.push({ url, init });
    const path = new URL(url).pathname.replace('/v1/', '').replace(/\/$/, '');
    if (!(path in routes)) return { ok: false, status: 404, json: async () => ({ error: 'nope ' + path }) };
    const r = routes[path];
    return ok(typeof r === 'function' ? r(JSON.parse(init?.body ?? '{}')) : r);
  };
  return { fn, calls };
}

const CFG = { clientId: 'cid', clientSecret: 'sec', username: 'u', password: 'p', companyId: 7 };
const OPTS = { documentSetName: 'ICY', status: 0 as const, languageId: 1, defaultPaymentMethodId: 5, defaultMaturityDateId: 9, cardPaymentMethodId: 6, taxId23: 101 };
const CUSTOMER = { vat: '501234567', name: 'ACME', address: 'Rua A', city: 'Lisboa', zipCode: '1000-001', country: 'PT', email: 'a@b.pt' };

const line = (unitPrice: number, reference = 'ICY-PLANO-PRO-M') => ({ reference, name: 'iComply: linha', qty: 1, unitPrice });

const baseRoutes = () => ({
  grant: { access_token: 'tok', refresh_token: 'ref', expires_in: 3600 },
  'documentSets/getAll': [{ document_set_id: 3, name: 'ICY' }],
  'products/getByReference': [{ product_id: 55, reference: 'ICY-PLANO-PRO-M' }],
  'customers/getByVat': [{ customer_id: 77 }],
  'invoices/insert': { valid: 1, document_id: 900 },
  'invoiceReceipts/insert': { valid: 1, document_id: 901 },
  'receipts/insert': { valid: 1, document_id: 902 },
});

describe('vatTreatment', () => {
  it('Portugal -> 23 %', () => expect(vatTreatment('PT', '501234567')).toEqual({ kind: 'PT', rate: 23 }));
  it('sem país assume Portugal', () => expect(vatTreatment(undefined, undefined).kind).toBe('PT'));
  it('estrangeiro com VAT -> M40', () => expect(vatTreatment('ES', 'ESB12345678')).toEqual({ kind: 'EXEMPT', rate: 0, code: 'M40' }));
  it('fora da UE com VAT -> M40', () => expect(vatTreatment('BR', '12.345.678/0001-95').kind).toBe('EXEMPT'));
  it('estrangeiro sem VAT -> revisão manual', () => expect(vatTreatment('DE', '').kind).toBe('REVIEW'));
});

describe('MoloniClient', () => {
  it('autentica por GET, envia access_token na query e JSON com json=true', async () => {
    const { fn, calls } = fakeFetch(baseRoutes());
    const c = new MoloniClient(CFG, fn);
    await c.post('documentSets/getAll');
    expect(calls[0].init.method).toBe('GET');
    expect(calls[0].url).toContain('/grant/?');
    expect(calls[0].url).toContain('grant_type=password');
    expect(calls[1].init.method).toBe('POST');
    expect(calls[1].url).toContain('access_token=tok');
    expect(calls[1].url).toContain('json=true');
    expect(JSON.parse(calls[1].init.body).company_id).toBe(7);
  });

  it('reutiliza o token e o renova com refresh_token', async () => {
    const { fn, calls } = fakeFetch(baseRoutes());
    const c = new MoloniClient(CFG, fn);
    await c.post('documentSets/getAll');
    await c.post('documentSets/getAll');
    expect(calls.filter(x => x.url.includes('/grant/')).length).toBe(1);
    (c as any).expiresAt = 0;
    await c.post('documentSets/getAll');
    expect(calls.filter(x => x.url.includes('grant_type=refresh_token')).length).toBe(1);
  });

  it('a recusa mostra todos os motivos', async () => {
    const reasons = [{ code: '1', description: "Field 'a' em falta" }, { code: '2', description: "Field 'b' inválido" }];
    const { fn } = fakeFetch({ ...baseRoutes(), 'invoices/insert': reasons });
    await expect(new MoloniClient(CFG, fn).insert('invoices/insert', {})).rejects.toThrow("Field 'a' em falta; Field 'b' inválido");
  });

  it('insert recusado (valid != 1) lança erro', async () => {
    const { fn } = fakeFetch({ ...baseRoutes(), 'invoices/insert': ['1 name'] });
    await expect(new MoloniClient(CFG, fn).insert('invoices/insert', {})).rejects.toThrow(/recusado/);
  });
});

describe('MoloniBilling.emit', () => {
  it('fatura a cliente português: 23 % com tax_id e rascunho', async () => {
    const { fn, calls } = fakeFetch(baseRoutes());
    const b = new MoloniBilling(new MoloniClient(CFG, fn), OPTS);
    const res = await b.emit({
      customer: CUSTOMER, treatment: { kind: 'PT', rate: 23 }, lines: [line(399)],
      notes: 'iComply PROFESSIONAL', ourReference: 'abc12345',
    }, new Date('2026-11-23T10:00:00Z'));
    expect(res).toMatchObject({ documentId: '900', kind: 'FT', closed: false, total: 490.77 });
    const sent = JSON.parse(calls.find(c => c.url.includes('invoices/insert'))!.init.body);
    expect(sent).toMatchObject({ document_set_id: 3, customer_id: 77, status: 0, date: '2026-11-23', expiration_date: '2026-11-23' });
    expect(sent.products[0]).toMatchObject({ product_id: 55, qty: 1, price: 399, taxes: [{ tax_id: 101, value: 23 }] });
    expect(sent.products[0].exemption_reason).toBeUndefined();
    expect(sent.payments).toBeUndefined();
  });

  it('cliente estrangeiro: sem imposto e com exemption_reason M40', async () => {
    const { fn, calls } = fakeFetch(baseRoutes());
    const b = new MoloniBilling(new MoloniClient(CFG, fn), OPTS);
    const res = await b.emit({
      customer: { ...CUSTOMER, country: 'ES', vat: 'ESB12345678' }, treatment: { kind: 'EXEMPT', rate: 0, code: 'M40' },
      lines: [line(399)], notes: 'x',
    });
    expect(res.total).toBe(399);
    const sent = JSON.parse(calls.find(c => c.url.includes('invoices/insert'))!.init.body);
    expect(sent.products[0].taxes).toEqual([]);
    expect(sent.products[0].exemption_reason).toBe('M40');
  });

  it('pagamento já confirmado: fatura-recibo com pagamento do total', async () => {
    const { fn, calls } = fakeFetch(baseRoutes());
    const b = new MoloniBilling(new MoloniClient(CFG, fn), OPTS);
    const res = await b.emit({
      customer: CUSTOMER, treatment: { kind: 'PT', rate: 23 }, lines: [line(100)], notes: 'x', paidNow: true, paidByCard: true,
    });
    expect(res.kind).toBe('FR');
    const sent = JSON.parse(calls.find(c => c.url.includes('invoiceReceipts/insert'))!.init.body);
    expect(sent.payments).toEqual([expect.objectContaining({ payment_method_id: 6, value: 123 })]);
  });

  it('uma linha por artigo, pela ordem, e o total soma todas', async () => {
    const ids: Record<string, number> = { 'ICY-PLANO-PRO-M': 55, 'ICY-ADDON-API-M': 56 };
    const { fn, calls } = fakeFetch({ ...baseRoutes(), 'products/getByReference': (b: any) => [{ product_id: ids[b.reference], reference: b.reference }] });
    const b = new MoloniBilling(new MoloniClient(CFG, fn), OPTS);
    const res = await b.emit({ customer: CUSTOMER, treatment: { kind: 'PT', rate: 23 }, lines: [line(350), line(49, 'ICY-ADDON-API-M')], notes: 'x' });
    expect(res.total).toBe(490.77);
    const sent = JSON.parse(calls.find(c => c.url.includes('invoices/insert'))!.init.body);
    expect(sent.products.map((p: any) => [p.product_id, p.price, p.order])).toEqual([[55, 350, 1], [56, 49, 2]]);
  });

  it('artigo inexistente dá erro claro', async () => {
    const { fn } = fakeFetch({ ...baseRoutes(), 'products/getByReference': [] });
    const b = new MoloniBilling(new MoloniClient(CFG, fn), OPTS);
    await expect(b.emit({ customer: CUSTOMER, treatment: { kind: 'PT', rate: 23 }, lines: [line(1)], notes: 'x' }))
      .rejects.toThrow(/não existe no Moloni/);
  });

  it('série inexistente dá erro claro', async () => {
    const { fn } = fakeFetch({ ...baseRoutes(), 'documentSets/getAll': [{ document_set_id: 1, name: 'OUTRA' }] });
    const b = new MoloniBilling(new MoloniClient(CFG, fn), OPTS);
    await expect(b.documentSetId()).rejects.toThrow(/Série "ICY"/);
  });

  it('cria o cliente quando não existe (PT) com os valores por omissão', async () => {
    const routes: any = { ...baseRoutes(), 'customers/getByVat': [], 'customers/getNextNumber': { number: 'C12' }, 'customers/insert': { valid: 1, customer_id: 88 } };
    const { fn, calls } = fakeFetch(routes);
    const b = new MoloniBilling(new MoloniClient(CFG, fn), OPTS);
    expect(await b.customerId(CUSTOMER)).toBe(88);
    const sent = JSON.parse(calls.find(c => c.url.includes('customers/insert'))!.init.body);
    expect(sent).toMatchObject({ vat: '501234567', number: 'C12', country_id: 1, language_id: 1, maturity_date_id: 9, payment_method_id: 5 });
    // o Moloni recusa o cliente sem estes, apesar de a documentação não os marcar como obrigatórios
    expect(sent).toMatchObject({ salesman_id: 0, payment_day: 0, discount: 0, credit_limit: 0, delivery_method_id: 0 });
  });

  it('cliente novo sem morada não é inventado: erro claro', async () => {
    const { fn } = fakeFetch({ ...baseRoutes(), 'customers/getByVat': [] });
    const b = new MoloniBilling(new MoloniClient(CFG, fn), OPTS);
    await expect(b.customerId({ ...CUSTOMER, address: null })).rejects.toThrow(/morada/);
  });

  it('usa o moloniCustomerId guardado sem consultar o Moloni', async () => {
    const { fn, calls } = fakeFetch(baseRoutes());
    const b = new MoloniBilling(new MoloniClient(CFG, fn), OPTS);
    expect(await b.customerId({ ...CUSTOMER, moloniCustomerId: '1234' })).toBe(1234);
    expect(calls.length).toBe(0);
  });

  it('recibo associa a fatura e paga o total', async () => {
    const { fn, calls } = fakeFetch(baseRoutes());
    const b = new MoloniBilling(new MoloniClient(CFG, fn), OPTS);
    await b.receipt('900', CUSTOMER, 490.77, 'Pagamento', new Date('2026-11-23T10:00:00Z'));
    const sent = JSON.parse(calls.find(c => c.url.includes('receipts/insert'))!.init.body);
    expect(sent).toMatchObject({ net_value: 490.77, associated_documents: [{ associated_id: 900, value: 490.77 }] });
  });
});

describe('artigos', () => {
  const list = { plans: PLANS as any, modules: MODULE_CATALOGUE, addons: ADDON_CATALOGUE };
  const articles = articleCatalogue(list);

  it('referências únicas; planos mensal e anual ao preço de tabela', () => {
    expect(new Set(articles.map(a => a.reference)).size).toBe(articles.length);
    const price = (r: string) => articles.find(a => a.reference === r)?.price;
    expect([price('ICY-PLANO-STARTER-M'), price('ICY-PLANO-STARTER-A')]).toEqual([149, 1490]);
    expect([price('ICY-PLANO-PRO-M'), price('ICY-PLANO-PRO-A')]).toEqual([399, 3990]);
    expect([price('ICY-PLANO-ENT-M'), price('ICY-PLANO-ENT-A')]).toEqual([999, 9990]);
  });

  it('há artigo para cada módulo pago e cada add-on que a faturação pode usar', () => {
    const refs = new Set(articles.map(a => a.reference));
    const needed = [
      ...MODULE_CATALOGUE.filter(m => m.monthlyPrice > 0)
        .flatMap(m => [moduleReference(m.key, 'MONTHLY'), moduleReference(m.key, 'ANNUAL')]),
      ...ADDON_CATALOGUE
        .flatMap(a => [addonReference(a.key, 'MONTHLY'), addonReference(a.key, 'ANNUAL')]),
    ];
    expect(needed.filter(r => !refs.has(r))).toEqual([]);
  });

  it('cria só os que faltam, como serviço com IVA 23 %, e não toca nos existentes', async () => {
    const three = articles.slice(0, 3);
    const { fn, calls } = fakeFetch({
      ...baseRoutes(),
      'products/getByReference': (b: any) => (b.reference === three[0].reference ? [{ product_id: 1, reference: b.reference }] : []),
      'productCategories/getAll': [],
      'productCategories/insert': { valid: 1, category_id: 4 },
      'measurementUnits/getAll': [{ unit_id: 2, name: 'Unidade', short_name: 'Un' }],
      'products/insert': { valid: 1, product_id: 10 },
    });
    const res = await new MoloniBilling(new MoloniClient(CFG, fn), OPTS).createArticles(three);
    expect(res).toMatchObject({ created: [three[1].reference, three[2].reference], existing: 1, failed: [], total: 3 });
    const sent = calls.filter(c => c.url.includes('products/insert')).map(c => JSON.parse(c.init.body));
    expect(sent).toHaveLength(2);
    expect(sent[0]).toMatchObject({ category_id: 4, type: 2, unit_id: 2, has_stock: 0, stock: 0, taxes: [{ tax_id: 101, value: 23 }] });
    expect(calls.some(c => c.url.includes('products/update'))).toBe(false);
  });

  it('ao fim de três recusas seguidas pára', async () => {
    const { fn, calls } = fakeFetch({
      ...baseRoutes(),
      'products/getByReference': [],
      'productCategories/getAll': [{ category_id: 4, name: 'iComply' }],
      'measurementUnits/getAll': [{ unit_id: 2, name: 'Unidade', short_name: 'Un' }],
      'products/insert': ['1 name'],
    });
    const res = await new MoloniBilling(new MoloniClient(CFG, fn), OPTS).createArticles(articles.slice(0, 10));
    expect(res.created).toEqual([]);
    expect(res.failed).toHaveLength(3);
    expect(calls.filter(c => c.url.includes('products/insert'))).toHaveLength(3);
  });
});
