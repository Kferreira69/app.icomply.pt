// ── AI Labelling ──────────────────────────────────────────────
// Register of content made or changed with AI: what art. 50 of the AI Act asks of each one, what was done,
// who approved it (the approved version is kept as it was), publication, sample checks and non-conformities.
// Writing needs the add-on; what was recorded stays readable, and exportable, when the add-on ends.
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { LicensingService } from '../licensing/licensing.service';
import { date, oneOf, required, text, webUrl } from '../common/utils/input';
import { atNoon, dayOf, today } from '../vulnerabilities/vulnerability-rules';
import {
  AI_LABELLING_ADDON_KEY, APPLIES_FROM, CHECK_RESULTS, CHECK_SOURCES, PROBLEM_PT, assess, Assessment,
  assessmentOf, contentRef, emptyAssessment, emptyTreatment, labels, liveOf, nameOf, nextCheck, Outcome,
  parseAssessment, parseFormats, parsePolicy, parseTreatment, placementsFor, Policy, policyOf, problems,
  Treatment, treatmentOf,
} from './ai-labelling.rules';
import { buildLabellingWorkbook } from './ai-labelling.export';

export interface Actor { id: string; organizationId: string; firstName?: string; lastName?: string; email?: string }

const PERSON = { select: { id: true, firstName: true, lastName: true, email: true } };
const asBody = (dto: unknown): Record<string, any> => {
  if (dto === null || typeof dto !== 'object' || Array.isArray(dto)) throw new BadRequestException('Corpo do pedido inválido');
  return dto as Record<string, any>;
};
const INCLUDE = {
  owner: PERSON,
  aiSystem: { select: { id: true, name: true, vendor: true, version: true } },
};

/** Optional short texts of a content item and their limits. */
const SHORT = { channel: 300, businessUnit: 300, audience: 300, contentVersion: 100, supplier: 300, systemVersion: 100 } as const;
/** What cannot change once approved: a new version is opened instead. */
const FROZEN = ['title', 'formats', 'aiSystemId', 'assessment', 'treatment', ...Object.keys(SHORT)];

/** What a version keeps: everything the record shows, copied at the time of approval. */
export interface Snapshot {
  ref: string;
  title: string;
  version: number;
  organization: string;
  formats: string[];
  channel: string | null;
  businessUnit: string | null;
  audience: string | null;
  contentVersion: string | null;
  supplier: string | null;
  system: { name: string; vendor: string | null; version: string | null } | null;
  owner: string | null;
  createdBy: string | null;
  assessment: Assessment;
  treatment: Treatment;
  outcome: Outcome;
  labelled: boolean;
}

const subjectOf = (row: any) => ({
  formats: row.formats as string[],
  assessment: assessmentOf(row),
  plannedAt: row.plannedAt,
  publishedAt: row.publishedAt,
});

/** A check that was not satisfactory stays open until someone closes it with what was corrected. */
export const isOpen = (c: { result: string; closedAt: Date | null }) => c.result === 'NONCONFORMITY' && !c.closedAt;

// a date is only kept while something is out there, whatever the state of a newer draft
export const checkDue = (row: { nextCheckAt: Date | null }, now = new Date()) =>
  !!row.nextCheckAt && dayOf(row.nextCheckAt) <= today(now);

const CHANGED = 'O registo foi alterado entretanto. Reveja-o e tente de novo.';
/** What the screen says it was looking at; a different stored count means the content changed since. */
const assertSeen = (row: { revision: number }, seen: unknown) => {
  if (typeof seen === 'number' && seen !== row.revision) throw new ConflictException(CHANGED);
};

@Injectable()
export class AiLabellingService {
  constructor(
    private prisma: PrismaService,
    private licensing: LicensingService,
  ) {}

  private get db() { return this.prisma as any; }

  hasAddon(organizationId: string) {
    return this.licensing.hasActiveAddon(organizationId, AI_LABELLING_ADDON_KEY);
  }

  private async assertAddon(organizationId: string) {
    if (!(await this.hasAddon(organizationId))) throw new ForbiddenException('Disponível com o add-on AI Labelling.');
  }

  async features(organizationId: string) {
    return { addon: await this.hasAddon(organizationId), appliesFrom: APPLIES_FROM };
  }

  /** What the answers given so far lead to, without recording anything: the form shows it while being filled. */
  preview(raw: unknown) {
    const dto = asBody(raw);
    const formats = parseFormats(dto.formats);
    const assessment = parseAssessment(dto.assessment ?? {}, emptyAssessment());
    return assess({
      formats,
      assessment,
      plannedAt: dayOrNull(dto.plannedAt, 'Data prevista'),
      publishedAt: dayOrNull(dto.publishedAt, 'Data de publicação'),
    });
  }

  // ── Reading ─────────────────────────────────────────────────

  private view(row: any) {
    const outcome = assess(subjectOf(row));
    const treatment = treatmentOf(row);
    return {
      id: row.id,
      ref: contentRef(row.number),
      title: row.title,
      formats: row.formats,
      channel: row.channel,
      businessUnit: row.businessUnit,
      status: row.status,
      version: row.version,
      revision: row.revision,
      duties: outcome.duties,
      blocked: outcome.blocked,
      labelled: !outcome.blocked && labels(outcome, treatment),
      owner: row.owner ? { id: row.owner.id, name: nameOf(row.owner) } : null,
      aiSystem: row.aiSystem ? { id: row.aiSystem.id, name: row.aiSystem.name } : null,
      plannedAt: row.plannedAt,
      publishedAt: row.publishedAt,
      publishedUrl: row.publishedUrl,
      nextCheckAt: row.nextCheckAt,
      live: this.liveView(row),
      checkDue: checkDue(row),
      openIssues: (row.checks ?? []).filter(isOpen).length,
      approvedAt: row.approvedAt,
      approvedByName: row.approvedByName,
      updatedAt: row.updatedAt,
    };
  }

  private liveView(row: any) {
    const live = liveOf<any>(row.versions);
    return live ? { version: live.version, publishedAt: live.publishedAt, publishedUrl: live.publishedUrl } : null;
  }

  private rows(organizationId: string) {
    return this.db.aiContentItem.findMany({
      where: { organizationId },
      include: {
        ...INCLUDE,
        checks: { select: { result: true, closedAt: true } },
        versions: { select: { version: true, publishedAt: true, publishedUrl: true, withdrawnAt: true } },
      },
      orderBy: { number: 'desc' },
    }) as Promise<any[]>;
  }

  async list(organizationId: string) {
    const items = (await this.rows(organizationId)).map((r) => this.view(r));
    return {
      data: items,
      summary: {
        total: items.length,
        drafts: items.filter((i) => i.status === 'DRAFT').length,
        toPublish: items.filter((i) => i.status === 'APPROVED').length,
        // a published version stays out while a newer one is being prepared
        published: items.filter((i) => !!i.live).length,
        openIssues: items.reduce((n, i) => n + i.openIssues, 0),
        checksDue: items.filter((i) => i.checkDue).length,
      },
    };
  }

  /** What the forms offer. */
  async options(organizationId: string) {
    const [owners, systems] = await Promise.all([
      this.db.user.findMany({
        where: { organizationId, status: 'ACTIVE', role: { not: 'SUPPORT' } },
        ...PERSON,
        orderBy: { firstName: 'asc' },
      }),
      this.db.aiSystem.findMany({
        where: { organizationId },
        select: { id: true, name: true, version: true, retiredAt: true },
        orderBy: { name: 'asc' },
        take: 500,
      }),
    ]);
    return { owners: owners.map((u: any) => ({ id: u.id, name: nameOf(u) })), systems };
  }

  /**
   * The other duties of art. 50 sit on the systems, not on a piece of content: telling people they are talking to
   * an AI (n.º 1) and that emotion recognition or biometric categorisation is in use (n.º 3). Read from the inventory.
   */
  async systemNotices(organizationId: string) {
    const systems: any[] = await this.db.aiSystem.findMany({
      where: { organizationId, retiredAt: null },
      select: { id: true, name: true, classification: true },
      orderBy: { name: 'asc' },
      take: 500,
    });
    return systems.map((s) => {
      const criteria: string[] = s.classification?.criteria ?? [];
      return {
        id: s.id,
        name: s.name,
        classified: !!s.classification,
        chatbot: criteria.includes('T_INTERACTS_PEOPLE'),
        emotionOrBiometric: criteria.includes('T_EMOTION_OR_CATEGORIES'),
        generates: criteria.some((c) => ['T_SYNTHETIC_CONTENT', 'T_DEEPFAKE', 'T_PUBLIC_INTEREST_TEXT'].includes(c)),
      };
    }).filter((s) => s.chatbot || s.emotionOrBiometric || s.generates || !s.classified);
  }

  private async load(id: string, organizationId: string) {
    const row = await this.db.aiContentItem.findFirst({
      where: { id, organizationId },
      include: { ...INCLUDE, versions: { orderBy: { version: 'desc' } }, checks: { orderBy: { checkedAt: 'desc' } } },
    });
    if (!row) throw new NotFoundException('Conteúdo não encontrado');
    return row;
  }

  async findOne(id: string, organizationId: string) {
    const row = await this.load(id, organizationId);
    const subject = subjectOf(row);
    const treatment = treatmentOf(row);
    return {
      ...this.view(row),
      audience: row.audience,
      contentVersion: row.contentVersion,
      supplier: row.supplier,
      systemVersion: row.systemVersion,
      aiSystemId: row.aiSystemId,
      ownerId: row.ownerId,
      createdById: row.createdById,
      assessment: subject.assessment,
      treatment,
      outcome: assess(subject),
      problems: row.status === 'DRAFT' ? problems(subject, treatment) : [],
      versions: row.versions.map((v: any) => ({
        version: v.version, approvedAt: v.approvedAt, approvedByName: v.approvedByName,
        publishedAt: v.publishedAt, publishedUrl: v.publishedUrl, withdrawnAt: v.withdrawnAt,
      })),
      checks: row.checks,
      removable: row.versions.length === 0,
    };
  }

  // ── Writing ─────────────────────────────────────────────────

  private async ownerInOrg(id: unknown, organizationId: string) {
    const ownerId = text(id, 100);
    if (!ownerId) return null;
    const owner = await this.db.user.findFirst({ where: { id: ownerId, organizationId }, select: { id: true } });
    if (!owner) throw new BadRequestException('Responsável desconhecido.');
    return ownerId;
  }

  private async systemInOrg(id: unknown, organizationId: string) {
    const systemId = text(id, 100);
    if (!systemId) return null;
    const system = await this.db.aiSystem.findFirst({ where: { id: systemId, organizationId }, select: { id: true } });
    if (!system) throw new BadRequestException('Sistema de IA desconhecido.');
    return systemId;
  }

  async create(raw: unknown, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const dto = asBody(raw);
    const policy = await this.policy(actor.organizationId);
    const data: any = {
      organizationId: actor.organizationId,
      title: required(dto.title, 'Título', 300),
      formats: parseFormats(dto.formats),
      aiSystemId: await this.systemInOrg(dto.aiSystemId, actor.organizationId),
      ownerId: (await this.ownerInOrg(dto.ownerId, actor.organizationId)) ?? actor.id,
      assessment: emptyAssessment() as any,
      treatment: emptyTreatment() as any,
      createdById: actor.id,
    };
    for (const [k, max] of Object.entries(SHORT)) if (dto[k] !== undefined) data[k] = text(dto[k], max);
    if (dto.plannedAt !== undefined) data.plannedAt = dayOrNull(dto.plannedAt, 'Data prevista');
    if (policy.responsibleName) data.assessment.editorialResponsible = policy.responsibleName;
    if (policy.responsibleContact) data.assessment.editorialContact = policy.responsibleContact;

    // two people creating at the same moment: the number is unique, so the second one tries again
    for (let attempt = 0; ; attempt++) {
      const last = await this.db.aiContentItem.aggregate({ where: { organizationId: actor.organizationId }, _max: { number: true } });
      try {
        const created = await this.db.aiContentItem.create({ data: { ...data, number: (last._max.number ?? 0) + 1 } });
        return this.findOne(created.id, actor.organizationId);
      } catch (e: any) {
        if (e?.code !== 'P2002' || attempt >= 4) throw e;
      }
    }
  }

  async update(id: string, raw: unknown, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const dto = asBody(raw);
    const row = await this.load(id, actor.organizationId);
    const has = (k: string) => dto[k] !== undefined;
    if (row.status !== 'DRAFT' && FROZEN.some(has)) {
      throw new BadRequestException('O conteúdo já foi aprovado. Para o alterar, abra uma nova versão.');
    }
    const data: any = {};
    if (has('title')) data.title = required(dto.title, 'Título', 300);
    if (has('formats')) data.formats = parseFormats(dto.formats);
    for (const [k, max] of Object.entries(SHORT)) if (has(k)) data[k] = text(dto[k], max);
    if (has('aiSystemId')) data.aiSystemId = await this.systemInOrg(dto.aiSystemId, actor.organizationId);
    if (has('ownerId')) data.ownerId = await this.ownerInOrg(dto.ownerId, actor.organizationId);
    if (has('plannedAt')) data.plannedAt = dayOrNull(dto.plannedAt, 'Data prevista');
    if (has('assessment')) data.assessment = parseAssessment(dto.assessment, assessmentOf(row));
    if (has('treatment')) data.treatment = parseTreatment(dto.treatment, treatmentOf(row));
    if (has('formats') || has('treatment')) {
      const treatment = data.treatment ?? treatmentOf(row);
      const possible = placementsFor(data.formats ?? row.formats);
      // an approved record only changes its dates, so its treatment is left as it was
      if (row.status === 'DRAFT') data.treatment = { ...treatment, placements: treatment.placements.filter((p: string) => possible.includes(p)) };
    }
    if (has('nextCheckAt')) {
      if (!liveOf<any>(row.versions)) throw new BadRequestException('Só se agenda a verificação de um conteúdo publicado.');
      data.nextCheckAt = dayOrNull(dto.nextCheckAt, 'Próxima verificação');
      data.reminderStage = null;
    }
    assertSeen(row, dto.revision);
    // a new check date is not a change to the content
    if ([...FROZEN, 'ownerId', 'plannedAt'].some(has)) data.revision = row.revision + 1;
    if (FROZEN.some(has)) data.editedById = actor.id;
    const done = await this.db.aiContentItem.updateMany({
      where: { id, status: row.status, version: row.version, revision: row.revision },
      data,
    });
    if (done.count !== 1) throw new ConflictException(CHANGED);
    return this.findOne(id, actor.organizationId);
  }

  private async snapshot(row: any): Promise<Snapshot> {
    const [org, author] = await Promise.all([
      this.db.organization.findUnique({ where: { id: row.organizationId }, select: { name: true } }),
      row.createdById
        ? this.db.user.findFirst({ where: { id: row.createdById, organizationId: row.organizationId }, ...PERSON })
        : null,
    ]);
    const subject = subjectOf(row);
    const treatment = treatmentOf(row);
    const outcome = assess(subject);
    return {
      ref: contentRef(row.number),
      title: row.title,
      version: row.version,
      organization: org?.name ?? '',
      formats: row.formats,
      channel: row.channel,
      businessUnit: row.businessUnit,
      audience: row.audience,
      contentVersion: row.contentVersion,
      supplier: row.supplier,
      system: row.aiSystem
        ? { name: row.aiSystem.name, vendor: row.aiSystem.vendor, version: row.systemVersion ?? row.aiSystem.version }
        : null,
      owner: nameOf(row.owner),
      createdBy: nameOf(author),
      assessment: subject.assessment,
      treatment,
      outcome,
      labelled: labels(outcome, treatment),
    };
  }

  async approve(id: string, raw: unknown, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const row = await this.load(id, actor.organizationId);
    if (row.status !== 'DRAFT') throw new BadRequestException('Esta versão já está aprovada.');
    assertSeen(row, asBody(raw ?? {}).revision);
    const found = problems(subjectOf(row), treatmentOf(row));
    if (found.length) throw new BadRequestException(`Falta: ${found.map((p) => PROBLEM_PT[p]).join('; ')}`);
    const policy = await this.policy(actor.organizationId);
    // the second person is neither who last changed this version nor, on the first one, who created the record
    const authors = [row.editedById ?? row.createdById, row.version === 1 ? row.createdById : null];
    if (policy.secondPerson && authors.includes(actor.id)) {
      throw new BadRequestException('A política exige que a aprovação seja feita por outra pessoa que não a que criou ou alterou o conteúdo.');
    }
    const approvedAt = new Date();
    const approvedByName = nameOf(actor) ?? actor.id;
    const snapshot = await this.snapshot(row);
    await this.db.$transaction(async (tx: any) => {
      // the status in the condition stops two approvals of the same version
      const done = await tx.aiContentItem.updateMany({
        where: { id, status: 'DRAFT', version: row.version, revision: row.revision },
        data: { status: 'APPROVED', approvedAt, approvedByName, reminderStage: null },
      });
      if (done.count !== 1) throw new ConflictException(CHANGED);
      await tx.aiContentVersion.create({
        data: { contentId: id, version: row.version, snapshot: snapshot as any, approvedAt, approvedByName },
      });
    });
    return this.findOne(id, actor.organizationId);
  }

  /** Records where and when the approved version went out. */
  async publish(id: string, raw: unknown, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const dto = asBody(raw);
    const row = await this.load(id, actor.organizationId);
    if (row.status !== 'APPROVED') throw new BadRequestException('Só se publica um conteúdo aprovado.');
    const day = date(dto.publishedAt, 'Data de publicação') ?? new Date();
    const publishedAt = atNoon(day);
    if (dayOf(publishedAt) > today()) throw new BadRequestException('A data de publicação não pode ser futura.');
    // a text written before art. 50 applied still has to be labelled if it goes out after: check again with the real day
    const found = problems({ ...subjectOf(row), publishedAt }, treatmentOf(row));
    if (found.length) throw new BadRequestException(`Com esta data de publicação falta: ${found.map((p) => PROBLEM_PT[p]).join('; ')}`);
    const policy = await this.policy(actor.organizationId);
    const outcome = assess({ ...subjectOf(row), publishedAt });
    const publishedUrl = webUrl(dto.publishedUrl, 'Endereço da publicação');
    await this.db.$transaction(async (tx: any) => {
      const done = await tx.aiContentItem.updateMany({
        where: { id, status: 'APPROVED', version: row.version },
        data: {
          status: 'PUBLISHED',
          publishedAt,
          publishedUrl,
          withdrawnAt: null,
          // only what carries a notice or a mark is worth checking afterwards
          nextCheckAt: labels(outcome, treatmentOf(row)) || outcome.duties.length
            ? nextCheck(publishedAt, policy.checkEveryMonths)
            : null,
          reminderStage: null,
        },
      });
      if (done.count !== 1) throw new ConflictException(CHANGED);
      await tx.aiContentVersion.updateMany({
        where: { contentId: id, version: row.version },
        data: { publishedAt, publishedUrl, publishedOutcome: outcome as any },
      });
    });
    return this.findOne(id, actor.organizationId);
  }

  async withdraw(id: string, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const row = await this.load(id, actor.organizationId);
    const live = liveOf<any>(row.versions);
    if (!live) throw new BadRequestException('Só se retira um conteúdo publicado.');
    const withdrawnAt = new Date();
    await this.db.$transaction(async (tx: any) => {
      await tx.aiContentVersion.updateMany({ where: { contentId: id, version: live.version }, data: { withdrawnAt } });
      const done = await tx.aiContentItem.updateMany({
        // a new version opened meanwhile would otherwise be marked as withdrawn without ever being approved
        where: { id, status: row.status, version: row.version },
        // with a newer draft under way, only the published version is withdrawn: the draft goes on
        data: {
          ...(row.status === 'PUBLISHED' && { status: 'WITHDRAWN', withdrawnAt }),
          nextCheckAt: null,
          reminderStage: null,
        },
      });
      if (done.count !== 1) throw new ConflictException(CHANGED);
    });
    return this.findOne(id, actor.organizationId);
  }

  /** A change to the content, or to what was decided: a new version, and the approved one stays. */
  async revise(id: string, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const row = await this.load(id, actor.organizationId);
    if (row.status === 'DRAFT') throw new BadRequestException('Este conteúdo ainda está em rascunho.');
    const assessment = {
      ...assessmentOf(row), generatedAt: null, humanReview: null, reviewerName: null, reviewNotes: null, aiAfterReview: null,
    };
    const treatment = {
      ...treatmentOf(row), firstExposure: false, clear: false, accessible: false, markingTested: false, evidenceUrl: null,
    };
    const done = await this.db.aiContentItem.updateMany({
      where: { id, status: row.status, version: row.version },
      // nextCheckAt is left: the approved version is still out until it is replaced or withdrawn
      data: {
        status: 'DRAFT', version: row.version + 1, revision: row.revision + 1,
        editedById: actor.id, approvedAt: null, approvedByName: null, publishedAt: null, publishedUrl: null, withdrawnAt: null, assessment: assessment as any, treatment: treatment as any,
      },
    });
    if (done.count !== 1) throw new ConflictException(CHANGED);
    return this.findOne(id, actor.organizationId);
  }

  async remove(id: string, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const row = await this.load(id, actor.organizationId);
    if (row.versions.length) throw new BadRequestException('Um conteúdo que já foi aprovado não pode ser eliminado.');
    // the condition goes with the delete: an approval made meanwhile is not wiped with the record
    const done = await this.db.aiContentItem.deleteMany({ where: { id, organizationId: actor.organizationId, versions: { none: {} } } });
    if (done.count !== 1) throw new ConflictException(CHANGED);
    return { deleted: true };
  }

  // ── Checks and non-conformities ─────────────────────────────

  async addCheck(id: string, raw: unknown, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const dto = asBody(raw);
    const row = await this.load(id, actor.organizationId);
    if (!row.versions.length) throw new BadRequestException('Aprove o conteúdo antes de registar verificações.');
    const source = oneOf(dto.source, CHECK_SOURCES, 'Origem');
    const result = oneOf(dto.result, CHECK_RESULTS, 'Resultado');
    const checkedAt = atNoon(date(dto.checkedAt, 'Data da verificação') ?? new Date());
    if (dayOf(checkedAt) > today()) throw new BadRequestException('A data da verificação não pode ser futura.');
    const findings = text(dto.findings, 4000);
    if (result === 'NONCONFORMITY' && !findings) throw new BadRequestException('Descreva a falha encontrada.');
    const policy = await this.policy(actor.organizationId);
    const live = liveOf<any>(row.versions);
    await this.db.aiContentCheck.create({
      data: {
        contentId: id, version: live?.version ?? row.versions[0].version, source, result, checkedAt, findings,
        checkedByName: nameOf(actor) ?? actor.id,
        impact: text(dto.impact, 4000),
        cause: text(dto.cause, 4000),
        correction: text(dto.correction, 4000),
      },
    });
    if (live && row.nextCheckAt && source === 'SAMPLE') {
      await this.db.aiContentItem.update({
        where: { id },
        data: { nextCheckAt: nextCheck(checkedAt, policy.checkEveryMonths), reminderStage: null },
      });
    }
    return this.findOne(id, actor.organizationId);
  }

  async updateCheck(id: string, checkId: string, raw: unknown, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const dto = asBody(raw);
    const row = await this.load(id, actor.organizationId);
    const check = row.checks.find((c: any) => c.id === checkId);
    if (!check) throw new NotFoundException('Verificação não encontrada');
    if (check.closedAt) throw new BadRequestException('A falha já foi encerrada.');
    if (check.result !== 'NONCONFORMITY') throw new BadRequestException('Só uma falha é acompanhada até ao encerramento.');
    const data: any = {};
    for (const k of ['impact', 'cause', 'correction'] as const) if (dto[k] !== undefined) data[k] = text(dto[k], 4000);
    if (dto.close === true) {
      if (!(data.correction ?? check.correction)) throw new BadRequestException('Indique o que foi corrigido antes de encerrar.');
      data.closedAt = new Date();
      data.closedByName = nameOf(actor) ?? actor.id;
    }
    await this.db.aiContentCheck.update({ where: { id: checkId }, data });
    return this.findOne(id, actor.organizationId);
  }

  // ── Policy ──────────────────────────────────────────────────

  async policy(organizationId: string): Promise<Policy> {
    const saved = await this.db.aiLabelPolicy.findUnique({ where: { organizationId } });
    return policyOf(saved?.content);
  }

  async policyView(organizationId: string) {
    const saved = await this.db.aiLabelPolicy.findUnique({ where: { organizationId } });
    return { policy: policyOf(saved?.content), updatedAt: saved?.updatedAt ?? null, updatedByName: saved?.updatedByName ?? null };
  }

  async savePolicy(raw: unknown, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const content = parsePolicy(raw, await this.policy(actor.organizationId)) as any;
    const updatedByName = nameOf(actor) ?? actor.id;
    await this.db.aiLabelPolicy.upsert({
      where: { organizationId: actor.organizationId },
      create: { organizationId: actor.organizationId, content, updatedByName },
      update: { content, updatedByName },
    });
    return this.policyView(actor.organizationId);
  }

  // ── Documents ───────────────────────────────────────────────

  /** An approved version as it was kept, or the draft as it is now, with the checks made. */
  async document(id: string, version: string | undefined, organizationId: string) {
    const row = await this.load(id, organizationId);
    const wanted = version === undefined || version === '' ? row.version : versionNumber(version);
    const kept = row.versions.find((v: any) => v.version === wanted);
    if (!kept && (wanted !== row.version || row.status !== 'DRAFT')) throw new NotFoundException('Versão não encontrada');
    const snapshot: Snapshot = kept ? (kept.snapshot as Snapshot) : await this.snapshot(row);
    return {
      snapshot,
      approved: kept ? { at: kept.approvedAt as Date, by: kept.approvedByName as string } : null,
      published: kept?.publishedAt ? { at: kept.publishedAt as Date, url: kept.publishedUrl as string | null } : null,
      withdrawnAt: (kept?.withdrawnAt ?? null) as Date | null,
      outcomeAtPublication: (kept?.publishedOutcome ?? null) as Outcome | null,
      checks: row.checks.filter((c: any) => c.version === wanted),
    };
  }

  async policyDocument(organizationId: string) {
    const [org, view] = await Promise.all([
      this.db.organization.findUnique({ where: { id: organizationId }, select: { name: true } }),
      this.policyView(organizationId),
    ]);
    return { organization: (org?.name ?? '') as string, ...view };
  }

  async exportWorkbook(organizationId: string) {
    await this.assertAddon(organizationId);
    const [organization, rows] = await Promise.all([
      this.db.organization.findUnique({ where: { id: organizationId }, select: { name: true } }),
      this.db.aiContentItem.findMany({
        where: { organizationId },
        include: { ...INCLUDE, checks: true, versions: true },
        orderBy: { number: 'asc' },
      }),
    ]);
    return buildLabellingWorkbook(organization?.name ?? '', rows);
  }
}

function dayOrNull(v: unknown, label: string): Date | null {
  const d = date(v, label);
  return d ? atNoon(d) : null;
}

const versionNumber = (v: string) => {
  if (!/^\d{1,6}$/.test(v)) throw new BadRequestException('Versão inválida');
  return Number(v);
};
