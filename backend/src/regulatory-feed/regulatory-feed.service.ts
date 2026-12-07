// ── The regulatory feed as one organisation sees it ───────────
// Without the add-on: what was already in the table, plus what the organisation had acted on.
// With it: the publications collected from the sources and topics it follows.
// "Read" and the links to changes and tasks belong to the organisation, never to the shared publication.

import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { LicensingService } from '../licensing/licensing.service';
import { PermissionsService } from '../permissions/permissions.service';
import { RegulatoryChangeService } from '../regulatory-change/regulatory-change.service';
import { TasksService } from '../tasks/tasks.service';
import { boolStrict, text, textList } from '../common/utils/input';
import { MIN_MINUTES_BETWEEN_RUNS, RegulatoryMonitorService } from './regulatory-monitor.service';
import { MONITORED_PREFIX, REGULATORY_ADDON_KEY, SAMPLE_PREFIX, SOURCE_KEYS, SOURCES, sourceLabel, TOPICS } from './sources';
import { itemsFor, Watch, watchOf } from './watch';

const LIMIT = 200;

type Actor = { id: string; organizationId: string };

@Injectable()
export class RegulatoryFeedService {
  constructor(
    private prisma: PrismaService,
    private licensing: LicensingService,
    private permissions: PermissionsService,
    private changes: RegulatoryChangeService,
    private tasks: TasksService,
    private monitor: RegulatoryMonitorService,
  ) {}

  private get db() {
    return this.prisma as any;
  }

  hasAddon(organizationId: string) {
    return this.licensing.hasActiveAddon(organizationId, REGULATORY_ADDON_KEY);
  }

  async assertAddon(organizationId: string) {
    if (!(await this.hasAddon(organizationId))) throw new ForbiddenException('Disponível com o add-on Regulatory Monitoring.');
  }

  private async watch(organizationId: string): Promise<Watch> {
    return watchOf(await this.db.regulatoryWatch.findUnique({ where: { organizationId } }));
  }

  async features(organizationId: string) {
    const [addon, watch, statuses] = await Promise.all([
      this.hasAddon(organizationId),
      this.watch(organizationId),
      this.db.regulatorySourceStatus.findMany(),
    ]);
    const status = new Map<string, any>((statuses as any[]).map((s) => [s.sourceKey, s]));
    return {
      addon,
      watch,
      topics: [...TOPICS],
      sources: SOURCES.map((s) => ({
        key: s.key,
        label: s.label,
        jurisdiction: s.jurisdiction,
        lastSuccessAt: status.get(s.key)?.lastSuccessAt ?? null,
        // the technical message stays in the logs
        failing: !!status.get(s.key)?.lastError,
      })),
      minMinutesBetweenRuns: MIN_MINUTES_BETWEEN_RUNS,
    };
  }

  /** The filter that decides which publications an organisation can see. */
  private async visible(organizationId: string) {
    const [addon, watch, acted] = await Promise.all([
      this.hasAddon(organizationId),
      this.watch(organizationId),
      this.db.regulatoryFeedState.findMany({
        where: { organizationId, OR: [{ changeId: { not: null } }, { taskId: { not: null } }] },
        select: { itemId: true },
      }),
    ]);
    const actedIds = (acted as any[]).map((a) => a.itemId);
    const earlier = { NOT: { id: { startsWith: MONITORED_PREFIX } } };
    const where = addon
      // real publications are not mixed with the old examples
      ? { OR: [itemsFor(watch), { id: { in: actedIds } }, { AND: [earlier, { NOT: { id: { startsWith: SAMPLE_PREFIX } } }] }] }
      : { OR: [earlier, { id: { in: actedIds } }] };
    return { addon, where };
  }

  private async statesFor(organizationId: string, itemIds: string[]) {
    const rows: any[] = await this.db.regulatoryFeedState.findMany({ where: { organizationId, itemId: { in: itemIds } } });
    return new Map(rows.map((r) => [r.itemId, r]));
  }

  async list(organizationId: string) {
    const { where } = await this.visible(organizationId);
    const items: any[] = await this.db.regulatoryFeedItem.findMany({ where, orderBy: { publishedAt: 'desc' }, take: LIMIT });
    const states = await this.statesFor(organizationId, items.map((i) => i.id));
    return items.map((i) => {
      const state = states.get(i.id);
      return {
        id: i.id,
        source: i.source,
        sourceLabel: sourceLabel(i.source),
        sourceUrl: i.sourceUrl,
        title: i.title,
        summary: i.summary,
        publishedAt: i.publishedAt,
        dateUnknown: !!i.dateUnknown,
        topics: i.topics ?? [],
        frameworks: i.frameworks ?? [],
        jurisdiction: i.jurisdiction,
        importance: i.importance,
        isSample: i.id.startsWith(SAMPLE_PREFIX),
        isRead: i.isRead || !!state?.readAt,
        archivedAt: state?.archivedAt ?? null,
        changeId: state?.changeId ?? null,
        taskId: state?.taskId ?? null,
      };
    });
  }

  private async unreadIds(organizationId: string): Promise<string[]> {
    const { where } = await this.visible(organizationId);
    const items: any[] = await this.db.regulatoryFeedItem.findMany({
      where: { AND: [where, { isRead: false }] },
      select: { id: true },
      orderBy: { publishedAt: 'desc' },
      take: LIMIT,
    });
    const states = await this.statesFor(organizationId, items.map((i) => i.id));
    // what was set aside is not waiting to be read
    return items.map((i) => i.id).filter((id) => !states.get(id)?.readAt && !states.get(id)?.archivedAt);
  }

  async unreadCount(organizationId: string) {
    return { count: (await this.unreadIds(organizationId)).length };
  }

  private async find(organizationId: string, id: string) {
    const { where } = await this.visible(organizationId);
    const item = await this.db.regulatoryFeedItem.findFirst({ where: { AND: [where, { id }] } });
    if (!item) throw new NotFoundException('Publicação não encontrada');
    return item;
  }

  private setState(organizationId: string, itemId: string, data: Record<string, unknown>) {
    return this.db.regulatoryFeedState.upsert({
      where: { organizationId_itemId: { organizationId, itemId } },
      create: { organizationId, itemId, ...data },
      update: data,
    });
  }

  async markRead(actor: Actor, id: string) {
    await this.find(actor.organizationId, id);
    await this.setState(actor.organizationId, id, { readAt: new Date(), readById: actor.id });
    return { read: true };
  }

  async setArchived(actor: Actor, id: string, dto: any) {
    const archived = boolStrict(dto?.archived, 'Arquivada');
    await this.find(actor.organizationId, id);
    await this.setState(actor.organizationId, id, { archivedAt: archived ? new Date() : null });
    return { archived };
  }

  async markAllRead(actor: Actor) {
    const ids = await this.unreadIds(actor.organizationId);
    const readAt = new Date();
    for (const itemId of ids) await this.setState(actor.organizationId, itemId, { readAt, readById: actor.id });
    return { read: ids.length };
  }

  // ── Add-on: what is followed ────────────────────────────────

  private pick(value: unknown, allowed: readonly string[], label: string): string[] {
    const chosen = textList(value, label, allowed.length * 2, 40);
    if (chosen.some((c) => !allowed.includes(c))) throw new BadRequestException(`${label} inválido`);
    if (!chosen.length) throw new BadRequestException(`${label} é obrigatório`);
    return allowed.filter((a) => chosen.includes(a));
  }

  async saveWatch(actor: Actor, dto: any) {
    await this.assertAddon(actor.organizationId);
    const topics = this.pick(dto?.topics, TOPICS, 'Tema');
    const sources = this.pick(dto?.sources, SOURCE_KEYS, 'Fonte');
    const emailAlerts = boolStrict(dto?.emailAlerts, 'Alertas');
    const before = await this.db.regulatoryWatch.findUnique({ where: { organizationId: actor.organizationId } });
    const data = {
      topics,
      sources,
      emailAlerts,
      updatedById: actor.id,
      // switching alerts on does not send what is already there
      ...(emailAlerts && !before?.emailAlerts ? { lastAlertAt: new Date() } : {}),
    };
    await this.db.regulatoryWatch.upsert({
      where: { organizationId: actor.organizationId },
      create: { organizationId: actor.organizationId, ...data },
      update: data,
    });
    return this.watch(actor.organizationId);
  }

  async refresh(organizationId: string) {
    await this.assertAddon(organizationId);
    return this.monitor.collectIfDue();
  }

  // ── Add-on: from a publication to work ──────────────────────

  private describe(item: any) {
    return [item.summary, `${sourceLabel(item.source)}: ${item.sourceUrl ?? ''}`.trim()].filter(Boolean).join('\n\n');
  }

  async registerChange(actor: Actor, id: string) {
    await this.assertAddon(actor.organizationId);
    const item = await this.find(actor.organizationId, id);
    const state = (await this.statesFor(actor.organizationId, [id])).get(id);
    if (state?.changeId) {
      const still = await this.db.regulatoryChange.findFirst({ where: { id: state.changeId, organizationId: actor.organizationId }, select: { id: true } });
      if (still) throw new ConflictException('Esta publicação já está registada como alteração');
    }
    const change = await this.changes.createChange(actor.organizationId, actor.id, {
      title: item.title.slice(0, 300),
      description: this.describe(item),
      source: sourceLabel(item.source),
      jurisdiction: item.jurisdiction,
      frameworks: item.frameworks ?? [],
    });
    await this.setState(actor.organizationId, id, { changeId: change.id, readAt: state?.readAt ?? new Date(), readById: actor.id });
    return { changeId: change.id, referenceId: change.referenceId };
  }

  async createTask(actor: Actor, id: string, dto: any) {
    await this.assertAddon(actor.organizationId);
    await this.permissions.checkPermission(actor.id, 'regulatoryChange', 1);
    const item = await this.find(actor.organizationId, id);
    const state = (await this.statesFor(actor.organizationId, [id])).get(id);
    if (state?.taskId) {
      const still = await this.db.task.findFirst({ where: { id: state.taskId, project: { organizationId: actor.organizationId } }, select: { id: true } });
      if (still) throw new ConflictException('Já existe uma tarefa para esta publicação');
    }
    const projectId = text(dto?.projectId, 100);
    if (!projectId) throw new BadRequestException('Projeto é obrigatório');
    const task: any = await this.tasks.create(
      {
        projectId,
        title: (text(dto?.title, 300) ?? item.title).slice(0, 300),
        description: this.describe(item),
        assigneeId: text(dto?.assigneeId, 100) ?? undefined,
        dueDate: text(dto?.dueDate, 40) ?? undefined,
        priority: item.importance === 'HIGH' ? 'HIGH' : 'MEDIUM',
      } as any,
      actor.id,
      actor.organizationId,
    );
    await this.setState(actor.organizationId, id, { taskId: task.id, readAt: state?.readAt ?? new Date(), readById: actor.id });
    return { taskId: task.id };
  }

  /** Projects and people for the "create task" form. */
  async taskOptions(organizationId: string) {
    await this.assertAddon(organizationId);
    const [projects, people] = await Promise.all([
      this.db.project.findMany({ where: { organizationId }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      this.db.user.findMany({
        where: { organizationId, status: 'ACTIVE' },
        select: { id: true, firstName: true, lastName: true },
        orderBy: { firstName: 'asc' },
      }),
    ]);
    return {
      projects,
      people: (people as any[]).map((p) => ({ id: p.id, name: `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim() })),
    };
  }
}
