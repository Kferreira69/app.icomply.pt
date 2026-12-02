import { MoloniClient, MoloniError } from './moloni.client';
import type { InvoiceLine } from '../billing-lines';
import type { Article } from './moloni.articles';

/**
 * Regras fiscais e emissão de documentos no Moloni para as subscrições iComply.
 *
 * Enquadramento (decisão do utilizador, 2026-11-23, assume emitente estabelecido em Portugal e licença = subscrição
 * de acesso ao software online):
 *  - Cliente em Portugal ................ IVA 23 %.
 *  - Empresa/profissional UE ou fora UE . M40 «IVA – autoliquidação», sem IVA português (art. 6.º n.º 6 a) do CIVA,
 *                                          a contrario), com o NIF/VAT do cliente na fatura.
 *  - Estrangeiro sem NIF/VAT ............ não emitir: pode ser particular (limiar OSS de 10 000 € ou M44) — decidir à mão.
 */

export const MOLONI_DEFAULT_RATE = 23;
export const MOLONI_SELF_ASSESSMENT_CODE = 'M40';

export type VatTreatment =
  | { kind: 'PT'; rate: number }
  | { kind: 'EXEMPT'; rate: 0; code: string }
  | { kind: 'REVIEW'; reason: string };

const PT_NAMES = new Set(['PT', 'PRT', 'PORTUGAL']);

export function isPortugal(country?: string | null): boolean {
  return PT_NAMES.has(String(country ?? 'PT').trim().toUpperCase());
}

export function vatTreatment(country?: string | null, vat?: string | null): VatTreatment {
  if (isPortugal(country)) return { kind: 'PT', rate: MOLONI_DEFAULT_RATE };
  if (vat && vat.trim().length >= 5) return { kind: 'EXEMPT', rate: 0, code: MOLONI_SELF_ASSESSMENT_CODE };
  return { kind: 'REVIEW', reason: 'Cliente fora de Portugal sem NIF/VAT: classificar à mão (empresa → M40; particular → OSS ou M44).' };
}

export interface BillingCustomer {
  moloniCustomerId?: string | null;
  vat?: string | null;
  name: string;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  zipCode?: string | null;
  country?: string | null;
}

export interface BillingOptions {
  documentSetName: string;
  /** '0' rascunho (omissão, seguro até validar no Moloni) ou '1' fechado (comunicado à AT). */
  status: 0 | 1;
  taxId23?: number;
  languageId: number;
  defaultPaymentMethodId?: number;
  defaultMaturityDateId?: number;
  cardPaymentMethodId?: number;
}

export interface EmitInput {
  customer: BillingCustomer;
  treatment: Exclude<VatTreatment, { kind: 'REVIEW' }>;
  /** Uma linha por artigo; o preço é sem IVA e é o que vai no documento. */
  lines: InvoiceLine[];
  notes: string;
  ourReference?: string;
  dueDate?: Date;
  /** Pagamento já confirmado: emite fatura-recibo em vez de fatura. */
  paidNow?: boolean;
  /** Pago por cartão na plataforma (Stripe) ou por outro meio. */
  paidByCard?: boolean;
}

export interface EmitResult {
  documentId: string;
  documentNumber: string;
  kind: 'FT' | 'FR';
  closed: boolean;
  total: number;
}

const day = (d: Date) => d.toISOString().slice(0, 10);
const datetime = (d: Date) => `${day(d)} ${d.toISOString().slice(11, 19)}`;
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export class MoloniBilling {
  constructor(private readonly client: MoloniClient, private readonly opts: BillingOptions) {}

  async documentSetId(): Promise<number> {
    const sets = await this.client.list<any>('documentSets/getAll');
    const hit = sets.find(s => String(s.name).trim().toUpperCase() === this.opts.documentSetName.toUpperCase());
    if (!hit) throw new MoloniError(`Série "${this.opts.documentSetName}" não existe no Moloni.`);
    return Number(hit.document_set_id);
  }

  async taxId(rate: number): Promise<number> {
    if (rate === MOLONI_DEFAULT_RATE && this.opts.taxId23) return this.opts.taxId23;
    const taxes = await this.client.list<any>('taxes/getAll');
    const candidates = taxes.filter(t => Number(t.value) === rate && String(t.fiscal_zone ?? 'PT').toUpperCase() === 'PT');
    const hit = candidates.find(t => /iva|normal/i.test(String(t.name))) ?? candidates[0];
    if (!hit) throw new MoloniError(`Imposto de ${rate} % não encontrado no Moloni (definir MOLONI_TAX_ID_23).`);
    return Number(hit.tax_id);
  }

  async product(reference: string): Promise<{ id: number }> {
    const found = await this.client.list<any>('products/getByReference', { reference, exact: 1 });
    const hit = found.find(p => String(p.reference).toUpperCase() === reference.toUpperCase());
    if (!hit) throw new MoloniError(`Artigo ${reference} não existe no Moloni: criar a partir da lista-mestre de artigos.`);
    return { id: Number(hit.product_id) };
  }

  async customerId(c: BillingCustomer): Promise<number> {
    if (c.moloniCustomerId && Number(c.moloniCustomerId)) return Number(c.moloniCustomerId);
    const vat = (c.vat || '').trim();
    if (!vat) throw new MoloniError('Cliente sem NIF/VAT.');
    const existing = await this.client.list<any>('customers/getByVat', { vat });
    if (existing[0]?.customer_id) return Number(existing[0].customer_id);

    if (!c.address || !c.city) throw new MoloniError('Cliente sem morada ou cidade: preencher na organização antes de faturar.');
    if (!this.opts.defaultPaymentMethodId || !this.opts.defaultMaturityDateId) {
      throw new MoloniError('Faltam MOLONI_DEFAULT_PAYMENT_METHOD_ID e MOLONI_DEFAULT_MATURITY_DATE_ID para criar clientes.');
    }
    const country = await this.countryId(c.country);
    const next = await this.client.post<any>('customers/getNextNumber');
    // o Moloni valida também os campos que a documentação não marca como obrigatórios: vão vazios ou a zero
    const created = await this.client.insert<any>('customers/insert', {
      website: '', phone: '', fax: '', contact_name: '', contact_email: '', contact_phone: '', notes: '', field_notes: '',
      salesman_id: 0, price_class_id: 0, payment_day: 0, discount: 0, credit_limit: 0, delivery_method_id: 0,
      vat,
      number: String(next?.number ?? ''),
      name: c.name,
      language_id: this.opts.languageId,
      address: c.address,
      city: c.city,
      zip_code: c.zipCode || '',
      country_id: country,
      email: c.email || '',
      maturity_date_id: this.opts.defaultMaturityDateId,
      payment_method_id: this.opts.defaultPaymentMethodId,
      copies: [],
    });
    return Number(created.customer_id);
  }

  private async countryId(country?: string | null): Promise<number> {
    if (isPortugal(country)) return 1;
    const iso = String(country ?? '').trim().toUpperCase();
    const all = await this.client.list<any>('countries/getAll');
    const hit = all.find(x => String(x.iso_3166_1 ?? '').toUpperCase() === iso);
    if (!hit) throw new MoloniError(`País "${country}" não encontrado no Moloni.`);
    return Number(hit.country_id);
  }

  async emit(input: EmitInput, now = new Date()): Promise<EmitResult> {
    if (!input.lines.length) throw new MoloniError('Documento sem linhas.');
    const [setId, customerId] = await Promise.all([this.documentSetId(), this.customerId(input.customer)]);
    const exempt = input.treatment.kind === 'EXEMPT';
    const rate = input.treatment.rate;
    const taxes = exempt ? [] : [{ tax_id: await this.taxId(rate), value: rate, order: 1, cumulative: 0 }];

    const products: Record<string, unknown>[] = [];
    for (const [i, line] of input.lines.entries()) {
      const product = await this.product(line.reference);
      products.push({
        product_id: product.id,
        name: line.name,
        qty: line.qty,
        price: line.unitPrice,
        summary: '',
        discount: 0,
        order: i + 1,
        taxes,
        ...(exempt ? { exemption_reason: (input.treatment as any).code } : {}),
      });
    }
    const net = round2(input.lines.reduce((s, l) => s + l.qty * l.unitPrice, 0));
    const total = round2(net + round2((net * rate) / 100));

    const body: Record<string, unknown> = {
      date: day(now),
      expiration_date: day(input.dueDate ?? now),
      document_set_id: setId,
      customer_id: customerId,
      our_reference: input.ourReference ?? '',
      financial_discount: 0,
      special_discount: 0,
      salesman_id: 0,
      salesman_commission: 0,
      notes: input.notes,
      status: this.opts.status,
      products,
    };

    const fr = !!input.paidNow;
    if (fr) {
      const method = input.paidByCard
        ? this.opts.cardPaymentMethodId ?? this.opts.defaultPaymentMethodId
        : this.opts.defaultPaymentMethodId;
      if (!method) throw new MoloniError('Falta o método de pagamento (MOLONI_STRIPE_PAYMENT_METHOD_ID ou MOLONI_DEFAULT_PAYMENT_METHOD_ID) para fatura-recibo.');
      body.payments = [{ payment_method_id: method, date: datetime(now), value: total }];
    }

    const res = await this.client.insert<any>(fr ? 'invoiceReceipts/insert' : 'invoices/insert', body);
    const closed = this.opts.status === 1;
    return {
      documentId: String(res.document_id),
      documentNumber: closed ? await this.documentNumber(fr ? 'invoiceReceipts' : 'invoices', res.document_id) : '',
      kind: fr ? 'FR' : 'FT',
      closed,
      total,
    };
  }

  // ── Artigos ────────────────────────────────────────────────

  /** A empresa do Moloni a que a app está ligada (para se saber onde procurar o que foi criado). */
  async company(): Promise<{ id: number; name: string; vat: string }> {
    const all = await this.client.list<any>('companies/getAll');
    const hit = all.find(c => Number(c?.company_id) === this.client.companyId);
    if (!hit) throw new MoloniError(`A empresa ${this.client.companyId} (MOLONI_COMPANY_ID) não está entre as empresas desta conta Moloni.`);
    return { id: Number(hit.company_id), name: String(hit.name ?? ''), vat: String(hit.vat ?? '') };
  }

  /** Quais das referências já existem no Moloni. */
  async existingArticles(references: string[]): Promise<Set<string>> {
    const found = new Set<string>();
    for (const reference of references) {
      const hits = await this.client.list<any>('products/getByReference', { reference, exact: 1 });
      // um erro do Moloni chega como lista de textos: não pode passar por "o artigo não existe"
      if (hits.some(p => typeof p !== 'object')) throw new MoloniError(`Moloni products/getByReference: ${JSON.stringify(hits).slice(0, 300)}`);
      if (hits.some(p => String(p.reference).toUpperCase() === reference.toUpperCase())) found.add(reference);
    }
    return found;
  }

  /** Cria os que faltam (como serviços, IVA 23 %, na categoria iComply). Nunca altera um artigo existente. */
  async createArticles(articles: Article[]) {
    const existing = await this.existingArticles(articles.map(a => a.reference));
    const missing = articles.filter(a => !existing.has(a.reference));
    const created: string[] = [];
    const failed: { reference: string; message: string }[] = [];
    if (missing.length) {
      const [categoryId, unitId, taxId] = [await this.categoryId('iComply'), await this.unitId(), await this.taxId(MOLONI_DEFAULT_RATE)];
      for (const a of missing) {
        try {
          await this.client.insert<any>('products/insert', {
            category_id: categoryId,
            type: 2, // serviço
            summary: '',
            ean: '',
            minimum_stock: 0,
            pos_favorite: 0,
            name: a.name,
            reference: a.reference,
            price: a.price,
            unit_id: unitId,
            has_stock: 0,
            stock: 0,
            taxes: [{ tax_id: taxId, value: MOLONI_DEFAULT_RATE, order: 1, cumulative: 0 }],
          });
          created.push(a.reference);
        } catch (e: any) {
          failed.push({ reference: a.reference, message: String(e.message).slice(0, 300) });
          // o mesmo erro nos primeiros três é de configuração: não vale a pena repetir para todos
          if (!created.length && failed.length >= 3) break;
        }
      }
    }
    return { created, existing: existing.size, failed, total: articles.length };
  }

  private async categoryId(name: string): Promise<number> {
    for (let offset = 0; ; offset += 50) {
      const page = await this.client.list<any>('productCategories/getAll', { parent_id: 0, qty: 50, offset });
      const hit = page.find(c => String(c.name).trim().toUpperCase() === name.toUpperCase());
      if (hit) return Number(hit.category_id);
      if (page.length < 50) break;
    }
    const created = await this.client.insert<any>('productCategories/insert', { parent_id: 0, name, description: '', pos_enabled: 0 });
    return Number(created.category_id);
  }

  private async unitId(): Promise<number> {
    const units = await this.client.list<any>('measurementUnits/getAll');
    const unit = units.find(u => /^(un|uni|unid|unidade)\.?$/i.test(String(u.short_name).trim()) || /^unidade/i.test(String(u.name).trim())) ?? units[0];
    if (!unit) throw new MoloniError('Não há unidades de medida no Moloni: criar a unidade "Unidade".');
    return Number(unit.unit_id);
  }

  /** Recibo sobre uma fatura já emitida e fechada (pagamento confirmado depois). */
  async receipt(invoiceDocumentId: string, customer: BillingCustomer, total: number, notes: string, now = new Date()) {
    const method = this.opts.defaultPaymentMethodId;
    if (!method) throw new MoloniError('Falta MOLONI_DEFAULT_PAYMENT_METHOD_ID para emitir o recibo.');
    const [setId, customerId] = await Promise.all([this.documentSetId(), this.customerId(customer)]);
    const res = await this.client.insert<any>('receipts/insert', {
      date: day(now),
      document_set_id: setId,
      customer_id: customerId,
      net_value: total,
      associated_documents: [{ associated_id: Number(invoiceDocumentId), value: total }],
      payments: [{ payment_method_id: method, date: day(now), value: total, notes }],
      status: this.opts.status,
    });
    return { documentId: String(res.document_id) };
  }

  /** Melhor esforço: o número oficial só existe depois de o documento fechar. */
  private async documentNumber(group: 'invoices' | 'invoiceReceipts', id: number): Promise<string> {
    try {
      const one = await this.client.post<any>(`${group}/getOne`, { document_id: Number(id) });
      const doc = Array.isArray(one) ? one[0] : one;
      return String(doc?.document_set_name && doc?.number ? `${doc.document_set_name}/${doc.number}` : doc?.number ?? '');
    } catch {
      return '';
    }
  }
}
