import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { boolStrict, date, oneOf, required, text, textList } from '../common/utils/input';

export const GOVERNANCE_DOMAINS = [
  'SECURITY', 'PRIVACY', 'AI_GOVERNANCE', 'ETHICS_SPEAKUP', 'WORKFORCE', 'THIRD_PARTY', 'AUDIT_ASSURANCE',
  'REGULATORY_CHANGE', 'AML_FINANCIAL', 'ESG', 'DATA_RECORDS', 'RESILIENCE', 'QUALITY', 'CORPORATE',
] as const;
export const UNIFIED_CONTROL_STATUSES = ['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IMPLEMENTED', 'VERIFIED', 'NOT_APPLICABLE', 'GAP'] as const;
/** A verified control is an implemented one whose implementation was also checked. */
const IMPLEMENTED_STATUSES: readonly string[] = ['IMPLEMENTED', 'VERIFIED'];
export const AUTOMATION_LEVELS = ['MANUAL', 'PARTIAL', 'AUTOMATED'] as const;
export const TESTING_FREQUENCIES = ['CONTINUOUS', 'MONTHLY', 'QUARTERLY', 'ANNUAL'] as const;
export const OBLIGATION_STATUSES = [
  'MONITORING', 'IN_PROGRESS', 'COMPLIANT', 'NON_COMPLIANT', 'NOT_APPLICABLE',
  'ACTIVE', 'PENDING', 'EXPIRED', 'ARCHIVED', // offered by the obligations page
] as const;
export const OBLIGATION_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
// The catalogue once had a second code for the AI Act; controls already imported still carry it.
const canonicalMapping = (mapping: string) => mapping.replace(/^EUAI_Act(?=:|$)/, 'AI_Act');
const withCanonicalMappings = <T extends { frameworkMappings: string[] }>(control: T): T =>
  ({ ...control, frameworkMappings: [...new Set(control.frameworkMappings.map(canonicalMapping))] });
// A control often maps several clauses of one framework; it still counts as one control there.
const frameworksOf = (mappings: string[]) => new Set(mappings.map((m) => canonicalMapping(m).split(':')[0]));
const MAX_BULK = 200;
const priorityRank = (priority: string) => (OBLIGATION_PRIORITIES as readonly string[]).indexOf(priority);
const MAX_SEED_DOMAINS = 20;

/** Optional enum: empty/null clears the column, anything else must be one of the allowed values. */
const enumOrNull = <T extends string>(v: unknown, allowed: readonly T[], label: string): T | null =>
  v === undefined || v === null || v === '' ? null : oneOf(v, allowed, label);

/** The domain of a control or an obligation: it has no default, so a missing one gets a clear message. */
const domainOf = (v: unknown): (typeof GOVERNANCE_DOMAINS)[number] =>
  oneOf(required(v, 'Domínio', 100), GOVERNANCE_DOMAINS, 'Domínio');

/** The domain filter of a list: absent or empty means all; anything that is not a domain is a 400, not a database error. */
const domainFilter = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : oneOf(v, GOVERNANCE_DOMAINS, 'Domínio'));

/** Query-string value as a plain string. */
const qs = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const qint = (v: unknown, def: number, max: number): number => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : def;
};

// ── Framework mapping catalogue ───────────────────────────────────────────────
// Each entry maps a unified control to specific clauses in regulatory frameworks.
// This is the intelligence layer of the cross-framework engine.

export const FRAMEWORK_CATALOGUE: Record<string, {
  domain: string;
  title: string;
  description: string;
  objective: string;
  mappings: string[];
}[]> = {
  // ── Security Governance domain
  SECURITY: [
    {
      domain: 'SECURITY',
      title: 'Privileged Access Management',
      description: 'Controls for managing privileged accounts and elevated access rights',
      objective: 'Prevent unauthorized access to critical systems through privileged accounts',
      mappings: ['ISO27001:A.8.2', 'NIS2:Art21.2.e', 'DORA:Art9.4', 'SOC2:CC6.1', 'CIS:CIS5'],
    },
    {
      domain: 'SECURITY',
      title: 'Vulnerability Management',
      description: 'Systematic identification, evaluation and remediation of security vulnerabilities',
      objective: 'Reduce attack surface by timely patching and vulnerability remediation',
      mappings: ['ISO27001:A.8.8', 'NIS2:Art21.2.e', 'DORA:Art10.1', 'SOC2:CC7.1', 'CIS:CIS7'],
    },
    {
      domain: 'SECURITY',
      title: 'Incident Detection & Response',
      description: 'Capabilities to detect, analyse, contain and recover from security incidents',
      objective: 'Minimize impact of security incidents through rapid detection and response',
      mappings: ['ISO27001:A.5.26', 'NIS2:Art23', 'DORA:Art17', 'SOC2:CC7.3', 'GDPR:Art33'],
    },
    {
      domain: 'SECURITY',
      title: 'Network Security Controls',
      description: 'Controls to protect network infrastructure and communications',
      objective: 'Protect network perimeter and internal segments from threats',
      mappings: ['ISO27001:A.8.20', 'NIS2:Art21.2.d', 'DORA:Art9.2', 'SOC2:CC6.6', 'CIS:CIS12'],
    },
    {
      domain: 'SECURITY',
      title: 'Encryption & Cryptography',
      description: 'Use of cryptographic controls to protect data in transit and at rest',
      objective: 'Protect data confidentiality and integrity through cryptographic mechanisms',
      mappings: ['ISO27001:A.8.24', 'NIS2:Art21.2.h', 'DORA:Art9.2', 'GDPR:Art32', 'SOC2:CC6.7'],
    },
    {
      domain: 'SECURITY',
      title: 'Business Continuity & Backup',
      description: 'Plans and procedures for business continuity, disaster recovery and data backup',
      objective: 'Ensure organizational resilience and data recovery capability',
      mappings: ['ISO27001:A.8.13', 'NIS2:Art21.2.c', 'DORA:Art11', 'ISO22301:6.1', 'SOC2:A1.2'],
    },
    {
      domain: 'SECURITY',
      title: 'Supply Chain Security',
      description: 'Security requirements and monitoring for suppliers and third parties',
      objective: 'Manage security risks introduced through the supply chain',
      mappings: ['ISO27001:A.5.21', 'NIS2:Art21.2.d', 'DORA:Art28', 'SOC2:CC9.2', 'CIS:CIS15'],
    },
    {
      domain: 'SECURITY',
      title: 'Security Awareness & Training',
      description: 'Programmes to build security culture and awareness across the organization',
      objective: 'Reduce human-factor risks through education and awareness',
      mappings: ['ISO27001:A.6.3', 'NIS2:Art21.2.g', 'DORA:Art13', 'SOC2:CC2.2', 'CIS:CIS14'],
    },
    {
      domain: 'SECURITY',
      title: 'Identity & Access Management',
      description: 'Policies and controls for managing user identities and access rights',
      objective: 'Ensure only authorized users access systems based on least privilege',
      mappings: ['ISO27001:A.8.2', 'NIS2:Art21.2.i', 'DORA:Art9.4', 'SOC2:CC6.2', 'GDPR:Art32'],
    },
    {
      domain: 'SECURITY',
      title: 'Asset Management',
      description: 'Inventory and classification of information assets',
      objective: 'Maintain visibility of all assets to enable appropriate protection',
      mappings: ['ISO27001:A.5.9', 'NIS2:Art21.2.a', 'CIS:CIS1', 'SOC2:CC6.1', 'DORA:Art8.1'],
    },
  ],

  // ── Privacy Governance domain
  PRIVACY: [
    {
      domain: 'PRIVACY',
      title: 'Lawful Basis for Processing',
      description: 'Identification and documentation of legal basis for each processing activity',
      objective: 'Ensure all personal data processing has a valid legal basis under GDPR',
      mappings: ['GDPR:Art6', 'GDPR:Art9', 'ISO27701:7.2.1', 'ePrivacy:Art5'],
    },
    {
      domain: 'PRIVACY',
      title: 'Data Subject Rights Management',
      description: 'Processes to receive, validate and respond to data subject requests',
      objective: 'Fulfil data subject rights (access, rectification, erasure, portability)',
      mappings: ['GDPR:Art15-22', 'ISO27701:7.3', 'UK_GDPR:Art15-22'],
    },
    {
      domain: 'PRIVACY',
      title: 'Privacy by Design & Default',
      description: 'Embedding privacy considerations into system and process design',
      objective: 'Minimize privacy risks at the design stage rather than after',
      mappings: ['GDPR:Art25', 'ISO27701:7.4', 'NIST_PF:CT.DP'],
    },
    {
      domain: 'PRIVACY',
      title: 'Data Breach Response',
      description: 'Procedures for detecting, assessing and notifying data breaches',
      objective: 'Meet 72-hour notification obligation and minimize breach impact',
      mappings: ['GDPR:Art33', 'GDPR:Art34', 'ISO27001:A.5.26', 'NIS2:Art23'],
    },
    {
      domain: 'PRIVACY',
      title: 'Records of Processing Activities (ROPA)',
      description: 'Maintaining comprehensive records of all personal data processing activities',
      objective: 'Demonstrate compliance accountability and enable oversight',
      mappings: ['GDPR:Art30', 'ISO27701:7.2.8', 'UK_GDPR:Art30'],
    },
    {
      domain: 'PRIVACY',
      title: 'Data Protection Impact Assessment',
      description: 'Risk assessment for high-risk processing activities',
      objective: 'Identify and mitigate privacy risks before high-risk processing begins',
      mappings: ['GDPR:Art35', 'ISO27701:7.4.5', 'AI_Act:Art9'],
    },
  ],

  // ── AI Governance domain
  AI_GOVERNANCE: [
    {
      domain: 'AI_GOVERNANCE',
      title: 'AI System Inventory & Classification',
      description: 'Cataloguing all AI systems and classifying by risk level per EU AI Act',
      objective: 'Maintain visibility of AI use and enable risk-proportionate governance',
      mappings: ['AI_Act:Art6-9', 'ISO42001:8.4', 'ISO42001:A.4.1', 'NIST_AI:GOVERN-1.1'],
    },
    {
      domain: 'AI_GOVERNANCE',
      title: 'Human Oversight of AI Systems',
      description: 'Mechanisms ensuring humans can monitor, intervene and override AI decisions',
      objective: 'Prevent AI systems from operating without appropriate human control',
      mappings: ['AI_Act:Art14', 'ISO42001:A.8.1', 'ISO42001:A.6.2.3', 'NIST_AI:MANAGE-4.1'],
    },
    {
      domain: 'AI_GOVERNANCE',
      title: 'AI Risk Assessment',
      description: 'Systematic identification and assessment of risks from AI systems',
      objective: 'Identify, evaluate and treat risks from AI deployment and use',
      mappings: ['AI_Act:Art9', 'ISO42001:6.1.2', 'ISO23894:6.1', 'NIST_AI:MAP-1.1'],
    },
    {
      domain: 'AI_GOVERNANCE',
      title: 'AI Transparency & Explainability',
      description: 'Measures to make AI system functioning understandable to users and subjects',
      objective: 'Enable informed oversight and challenge of AI-driven decisions',
      mappings: ['AI_Act:Art13', 'ISO42001:A.8.2', 'GDPR:Art22', 'NIST_AI:GOVERN-6.1'],
    },
    {
      domain: 'AI_GOVERNANCE',
      title: 'Bias & Fairness Monitoring',
      description: 'Ongoing monitoring of AI systems for discriminatory or biased outputs',
      objective: 'Prevent AI from producing discriminatory outcomes against protected groups',
      mappings: ['AI_Act:Art10.2.f', 'ISO42001:A.9.1', 'ISO23894:8.4', 'NIST_AI:MEASURE-2.5'],
    },
    {
      domain: 'AI_GOVERNANCE',
      title: 'AI Vendor Governance',
      description: 'Due diligence and oversight for third-party AI tools and providers',
      objective: 'Manage risks from AI systems procured from external vendors',
      mappings: ['AI_Act:Art25-28', 'ISO42001:A.7.1', 'ISO27001:A.5.21', 'NIST_AI:GOVERN-4.2'],
    },
  ],
};

@Injectable()
export class UnifiedControlsService {
  constructor(private prisma: PrismaService) {}

  // ── Dashboard / Cross-framework overview ──────────────────────

  async getDashboard(orgId: string) {
    const [controls, obligations] = await Promise.all([
      this.prisma.unifiedControl.groupBy({
        by: ['domain', 'status'],
        where: { organizationId: orgId },
        _count: { id: true },
      }),
      this.prisma.regulatoryObligation.groupBy({
        by: ['domain', 'status'],
        where: { organizationId: orgId },
        _count: { id: true },
      }),
    ]);

    const totalControls     = controls.reduce((s, c) => s + c._count.id, 0);
    const implementedControls = controls.filter(c => IMPLEMENTED_STATUSES.includes(c.status)).reduce((s, c) => s + c._count.id, 0);
    const overallCompliance = totalControls > 0 ? Math.round((implementedControls / totalControls) * 100) : 0;

    // By domain
    const domainMap: Record<string, any> = {};
    for (const row of controls) {
      if (!domainMap[row.domain]) domainMap[row.domain] = { domain: row.domain, total: 0, implemented: 0 };
      domainMap[row.domain].total += row._count.id;
      if (IMPLEMENTED_STATUSES.includes(row.status)) domainMap[row.domain].implemented += row._count.id;
    }
    const byDomain = Object.values(domainMap).map((d: any) => ({
      ...d,
      compliance: d.total > 0 ? Math.round((d.implemented / d.total) * 100) : 0,
    }));

    const overdueObligations = await this.prisma.regulatoryObligation.count({
      where: {
        organizationId: orgId,
        complianceDate: { lt: new Date() },
        status: { notIn: ['COMPLIANT', 'NOT_APPLICABLE'] },
      },
    });

    return { overallCompliance, totalControls, implementedControls, byDomain, overdueObligations };
  }

  // ── Cross-framework coverage analysis ────────────────────────

  async getCoverageMatrix(orgId: string) {
    const controls = await this.prisma.unifiedControl.findMany({
      where: { organizationId: orgId },
      select: { id: true, controlId: true, title: true, status: true, domain: true, frameworkMappings: true },
    });

    // Build framework → coverage map
    const frameworkCoverage: Record<string, { total: number; implemented: number }> = {};
    for (const ctrl of controls) {
      for (const framework of frameworksOf(ctrl.frameworkMappings)) {
        if (!frameworkCoverage[framework]) frameworkCoverage[framework] = { total: 0, implemented: 0 };
        frameworkCoverage[framework].total++;
        if (IMPLEMENTED_STATUSES.includes(ctrl.status)) frameworkCoverage[framework].implemented++;
      }
    }

    return Object.entries(frameworkCoverage).map(([framework, data]) => ({
      framework,
      ...data,
      coverage: data.total > 0 ? Math.round((data.implemented / data.total) * 100) : 0,
    })).sort((a, b) => b.total - a.total);
  }

  // ── Controls CRUD ────────────────────────────────────────────

  async list(orgId: string, query: any = {}) {
    const domain = domainFilter(query.domain);
    const status = qs(query.status);
    const search = qs(query.search);
    const page = qint(query.page, 1, 100000);
    const limit = qint(query.limit, 50, 500);
    const rows = await this.prisma.unifiedControl.findMany({
      where: {
        organizationId: orgId,
        ...(domain ? { domain } : {}),
        ...(status ? { status } : {}),
        ...(search ? { OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { controlId: { contains: search, mode: 'insensitive' } },
        ] } : {}),
      },
      include: {
        _count: { select: { evidenceLinks: true, riskLinks: true } },
      },
      orderBy: [{ domain: 'asc' }, { controlId: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    });
    return rows.map(withCanonicalMappings);
  }

  /** Only these fields can be written; organisation, id and timestamps cannot. */
  private controlFields(dto: any, isCreate: boolean) {
    const data: any = {};
    if (isCreate || dto?.domain !== undefined) data.domain = domainOf(dto?.domain);
    if (isCreate || dto?.controlId !== undefined) data.controlId = required(dto?.controlId, 'Código', 50);
    if (isCreate || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (dto?.description !== undefined) data.description = text(dto.description);
    if (dto?.objective !== undefined) data.objective = text(dto.objective);
    if (dto?.frameworkMappings !== undefined) {
      data.frameworkMappings = dto.frameworkMappings === null ? [] : textList(dto.frameworkMappings, 'Mapeamentos', 100, 100);
    }
    if (dto?.status !== undefined) data.status = oneOf(dto.status, UNIFIED_CONTROL_STATUSES, 'Estado');
    if (dto?.implementationNotes !== undefined) data.implementationNotes = text(dto.implementationNotes);
    if (dto?.automationLevel !== undefined) data.automationLevel = enumOrNull(dto.automationLevel, AUTOMATION_LEVELS, 'Nível de automatização');
    if (dto?.testingFrequency !== undefined) data.testingFrequency = enumOrNull(dto.testingFrequency, TESTING_FREQUENCIES, 'Frequência de teste');
    if (dto?.owner !== undefined) data.owner = text(dto.owner, 300);
    if (dto?.targetDate !== undefined) data.targetDate = date(dto.targetDate, 'Data-alvo');
    if (dto?.lastTestedAt !== undefined) data.lastTestedAt = date(dto.lastTestedAt, 'Último teste');
    if (dto?.nextReviewAt !== undefined) data.nextReviewAt = date(dto.nextReviewAt, 'Próxima revisão');
    if (dto?.applicable !== undefined) data.applicable = boolStrict(dto.applicable, 'Aplicável');
    if (dto?.naJustification !== undefined) data.naJustification = text(dto.naJustification);
    return data;
  }

  /** (organizationId, controlId) is unique: report a clash as a 400 instead of a 500. */
  private async writeControl<T>(op: () => Promise<T>): Promise<T> {
    try {
      return await op();
    } catch (e: any) {
      if (e?.code === 'P2002') throw new BadRequestException('Já existe um controlo com esse código');
      throw e;
    }
  }

  async create(orgId: string, dto: any) {
    const data = this.controlFields(dto, true);
    return this.writeControl(() => this.prisma.unifiedControl.create({
      data: { ...data, organizationId: orgId },
    }));
  }

  async update(orgId: string, id: string, dto: any) {
    await this.assertOwnership(orgId, id);
    const data = this.controlFields(dto, false);
    return this.writeControl(() => this.prisma.unifiedControl.update({ where: { id }, data }));
  }

  async bulkUpdateStatus(orgId: string, updates: Array<{ id: string; status: string; notes?: string }>) {
    if (!Array.isArray(updates) || updates.length === 0) throw new BadRequestException('Sem alterações para aplicar');
    if (updates.length > MAX_BULK) throw new BadRequestException(`No máximo ${MAX_BULK} alterações por pedido`);
    const prepared = updates.map(u => {
      const id = text(u?.id, 100);
      if (!id) throw new BadRequestException('Cada alteração precisa de id');
      const data: any = { status: oneOf(u?.status, UNIFIED_CONTROL_STATUSES, 'Estado') };
      if (u?.notes !== undefined) data.implementationNotes = text(u.notes);
      return { id, data };
    });
    const results = await Promise.all(
      prepared.map(({ id, data }) =>
        this.prisma.unifiedControl.updateMany({ where: { id, organizationId: orgId }, data }),
      ),
    );
    return { updated: results.reduce((sum, r) => sum + r.count, 0) };
  }

  // ── Auto-seed from catalogue ──────────────────────────────────

  async seedFromCatalogue(orgId: string, domains: string[]) {
    if (!Array.isArray(domains) || domains.length === 0) throw new BadRequestException('Indique pelo menos um domínio');
    if (domains.length > MAX_SEED_DOMAINS) throw new BadRequestException(`No máximo ${MAX_SEED_DOMAINS} domínios por pedido`);
    const created: any[] = [];
    for (const domain of new Set(domains)) {
      if (typeof domain !== 'string' || !Object.prototype.hasOwnProperty.call(FRAMEWORK_CATALOGUE, domain)) continue;
      const catalogue = FRAMEWORK_CATALOGUE[domain];
      for (const [i, entry] of catalogue.entries()) {
        const controlId = `${domain.substring(0, 3)}-${String(i + 1).padStart(3, '0')}`;
        try {
          const ctrl = await this.prisma.unifiedControl.upsert({
            where: { organizationId_controlId: { organizationId: orgId, controlId } },
            create: {
              organizationId:    orgId,
              domain:            entry.domain as any,
              controlId,
              title:             entry.title,
              description:       entry.description,
              objective:         entry.objective,
              frameworkMappings: entry.mappings,
              status:            'NOT_STARTED',
            },
            update: {},
          });
          created.push(ctrl);
        } catch { /* skip duplicate */ }
      }
    }
    return { seeded: created.length };
  }

  // ── Evidence linking ─────────────────────────────────────────

  async linkEvidence(orgId: string, controlId: string, evidenceId: string, notes?: string) {
    await this.assertOwnership(orgId, controlId);
    // The evidence must belong to the caller's organisation too (it has no organizationId of its own).
    const evidence = await this.prisma.evidence.findFirst({
      where: { id: evidenceId, uploadedBy: { organizationId: orgId } },
      select: { id: true },
    });
    if (!evidence) throw new NotFoundException('Evidence not found');
    const cleanNotes = text(notes);
    return this.prisma.unifiedControlEvidence.upsert({
      where: { controlId_evidenceId: { controlId, evidenceId } },
      create: { controlId, evidenceId, notes: cleanNotes },
      update: { notes: cleanNotes },
    });
  }

  async unlinkEvidence(orgId: string, controlId: string, evidenceId: string) {
    await this.assertOwnership(orgId, controlId);
    return this.prisma.unifiedControlEvidence.deleteMany({
      where: { controlId, evidenceId },
    });
  }

  // ── Regulatory obligations ────────────────────────────────────

  async listObligations(orgId: string, query: any = {}) {
    const domain = domainFilter(query.domain);
    const status = qs(query.status);
    const priority = qs(query.priority);
    const page = qint(query.page, 1, 100000);
    const limit = qint(query.limit, 30, 500);
    const rows = await this.prisma.regulatoryObligation.findMany({
      where: {
        organizationId: orgId,
        ...(domain ? { domain } : {}),
        ...(status ? { status } : {}),
        ...(priority ? { priority } : {}),
      },
      orderBy: [{ complianceDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
    // The priority is stored as text, so the database would order it by name (CRITICAL last).
    // The sort is stable: within one priority the order above is kept.
    return rows
      .sort((a, b) => priorityRank(b.priority) - priorityRank(a.priority))
      .slice((page - 1) * limit, page * limit);
  }

  /** Only these fields can be written; organisation and audit columns cannot. */
  private async obligationFields(orgId: string, dto: any, isCreate: boolean) {
    const data: any = {};
    if (isCreate || dto?.domain !== undefined) data.domain = domainOf(dto?.domain);
    if (isCreate || dto?.regulation !== undefined) data.regulation = required(dto?.regulation, 'Regulamento', 300);
    if (isCreate || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (dto?.jurisdiction !== undefined) data.jurisdiction = text(dto.jurisdiction, 50) ?? 'EU';
    if (dto?.obligationCode !== undefined) data.obligationCode = text(dto.obligationCode, 100);
    if (dto?.description !== undefined) data.description = text(dto.description);
    if (dto?.effectiveDate !== undefined) data.effectiveDate = date(dto.effectiveDate, 'Data de entrada em vigor');
    if (dto?.complianceDate !== undefined) data.complianceDate = date(dto.complianceDate, 'Data de conformidade');
    if (dto?.status !== undefined) data.status = oneOf(dto.status, OBLIGATION_STATUSES, 'Estado');
    if (dto?.priority !== undefined) data.priority = oneOf(dto.priority, OBLIGATION_PRIORITIES, 'Prioridade');
    if (dto?.sourceUrl !== undefined) data.sourceUrl = text(dto.sourceUrl, 1000);
    if (dto?.internalNotes !== undefined) data.internalNotes = text(dto.internalNotes);
    if (dto?.ownerId !== undefined) {
      const ownerId = text(dto.ownerId, 100);
      if (!ownerId) {
        data.ownerId = null;
      } else {
        const user = await this.prisma.user.findFirst({ where: { id: ownerId, organizationId: orgId }, select: { id: true } });
        if (!user) throw new BadRequestException('Responsável inválido (não pertence à organização)');
        data.ownerId = user.id;
      }
    }
    return data;
  }

  async createObligation(orgId: string, dto: any) {
    const data = await this.obligationFields(orgId, dto, true);
    return this.prisma.regulatoryObligation.create({
      data: { ...data, organizationId: orgId },
    });
  }

  async updateObligation(orgId: string, id: string, dto: any) {
    const rec = await this.prisma.regulatoryObligation.findFirst({ where: { id, organizationId: orgId } });
    if (!rec) throw new NotFoundException();
    const data = await this.obligationFields(orgId, dto, false);
    return this.prisma.regulatoryObligation.update({ where: { id }, data });
  }

  // ── Impact analysis: what frameworks does a control gap affect? ─

  async getGapImpact(orgId: string) {
    // Without any control there is nothing to analyse, which is not the same as having no gaps.
    const totalControls = await this.prisma.unifiedControl.count({ where: { organizationId: orgId } });
    const stored = await this.prisma.unifiedControl.findMany({
      where: {
        organizationId: orgId,
        status: { in: ['GAP', 'NOT_STARTED', 'PLANNED'] },
        applicable: true,
      },
      // `id`, `owner` and `targetDate` feed the "assign" action of the gaps list.
      select: { id: true, controlId: true, title: true, domain: true, frameworkMappings: true, status: true, owner: true, targetDate: true },
    });

    const gaps = stored.map(withCanonicalMappings);

    const frameworkImpact: Record<string, number> = {};
    for (const gap of gaps) {
      for (const fw of frameworksOf(gap.frameworkMappings)) {
        frameworkImpact[fw] = (frameworkImpact[fw] || 0) + 1;
      }
    }

    return {
      totalControls,
      totalGaps: gaps.length,
      // Only the first 20 are listed: the ones someone marked as a gap come first.
      gaps: [...gaps].sort((a, b) => Number(b.status === 'GAP') - Number(a.status === 'GAP')).slice(0, 20),
      frameworkImpact: Object.entries(frameworkImpact)
        .sort(([, a], [, b]) => b - a)
        .map(([framework, gapCount]) => ({ framework, gapCount })),
    };
  }

  // ── Helper ────────────────────────────────────────────────────

  private async assertOwnership(orgId: string, id: string) {
    const rec = await this.prisma.unifiedControl.findFirst({ where: { id, organizationId: orgId }, select: { id: true } });
    if (!rec) throw new NotFoundException();
  }
}
