import {
  Injectable, NotFoundException, ForbiddenException, BadRequestException, ConflictException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import { MailService } from '../common/mail/mail.service';
import { v4 as uuid } from 'uuid';
import { AI_COPILOT } from './ai-copilot-price';
import { MoloniClient } from './moloni/moloni.client';
import { MoloniBilling, vatTreatment, BillingCustomer } from './moloni/moloni.billing';
import { articleCatalogue } from './moloni/moloni.articles';
import {
  BillingError, InvoiceLine, PriceList, PLAN_CODES, addPeriod, billingAnchor, buildInvoiceLines, cycleLabel,
  invoiceTotals, modulesAfterPlanChange, periodEnd, toCycle, round2 } from './billing-lines';
import { mergeCatalogue, sellPrices } from './addon-catalogue';
import { dayOf, firstPayment, rangeText, startOf, type Part } from './stripe/billing-period';
import { ADDON_EXPIRED_MESSAGE, addonEndDate, addonExpired, addonInForce } from './addon-validity';
import { COLLECTION_METHODS, SUSPEND_AFTER_DAYS, collectionOf } from './collection';
import { LicenceAccessService } from './licence-access.service';
import { EntitlementsService } from './entitlements.service';
import { withoutUserSecrets } from '../common/security/user-secrets';
import { effectiveUserLimit, seatFilter, seatsOf, takesSeat } from './user-limit';

// ── Module catalogue ─────────────────────────────────────────

export const MODULE_CATALOGUE = [
  { key: 'dashboard',       label: 'Dashboard',                   monthlyPrice: 0,    annualPrice: 0    },
  { key: 'diagnostic',      label: 'Diagnóstico',                 monthlyPrice: 0,    annualPrice: 0    },
  { key: 'projects',        label: 'Projetos & Tarefas',          monthlyPrice: 49,   annualPrice: 490  },
  { key: 'risks',           label: 'Gestão de Riscos',            monthlyPrice: 49,   annualPrice: 490  },
  { key: 'evidence',        label: 'Evidências',                  monthlyPrice: 29,   annualPrice: 290  },
  { key: 'audits',          label: 'Auditorias & Findings',       monthlyPrice: 49,   annualPrice: 490  },
  { key: 'capa',            label: 'CAPA',                        monthlyPrice: 29,   annualPrice: 290  },
  { key: 'reports',         label: 'Relatórios PDF',              monthlyPrice: 29,   annualPrice: 290  },
  { key: 'policies',        label: 'Gestão de Políticas',         monthlyPrice: 39,   annualPrice: 390  },
  { key: 'gdpr',            label: 'GDPR / ROPA / DPIA',         monthlyPrice: 79,   annualPrice: 790  },
  { key: 'nis2',            label: 'NIS2 Compliance',             monthlyPrice: 69,   annualPrice: 690  },
  { key: 'dora',            label: 'DORA',                        monthlyPrice: 79,   annualPrice: 790  },
  { key: 'soa',             label: 'ISO 27001 SoA',               monthlyPrice: 59,   annualPrice: 590  },
  { key: 'vendors',         label: 'Gestão de Fornecedores',      monthlyPrice: 49,   annualPrice: 490  },
  { key: 'whistleblow',     label: 'Canal de Denúncias (RGPC)',   monthlyPrice: 89,   annualPrice: 890  },
  { key: 'hr_compliance',   label: 'HR Compliance & Workforce',   monthlyPrice: 99,   annualPrice: 990  },
  { key: 'ai_governance',   label: 'AI Governance Suite',         monthlyPrice: 129,  annualPrice: 1290 },
  { key: 'aiAssistant',     label: 'AI Assistant',                monthlyPrice: 39,   annualPrice: 390  },
  { key: 'trustCenter',     label: 'Trust Center Público',        monthlyPrice: 29,   annualPrice: 290  },
  { key: 'excelImport',     label: 'Importação Excel',            monthlyPrice: 0,    annualPrice: 0    },
  { key: 'translations',    label: 'Gestão de Traduções',         monthlyPrice: 0,    annualPrice: 0    },
];

// ── Governance Suites (comercial) ─────────────────────────────

export const GOVERNANCE_SUITES = [
  {
    key: 'security_suite',
    label: 'Security Governance Suite',
    description: 'ISO 27001 · NIS2 · DORA · TISAX · CIS Controls',
    modules: ['soa', 'nis2', 'dora'],
    monthlyPrice: 199,
    annualPrice: 1990,
    color: 'blue',
  },
  {
    key: 'privacy_suite',
    label: 'Privacy Governance Suite',
    description: 'GDPR · ROPA · DPIA · DSAR · Cookie Governance',
    modules: ['gdpr'],
    monthlyPrice: 119,
    annualPrice: 1190,
    color: 'violet',
  },
  {
    key: 'ai_suite',
    label: 'AI Governance Suite',
    description: 'EU AI Act · ISO 42001 · FRIA · Rotulagem de IA · Model Monitoring',
    modules: ['ai_governance'],
    monthlyPrice: 149,
    annualPrice: 1490,
    color: 'emerald',
  },
  {
    key: 'risk_suite',
    label: 'Risk & Audit Suite',
    description: 'Riscos · Auditorias · CAPA · Findings',
    modules: ['risks', 'audits', 'capa'],
    monthlyPrice: 129,
    annualPrice: 1290,
    color: 'amber',
  },
  {
    key: 'third_party_suite',
    label: 'Third-Party Governance Suite',
    description: 'Fornecedores · Due Diligence · Contratos',
    modules: ['vendors'],
    monthlyPrice: 79,
    annualPrice: 790,
    color: 'rose',
  },
  {
    key: 'workforce_suite',
    label: 'Workforce & HR Compliance Suite',
    description: 'ISO 45001 · GDPR HR · Pay Transparency · Contratos',
    modules: ['hr_compliance'],
    monthlyPrice: 119,
    annualPrice: 1190,
    color: 'cyan',
  },
];

// ── Add-on catalogue ──────────────────────────────────────────

export const ADDON_CATALOGUE = [
  // Preços alinhados com o site público (icomply.pt/precos) — decisão de 2026-11-23: prevalece o site.
  { ...AI_COPILOT }, // 99 €; 49 € com a chave de IA da própria organização
  { key: 'api_access',          label: 'API Access',               monthlyPrice: 79,  annualPrice: 790  },
  { key: 'multi_entity',        label: 'Multi-Entity / Group',     monthlyPrice: 149, annualPrice: 1490 },
  { key: 'advanced_reporting',  label: 'Advanced Reporting',       monthlyPrice: 59,  annualPrice: 590  },
  { key: 'regulatory_monitoring', label: 'Regulatory Monitoring',  monthlyPrice: 129, annualPrice: 1290 },
  { key: 'dpia_wizard',         label: 'DPIA Wizard',              monthlyPrice: 29,  annualPrice: 290  },
  { key: 'dsar_workflows',      label: 'DSAR Workflows',           monthlyPrice: 29,  annualPrice: 290  },
  { key: 'cookie_governance',   label: 'Cookie Governance',        monthlyPrice: 19,  annualPrice: 190  },
  { key: 'vulnerability_tracking', label: 'Vulnerability Tracking', monthlyPrice: 39, annualPrice: 390  },
  { key: 'vendor_security',     label: 'Vendor Security Assessments', monthlyPrice: 49, annualPrice: 490 },
  { key: 'ai_inventory',        label: 'AI Inventory',             monthlyPrice: 29,  annualPrice: 290  },
  { key: 'fria_engine',         label: 'FRIA Engine',              monthlyPrice: 39,  annualPrice: 390  },
  { key: 'ai_labelling',        label: 'AI Labelling',             monthlyPrice: 29,  annualPrice: 290  },
  { key: 'model_monitoring',    label: 'Model Monitoring',         monthlyPrice: 49,  annualPrice: 490  },
  { key: 'signed_evidence',     label: 'Evidência Assinada',       monthlyPrice: 49,  annualPrice: 490  },
  { key: 'identity_verification', label: 'Verificação de Identidade (KYC/KYB/AML)', monthlyPrice: 0, annualPrice: 0 },
];

// ── Plans (bundles) ───────────────────────────────────────────

export const PLANS = {
  FREE:         { label: 'Free',         monthlyPrice: 0,    annualPrice: 0,    modules: ['dashboard', 'diagnostic'] },
  STARTER:      { label: 'Starter',      monthlyPrice: 149,  annualPrice: 1490, modules: ['dashboard', 'diagnostic', 'projects', 'risks', 'reports'] },
  PROFESSIONAL: { label: 'Professional', monthlyPrice: 399,  annualPrice: 3990, modules: ['dashboard', 'diagnostic', 'projects', 'risks', 'evidence', 'audits', 'capa', 'reports', 'policies', 'gdpr', 'soa'] },
  ENTERPRISE:   { label: 'Enterprise',   monthlyPrice: 999,  annualPrice: 9990, modules: MODULE_CATALOGUE.map(m => m.key) },
  CUSTOM:       { label: 'Custom',       monthlyPrice: 0,    annualPrice: 0,    modules: [] },
};

@Injectable()
export class LicensingService {
  private moloniClientId     = this.config.get<string>('MOLONI_CLIENT_ID');
  private moloniClientSecret = this.config.get<string>('MOLONI_CLIENT_SECRET');
  private moloniUsername     = this.config.get<string>('MOLONI_USERNAME');
  private moloniPassword     = this.config.get<string>('MOLONI_PASSWORD');
  private moloniCompanyId    = this.config.get<string>('MOLONI_COMPANY_ID');
  private moloniBaseUrl      = 'https://api.moloni.pt/v1';

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private mail: MailService,
    private access?: LicenceAccessService,
    private entitlements?: EntitlementsService,
  ) {}

  // ── Guard ────────────────────────────────────────────────────

  async assertSuperAdmin(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { organization: { select: { name: true } } },
    });
    if (!user) throw new NotFoundException('User not found');
    if (
      user.role !== 'SUPER_ADMIN' ||
      !user.organization.name.toLowerCase().includes('contemporary constellation')
    ) {
      throw new ForbiddenException('Acesso restrito ao backoffice da Contemporary Constellation');
    }
  }

  // ── Catalogue ────────────────────────────────────────────────

  async getCatalogue() {
    const saved = await (this.prisma as any).addonCatalogueItem.findMany();
    const addons = mergeCatalogue(ADDON_CATALOGUE, saved)
      .filter((x: any) => x.active !== false)
      .map((x: any) => ({ key: x.key, label: x.label, monthlyPrice: Number(x.monthlyPrice), annualPrice: Number(x.annualPrice) }));
    const withOwnKeyPrice = addons.map((a: any) => a.key === AI_COPILOT.key
      ? { ...a, ownKeyMonthlyPrice: AI_COPILOT.ownKeyMonthlyPrice, ownKeyAnnualPrice: AI_COPILOT.ownKeyAnnualPrice }
      : a);
    return { modules: MODULE_CATALOGUE, plans: PLANS, suites: GOVERNANCE_SUITES, addons: withOwnKeyPrice };
  }

  // ── Add-on catalogue (superadmin cost/price management) ───────

  async listAddonCatalogue() {
    const saved = await (this.prisma as any).addonCatalogueItem.findMany({ orderBy: { key: 'asc' } });
    return mergeCatalogue(ADDON_CATALOGUE, saved);
  }

  async updateAddonCatalogueItem(
    key: string,
    dto: { costPrice?: number; marginMultiplier?: number; monthlyPrice?: number; annualPrice?: number; label?: string; active?: boolean },
  ) {
    const existing = await (this.prisma as any).addonCatalogueItem.findUnique({ where: { key } });
    const catalogEntry = ADDON_CATALOGUE.find(a => a.key === key);
    const label = dto.label ?? existing?.label ?? catalogEntry?.label ?? key;
    const { costPrice, marginMultiplier, monthlyPrice, annualPrice } = sellPrices(dto, {
      costPrice: Number(existing?.costPrice ?? 0),
      marginMultiplier: Number(existing?.marginMultiplier ?? 1.5),
      monthlyPrice: Number(existing?.monthlyPrice ?? catalogEntry?.monthlyPrice ?? 0),
      annualPrice: Number(existing?.annualPrice ?? catalogEntry?.annualPrice ?? 0),
    });

    return (this.prisma as any).addonCatalogueItem.upsert({
      where: { key },
      create: { key, label, costPrice, monthlyPrice, annualPrice, marginMultiplier, active: dto.active ?? true },
      update: { label, costPrice, monthlyPrice, annualPrice, marginMultiplier, ...(dto.active !== undefined ? { active: dto.active } : {}) },
    });
  }

  // ── List all orgs ─────────────────────────────────────────────

  async listAll() {
    const orgs = await this.prisma.organization.findMany({
      include: {
        license: {
          include: {
            modules: true,
            addons: true,
            invoices: { orderBy: { createdAt: 'desc' }, take: 5 },
            events:  { orderBy: { createdAt: 'desc' }, take: 10 },
          },
        },
        _count: { select: { users: true } },
        orgContacts: { where: { role: 'BILLING' }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
    });
    const list = await this.priceList();
    const taken = await this.prisma.user.groupBy({ by: ['organizationId'], where: seatFilter, _count: { _all: true } });
    const seats = new Map(taken.map(t => [t.organizationId, t._count._all]));
    return orgs.map(o => ({
      ...o,
      mrr: o.license ? this.monthlyValue(o.license, list) : 0,
      seatsUsed: seats.get(o.id) ?? 0,
      userLimit: effectiveUserLimit(o),
    }));
  }

  /** O que a licença fatura, por mês. */
  private monthlyValue(license: Parameters<typeof buildInvoiceLines>[0], list: PriceList): number {
    try {
      const { cycle, subtotal } = buildInvoiceLines(license, list);
      return Math.round((cycle === 'ANNUAL' ? subtotal / 12 : subtotal) * 100) / 100;
    } catch {
      return 0;
    }
  }

  // ── Create new client org + optional first admin ──────────────

  async createClient(dto: {
    name: string; industry?: string; country?: string; vatNumber?: string;
    website?: string; billingEmail?: string; plan?: string; isDemoMode?: boolean;
    adminEmail?: string; adminFirstName?: string; adminLastName?: string;
  }, actorId?: string) {
    if (typeof dto?.name !== 'string' || !dto.name.trim()) throw new BadRequestException('Indique o nome da organização.');
    const slug = dto.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const slugBase = slug || 'org';
    let finalSlug = slugBase;
    let suffix = 0;
    while (await this.prisma.organization.findUnique({ where: { slug: finalSlug } })) {
      suffix++;
      finalSlug = `${slugBase}-${suffix}`;
    }

    const org = await this.prisma.organization.create({
      data: {
        name: dto.name, slug: finalSlug,
        industry: dto.industry, country: dto.country || 'PT',
        vatNumber: dto.vatNumber, website: dto.website,
        billingEmail: dto.billingEmail,
        plan: dto.plan || 'FREE',
        isDemoMode: dto.isDemoMode ?? false,
      },
    });

    // Create initial license
    const license = await this.prisma.license.create({
      data: {
        organizationId: org.id,
        plan:   dto.plan || 'FREE',
        status: 'ACTIVE',
      },
    });

    await (this.prisma as any).subscriptionEvent.create({
      data: { licenseId: license.id, type: 'CREATED', toPlan: dto.plan || 'FREE', createdById: actorId },
    });

    let adminUser: any = null;
    if (dto.adminEmail) {
      const existing = await this.prisma.user.findUnique({ where: { email: dto.adminEmail.toLowerCase() } });
      if (existing) throw new ConflictException(`Email ${dto.adminEmail} já está em uso`);

      const inviteToken = uuid();
      adminUser = await this.prisma.user.create({
        data: {
          email:          dto.adminEmail.toLowerCase(),
          firstName:      dto.adminFirstName || '',
          lastName:       dto.adminLastName  || '',
          role:           'ADMIN',
          organizationId: org.id,
          inviteToken,
          inviteExpiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
          status: 'INVITED',
        },
      });

      await this.mail.sendInvite(adminUser.email, inviteToken, dto.adminFirstName || adminUser.email, org.name);
    }

    return { org, license, adminUser: adminUser && withoutUserSecrets(adminUser) };
  }

  // ── Invite user to any org (backoffice) ──────────────────────

  async inviteUserToOrg(organizationId: string, dto: {
    email: string; firstName?: string; lastName?: string; role?: string;
  }) {
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId } });
    if (!org) throw new NotFoundException('Organization not found');
    if (typeof dto?.email !== 'string' || !dto.email.includes('@')) throw new BadRequestException('Indique um email válido.');

    const existing = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (existing) throw new ConflictException(`Email ${dto.email} já está em uso`);

    const inviteToken = uuid();
    const user = await this.prisma.user.create({
      data: {
        email:           dto.email.toLowerCase(),
        firstName:       dto.firstName || '',
        lastName:        dto.lastName  || '',
        role:            (dto.role as any) || 'ADMIN',
        organizationId,
        inviteToken,
        inviteExpiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
        status:          'INVITED',
      },
    });

    await this.mail.sendInvite(user.email, inviteToken, dto.firstName || user.email, org.name);
    // The backoffice is not stopped by the limit of the plan, but is told when the organisation goes over it.
    const seats = await seatsOf(this.prisma, organizationId);
    const overLimit = takesSeat(user.role) && seats.limit !== null && seats.used > seats.limit;
    return { ...withoutUserSecrets(user), seats, overLimit };
  }

  // ── List users of an org (backoffice) ────────────────────────

  async listOrgUsers(organizationId: string) {
    return this.prisma.user.findMany({
      where: { organizationId },
      select: {
        id: true, email: true, firstName: true, lastName: true,
        role: true, status: true, createdAt: true, lastLoginAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getByOrg(organizationId: string) {
    const license = await this.prisma.license.findUnique({
      where: { organizationId },
      include: {
        modules:  true,
        addons:   true,
        featureFlags: true,
        invoices: { orderBy: { createdAt: 'desc' } },
        events:   { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    return license;
  }

  // ── Dados de faturação do cliente ─────────────────────────────

  async getBillingData(organizationId: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId }, include: { orgAddresses: true } });
    if (!org) throw new NotFoundException('Organization not found');
    const addr = org.orgAddresses.find(a => a.type === 'BILLING') ?? org.orgAddresses.find(a => a.isPrimary) ?? org.orgAddresses[0];
    return {
      legalName: org.legalName ?? '', vatNumber: org.vatNumber ?? '', country: org.country ?? 'PT',
      billingEmail: org.billingEmail ?? '',
      street: addr?.street ?? org.address ?? '', postalCode: addr?.postalCode ?? '', city: addr?.city ?? '',
    };
  }

  /** O que vai na fatura: guarda na organização e na morada de faturação. Só os campos enviados mudam. */
  private async saveBillingData(organizationId: string, data: Record<string, unknown>) {
    const text = (k: string) => (typeof data[k] === 'string' ? (data[k] as string).trim() : undefined);
    const country = text('country')?.toUpperCase() || undefined;
    if (country && !/^[A-Z]{2}$/.test(country)) throw new BadRequestException('País: usar o código de duas letras (ex.: PT)');
    await this.prisma.organization.update({
      where: { id: organizationId },
      data: {
        legalName: text('legalName'), vatNumber: text('vatNumber')?.replace(/\s+/g, ''),
        billingEmail: text('billingEmail'), country,
      },
    });

    const address = { street: text('street'), postalCode: text('postalCode'), city: text('city') };
    if (Object.values(address).every(v => v === undefined)) return;
    const existing = await this.prisma.orgAddress.findFirst({ where: { organizationId, type: 'BILLING' } });
    if (existing) {
      await this.prisma.orgAddress.update({ where: { id: existing.id }, data: { ...address, country } });
    } else {
      await this.prisma.orgAddress.create({ data: { organizationId, type: 'BILLING', ...address, country: country || 'PT' } });
    }
  }

  // ── Upsert license ────────────────────────────────────────────

  async upsert(organizationId: string, dto: any, actorId?: string) {
    const {
      plan, status, billingCycle, trialEndsAt, startDate, endDate, nextBillingDate,
      autoRenew, gracePeriodDays, aiProvider, aiModel, maxUsers, maxStorageGb,
      maxAiCredits, maxApiCalls, contactName, contactEmail, notes,
      moloniClientId, moloniCustomerId, stripeCustomerId, stripeSubscriptionId,
      modules, addons, isDemoMode, negotiatedMonthlyPrice, negotiatedAnnualPrice, commitmentYears, billing,
      collectionMethod,
    } = dto;

    const method = collectionMethod === undefined ? undefined : collectionMethod || null;
    if (method && !COLLECTION_METHODS.includes(method)) throw new BadRequestException('Forma de cobrança inválida');

    const addonDates = await this.addonDatesFor(organizationId, addons);

    if (billing && typeof billing === 'object') await this.saveBillingData(organizationId, billing);

    const existing = await this.prisma.license.findUnique({ where: { organizationId } });

    // nunca as duas cobranças ao mesmo tempo
    if (method === 'BANK_TRANSFER' && existing?.stripeSubscriptionId) {
      throw new BadRequestException('Há uma subscrição ativa no Stripe: cancele-a no Stripe antes de passar a transferência.');
    }
    // um estado escrito à mão que não seja de atraso encerra a contagem do pagamento em falta
    const pastDueSince = status && !['PAST_DUE', 'SUSPENDED'].includes(status) ? null : undefined;

    // preço negociado: vazio = usar o de tabela. Ao mudar de plano, o preço negociado do plano antigo não transita.
    const planChanged = !!existing && !!plan && existing.plan !== plan;
    const price = (v: unknown) => {
      if (v === undefined) return planChanged ? null : undefined;
      if (v === null || v === '') return null;
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0) throw new BadRequestException('Preço negociado inválido');
      return n;
    };
    const negotiated = { negotiatedMonthlyPrice: price(negotiatedMonthlyPrice), negotiatedAnnualPrice: price(negotiatedAnnualPrice) };
    const years = commitmentYears === undefined ? undefined : Number(commitmentYears) > 1 ? Math.floor(Number(commitmentYears)) : null;
    const nextDate = nextBillingDate === undefined ? undefined : nextBillingDate ? new Date(nextBillingDate) : null;

    const license = await this.prisma.license.upsert({
      where: { organizationId },
      create: {
        organizationId,
        plan:           plan || 'FREE',
        status:         status || 'ACTIVE',
        billingCycle:   billingCycle || 'MONTHLY',
        trialEndsAt:    trialEndsAt    ? new Date(trialEndsAt)    : undefined,
        startDate:      startDate      ? new Date(startDate)      : new Date(),
        endDate:        endDate        ? new Date(endDate)        : undefined,
        nextBillingDate: nextDate ?? undefined,
        ...negotiated,
        commitmentYears: years,
        autoRenew:      autoRenew ?? true,
        gracePeriodDays: gracePeriodDays ?? 7,
        aiProvider:     aiProvider || 'AUTO',
        aiModel,
        maxUsers:       maxUsers || 5,
        maxStorageGb:   maxStorageGb ?? 5,
        maxAiCredits:   maxAiCredits ?? 100,
        maxApiCalls:    maxApiCalls ?? 0,
        contactName,
        contactEmail,
        notes,
        moloniClientId,
        moloniCustomerId,
        stripeCustomerId,
        stripeSubscriptionId,
        collectionMethod: method,
      },
      update: {
        plan, status, billingCycle,
        trialEndsAt:    trialEndsAt    ? new Date(trialEndsAt)    : undefined,
        endDate:        endDate        ? new Date(endDate)        : undefined,
        nextBillingDate: nextDate,
        ...negotiated,
        commitmentYears: years,
        autoRenew, gracePeriodDays,
        aiProvider, aiModel,
        maxUsers, maxStorageGb, maxAiCredits, maxApiCalls,
        contactName, contactEmail, notes,
        moloniClientId, moloniCustomerId, stripeCustomerId, stripeSubscriptionId,
        collectionMethod: method,
        pastDueSince,
      },
    });
    // exceptions held by the organisation while it had no licence record move to the licence
    await (this.prisma as any).featureFlag.updateMany({ where: { organizationId, licenseId: null }, data: { licenseId: license.id } });
    this.access?.invalidate(organizationId);

    // Log subscription event if plan changed
    if (existing && existing.plan !== plan && plan) {
      await (this.prisma as any).subscriptionEvent.create({
        data: {
          licenseId:   license.id,
          type:        existing.plan === 'FREE' || !existing.plan ? 'UPGRADED' :
                       (PLANS as any)[plan]?.monthlyPrice > (PLANS as any)[existing.plan]?.monthlyPrice ? 'UPGRADED' : 'DOWNGRADED',
          fromPlan:    existing.plan,
          toPlan:      plan,
          createdById: actorId,
        },
      });
    }
    if (!existing) {
      await (this.prisma as any).subscriptionEvent.create({
        data: { licenseId: license.id, type: 'CREATED', toPlan: plan || 'FREE', createdById: actorId },
      });
    }

    // Sync org (só o que veio no pedido: um checkout Stripe não pode repor limites)
    await this.prisma.organization.update({
      where: { id: organizationId },
      data: {
        ...(aiProvider && { aiProvider }), ...(aiModel !== undefined && { aiModel }),
        ...(maxUsers && { maxUsers }), ...(plan && { plan }),
        ...(isDemoMode !== undefined && { isDemoMode }),
      },
    });

    // Sync modules
    if (modules && Array.isArray(modules)) {
      for (const mod of modules) {
        await this.prisma.licenseModule.upsert({
          where: { licenseId_module: { licenseId: license.id, module: mod.module } },
          create: {
            licenseId: license.id,
            module: mod.module,
            enabled: mod.enabled ?? true,
            monthlyPrice: mod.monthlyPrice ?? 0,
            annualPrice:  mod.annualPrice  ?? 0,
            submodules:   mod.submodules   ?? [],
          },
          update: {
            enabled:      mod.enabled ?? true,
            monthlyPrice: mod.monthlyPrice ?? 0,
            annualPrice:  mod.annualPrice  ?? 0,
            submodules:   mod.submodules   ?? [],
          },
        });
      }
    }

    // Sync add-ons
    if (addons && Array.isArray(addons)) {
      for (const addon of addons) {
        await (this.prisma as any).licenseAddon.upsert({
          where: { licenseId_addonKey: { licenseId: license.id, addonKey: addon.addonKey } },
          create: {
            licenseId: license.id,
            addonKey:  addon.addonKey,
            enabled:   addon.enabled ?? true,
            price:     addon.price ?? 0,
            ...addonDates.get(addon.addonKey),
          },
          // sem preço no pedido, o preço acordado mantém-se
          update: {
            enabled: addon.enabled ?? true,
            price:   addon.price ?? undefined,
            ...addonDates.get(addon.addonKey),
          },
        });
      }
    }

    this.entitlements?.invalidate(organizationId);
    return this.getByOrg(organizationId);
  }

  /** End dates for add-ons sent with the licence, under the same rule as toggleAddon. Throws before anything is written. */
  private async addonDatesFor(organizationId: string, addons: unknown) {
    const dates = new Map<string, { expiresAt: Date | null }>();
    if (!Array.isArray(addons) || !addons.length) return dates;
    const license = await this.prisma.license.findUnique({ where: { organizationId }, select: { id: true } });
    const stored: any[] = license ? await (this.prisma as any).licenseAddon.findMany({ where: { licenseId: license.id } }) : [];
    for (const addon of addons as any[]) {
      if (addon.expiresAt !== undefined) { dates.set(addon.addonKey, { expiresAt: addonEndDate(addon.expiresAt) }); continue; }
      const row = stored.find((a) => a.addonKey === addon.addonKey);
      // one that is already on and past its date is left as it is (the form is only being saved again)
      if (row && !row.enabled && addonExpired(row) && (addon.enabled ?? true)) throw new BadRequestException(ADDON_EXPIRED_MESSAGE);
    }
    return dates;
  }

  // ── Invoice creation ──────────────────────────────────────────

  /** Os preços em vigor: planos e módulos do código, add-ons com os preços guardados no backoffice. */
  async priceList(): Promise<PriceList> {
    const saved = await (this.prisma as any).addonCatalogueItem.findMany();
    const addons = mergeCatalogue(ADDON_CATALOGUE, saved)
      .map((a: any) => ({ key: a.key, label: a.label, monthlyPrice: Number(a.monthlyPrice), annualPrice: Number(a.annualPrice) }));
    return { plans: PLANS as any, modules: MODULE_CATALOGUE, addons };
  }

  private licenceForBilling(organizationId: string) {
    return this.prisma.license.findUnique({
      where: { organizationId },
      include: { modules: true, addons: true, organization: { select: { country: true, vatNumber: true } } },
    });
  }

  /** O que a próxima fatura vai levar, sem criar nada. */
  async billingPreview(organizationId: string) {
    const license = await this.licenceForBilling(organizationId);
    if (!license) throw new NotFoundException('License not found');
    const treatment = vatTreatment(license.organization?.country, license.organization?.vatNumber);
    const taxRate = treatment.kind === 'REVIEW' ? 23 : treatment.rate;
    const common = { taxRate, nextBillingDate: license.nextBillingDate, commitmentYears: license.commitmentYears };
    try {
      const { cycle, lines, subtotal } = buildInvoiceLines(license, await this.priceList());
      const vatNote = treatment.kind === 'REVIEW' ? treatment.reason
        : treatment.kind === 'EXEMPT' ? `IVA - autoliquidação (${treatment.code})` : null;
      return { ...common, cycle, lines, ...invoiceTotals(subtotal, taxRate), vatNote };
    } catch (e: any) {
      if (!(e instanceof BillingError)) throw e;
      return { ...common, cycle: null, lines: [] as InvoiceLine[], subtotal: 0, taxAmount: 0, total: 0, vatNote: e.message };
    }
  }

  /** `source` 'stripe' é só para o que o Stripe cobrou; à mão e na faturação automática é 'manual'. */
  async createInvoice(organizationId: string, dto: any, source: 'manual' | 'stripe' = 'manual') {
    const license = await this.licenceForBilling(organizationId);
    if (!license) throw new NotFoundException('License not found');
    if (source === 'manual' && collectionOf(license) === 'STRIPE') {
      throw new BadRequestException('Este cliente paga pelo Stripe: a fatura nasce quando o Stripe cobra. Para a pedir por transferência, mude primeiro a forma de cobrança.');
    }

    // Clientes fora de Portugal com NIF/VAT: M40, sem IVA português. Os restantes casos mantêm 23 %.
    const treatment = vatTreatment(license.organization?.country, license.organization?.vatNumber);
    const taxRate = treatment.kind === 'REVIEW' ? 23 : treatment.rate;

    let built: ReturnType<typeof buildInvoiceLines>;
    try {
      built = buildInvoiceLines(license, await this.priceList());
    } catch (e: any) {
      if (e instanceof BillingError) throw new BadRequestException(e.message);
      throw e;
    }
    // what Stripe charged for part of a period comes with its days, or with its lines already made
    const part = source === 'stripe' ? (dto.part as Part | undefined) : undefined;
    const given = source === 'stripe' ? (dto.lines as InvoiceLine[] | undefined) : undefined;
    let lines = given ?? (part ? firstPayment(license, await this.priceList(), part).now : built.lines);
    if (!lines.length) {
      throw new BadRequestException('Nada a faturar: o plano não tem preço e não há módulos ou add-ons pagos ativos.');
    }
    const amounts = invoiceTotals(round2(lines.reduce((s, l) => s + l.qty * l.unitPrice, 0)), taxRate);

    // pré-pago: o período começa na data da fatura e vence nesse dia.
    // advanceNextBilling: fatura à mão do próximo período (a data avança, para não ser faturado outra vez)
    const advance = !!dto.advanceNextBilling && !!license.nextBillingDate;
    const start = dto.periodStart ? new Date(dto.periodStart) : advance ? license.nextBillingDate! : new Date();
    if (advance && await this.prisma.licenseInvoice.findFirst({ where: { licenseId: license.id, periodStart: start, status: { not: 'CANCELLED' } } })) {
      throw new BadRequestException('Este período já tem fatura.');
    }
    const end = part ? startOf(part.to) : dto.periodEnd ? new Date(dto.periodEnd) : periodEnd(start, built.cycle);
    const pt = (d: Date) => d.toLocaleDateString('pt-PT', { timeZone: 'Europe/Lisbon' });
    // every line of the invoice says which days it is for
    if (!part && !given) lines = lines.map(l => ({ ...l, name: `${l.name}, ${rangeText(dayOf(start), dayOf(end))}` }));

    const invoice = await this.prisma.licenseInvoice.create({
      data: {
        licenseId:   license.id,
        amount:      amounts.subtotal,
        taxRate,
        taxAmount:   amounts.taxAmount,
        totalAmount: amounts.total,
        currency:    'EUR',
        status:      'DRAFT',
        lines:       lines as any,
        description: dto.description || `iComply ${license.plan} (${cycleLabel(built.cycle)}): ${pt(start)} a ${pt(end)}`,
        periodStart: start,
        periodEnd:   end,
        dueDate:     dto.dueDate ? new Date(dto.dueDate) : start,
        stripeInvoiceId: source === 'stripe' ? dto.stripeInvoiceId : undefined,
      },
    });

    if (advance) {
      await this.prisma.license.update({
        where: { id: license.id },
        data: { nextBillingDate: addPeriod(start, built.cycle, billingAnchor(start, license.startDate)) },
      });
    }

    if (!dto.sendToMoloni) return invoice;
    const moloni = await this.emitMoloni(invoice.id, { paidNow: !!dto.paidNow });
    const fresh = await this.prisma.licenseInvoice.findUnique({ where: { id: invoice.id } });
    return { ...(fresh ?? invoice), moloni };
  }

  // ── Faturação automática (pré-paga, no início de cada período) ──

  @Cron('0 7 * * *')
  async scheduledBilling() {
    if (this.config.get<string>('BILLING_AUTO') !== '1') return;
    const result = await this.runDueBilling();
    console.log(`Faturação automática: ${result.billed.length} faturadas, ${result.skipped.length} por rever`);
  }

  /**
   * Fatura as licenças cuja «próxima faturação» já chegou e avança a data. Só entram licenças com essa data
   * preenchida, ativas, com renovação automática, cobradas por transferência (as do Stripe faturam quando o
   * Stripe cobra) e que não sejam de demonstração.
   */
  async runDueBilling(now = new Date()) {
    const due = await this.prisma.license.findMany({
      where: {
        status: 'ACTIVE', autoRenew: true,
        nextBillingDate: { lte: now },
        OR: [
          { collectionMethod: 'BANK_TRANSFER' },
          { collectionMethod: null, OR: [{ stripeSubscriptionId: null }, { stripeSubscriptionId: '' }] },
        ],
        organization: { isDemoMode: false },
      },
      include: { organization: { select: { name: true } } },
    });

    const billed: { organization: string; invoiceId: string; total: number; moloni?: string }[] = [];
    const skipped: { organization: string; reason: string }[] = [];
    for (const license of due) {
      const organization = license.organization.name;
      const start = license.nextBillingDate!;
      const skip = async (reason: string) => {
        skipped.push({ organization, reason });
        await (this.prisma as any).subscriptionEvent.create({
          data: { licenseId: license.id, type: 'BILLING_ERROR', metadata: { message: reason.slice(0, 500) } },
        }).catch(() => undefined);
      };
      try {
        const cycle = toCycle(license.billingCycle);
        if (now.getTime() - start.getTime() > 31 * 86_400_000) {
          await skip('A data da próxima faturação tem mais de um mês: faturar à mão e corrigir a data.');
          continue;
        }
        const next = addPeriod(start, cycle, billingAnchor(start, license.startDate));
        // reservar o período antes de faturar: dois processos não podem faturar o mesmo
        const claim = await this.prisma.license.updateMany({ where: { id: license.id, nextBillingDate: start }, data: { nextBillingDate: next } });
        if (!claim.count) continue;
        if (await this.prisma.licenseInvoice.findFirst({ where: { licenseId: license.id, periodStart: start, status: { not: 'CANCELLED' } } })) continue;
        try {
          const invoice: any = await this.createInvoice(license.organizationId, {
            periodStart: start, periodEnd: new Date(next.getTime() - 86_400_000), sendToMoloni: true,
          });
          billed.push({ organization, invoiceId: invoice.id, total: Number(invoice.totalAmount), moloni: invoice.moloni?.ok ? undefined : invoice.moloni?.message });
        } catch (e) {
          await this.prisma.license.update({ where: { id: license.id }, data: { nextBillingDate: start } });
          throw e;
        }
      } catch (e: any) {
        await skip(e.message);
      }
    }
    return { billed, skipped };
  }

  async markPaid(invoiceId: string, dto: any = {}) {
    const before = await this.prisma.licenseInvoice.findUnique({ where: { id: invoiceId } });
    if (!before) throw new NotFoundException('Invoice not found');
    if (before.status === 'CANCELLED') throw new BadRequestException('Esta fatura está anulada.');

    const invoice = await this.prisma.licenseInvoice.update({
      where: { id: invoiceId },
      data: {
        status: 'PAID',
        paidAt: new Date(),
        stripePaymentIntentId: dto.stripePaymentIntentId,
      },
      include: { license: true },
    });

    // Recibo no Moloni: só para faturas (FT) já fechadas e ainda não pagas. As faturas-recibo (FR) já nascem pagas
    // e as em rascunho não podem ter documentos associados.
    if (this.moloniBilling() && before.status !== 'PAID' && invoice.moloniId && invoice.moloniDocNo && !invoice.moloniReceiptId) {
      try {
        const customer = await this.moloniCustomer(invoice.license.organizationId);
        const receipt = await this.moloniBilling()!.receipt(
          invoice.moloniId, customer, Number(invoice.totalAmount), `Pagamento fatura ${invoice.moloniDocNo}`,
        );
        await this.prisma.licenseInvoice.update({ where: { id: invoiceId }, data: { moloniReceiptId: receipt.documentId } });
      } catch (e: any) {
        await this.recordMoloniError(invoice.licenseId, invoiceId, `recibo: ${e.message}`);
      }
    }

    // Log event
    await (this.prisma as any).subscriptionEvent.create({
      data: { licenseId: invoice.licenseId, type: 'PAYMENT_SUCCEEDED', metadata: { invoiceId } },
    });
    await this.restoreAfterPayment(invoice.licenseId);

    return invoice;
  }

  /**
   * Anula uma fatura que não chegou a ser um documento fiscal fechado (ex.: um teste). Se tinha avançado a
   * «próxima faturação», o período volta a ficar por faturar. Um rascunho no Moloni não é apagado por aqui.
   */
  async cancelInvoice(invoiceId: string, userId?: string) {
    const invoice = await this.prisma.licenseInvoice.findUnique({ where: { id: invoiceId }, include: { license: true } });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.status === 'CANCELLED') throw new BadRequestException('Esta fatura já está anulada.');
    if (invoice.status === 'PAID') throw new BadRequestException('Uma fatura paga não se anula: emita uma nota de crédito no Moloni.');
    if (invoice.status === 'SENT' || invoice.moloniDocNo || invoice.moloniReceiptId) {
      throw new BadRequestException('Esta fatura já está finalizada no Moloni: anule-a lá com uma nota de crédito.');
    }
    if (invoice.stripeInvoiceId) throw new BadRequestException('Esta fatura é de um pagamento Stripe: trate primeiro o pagamento no Stripe.');

    // só se o estado não mudou entretanto (ex.: marcada como paga noutra janela)
    const changed = await this.prisma.licenseInvoice.updateMany({
      where: { id: invoiceId, status: invoice.status },
      data: { status: 'CANCELLED' },
    });
    if (!changed.count) throw new ConflictException('A fatura mudou entretanto: atualize a página.');

    const { license, periodStart } = invoice;
    let nextBillingDate: Date | null = null;
    const cycle = ['MONTHLY', 'ANNUAL', 'MULTI_YEAR'].includes(String(license.billingCycle)) ? toCycle(license.billingCycle) : null;
    if (cycle && periodStart && license.nextBillingDate
      && addPeriod(periodStart, cycle, billingAnchor(periodStart, license.startDate)).getTime() === license.nextBillingDate.getTime()) {
      const moved = await this.prisma.license.updateMany({
        where: { id: license.id, nextBillingDate: license.nextBillingDate },
        data: { nextBillingDate: periodStart },
      });
      if (moved.count) nextBillingDate = periodStart;
    }

    await (this.prisma as any).subscriptionEvent.create({
      data: {
        licenseId: license.id,
        type: 'INVOICE_CANCELLED',
        metadata: { invoiceId, total: Number(invoice.totalAmount), moloniId: invoice.moloniId ?? null },
        createdById: userId,
      },
    });

    return { ok: true, moloniDraft: !!invoice.moloniId, nextBillingDate };
  }

  // ── Pagamentos em atraso ─────────────────────────────────────

  /** Um pagamento que entra repõe o acesso de quem o tinha perdido por falta de pagamento (e só desses). */
  async restoreAfterPayment(licenseId: string) {
    const license = await this.prisma.license.findUnique({ where: { id: licenseId } });
    if (!license?.pastDueSince || !['PAST_DUE', 'SUSPENDED'].includes(license.status)) return;
    await this.prisma.license.update({
      where: { id: licenseId },
      data: { status: 'ACTIVE', pastDueSince: null, suspendedAt: null },
    });
    this.access?.invalidate(license.organizationId);
  }

  /** Aos 30 dias sem regularizar, a licença passa a suspensa. */
  @Cron('30 6 * * *')
  async suspendOverdue(now = new Date()) {
    const limit = new Date(now.getTime() - SUSPEND_AFTER_DAYS * 86_400_000);
    const late = await this.prisma.license.findMany({ where: { status: 'PAST_DUE', pastDueSince: { lte: limit } } });
    for (const license of late) {
      const changed = await this.prisma.license.updateMany({
        where: { id: license.id, status: 'PAST_DUE' }, data: { status: 'SUSPENDED', suspendedAt: now },
      });
      if (!changed.count) continue;
      await (this.prisma as any).subscriptionEvent.create({
        data: { licenseId: license.id, type: 'SUSPENDED', metadata: { reason: 'payment_overdue' } },
      });
      this.access?.invalidate(license.organizationId);
    }
  }

  // ── Add-ons management ────────────────────────────────────────

  async listAddons(organizationId: string) {
    const license = await this.prisma.license.findUnique({ where: { organizationId } });
    if (!license) return [];
    return (this.prisma as any).licenseAddon.findMany({ where: { licenseId: license.id } });
  }

  async hasActiveAddon(organizationId: string, addonKey: string): Promise<boolean> {
    const license = await this.prisma.license.findUnique({ where: { organizationId } });
    if (!license) return false;
    const addon = await (this.prisma as any).licenseAddon.findUnique({
      where: { licenseId_addonKey: { licenseId: license.id, addonKey } },
    });
    return addonInForce(addon);
  }

  async toggleAddon(
    organizationId: string, addonKey: string, enabled: boolean, actorId?: string,
    negotiated: { price?: number; annualPrice?: number | null; expiresAt?: string | null } = {},
  ) {
    const license = await this.prisma.license.findUnique({ where: { organizationId } });
    if (!license) throw new NotFoundException('License not found');
    for (const v of [negotiated.price, negotiated.annualPrice]) {
      if (v !== undefined && v !== null && !(Number.isFinite(Number(v)) && Number(v) >= 0)) throw new BadRequestException('Preço inválido');
    }
    let validity: { expiresAt?: Date | null } = {};
    if (negotiated.expiresAt !== undefined) {
      validity = { expiresAt: addonEndDate(negotiated.expiresAt) };
    } else if (enabled) {
      // switching on after the end date has passed takes a new date, or null for none; saving a price does not revive it
      const stored = await (this.prisma as any).licenseAddon.findUnique({ where: { licenseId_addonKey: { licenseId: license.id, addonKey } } });
      const priceOnly = stored?.enabled && (negotiated.price !== undefined || negotiated.annualPrice !== undefined);
      if (stored && addonExpired(stored) && !priceOnly) throw new BadRequestException(ADDON_EXPIRED_MESSAGE);
    }

    const dbEntry = await (this.prisma as any).addonCatalogueItem.findUnique({ where: { key: addonKey } });
    const catalogEntry = ADDON_CATALOGUE.find(a => a.key === addonKey);
    let price = dbEntry ? Number(dbEntry.monthlyPrice) : (catalogEntry?.monthlyPrice ?? 0);
    if (addonKey === AI_COPILOT.key && await (this.prisma as any).orgAiCredential.findUnique({ where: { organizationId } })) {
      price = AI_COPILOT.ownKeyMonthlyPrice;
    }
    const prices = {
      ...(negotiated.price !== undefined && { price: Number(negotiated.price) }),
      ...(negotiated.annualPrice !== undefined && { annualPrice: negotiated.annualPrice === null ? null : Number(negotiated.annualPrice) }),
    };
    const result = await (this.prisma as any).licenseAddon.upsert({
      where: { licenseId_addonKey: { licenseId: license.id, addonKey } },
      create: { licenseId: license.id, addonKey, enabled, price, ...prices, ...validity },
      update: { enabled, ...prices, ...validity },
    });

    await (this.prisma as any).subscriptionEvent.create({
      data: {
        licenseId: license.id,
        type: Object.keys(prices).length ? 'ADDON_PRICE' : enabled ? 'ADDON_ADDED' : 'ADDON_REMOVED',
        metadata: { addonKey, ...prices, ...('expiresAt' in validity && { expiresAt: validity.expiresAt?.toISOString() ?? null }) },
        createdById: actorId,
      },
    });

    this.entitlements?.invalidate(organizationId);
    return result;
  }

  // ── Moloni ────────────────────────────────────────────────────

  private moloni?: MoloniBilling | null;

  /** Cliente de faturação, ou null se o Moloni não estiver configurado neste ambiente. */
  private moloniBilling(): MoloniBilling | null {
    if (this.moloni !== undefined) return this.moloni;
    const num = (k: string) => { const v = Number(this.config.get<string>(k)); return Number.isFinite(v) && v > 0 ? v : undefined; };
    if (!(this.moloniClientId && this.moloniClientSecret && this.moloniUsername && this.moloniPassword && num('MOLONI_COMPANY_ID'))) {
      return (this.moloni = null);
    }
    const client = new MoloniClient({
      baseUrl: this.moloniBaseUrl,
      clientId: this.moloniClientId, clientSecret: this.moloniClientSecret,
      username: this.moloniUsername, password: this.moloniPassword,
      companyId: num('MOLONI_COMPANY_ID')!,
    });
    return (this.moloni = new MoloniBilling(client, {
      documentSetName: this.config.get<string>('MOLONI_DOCUMENT_SET') || 'ICY',
      // Rascunho por omissão: só passa a "1" (fechado e comunicado à AT) depois de validar no Moloni.
      status: this.config.get<string>('MOLONI_DOC_STATUS') === '1' ? 1 : 0,
      taxId23: num('MOLONI_TAX_ID_23'),
      languageId: num('MOLONI_LANGUAGE_ID') ?? 1,
      defaultPaymentMethodId: num('MOLONI_DEFAULT_PAYMENT_METHOD_ID'),
      defaultMaturityDateId: num('MOLONI_DEFAULT_MATURITY_DATE_ID'),
      cardPaymentMethodId: num('MOLONI_STRIPE_PAYMENT_METHOD_ID'),
    }));
  }

  private async moloniCustomer(organizationId: string): Promise<BillingCustomer> {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      include: { license: { select: { moloniCustomerId: true, contactEmail: true } }, orgAddresses: true },
    });
    if (!org) throw new NotFoundException('Organization not found');
    const addr = org.orgAddresses.find(a => a.type === 'BILLING') ?? org.orgAddresses.find(a => a.isPrimary) ?? org.orgAddresses[0];
    return {
      moloniCustomerId: org.license?.moloniCustomerId,
      vat: org.vatNumber,
      name: org.legalName || org.name,
      email: org.license?.contactEmail || org.billingEmail,
      address: addr?.street || org.address,
      city: addr?.city,
      zipCode: addr?.postalCode,
      country: org.country,
    };
  }

  async recordMoloniError(licenseId: string, invoiceId: string, message: string) {
    console.error(`Moloni (fatura ${invoiceId}): ${message}`);
    await (this.prisma as any).subscriptionEvent.create({
      data: { licenseId, type: 'MOLONI_ERROR', metadata: { invoiceId, message: String(message).slice(0, 1500) } },
    }).catch(() => undefined);
  }

  /**
   * Emite no Moloni o documento de uma fatura da app (FT, ou FR se já está paga). Idempotente: se a fatura já tem
   * documento não repete. Em caso de erro regista um evento MOLONI_ERROR e devolve ok:false (pode-se repetir).
   */
  async emitMoloni(invoiceId: string, opts: { paidNow?: boolean } = {}): Promise<{ ok: boolean; message?: string; documentId?: string }> {
    const billing = this.moloniBilling();
    if (!billing) return { ok: false, message: 'Moloni não configurado neste ambiente' };

    const invoice = await this.prisma.licenseInvoice.findUnique({
      where: { id: invoiceId },
      include: { license: true },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.moloniId) return { ok: true, documentId: invoice.moloniId, message: 'já emitida' };
    if (invoice.status === 'CANCELLED') return { ok: false, message: 'Fatura anulada: não se envia ao Moloni.' };

    try {
      const lines = invoice.lines as unknown as InvoiceLine[] | null;
      if (!Array.isArray(lines) || !lines.length) throw new Error('Fatura sem linhas (anterior a esta versão): crie uma nova.');
      const customer = await this.moloniCustomer(invoice.license.organizationId);
      const treatment = vatTreatment(customer.country, customer.vat);
      if (treatment.kind === 'REVIEW') throw new Error(treatment.reason);
      if (treatment.rate !== Number(invoice.taxRate)) throw new Error('O IVA da fatura não corresponde aos dados atuais do cliente: crie uma nova fatura.');

      const result = await billing.emit({
        customer, treatment, lines,
        notes: invoice.description || `iComply ${invoice.license.plan}`,
        ourReference: invoice.id.slice(0, 8),
        dueDate: invoice.dueDate ?? undefined,
        // já paga (Stripe, ou marcada como paga antes de emitir): fatura-recibo
        paidNow: opts.paidNow || invoice.status === 'PAID',
        paidByCard: !!invoice.stripeInvoiceId,
      });

      await this.prisma.licenseInvoice.update({
        where: { id: invoice.id },
        data: {
          moloniId: result.documentId,
          moloniDocNo: result.documentNumber || null,
          ...(result.kind === 'FR'
            ? { status: 'PAID', paidAt: invoice.paidAt ?? new Date() }
            : result.closed ? { status: 'SENT' } : {}),
        },
      });
      return { ok: true, documentId: result.documentId };
    } catch (e: any) {
      await this.recordMoloniError(invoice.licenseId, invoice.id, e.message);
      return { ok: false, message: e.message };
    }
  }

  // ── Artigos no Moloni ─────────────────────────────────────────

  private requireMoloni(): MoloniBilling {
    const billing = this.moloniBilling();
    if (!billing) throw new BadRequestException('Moloni não configurado neste ambiente');
    return billing;
  }

  /** A lista de artigos que a faturação usa e quais já existem no Moloni. Não grava nada. */
  async moloniArticles() {
    const billing = this.requireMoloni();
    const articles = articleCatalogue(await this.priceList());
    try {
      const company = await billing.company();
      const existing = await billing.existingArticles(articles.map(a => a.reference));
      return { company, articles: articles.map(a => ({ ...a, exists: existing.has(a.reference) })) };
    } catch (e: any) {
      throw new BadRequestException(e.message);
    }
  }

  /** Cria no Moloni os artigos que faltam. */
  async createMoloniArticles() {
    const billing = this.requireMoloni();
    try {
      const company = await billing.company();
      const result = await billing.createArticles(articleCatalogue(await this.priceList()));
      console.log(`Moloni artigos (empresa ${company.id}): ${result.created.length} criados, ${result.existing} já existiam, ${result.failed.length} recusados`
        + (result.failed[0] ? ` — ${result.failed[0].reference}: ${result.failed[0].message}` : ''));
      return { company, ...result };
    } catch (e: any) {
      console.error(`Moloni artigos: ${e.message}`);
      throw new BadRequestException(e.message);
    }
  }

  // ── MRR / ARR analytics ───────────────────────────────────────

  async getStats() {
    const [totalOrgs, licenseStats, moduleStats, planDist, invoicePaid, invoicePending] =
      await Promise.all([
        this.prisma.organization.count(),
        this.prisma.license.groupBy({ by: ['status', 'plan'], _count: true }),
        this.prisma.licenseModule.groupBy({
          by: ['module'],
          where: { enabled: true },
          _count: { id: true },
          orderBy: { _count: { id: 'desc' } },
        }),
        this.prisma.license.groupBy({ by: ['plan'], _count: true }),
        this.prisma.licenseInvoice.aggregate({
          _sum: { totalAmount: true },
          where: { status: 'PAID' },
        }),
        this.prisma.licenseInvoice.aggregate({
          _sum: { totalAmount: true },
          where: { status: { in: ['SENT', 'OVERDUE'] } },
        }),
      ]);

    const activeOrgs  = licenseStats.filter(s => s.status === 'ACTIVE').reduce((s, x) => s + x._count, 0);
    const trialOrgs   = licenseStats.filter(s => s.status === 'TRIAL').reduce((s, x) => s + x._count, 0);
    const suspendedOrgs = licenseStats.filter(s => s.status === 'SUSPENDED').reduce((s, x) => s + x._count, 0);
    const totalRevenue  = Number(invoicePaid._sum.totalAmount ?? 0);
    const pendingRevenue = Number(invoicePending._sum.totalAmount ?? 0);

    // MRR: o que cada licença ativa fatura, por mês
    const activeLicenses = await this.prisma.license.findMany({
      where: { status: { in: ['ACTIVE', 'TRIAL'] } },
      include: { modules: true, addons: true },
    });
    const list = await this.priceList();
    const mrr = Math.round(activeLicenses.reduce((sum, lic) => sum + this.monthlyValue(lic, list), 0) * 100) / 100;

    return {
      totalOrgs,
      activeOrgs,
      trialOrgs,
      suspendedOrgs,
      totalRevenue,
      pendingRevenue,
      mrr:  Math.round(mrr),
      arr:  Math.round(mrr * 12),
      topModules:   moduleStats.slice(0, 8),
      planDistribution: planDist,
    };
  }

  // ── Subscription events ───────────────────────────────────────

  async getEvents(organizationId: string) {
    const license = await this.prisma.license.findUnique({ where: { organizationId } });
    if (!license) return [];
    return (this.prisma as any).subscriptionEvent.findMany({
      where: { licenseId: license.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  // ── Feature flags ─────────────────────────────────────────────

  async getFeatureFlags(organizationId: string) {
    const license = await this.prisma.license.findUnique({ where: { organizationId } });
    if (!license) return [];
    return (this.prisma as any).featureFlag.findMany({ where: { licenseId: license.id } });
  }

  async setFeatureFlag(organizationId: string, key: string, enabled: boolean, expiresAt?: Date) {
    const license = await this.prisma.license.findUnique({ where: { organizationId } });
    if (!license) throw new NotFoundException('License not found');
    const saved = await (this.prisma as any).featureFlag.upsert({
      where: { licenseId_key: { licenseId: license.id, key } },
      create: { licenseId: license.id, organizationId, key, enabled, expiresAt },
      // no date means no end: an exception given again must not keep the date it had expired on
      update: { enabled, expiresAt: expiresAt ?? null },
    });
    this.entitlements?.invalidate(organizationId);
    return saved;
  }
}
