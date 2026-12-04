// ── FRIA Engine ───────────────────────────────────────────────
// Fundamental rights impact assessments (AI Act art. 27): guided answers, approval with the approved
// version kept as it was, notification to the market surveillance authority and periodic review.
// Writing needs the add-on; what was recorded stays readable, and printable, when the add-on ends.
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { LicensingService } from '../licensing/licensing.service';
import { PermissionsService } from '../permissions/permissions.service';
import { date, required, text } from '../common/utils/input';
import { atNoon, dayOf, today } from '../vulnerabilities/vulnerability-rules';
import {
  APPLIES_FROM, applicability, AREAS, ELEMENT_PT, emptyContent, FRIA_ADDON_KEY, FriaContent, friaRef,
  missingElements, parseContent, reviewOverdue, toNotify,
} from './fria-rules';

export interface Actor { id: string; organizationId: string; firstName?: string; lastName?: string; email?: string }

const PERSON = { select: { id: true, firstName: true, lastName: true, email: true } };
const nameOf = (p?: { firstName?: string | null; lastName?: string | null; email?: string | null } | null) =>
  p ? [p.firstName, p.lastName].filter(Boolean).join(' ') || p.email || null : null;
const asBody = (dto: unknown): Record<string, any> => {
  if (dto === null || typeof dto !== 'object' || Array.isArray(dto)) throw new BadRequestException('Corpo do pedido inválido');
  return dto as Record<string, any>;
};
const contentOf = (row: { content: unknown }): FriaContent => ({ ...emptyContent(), ...(row.content as object) });

const INCLUDE = {
  owner: PERSON,
  aiSystem: { select: { id: true, name: true, vendor: true, version: true, purpose: true } },
  dpia: { select: { id: true, title: true, status: true } },
};

/** What a version keeps: everything the document shows, copied at the time of approval. */
export interface Snapshot {
  ref: string;
  title: string;
  version: number;
  organization: string;
  system: { name: string; vendor: string | null; version: string | null; purpose: string } | null;
  dpia: { title: string; status: string } | null;
  owner: string | null;
  nextReviewAt: string | null;
  content: FriaContent;
}

@Injectable()
export class FriaService {
  constructor(
    private prisma: PrismaService,
    private licensing: LicensingService,
    private permissions: PermissionsService,
  ) {}

  private get db() { return this.prisma as any; }

  hasAddon(organizationId: string) {
    return this.licensing.hasActiveAddon(organizationId, FRIA_ADDON_KEY);
  }

  async assertAddon(organizationId: string) {
    if (!(await this.hasAddon(organizationId))) throw new ForbiddenException('Disponível com o add-on FRIA Engine.');
  }

  async features(organizationId: string) {
    return { addon: await this.hasAddon(organizationId), appliesFrom: APPLIES_FROM };
  }

  // ── Reading ─────────────────────────────────────────────────

  private async seesDpia(actor: Actor) {
    return (await this.permissions.getUserPermissions(actor.id)).gdpr >= 1;
  }

  private view(row: any) {
    const content = contentOf(row);
    return {
      id: row.id,
      ref: friaRef(row.number),
      title: row.title,
      status: row.status,
      version: row.version,
      applicability: applicability(content),
      conclusion: content.conclusion,
      missing: missingElements(content),
      aiSystem: row.aiSystem ? { id: row.aiSystem.id, name: row.aiSystem.name } : null,
      owner: row.owner ? { id: row.owner.id, name: nameOf(row.owner) } : null,
      nextReviewAt: row.nextReviewAt,
      reviewOverdue: reviewOverdue(row),
      toNotify: toNotify({ status: row.status, content, latest: row.versions?.[0] }),
      approvedAt: row.approvedAt,
      approvedByName: row.approvedByName,
      updatedAt: row.updatedAt,
    };
  }

  async list(organizationId: string) {
    const rows: any[] = await this.db.fria.findMany({
      where: { organizationId },
      include: { ...INCLUDE, versions: { orderBy: { version: 'desc' }, take: 1 } },
      orderBy: { number: 'desc' },
    });
    const items = rows.map((r) => this.view(r));
    return {
      data: items,
      summary: {
        total: items.length,
        drafts: items.filter((i) => i.status === 'DRAFT').length,
        approved: items.filter((i) => i.status === 'APPROVED').length,
        reviewOverdue: items.filter((i) => i.reviewOverdue).length,
        toNotify: items.filter((i) => i.toNotify).length,
      },
    };
  }

  /** What the forms offer. Impact assessments of the GDPR only to who may read that module. */
  async options(actor: Actor) {
    const organizationId = actor.organizationId;
    const [owners, systems, dpias] = await Promise.all([
      this.db.user.findMany({
        where: { organizationId, status: 'ACTIVE', role: { not: 'SUPPORT' } },
        ...PERSON,
        orderBy: { firstName: 'asc' },
      }),
      this.db.aiSystem.findMany({
        where: { organizationId },
        select: { id: true, name: true, aiActRiskLevel: true, retiredAt: true },
        orderBy: { name: 'asc' },
        take: 500,
      }),
      (await this.seesDpia(actor))
        ? this.db.dpia.findMany({
            where: { organizationId }, select: { id: true, title: true, status: true }, orderBy: { createdAt: 'desc' }, take: 500,
          })
        : [],
    ]);
    return { owners: owners.map((u: any) => ({ id: u.id, name: nameOf(u) })), systems, dpias };
  }

  private async load(id: string, organizationId: string) {
    const row = await this.db.fria.findFirst({
      where: { id, organizationId },
      include: { ...INCLUDE, versions: { orderBy: { version: 'desc' } } },
    });
    if (!row) throw new NotFoundException('Avaliação não encontrada');
    return row;
  }

  async findOne(id: string, actor: Actor) {
    const row = await this.load(id, actor.organizationId);
    const dpia = (await this.seesDpia(actor)) ? row.dpia : null;
    return {
      ...this.view(row),
      content: contentOf(row),
      aiSystemId: row.aiSystemId,
      dpiaId: row.dpiaId,
      dpia,
      // what is recorded for the last approved version, the one that can be notified now
      notification: row.versions[0] ? notificationOf(row.versions[0]) : null,
      versions: row.versions.map((v: any) => ({
        ...notificationOf(v), approvedAt: v.approvedAt, approvedByName: v.approvedByName,
      })),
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
    const system = await this.db.aiSystem.findFirst({ where: { id: systemId, organizationId } });
    if (!system) throw new BadRequestException('Sistema de IA desconhecido.');
    return system;
  }

  /** Linking or unlinking a GDPR assessment takes the right to read that module. */
  private async dpiaInOrg(id: unknown, actor: Actor) {
    const dpiaId = text(id, 100);
    if (!(await this.seesDpia(actor))) throw new ForbiddenException('Sem acesso às avaliações de impacto do RGPD.');
    if (!dpiaId) return null;
    const dpia = await this.db.dpia.findFirst({ where: { id: dpiaId, organizationId: actor.organizationId }, select: { id: true } });
    if (!dpia) throw new BadRequestException('DPIA desconhecida.');
    return dpiaId;
  }

  /** Starting point taken from the inventory, for the person to check and complete. */
  private fromSystem(system: any): FriaContent {
    const content = emptyContent();
    if (!system) return content;
    const criteria: string[] = (system.classification as any)?.criteria ?? [];
    const area = AREAS.find((a) => criteria.includes(a)) ?? null;
    content.area = area;
    content.process = [system.purpose, system.useCase].filter(Boolean).join('\n\n') || null;
    content.oversight = system.oversightDescription ?? null;
    return content;
  }

  async create(raw: any, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const dto = asBody(raw);
    const title = required(dto.title, 'Título', 300);
    const system = await this.systemInOrg(dto.aiSystemId, actor.organizationId);
    const ownerId = (await this.ownerInOrg(dto.ownerId, actor.organizationId)) ?? actor.id;
    const data = {
      organizationId: actor.organizationId,
      title,
      aiSystemId: system?.id ?? null,
      ownerId,
      content: this.fromSystem(system) as any,
      createdById: actor.id,
    };
    // two people creating at the same moment: the number is unique, so the second one tries again
    for (let attempt = 0; ; attempt++) {
      const last = await this.db.fria.aggregate({ where: { organizationId: actor.organizationId }, _max: { number: true } });
      try {
        const created = await this.db.fria.create({ data: { ...data, number: (last._max.number ?? 0) + 1 } });
        return this.findOne(created.id, actor);
      } catch (e: any) {
        if (e?.code !== 'P2002' || attempt >= 4) throw e;
      }
    }
  }

  async update(id: string, raw: any, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const dto = asBody(raw);
    const row = await this.load(id, actor.organizationId);
    const data: any = {};
    const has = (k: string) => dto[k] !== undefined;

    // what was approved is not rewritten: only who follows it and when it is reviewed
    if (row.status === 'APPROVED' && ['title', 'aiSystemId', 'dpiaId', 'content'].some(has)) {
      throw new BadRequestException('A avaliação está aprovada. Para a alterar, abra uma nova revisão.');
    }
    if (has('title')) data.title = required(dto.title, 'Título', 300);
    if (has('aiSystemId')) data.aiSystemId = (await this.systemInOrg(dto.aiSystemId, actor.organizationId))?.id ?? null;
    if (has('dpiaId')) data.dpiaId = await this.dpiaInOrg(dto.dpiaId, actor);
    if (has('content')) data.content = parseContent(dto.content, contentOf(row));
    if (has('ownerId')) data.ownerId = await this.ownerInOrg(dto.ownerId, actor.organizationId);
    if (has('nextReviewAt')) {
      const next = date(dto.nextReviewAt, 'Data de revisão');
      data.nextReviewAt = next ? atNoon(next) : null;
      if (dayOfOrNull(data.nextReviewAt) !== dayOfOrNull(row.nextReviewAt)) data.reminderStage = null;
    }
    await this.db.fria.update({ where: { id }, data });
    return this.findOne(id, actor);
  }

  private async snapshot(row: any, nextReviewAt: Date | null): Promise<Snapshot> {
    const org = await this.db.organization.findUnique({ where: { id: row.organizationId }, select: { name: true } });
    return {
      ref: friaRef(row.number),
      title: row.title,
      version: row.version,
      organization: org?.name ?? '',
      system: row.aiSystem
        ? { name: row.aiSystem.name, vendor: row.aiSystem.vendor, version: row.aiSystem.version, purpose: row.aiSystem.purpose }
        : null,
      dpia: row.dpia ? { title: row.dpia.title, status: row.dpia.status } : null,
      owner: nameOf(row.owner),
      nextReviewAt: dayOfOrNull(nextReviewAt),
      content: contentOf(row),
    };
  }

  async approve(id: string, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const row = await this.load(id, actor.organizationId);
    if (row.status === 'APPROVED') throw new BadRequestException('Esta versão já está aprovada.');
    const missing = missingElements(contentOf(row));
    if (missing.length) {
      throw new BadRequestException(`Falta preencher: ${missing.map((m) => ELEMENT_PT[m]).join('; ')}`);
    }
    if (row.nextReviewAt && dayOf(row.nextReviewAt) <= today()) {
      throw new BadRequestException('A data da próxima revisão tem de ser posterior a hoje.');
    }
    const approvedAt = new Date();
    const approvedByName = nameOf(actor) ?? actor.id;
    const snapshot = await this.snapshot(row, row.nextReviewAt);
    await this.db.$transaction(async (tx: any) => {
      // the status in the condition stops two approvals of the same version
      const done = await tx.fria.updateMany({
        where: { id, status: 'DRAFT', version: row.version },
        data: { status: 'APPROVED', approvedAt, approvedByName, reminderStage: null },
      });
      if (done.count !== 1) throw new BadRequestException('Esta versão já está aprovada.');
      await tx.friaVersion.create({
        data: { friaId: id, version: row.version, snapshot: snapshot as any, approvedAt, approvedByName },
      });
    });
    return this.findOne(id, actor);
  }

  /** Art. 27(2): when an element changes the assessment is updated. The approved version stays. */
  async revise(id: string, raw: any, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const reason = required(asBody(raw).reason, 'O que mudou', 2000);
    const row = await this.load(id, actor.organizationId);
    if (row.status !== 'APPROVED') throw new BadRequestException('Só se abre uma revisão de uma avaliação aprovada.');
    await this.db.fria.update({
      where: { id },
      data: {
        status: 'DRAFT',
        version: row.version + 1,
        approvedAt: null,
        approvedByName: null,
        nextReviewAt: null,
        reminderStage: null,
        content: { ...contentOf(row), reviewReason: reason } as any,
      },
    });
    return this.findOne(id, actor);
  }

  /** Art. 27(3): records that the results were sent to the authority, or why they did not have to be. */
  async setNotification(id: string, raw: any, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const dto = asBody(raw);
    const row = await this.load(id, actor.organizationId);
    const latest = row.versions[0];
    if (!latest) throw new BadRequestException('Aprove a avaliação antes de registar a notificação.');

    const exempt = text(dto.exempt, 2000);
    const notified = date(dto.notifiedAt, 'Data da notificação');
    if (exempt && notified) throw new BadRequestException('Indique a data da notificação ou o motivo da dispensa, não os dois.');
    if (notified && dayOf(atNoon(notified)) > today()) throw new BadRequestException('A data da notificação não pode ser futura.');
    const authorityName = text(dto.authorityName, 300);
    if (notified && !authorityName) throw new BadRequestException('Indique a autoridade notificada.');

    // kept with the version last approved, so a later one does not overwrite it
    await this.db.friaVersion.update({
      where: { friaId_version: { friaId: id, version: latest.version } },
      data: {
        authorityName,
        notifiedAt: notified ? atNoon(notified) : null,
        notificationReference: text(dto.reference, 300),
        notificationExempt: exempt,
      },
    });
    return this.findOne(id, actor);
  }

  async remove(id: string, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const row = await this.load(id, actor.organizationId);
    if (row.versions.length) throw new BadRequestException('Uma avaliação que já foi aprovada não pode ser eliminada.');
    await this.db.fria.delete({ where: { id } });
    return { deleted: true };
  }

  // ── Document ────────────────────────────────────────────────

  /** An approved version as it was kept, or the draft as it is now. */
  async document(id: string, version: string | undefined, actor: Actor) {
    const row = await this.load(id, actor.organizationId);
    const wanted = version === undefined || version === '' ? row.version : versionNumber(version);
    const kept = row.versions.find((v: any) => v.version === wanted);
    if (!kept && (wanted !== row.version || row.status === 'APPROVED')) throw new NotFoundException('Versão não encontrada');

    const snapshot: Snapshot = kept ? (kept.snapshot as Snapshot) : await this.snapshot(row, row.nextReviewAt);
    return {
      snapshot: (await this.seesDpia(actor))
        ? snapshot
        : { ...snapshot, dpia: null, content: { ...snapshot.content, dpiaSections: null } },
      approved: kept ? { at: kept.approvedAt as Date, by: kept.approvedByName as string } : null,
      notification: kept && (kept.notifiedAt || kept.notificationExempt) ? notificationOf(kept) : null,
    };
  }
}

const dayOfOrNull = (d: Date | null) => (d ? dayOf(d) : null);

const notificationOf = (v: any) => ({
  version: v.version as number,
  authorityName: v.authorityName as string | null,
  notifiedAt: v.notifiedAt as Date | null,
  reference: v.notificationReference as string | null,
  exempt: v.notificationExempt as string | null,
});

const versionNumber = (v: string) => {
  if (!/^\d{1,6}$/.test(v)) throw new BadRequestException('Versão inválida');
  return Number(v);
};
