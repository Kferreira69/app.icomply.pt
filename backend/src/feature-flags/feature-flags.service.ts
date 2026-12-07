import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { boolStrict, oneOf, text } from '../common/utils/input';

export const FEATURE_FLAG_PLANS = ['FREE', 'STARTER', 'PROFESSIONAL', 'ENTERPRISE'] as const;
const MAX_BULK = 200;

/**
 * Opens a feature to an organisation by exception, once: a removed (disabled) exception stays removed. Without a
 * licence record the exception sits on the organisation itself, and the licence takes it over when it is created
 * (creating one here would count it as revenue).
 */
export async function keepFeature(db: any, org: { id: string; license?: { id: string } | null }, key: string, reason: string) {
  const data = { licenseId: org.license?.id ?? null, organizationId: org.id, key, enabled: true, metadata: { reason } };
  if (org.license) {
    await db.featureFlag.upsert({ where: { licenseId_key: { licenseId: org.license.id, key } }, create: data, update: {} });
  } else if (!(await db.featureFlag.findFirst({ where: { organizationId: org.id, licenseId: null, key } }))) {
    await db.featureFlag.create({ data });
  }
}

export const DEFAULT_FLAGS = [
  // FREE
  { key: 'dashboard',          label: 'Dashboard Principal',        category: 'CORE',         requiredPlan: 'FREE',         sortOrder: 1  },
  { key: 'tasks',              label: 'Tarefas & Projetos',          category: 'CORE',         requiredPlan: 'FREE',         sortOrder: 2  },
  { key: 'risks_basic',        label: 'Gestão de Riscos (básico)',   category: 'CORE',         requiredPlan: 'FREE',         sortOrder: 3  },
  { key: 'diagnostic',        label: 'Diagnóstico de Conformidade', category: 'CORE',         requiredPlan: 'FREE',         sortOrder: 4  },
  { key: 'policies',           label: 'Políticas & Documentos',      category: 'COMPLIANCE',   requiredPlan: 'PROFESSIONAL', sortOrder: 5  },
  { key: 'gdpr_basic',         label: 'GDPR (básico)',               category: 'COMPLIANCE',   requiredPlan: 'PROFESSIONAL', sortOrder: 6  },
  { key: 'whistleblow',        label: 'Canal de Denúncias',          category: 'COMPLIANCE',   requiredPlan: 'ENTERPRISE',   sortOrder: 7  },
  // STARTER
  { key: 'evidence',           label: 'Evidências',                  category: 'COMPLIANCE',   requiredPlan: 'STARTER',      sortOrder: 10 },
  { key: 'audits',             label: 'Auditorias',                  category: 'COMPLIANCE',   requiredPlan: 'STARTER',      sortOrder: 11 },
  { key: 'capa',               label: 'CAPA / Ações Corretivas',     category: 'COMPLIANCE',   requiredPlan: 'STARTER',      sortOrder: 12 },
  { key: 'reports',            label: 'Relatórios',                  category: 'COMPLIANCE',   requiredPlan: 'STARTER',      sortOrder: 13 },
  { key: 'nis2',               label: 'NIS2',                        category: 'FRAMEWORKS',   requiredPlan: 'STARTER',      sortOrder: 14 },
  { key: 'dora',               label: 'DORA',                        category: 'FRAMEWORKS',   requiredPlan: 'STARTER',      sortOrder: 15 },
  { key: 'soc2',               label: 'SOC 2',                       category: 'FRAMEWORKS',   requiredPlan: 'STARTER',      sortOrder: 16 },
  { key: 'cis',                label: 'CIS Controls',                category: 'FRAMEWORKS',   requiredPlan: 'STARTER',      sortOrder: 17 },
  { key: 'itsm',               label: 'ITSM / Service Desk',         category: 'OPERATIONS',   requiredPlan: 'STARTER',      sortOrder: 18 },
  { key: 'projects',           label: 'Projetos de Conformidade',    category: 'OPERATIONS',   requiredPlan: 'STARTER',      sortOrder: 19 },
  // PROFESSIONAL
  { key: 'vendors',            label: 'Gestão de Fornecedores',      category: 'OPERATIONS',   requiredPlan: 'PROFESSIONAL', sortOrder: 20 },
  { key: 'esg',                label: 'ESG & Sustentabilidade',       category: 'COMPLIANCE',   requiredPlan: 'PROFESSIONAL', sortOrder: 21 },
  { key: 'business_continuity',label: 'Continuidade de Negócio',     category: 'COMPLIANCE',   requiredPlan: 'PROFESSIONAL', sortOrder: 22 },
  { key: 'tisax',              label: 'TISAX',                        category: 'FRAMEWORKS',   requiredPlan: 'PROFESSIONAL', sortOrder: 23 },
  { key: 'iso27701',           label: 'ISO 27701 / PIMS',            category: 'FRAMEWORKS',   requiredPlan: 'PROFESSIONAL', sortOrder: 24 },
  { key: 'aml',                label: 'AML / BCFT',                   category: 'COMPLIANCE',   requiredPlan: 'PROFESSIONAL', sortOrder: 25 },
  { key: 'anti_bribery',       label: 'Anti-Suborno',                 category: 'COMPLIANCE',   requiredPlan: 'PROFESSIONAL', sortOrder: 26 },
  { key: 'hr_compliance',      label: 'HR & Conformidade Laboral',   category: 'OPERATIONS',   requiredPlan: 'PROFESSIONAL', sortOrder: 27 },
  { key: 'unified_controls',   label: 'Biblioteca de Controlos',     category: 'INTELLIGENCE', requiredPlan: 'PROFESSIONAL', sortOrder: 28 },
  { key: 'raci',               label: 'RACI Matrix',                  category: 'OPERATIONS',   requiredPlan: 'PROFESSIONAL', sortOrder: 29 },
  { key: 'portfolio',          label: 'Portfolio de Conformidade',   category: 'INTELLIGENCE', requiredPlan: 'PROFESSIONAL', sortOrder: 30 },
  { key: 'board_reports',      label: 'Relatórios de Conselho',      category: 'GOVERNANCE',   requiredPlan: 'PROFESSIONAL', sortOrder: 31 },
  { key: 'auditor_sessions',   label: 'Portal de Auditores',         category: 'GOVERNANCE',   requiredPlan: 'PROFESSIONAL', sortOrder: 32 },
  { key: 'regulatory_change',  label: 'Gestão de Mudança Regulatória',category: 'INTELLIGENCE',requiredPlan: 'PROFESSIONAL', sortOrder: 33 },
  { key: 'workforce',          label: 'Formação & Workforce',        category: 'OPERATIONS',   requiredPlan: 'PROFESSIONAL', sortOrder: 34 },
  { key: 'environment',        label: 'Ambiente (ISO 14001)',        category: 'COMPLIANCE',   requiredPlan: 'PROFESSIONAL', sortOrder: 35 },
  // ENTERPRISE
  { key: 'ai_governance',      label: 'AI Governance',               category: 'ENTERPRISE',   requiredPlan: 'ENTERPRISE',   sortOrder: 40 },
  { key: 'client_hub',         label: 'Client Hub (multi-cliente)',  category: 'ENTERPRISE',   requiredPlan: 'ENTERPRISE',   sortOrder: 41 },
  { key: 'iguard',             label: 'iGuard (endpoint agent)',     category: 'ENTERPRISE',   requiredPlan: 'ENTERPRISE',   sortOrder: 42 },
  { key: 'automation',         label: 'Motor de Automatizações',     category: 'ENTERPRISE',   requiredPlan: 'ENTERPRISE',   sortOrder: 43 },
  { key: 'integrations',       label: 'Integration Hub',             category: 'ENTERPRISE',   requiredPlan: 'ENTERPRISE',   sortOrder: 44 },
  { key: 'ai_tools',           label: 'Ferramentas IA',              category: 'ENTERPRISE',   requiredPlan: 'ENTERPRISE',   sortOrder: 45 },
  { key: 'ai_assistant',       label: 'Assistente IA',               category: 'ENTERPRISE',   requiredPlan: 'ENTERPRISE',   sortOrder: 46 },
  { key: 'compliance_monitor', label: 'Monitor de Conformidade',     category: 'ENTERPRISE',   requiredPlan: 'ENTERPRISE',   sortOrder: 47 },
  { key: 'management_body',    label: 'Órgão de Gestão / Atas',      category: 'GOVERNANCE',   requiredPlan: 'ENTERPRISE',   sortOrder: 48 },
  { key: 'audit_templates',    label: 'Templates de Auditoria',      category: 'GOVERNANCE',   requiredPlan: 'ENTERPRISE',   sortOrder: 49 },
  { key: 'program_templates',  label: 'Templates de Programa',       category: 'GOVERNANCE',   requiredPlan: 'ENTERPRISE',   sortOrder: 50 },
  { key: 'trust_center',       label: 'Trust Center Público',        category: 'GOVERNANCE',   requiredPlan: 'ENTERPRISE',   sortOrder: 51 },
];

/**
 * Features that were free and are now sold by plan, module or add-on. A flag follows the code until someone edits it in
 * the backoffice: only a flag that still has the old plan and was never edited is moved, and the organisations that
 * already work in the feature keep it through an exception the backoffice can see and remove.
 */
export const PLAN_CHANGES: { key: string; from: string; to: string; hasData: (prisma: any) => Promise<string[]> }[] = [
  { key: 'policies',   from: 'FREE', to: 'PROFESSIONAL', hasData: p => orgsOf(p.policy) },
  { key: 'gdpr_basic', from: 'FREE', to: 'PROFESSIONAL', hasData: async p => [...new Set((await Promise.all([
      orgsOf(p.dataProcessingActivity), orgsOf(p.dpia), orgsOf(p.breachNotification), orgsOf(p.dataSubjectRequest),
    ])).flat())] },
  { key: 'whistleblow', from: 'FREE', to: 'ENTERPRISE',   hasData: p => orgsOf(p.whistleblowReport) },
];
// The Trust Center is not here on purpose: it is sold on its own, and having used it keeps nothing.

/** Written on each exception the rule creates by itself, to tell them from the ones given by hand. */
export const KEPT_REASON = { inUse: 'already in use before the plan was required', custom: 'CUSTOM licence before the plan rule' };

const RANK: Record<string, number> = { FREE: 0, STARTER: 1, PROFESSIONAL: 2, ENTERPRISE: 3 };

async function orgsOf(model: any): Promise<string[]> {
  const rows: { organizationId: string }[] = await model.findMany({ select: { organizationId: true }, distinct: ['organizationId'] });
  return rows.map(r => r.organizationId);
}

@Injectable()
export class FeatureFlagsService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService) {}

  private readonly log = new Logger(FeatureFlagsService.name);

  async onModuleInit() {
    const db = this.prisma as any;
    for (const flag of DEFAULT_FLAGS) {
      const known = await db.planFeatureFlag.findUnique({ where: { key: flag.key } });
      if (known) continue;
      // A feature that had no flag was open to everyone: who already uses it keeps it, as when a plan moves up.
      const change = PLAN_CHANGES.find(c => c.key === flag.key);
      if (change) await this.keep(change.key, flag.requiredPlan, change.hasData);
      await db.planFeatureFlag.create({ data: flag });
    }
    for (const change of PLAN_CHANGES) await this.move(change);
  }

  /** Moves a flag that still has its old default and was never edited; whoever edited it keeps what they chose. */
  private async move(change: (typeof PLAN_CHANGES)[number]) {
    const db = this.prisma as any;
    const flag = await db.planFeatureFlag.findUnique({ where: { key: change.key } });
    if (!flag || flag.requiredPlan !== change.from) return;
    if (flag.updatedAt.getTime() - flag.createdAt.getTime() > 5000) return; // edited in the backoffice
    // The exceptions come first: if the start stops in between, the next one repeats them and finishes.
    await this.keep(change.key, change.to, change.hasData);
    await db.planFeatureFlag.update({ where: { key: change.key }, data: { requiredPlan: change.to } });
    this.log.warn(`Plano da funcionalidade ${change.key}: ${change.from} -> ${change.to}`);
  }

  /** Gives an exception to the organisations that already use the feature and are below the plan that now sells it. */
  private async keep(key: string, plan: string, users: (prisma: any) => Promise<string[]>) {
    const db = this.prisma as any;
    const ids = await users(db);
    if (!ids.length) return;
    const orgs: any[] = await db.organization.findMany({
      where: { id: { in: ids } },
      select: { id: true, plan: true, license: { select: { id: true, modules: { where: { enabled: true }, select: { module: true } } } } },
    });
    let given = 0;
    for (const org of orgs) {
      if ((RANK[org.plan] ?? -1) >= RANK[plan]) continue;
      await keepFeature(db, org, key, KEPT_REASON.inUse);
      given++;
    }
    this.log.warn(`${key}: ${given} organização(ões) com exceção por já usarem a funcionalidade`);
  }

  listAll() {
    return (this.prisma as any).planFeatureFlag.findMany({ orderBy: { sortOrder: 'asc' } });
  }

  async updateFlag(key: string, data: { requiredPlan?: string; isActive?: boolean; label?: string; description?: string }) {
    // Only these columns are editable; `key`, `category`, `sortOrder` and ids are ignored.
    const changes: any = {};
    if (data?.requiredPlan !== undefined) changes.requiredPlan = oneOf(data.requiredPlan, FEATURE_FLAG_PLANS, 'Plano');
    if (data?.isActive !== undefined) changes.isActive = boolStrict(data.isActive, 'isActive');
    if (data?.label !== undefined) {
      const label = text(data.label, 200);
      if (!label) throw new BadRequestException('Etiqueta é obrigatória');
      changes.label = label;
    }
    if (data?.description !== undefined) changes.description = text(data.description, 1000);
    // An unknown key is a 404 (the update of a row that does not exist would be an unexplained 500).
    const found = await (this.prisma as any).planFeatureFlag.findUnique({ where: { key: text(key, 100) ?? '' }, select: { key: true } });
    if (!found) throw new NotFoundException('Funcionalidade não encontrada');
    return (this.prisma as any).planFeatureFlag.update({ where: { key: found.key }, data: changes });
  }

  async bulkUpdate(updates: { key: string; requiredPlan: string }[]) {
    if (!Array.isArray(updates) || updates.length === 0) throw new BadRequestException('Sem alterações para aplicar');
    if (updates.length > MAX_BULK) throw new BadRequestException(`No máximo ${MAX_BULK} alterações por pedido`);
    const prepared = updates.map(u => {
      const key = text(u?.key, 100);
      if (!key) throw new BadRequestException('Cada alteração precisa de key');
      return { key, requiredPlan: oneOf(u?.requiredPlan, FEATURE_FLAG_PLANS, 'Plano') };
    });
    // All or nothing: a key that does not exist stops the whole request before anything is changed.
    const keys = [...new Set(prepared.map(u => u.key))];
    const known = await (this.prisma as any).planFeatureFlag.findMany({ where: { key: { in: keys } }, select: { key: true } });
    const unknown = keys.filter(k => !known.some((f: any) => f.key === k));
    if (unknown.length) throw new NotFoundException(`Funcionalidade(s) não encontrada(s): ${unknown.slice(0, 10).join(', ')}`);
    const results = await (this.prisma as any).$transaction(
      prepared.map(u => (this.prisma as any).planFeatureFlag.update({ where: { key: u.key }, data: { requiredPlan: u.requiredPlan } })),
    );
    return { updated: results.length };
  }

  /** key -> plan the feature requires, or DISABLED: leaving a switched-off key out would read as "no plan needed". */
  async getPublic() {
    const flags = await (this.prisma as any).planFeatureFlag.findMany({
      select:  { key: true, requiredPlan: true, isActive: true },
    });
    return Object.fromEntries(flags.map((f: any) => [f.key, f.isActive ? f.requiredPlan : 'DISABLED']));
  }
}
