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
  invoiceTotals, modulesAfterPlanChange, periodEnd, toCycle,
} from './billing-lines';
import { mergeCatalogue, sellPrices } from './addon-catalogue';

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
    description: 'EU AI Act · ISO 42001 · FRIA · Model Monitoring',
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
  { key: 'model_monitoring',    label: 'Model Monitoring',         monthlyPrice: 49,  annualPrice: 490  },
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
  private stripeSecretKey    = this.config.get<string>('STRIPE_SECRET_KEY');
  private stripeWebhookSecret = this.config.get<string>('STRIPE_WEBHOOK_SECRET');
  private appUrl             = this.config.get<string>('APP_URL', 'https://app.icomply.pt');

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private mail: MailService,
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
    return orgs.map(o => ({ ...o, mrr: o.license ? this.monthlyValue(o.license, list) : 0 }));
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

    return { org, license, adminUser };
  }

  // ── Invite user to any org (backoffice) ──────────────────────

  async inviteUserToOrg(organizationId: string, dto: {
    email: string; firstName?: string; lastName?: string; role?: string;
  }) {
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId } });
    if (!org) throw new NotFoundException('Organization not found');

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
    return user;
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
    } = dto;

    if (billing && typeof billing === 'object') await this.saveBillingData(organizationId, billing);

    const existing = await this.prisma.license.findUnique({ where: { organizationId } });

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
      },
    });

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
          },
          // sem preço no pedido, o preço acordado mantém-se
          update: {
            enabled: addon.enabled ?? true,
            price:   addon.price ?? undefined,
          },
        });
      }
    }

    return this.getByOrg(organizationId);
  }

  // ── Invoice creation ──────────────────────────────────────────

  /** Os preços em vigor: planos e módulos do código, add-ons com os preços guardados no backoffice. */
  private async priceList(): Promise<PriceList> {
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

  async createInvoice(organizationId: string, dto: any) {
    const license = await this.licenceForBilling(organizationId);
    if (!license) throw new NotFoundException('License not found');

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
    if (!built.lines.length) {
      throw new BadRequestException('Nada a faturar: o plano não tem preço e não há módulos ou add-ons pagos ativos.');
    }
    const amounts = invoiceTotals(built.subtotal, taxRate);

    // pré-pago: o período começa na data da fatura e vence nesse dia.
    // advanceNextBilling: fatura à mão do próximo período (a data avança, para não ser faturado outra vez)
    const advance = !!dto.advanceNextBilling && !!license.nextBillingDate;
    const start = dto.periodStart ? new Date(dto.periodStart) : advance ? license.nextBillingDate! : new Date();
    if (advance && await this.prisma.licenseInvoice.findFirst({ where: { licenseId: license.id, periodStart: start, status: { not: 'CANCELLED' } } })) {
      throw new BadRequestException('Este período já tem fatura.');
    }
    const end = dto.periodEnd ? new Date(dto.periodEnd) : periodEnd(start, built.cycle);
    const pt = (d: Date) => d.toLocaleDateString('pt-PT', { timeZone: 'UTC' });

    const invoice = await this.prisma.licenseInvoice.create({
      data: {
        licenseId:   license.id,
        amount:      amounts.subtotal,
        taxRate,
        taxAmount:   amounts.taxAmount,
        totalAmount: amounts.total,
        currency:    'EUR',
        status:      'DRAFT',
        lines:       built.lines as any,
        description: dto.description || `iComply ${license.plan} (${cycleLabel(built.cycle)}): ${pt(start)} a ${pt(end)}`,
        periodStart: start,
        periodEnd:   end,
        dueDate:     dto.dueDate ? new Date(dto.dueDate) : start,
        stripeInvoiceId: dto.stripeInvoiceId,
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
   * preenchida, ativas, com renovação automática, sem subscrição Stripe (essas faturam quando o Stripe cobra)
   * e que não sejam de demonstração.
   */
  async runDueBilling(now = new Date()) {
    const due = await this.prisma.license.findMany({
      where: {
        status: 'ACTIVE', autoRenew: true,
        nextBillingDate: { lte: now },
        OR: [{ stripeSubscriptionId: null }, { stripeSubscriptionId: '' }],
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
    return !!addon?.enabled;
  }

  async toggleAddon(
    organizationId: string, addonKey: string, enabled: boolean, actorId?: string,
    negotiated: { price?: number; annualPrice?: number | null } = {},
  ) {
    const license = await this.prisma.license.findUnique({ where: { organizationId } });
    if (!license) throw new NotFoundException('License not found');
    for (const v of [negotiated.price, negotiated.annualPrice]) {
      if (v !== undefined && v !== null && !(Number.isFinite(Number(v)) && Number(v) >= 0)) throw new BadRequestException('Preço inválido');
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
      create: { licenseId: license.id, addonKey, enabled, price, ...prices },
      update: { enabled, ...prices },
    });

    await (this.prisma as any).subscriptionEvent.create({
      data: {
        licenseId: license.id,
        type: Object.keys(prices).length ? 'ADDON_PRICE' : enabled ? 'ADDON_ADDED' : 'ADDON_REMOVED',
        metadata: { addonKey, ...prices },
        createdById: actorId,
      },
    });

    return result;
  }

  // ── Stripe integration ────────────────────────────────────────

  async createStripeCheckoutSession(organizationId: string, planKey: string, billingCycle: string) {
    if (!this.stripeSecretKey) {
      throw new BadRequestException('Stripe not configured');
    }

    let stripe: any;
    try {
      const Stripe = require('stripe');
      stripe = new Stripe(this.stripeSecretKey, { apiVersion: '2024-06-20' });
    } catch {
      throw new BadRequestException('Stripe SDK not available');
    }

    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      include: { license: { include: { modules: true, addons: true } } },
    });
    if (!org) throw new NotFoundException('Organization not found');

    const plan = (PLANS as any)[planKey];
    if (!plan || !PLAN_CODES[planKey]) throw new BadRequestException('Invalid plan');
    if (!['MONTHLY', 'ANNUAL'].includes(billingCycle)) throw new BadRequestException('Invalid billing cycle');

    // o Stripe cobra exatamente as linhas que a fatura vai ter, com o IVA incluído
    const list = await this.priceList();
    const oldPlan = org.license?.plan ?? 'FREE';
    const samePlan = oldPlan === planKey;
    const { lines, subtotal } = buildInvoiceLines({
      plan: planKey,
      billingCycle,
      negotiatedMonthlyPrice: samePlan ? org.license?.negotiatedMonthlyPrice : null,
      negotiatedAnnualPrice: samePlan ? org.license?.negotiatedAnnualPrice : null,
      modules: modulesAfterPlanChange(org.license?.modules ?? [], oldPlan, planKey, list),
      addons: org.license?.addons ?? [],
    }, list);
    if (!(subtotal > 0)) throw new BadRequestException('Nada a cobrar');
    const treatment = vatTreatment(org.country, org.vatNumber);
    const rate = treatment.kind === 'REVIEW' ? 23 : treatment.rate;

    // Create or get Stripe customer
    let customerId = org.license?.stripeCustomerId;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: org.license?.contactEmail || org.billingEmail,
        name:  org.name,
        metadata: { organizationId, icomplyPlan: planKey },
      });
      customerId = customer.id;
      if (org.license) {
        await this.prisma.license.update({
          where: { organizationId },
          data: { stripeCustomerId: customerId },
        });
      }
    }

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      payment_method_types: ['card', 'sepa_debit'],
      mode: billingCycle === 'ANNUAL' ? 'payment' : 'subscription',
      line_items: lines.map(l => ({
        price_data: {
          currency: 'eur',
          product_data: { name: rate ? `${l.name}, IVA ${rate} % incluído` : l.name },
          unit_amount: Math.round(l.unitPrice * (1 + rate / 100) * 100), // cents
          ...(billingCycle !== 'ANNUAL' && { recurring: { interval: 'month' } }),
        },
        quantity: l.qty,
      })),
      metadata: { organizationId, planKey, billingCycle },
      success_url: `${this.appUrl}/settings/billing?success=1&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url:  `${this.appUrl}/settings/billing?cancelled=1`,
      invoice_creation: billingCycle === 'ANNUAL' ? { enabled: true } : undefined,
    });

    return { sessionId: session.id, url: session.url };
  }

  async handleStripeWebhook(rawBody: Buffer, signature: string) {
    if (!this.stripeSecretKey || !this.stripeWebhookSecret) return;

    let stripe: any;
    try {
      const Stripe = require('stripe');
      stripe = new Stripe(this.stripeSecretKey, { apiVersion: '2024-06-20' });
    } catch { return; }

    let event: any;
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, this.stripeWebhookSecret);
    } catch (e: any) {
      throw new BadRequestException(`Webhook error: ${e.message}`);
    }

    const obj = event.data.object;

    switch (event.type) {
      case 'checkout.session.completed': {
        await this.onCheckoutCompleted(obj);
        break;
      }

      // SEPA e outros meios que só confirmam mais tarde
      case 'checkout.session.async_payment_succeeded': {
        const invoice = await this.prisma.licenseInvoice.findFirst({
          where: { stripeInvoiceId: obj.id, status: { notIn: ['PAID', 'CANCELLED'] } },
        });
        if (invoice) await this.markPaid(invoice.id, { stripePaymentIntentId: obj.payment_intent });
        break;
      }

      case 'invoice.payment_succeeded': {
        await this.onStripeInvoicePaid(obj);
        break;
      }

      case 'invoice.payment_failed': {
        const customerId = obj.customer;
        const license = await this.prisma.license.findFirst({ where: { stripeCustomerId: customerId } });
        if (license) {
          await (this.prisma as any).subscriptionEvent.create({
            data: { licenseId: license.id, type: 'PAYMENT_FAILED', metadata: { stripeInvoiceId: obj.id } },
          });
          // Update to PAST_DUE after grace period
          const daysSinceStart = Math.floor((Date.now() - new Date(license.createdAt).getTime()) / 86400000);
          if (daysSinceStart > (license.gracePeriodDays || 7)) {
            await this.prisma.license.update({
              where: { id: license.id },
              data: { status: 'SUSPENDED', suspendedAt: new Date() },
            });
          }
        }
        break;
      }

      case 'customer.subscription.deleted': {
        const customerId = obj.customer;
        const license = await this.prisma.license.findFirst({ where: { stripeCustomerId: customerId } });
        if (license) {
          await this.prisma.license.update({
            where: { id: license.id },
            data: { status: 'CANCELLED', cancelledAt: new Date() },
          });
          await (this.prisma as any).subscriptionEvent.create({
            data: { licenseId: license.id, type: 'CANCELLED', metadata: { reason: 'stripe_subscription_deleted' } },
          });
        }
        break;
      }
    }
  }

  private async onCheckoutCompleted(session: any) {
    const { organizationId, planKey, billingCycle: cycleName } = session.metadata || {};
    if (!organizationId || !planKey) return;
    // o Stripe repete os avisos: cada sessão gera uma só fatura
    if (await this.prisma.licenseInvoice.findFirst({ where: { stripeInvoiceId: session.id } })) return;

    const cycle = toCycle(cycleName);
    const before = await this.prisma.license.findUnique({ where: { organizationId }, include: { modules: true } });
    const start = new Date();
    await this.upsert(organizationId, {
      plan: planKey,
      status: 'ACTIVE',
      billingCycle: cycle,
      stripeCustomerId: session.customer,
      stripeSubscriptionId: session.subscription ?? null, // anual: pagamento único, sem subscrição
      nextBillingDate: addPeriod(start, cycle),
      // ativar os módulos do plano comprado
      modules: modulesAfterPlanChange(before?.modules ?? [], before?.plan ?? 'FREE', planKey, await this.priceList()),
    });

    const paid = session.payment_status === 'paid';
    await this.billStripePayment(organizationId, { stripeInvoiceId: session.id, periodStart: start }, session.amount_total, paid);
  }

  private async onStripeInvoicePaid(stripeInvoice: any) {
    const license = await this.prisma.license.findFirst({ where: { stripeCustomerId: stripeInvoice.customer } });
    if (!license) return;

    // renovação mensal: fatura do período novo
    if (stripeInvoice.billing_reason === 'subscription_cycle') {
      if (await this.prisma.licenseInvoice.findFirst({ where: { stripeInvoiceId: stripeInvoice.id } })) return;
      const period = stripeInvoice.lines?.data?.[0]?.period;
      const start = period?.start ? new Date(period.start * 1000) : new Date();
      await this.prisma.license.update({
        where: { id: license.id },
        data: { nextBillingDate: period?.end ? new Date(period.end * 1000) : addPeriod(start, 'MONTHLY') },
      });
      await this.billStripePayment(license.organizationId, { stripeInvoiceId: stripeInvoice.id, periodStart: start }, stripeInvoice.amount_paid, true);
      return;
    }

    // primeira cobrança confirmada depois do checkout (ex.: SEPA): marcar paga a fatura desse checkout
    if (stripeInvoice.billing_reason === 'subscription_create') {
      const open = await this.prisma.licenseInvoice.findFirst({
        where: { licenseId: license.id, stripeInvoiceId: { not: null }, status: { notIn: ['PAID', 'CANCELLED'] } },
        orderBy: { createdAt: 'desc' },
      });
      if (open) await this.markPaid(open.id, { stripePaymentIntentId: stripeInvoice.payment_intent });
    }
  }

  /** Cria a fatura de um pagamento Stripe e só a envia ao Moloni se o valor cobrado for o da fatura. */
  private async billStripePayment(
    organizationId: string, dto: { stripeInvoiceId: string; periodStart: Date }, chargedCents: number | undefined, paid: boolean,
  ) {
    let invoice: any;
    try {
      invoice = await this.createInvoice(organizationId, dto);
    } catch (e: any) {
      const license = await this.prisma.license.findUnique({ where: { organizationId } });
      if (license) await this.recordMoloniError(license.id, dto.stripeInvoiceId, `pagamento Stripe sem fatura: ${e.message}`);
      return;
    }
    if (paid) {
      await this.prisma.licenseInvoice.update({ where: { id: invoice.id }, data: { status: 'PAID', paidAt: new Date() } });
    }
    const charged = typeof chargedCents === 'number' ? chargedCents / 100 : undefined;
    if (charged === undefined || Math.abs(charged - Number(invoice.totalAmount)) > 0.05) {
      await this.recordMoloniError(invoice.licenseId, invoice.id,
        `o Stripe cobrou ${charged?.toFixed(2) ?? '?'} € e a fatura calculada é ${Number(invoice.totalAmount).toFixed(2)} €: não foi enviada ao Moloni, rever.`);
      return;
    }
    await this.emitMoloni(invoice.id, { paidNow: paid });
  }

  async getStripePortalUrl(organizationId: string) {
    if (!this.stripeSecretKey) throw new BadRequestException('Stripe not configured');

    let stripe: any;
    try {
      const Stripe = require('stripe');
      stripe = new Stripe(this.stripeSecretKey, { apiVersion: '2024-06-20' });
    } catch {
      throw new BadRequestException('Stripe SDK not available');
    }

    const license = await this.prisma.license.findUnique({ where: { organizationId } });
    if (!license?.stripeCustomerId) throw new NotFoundException('No Stripe customer found');

    const session = await stripe.billingPortal.sessions.create({
      customer:    license.stripeCustomerId,
      return_url:  `${this.appUrl}/settings/billing`,
    });

    return { url: session.url };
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

  private async recordMoloniError(licenseId: string, invoiceId: string, message: string) {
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
    return (this.prisma as any).featureFlag.upsert({
      where: { licenseId_key: { licenseId: license.id, key } },
      create: { licenseId: license.id, organizationId, key, enabled, expiresAt },
      update: { enabled, expiresAt },
    });
  }
}
