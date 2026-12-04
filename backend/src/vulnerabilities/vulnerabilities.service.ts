// ── Vulnerability Tracking ────────────────────────────────────
// Register of vulnerabilities with severity, deadline, treatment history and links to risks and evidence.
// Writing needs the add-on; what was registered stays readable (and exportable) when the add-on ends.
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../common/prisma/prisma.service';
import { LicensingService } from '../licensing/licensing.service';
import { PermissionsService } from '../permissions/permissions.service';
import { date, intBetween, oneOf, required, text } from '../common/utils/input';
import { toCsv } from './csv';
import { Finding, Mapping, FIELDS, readFindings, readTable, suggestMapping } from './scanner-import';
import {
  ACTIVE_STATUSES, ADDON_KEY, atNoon, dayOf, Deadlines, DEFAULT_DEADLINES, dueFrom, isOverdue, metDeadline,
  refOf, SEVERITIES, SEVERITY_PT, severityFromCvss, STATUSES, STATUS_PT, today,
} from './vulnerability-rules';

export interface Actor { id: string; organizationId: string; firstName?: string; lastName?: string; email?: string }

export interface ListQuery {
  status?: string; severity?: string; q?: string; overdue?: string; ownerId?: string; page?: string; limit?: string;
}

const OWNER = { select: { id: true, firstName: true, lastName: true } };
const nameOf = (p?: { firstName?: string | null; lastName?: string | null; email?: string | null } | null) =>
  p ? [p.firstName, p.lastName].filter(Boolean).join(' ') || p.email || null : null;
const dayPt = (d: Date | null) => (d ? dayOf(d).split('-').reverse().join('/') : '—');
const asBody = (dto: unknown): Record<string, any> => {
  if (dto === null || typeof dto !== 'object' || Array.isArray(dto)) throw new BadRequestException('Corpo do pedido inválido');
  return dto as Record<string, any>;
};

@Injectable()
export class VulnerabilitiesService {
  constructor(
    private prisma: PrismaService,
    private licensing: LicensingService,
    private permissions: PermissionsService,
  ) {}

  private get db() { return this.prisma as any; }

  hasAddon(organizationId: string) {
    return this.licensing.hasActiveAddon(organizationId, ADDON_KEY);
  }

  async assertAddon(organizationId: string) {
    if (!(await this.hasAddon(organizationId))) {
      throw new ForbiddenException('Disponível com o add-on Vulnerability Tracking.');
    }
  }

  // ── Deadlines per severity ──────────────────────────────────

  async policy(organizationId: string): Promise<Deadlines> {
    const row = await this.db.vulnerabilityPolicy.findUnique({ where: { organizationId } });
    if (!row) return { ...DEFAULT_DEADLINES };
    const { criticalDays, highDays, mediumDays, lowDays } = row;
    return { criticalDays, highDays, mediumDays, lowDays };
  }

  async features(organizationId: string) {
    const [addon, policy] = await Promise.all([this.hasAddon(organizationId), this.policy(organizationId)]);
    return { addon, policy };
  }

  async setPolicy(raw: any, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const dto = asBody(raw);
    const data = {
      criticalDays: intBetween(dto.criticalDays, 1, 3650, 'Prazo crítico'),
      highDays: intBetween(dto.highDays, 1, 3650, 'Prazo alto'),
      mediumDays: intBetween(dto.mediumDays, 1, 3650, 'Prazo médio'),
      lowDays: intBetween(dto.lowDays, 1, 3650, 'Prazo baixo'),
    };
    // applies to what is registered from now on: deadlines already set are not moved
    await this.db.vulnerabilityPolicy.upsert({
      where: { organizationId: actor.organizationId },
      update: data,
      create: { ...data, organizationId: actor.organizationId },
    });
    return data;
  }

  // ── Reading ─────────────────────────────────────────────────

  private where(organizationId: string, query: ListQuery) {
    const where: any = { organizationId };
    if (query.status === 'ACTIVE') where.status = { in: ACTIVE_STATUSES };
    else if (query.status) where.status = oneOf(query.status, STATUSES, 'Estado');
    if (query.severity) where.severity = oneOf(query.severity, SEVERITIES, 'Gravidade');
    if (query.ownerId) where.ownerId = String(query.ownerId);
    if (query.overdue === 'true') {
      where.status = { in: ACTIVE_STATUSES };
      where.dueAt = { lt: new Date(`${today()}T00:00:00.000Z`) };
    }
    const q = text(query.q, 200);
    if (q) {
      const like = { contains: q, mode: 'insensitive' };
      const number = /^(?:vul-)?(\d{1,9})$/i.exec(q);
      where.OR = [
        { title: like }, { asset: like }, { cve: like },
        ...(number ? [{ number: Number(number[1]) }] : []),
      ];
    }
    return where;
  }

  private view(v: any) {
    return {
      ...v,
      ref: refOf(v.number),
      overdue: isOverdue(v),
      owner: v.owner ? { id: v.owner.id, name: nameOf(v.owner) } : null,
      externalKey: undefined,
      reminderStage: undefined,
    };
  }

  async list(organizationId: string, query: ListQuery) {
    const where = this.where(organizationId, query);
    const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 200);
    const page = Math.max(Number(query.page) || 1, 1);
    const [rows, total] = await Promise.all([
      this.db.vulnerability.findMany({
        where,
        include: { owner: OWNER },
        // what is due first comes first; informative ones (no deadline) go last
        orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }, { number: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.db.vulnerability.count({ where }),
    ]);
    return { data: rows.map((v: any) => this.view(v)), total, page, limit };
  }

  private all(organizationId: string) {
    return this.db.vulnerability.findMany({
      where: { organizationId },
      include: { owner: OWNER, risk: { select: { title: true } }, evidences: { select: { evidence: { select: { title: true } } } } },
      orderBy: { number: 'asc' },
    }) as Promise<any[]>;
  }

  async summary(organizationId: string) {
    const rows = await this.db.vulnerability.findMany({
      where: { organizationId },
      select: { severity: true, status: true, dueAt: true, resolvedAt: true, discoveredAt: true },
    });
    return summarise(rows);
  }

  /** What the forms offer. Risks and evidence only to who may read those modules. */
  async options(actor: Actor) {
    const perms = await this.permissions.getUserPermissions(actor.id);
    const organizationId = actor.organizationId;
    const [owners, risks, evidences, assets] = await Promise.all([
      this.db.user.findMany({
        where: { organizationId, status: 'ACTIVE', role: { not: 'SUPPORT' } },
        select: { id: true, firstName: true, lastName: true, email: true },
        orderBy: { firstName: 'asc' },
      }),
      perms.risks >= 1
        ? this.db.risk.findMany({ where: { organizationId }, select: { id: true, title: true }, orderBy: { title: 'asc' }, take: 500 })
        : [],
      perms.evidence >= 1
        ? this.db.evidence.findMany({
            where: { uploadedBy: { organizationId } },
            select: { id: true, title: true }, orderBy: { createdAt: 'desc' }, take: 500,
          })
        : [],
      this.db.vulnerability.findMany({
        where: { organizationId }, select: { asset: true }, distinct: ['asset'], orderBy: { asset: 'asc' }, take: 500,
      }),
    ]);
    return {
      owners: owners.map((u: any) => ({ id: u.id, name: nameOf(u) })),
      risks,
      evidences,
      assets: assets.map((a: any) => a.asset),
    };
  }

  async findOne(id: string, actor: Actor) {
    const row = await this.db.vulnerability.findFirst({
      where: { id, organizationId: actor.organizationId },
      include: {
        owner: OWNER,
        risk: { select: { id: true, title: true } },
        evidences: { include: { evidence: { select: { id: true, title: true, status: true } } }, orderBy: { createdAt: 'asc' } },
        events: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!row) throw new NotFoundException('Vulnerabilidade não encontrada');
    const perms = await this.permissions.getUserPermissions(actor.id);
    return {
      ...this.view(row),
      risk: perms.risks >= 1 ? row.risk : null,
      evidences: perms.evidence >= 1 ? row.evidences.map((l: any) => l.evidence) : [],
      removable: untouched(row),
    };
  }

  private async existing(id: string, organizationId: string) {
    const row = await this.db.vulnerability.findFirst({ where: { id, organizationId } });
    if (!row) throw new NotFoundException('Vulnerabilidade não encontrada');
    return row;
  }

  // ── Writing ─────────────────────────────────────────────────

  private async ownerInOrg(ownerId: unknown, organizationId: string) {
    const id = text(ownerId, 100);
    if (!id) return null;
    const user = await this.db.user.findFirst({
      where: { id, organizationId, status: 'ACTIVE' }, select: { id: true, firstName: true, lastName: true, email: true },
    });
    if (!user) throw new BadRequestException('Responsável inválido');
    return user;
  }

  private async riskInOrg(riskId: unknown, actor: Actor) {
    const id = text(riskId, 100);
    if (!id) return null;
    const perms = await this.permissions.getUserPermissions(actor.id);
    const risk = perms.risks >= 1
      ? await this.db.risk.findFirst({ where: { id, organizationId: actor.organizationId }, select: { id: true, title: true } })
      : null;
    if (!risk) throw new BadRequestException('Risco inválido');
    return risk;
  }

  private cvss(value: unknown): number | null {
    if (value === undefined || value === null || value === '') return null;
    const n = Number(String(value).replace(',', '.'));
    if (!Number.isFinite(n) || n < 0 || n > 10) throw new BadRequestException('CVSS deve estar entre 0 e 10');
    return Math.round(n * 10) / 10;
  }

  private pastDay(value: unknown, label: string): Date | null {
    const d = date(value, label);
    if (!d) return null;
    if (dayOf(d) > today()) throw new BadRequestException(`${label} não pode ser no futuro`);
    return atNoon(d);
  }

  /** Next numbers of the organisation; two people writing at once try again. */
  private async withNumbers<T>(organizationId: string, work: (tx: any, first: number) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.db.$transaction(
          async (tx: any) => {
            const last = await tx.vulnerability.aggregate({ where: { organizationId }, _max: { number: true } });
            return work(tx, (last._max.number ?? 0) + 1);
          },
          { timeout: 60_000 },
        );
      } catch (e: any) {
        if (e?.code !== 'P2002' || attempt >= 3) throw e;
      }
    }
  }

  async create(raw: any, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const dto = asBody(raw);
    const title = required(dto.title, 'Título', 300);
    const asset = required(dto.asset, 'Ativo afetado', 200);
    const cvssScore = this.cvss(dto.cvssScore);
    const severity = text(dto.severity)
      ? oneOf(dto.severity, SEVERITIES, 'Gravidade')
      : cvssScore !== null ? severityFromCvss(cvssScore) : null;
    if (!severity) throw new BadRequestException('Indique a gravidade ou o CVSS');

    const discoveredAt = this.pastDay(dto.discoveredAt, 'Data de deteção') ?? atNoon(new Date(`${today()}T12:00:00.000Z`));
    const manualDue = date(dto.dueAt, 'Prazo');
    const policy = await this.policy(actor.organizationId);
    const owner = await this.ownerInOrg(dto.ownerId, actor.organizationId);
    const risk = await this.riskInOrg(dto.riskId, actor);

    const data = {
      organizationId: actor.organizationId,
      title,
      asset,
      severity,
      cvssScore,
      cvssVector: text(dto.cvssVector, 200),
      cve: text(dto.cve, 500),
      port: text(dto.port, 40),
      description: text(dto.description, 5000),
      solution: text(dto.solution, 5000),
      ownerId: owner?.id ?? null,
      riskId: risk?.id ?? null,
      discoveredAt,
      dueAt: manualDue ? atNoon(manualDue) : dueFrom(discoveredAt, severity, policy),
      dueManual: !!manualDue,
      createdById: actor.id,
    };
    const created = await this.withNumbers(actor.organizationId, (tx, number) =>
      tx.vulnerability.create({
        data: { ...data, number, events: { create: { kind: 'CREATED', userName: nameOf(actor), detail: 'Registada' } } },
        include: { owner: OWNER },
      }),
    );
    return this.view(created);
  }

  async update(id: string, raw: any, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const dto = asBody(raw);
    const current = await this.existing(id, actor.organizationId);
    const data: any = {};
    const changes: string[] = [];
    const has = (k: string) => Object.prototype.hasOwnProperty.call(dto, k);
    const set = (key: string, value: any, label?: string) => {
      const before = current[key];
      const same = before instanceof Date || value instanceof Date
        ? (before?.getTime?.() ?? null) === (value?.getTime?.() ?? null)
        : (before ?? null) === (value ?? null);
      if (same) return;
      data[key] = value;
      if (label) changes.push(label);
    };

    if (has('title')) set('title', required(dto.title, 'Título', 300), 'Título alterado');
    if (has('asset')) set('asset', required(dto.asset, 'Ativo afetado', 200), `Ativo: ${text(dto.asset, 200)}`);
    if (has('description')) set('description', text(dto.description, 5000), 'Descrição alterada');
    if (has('solution')) set('solution', text(dto.solution, 5000), 'Correção proposta alterada');
    if (has('cve')) set('cve', text(dto.cve, 500), 'CVE alterado');
    if (has('port')) set('port', text(dto.port, 40), 'Porta alterada');
    if (has('cvssVector')) set('cvssVector', text(dto.cvssVector, 200), 'Vetor CVSS alterado');
    if (has('cvssScore')) {
      const score = this.cvss(dto.cvssScore);
      set('cvssScore', score, `CVSS: ${score ?? '—'}`);
    }
    if (has('severity')) {
      const severity = oneOf(dto.severity, SEVERITIES, 'Gravidade');
      set('severity', severity, `Gravidade: ${SEVERITY_PT[current.severity]} → ${SEVERITY_PT[severity]}`);
    }
    if (has('ownerId')) {
      const owner = await this.ownerInOrg(dto.ownerId, actor.organizationId);
      set('ownerId', owner?.id ?? null, owner ? `Responsável: ${nameOf(owner)}` : 'Sem responsável');
    }
    if (has('riskId')) {
      const risk = await this.riskInOrg(dto.riskId, actor);
      set('riskId', risk?.id ?? null, risk ? `Risco ligado: ${risk.title}` : 'Risco desligado');
    }

    // deadline: set by hand, back to the rule when cleared, otherwise it follows the severity
    const severity = data.severity ?? current.severity;
    const manual = has('dueAt') ? date(dto.dueAt, 'Prazo') : null;
    const cleared = has('dueAt') && !manual;
    const dayOrNull = (d: Date | null) => (d ? dayOf(d) : null);
    let due: Date | null | undefined;
    if (manual && dayOrNull(current.dueAt) !== dayOf(manual)) {
      due = atNoon(manual);
      data.dueManual = true;
    } else if ((cleared && current.dueManual) || (data.severity && !current.dueManual)) {
      due = dueFrom(current.discoveredAt, severity, await this.policy(actor.organizationId));
      data.dueManual = false;
    }
    if (due !== undefined && dayOrNull(due) !== dayOrNull(current.dueAt)) {
      data.dueAt = due;
      changes.push(`Prazo: ${dayPt(current.dueAt)} → ${dayPt(due)}`);
    }

    // state: closing asks for the reason
    const status = has('status') ? oneOf(dto.status, STATUSES, 'Estado') : current.status;
    const resolution = has('resolution') ? text(dto.resolution, 5000) : current.resolution;
    const closing = !ACTIVE_STATUSES.includes(status);
    if (closing && !resolution) {
      throw new BadRequestException(
        status === 'RESOLVED' ? 'Descreva o que foi feito para corrigir'
          : status === 'RISK_ACCEPTED' ? 'Justifique porque o risco é aceite' : 'Explique porque é um falso positivo',
      );
    }
    if (status === 'RISK_ACCEPTED' && (status !== current.status || has('acceptedUntil'))) {
      const until = has('acceptedUntil') ? date(dto.acceptedUntil, 'Data de revisão') : current.acceptedUntil;
      if (!until || dayOf(until) <= today()) throw new BadRequestException('Indique uma data de revisão no futuro');
      set('acceptedUntil', atNoon(until), `Aceitação a rever em ${dayPt(atNoon(until))}`);
      if (status !== current.status) data.acceptedByName = nameOf(actor);
    }
    if (status !== current.status) {
      data.status = status;
      changes.unshift(`Estado: ${STATUS_PT[current.status]} → ${STATUS_PT[status]}`);
      data.resolvedAt = closing
        ? this.pastDay(dto.resolvedAt, 'Data de correção') ?? atNoon(new Date(`${today()}T12:00:00.000Z`))
        : null;
      if (status !== 'RISK_ACCEPTED') { data.acceptedUntil = null; data.acceptedByName = null; }
    }
    if (has('resolution')) set('resolution', resolution, resolution ? `Justificação: ${resolution}` : 'Justificação removida');
    // reopened: the earlier justification stays in the history only
    else if (status !== current.status && !closing) data.resolution = null;
    // a new deadline or state starts the alerts again
    if ('dueAt' in data || 'status' in data || 'acceptedUntil' in data) data.reminderStage = null;

    if (Object.keys(data).length) {
      await this.db.vulnerability.update({
        where: { id: current.id },
        data: { ...data, events: { create: { kind: 'CHANGE', userName: nameOf(actor), detail: changes.join('\n') || 'Alterada' } } },
      });
    }
    return this.findOne(id, actor);
  }

  async addNote(id: string, raw: any, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const note = required(asBody(raw).text, 'Nota', 2000);
    await this.existing(id, actor.organizationId);
    await this.db.vulnerabilityEvent.create({
      data: { vulnerabilityId: id, kind: 'NOTE', userName: nameOf(actor), detail: note },
    });
    return this.findOne(id, actor);
  }

  async linkEvidence(id: string, raw: any, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const evidenceId = required(asBody(raw).evidenceId, 'Evidência', 100);
    await this.existing(id, actor.organizationId);
    const perms = await this.permissions.getUserPermissions(actor.id);
    const evidence = perms.evidence >= 1
      ? await this.db.evidence.findFirst({
          where: { id: evidenceId, uploadedBy: { organizationId: actor.organizationId } }, select: { id: true, title: true },
        })
      : null;
    if (!evidence) throw new BadRequestException('Evidência inválida');
    const linked = await this.db.vulnerabilityEvidence.findFirst({ where: { vulnerabilityId: id, evidenceId } });
    if (!linked) {
      await this.db.vulnerabilityEvidence.create({ data: { vulnerabilityId: id, evidenceId } });
      await this.db.vulnerabilityEvent.create({
        data: { vulnerabilityId: id, kind: 'EVIDENCE', userName: nameOf(actor), detail: `Evidência ligada: ${evidence.title}` },
      });
    }
    return this.findOne(id, actor);
  }

  async unlinkEvidence(id: string, evidenceId: string, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    await this.existing(id, actor.organizationId);
    const link = await this.db.vulnerabilityEvidence.findFirst({
      where: { vulnerabilityId: id, evidenceId }, include: { evidence: { select: { title: true } } },
    });
    if (!link) throw new NotFoundException('Ligação não encontrada');
    await this.db.vulnerabilityEvidence.delete({ where: { id: link.id } });
    await this.db.vulnerabilityEvent.create({
      data: { vulnerabilityId: id, kind: 'EVIDENCE', userName: nameOf(actor), detail: `Evidência desligada: ${link.evidence.title}` },
    });
    return this.findOne(id, actor);
  }

  /** Only for mistakes: once something was done about it, it stays (use "falso positivo"). */
  async remove(id: string, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const row = await this.db.vulnerability.findFirst({
      where: { id, organizationId: actor.organizationId },
      include: { events: { select: { kind: true } }, evidences: { select: { id: true } } },
    });
    if (!row) throw new NotFoundException('Vulnerabilidade não encontrada');
    if (!untouched(row)) {
      throw new BadRequestException('Já tem tratamento registado e não pode ser eliminada. Se não se aplica, marque como falso positivo.');
    }
    await this.db.vulnerability.delete({ where: { id: row.id } });
    return { deleted: true };
  }

  // ── Import ──────────────────────────────────────────────────

  private readMapping(raw: unknown): Mapping | null {
    if (!raw) return null;
    let value: any;
    try { value = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { throw new BadRequestException('Correspondência de colunas inválida'); }
    const mapping: Mapping = {};
    for (const field of FIELDS) {
      const header = value?.[field];
      if (typeof header === 'string' && header) mapping[field] = header;
    }
    return mapping;
  }

  private plan(file: Express.Multer.File | undefined, raw: any) {
    if (!file) throw new BadRequestException('Escolha um ficheiro CSV');
    const body = raw ?? {};
    const table = readTable(file.buffer);
    const suggested = suggestMapping(table.headers);
    const mapping = this.readMapping(body.mapping) ?? suggested;
    const includeInfo = String(body.includeInfo) === 'true';
    return { table, mapping, suggested, includeInfo, sourceName: text(body.sourceName, 100) };
  }

  private async split(findings: Finding[], organizationId: string) {
    const known: any[] = findings.length
      ? await this.db.vulnerability.findMany({
          where: { organizationId, externalKey: { in: findings.map((f) => f.key) } },
          select: { id: true, externalKey: true, status: true },
        })
      : [];
    const byKey = new Map(known.map((v) => [v.externalKey, v]));
    const fresh: Finding[] = [];
    const seen: Array<{ id: string; status: string }> = [];
    for (const finding of findings) {
      const match = byKey.get(finding.key);
      if (match) seen.push(match);
      else fresh.push(finding);
    }
    return { fresh, seen, reopened: seen.filter((v) => v.status === 'RESOLVED') };
  }

  async previewImport(file: Express.Multer.File | undefined, raw: any, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const { table, mapping, includeInfo } = this.plan(file, raw);
    const base = { headers: table.headers, mapping, rows: table.rows.length };
    let read: ReturnType<typeof readFindings>;
    try {
      read = readFindings(table, mapping, { includeInfo });
    } catch (e: any) {
      // columns still to be chosen: show them, with what is missing
      return { ...base, problem: e?.message ?? 'Indique as colunas', sample: [], invalid: [], created: 0, existing: 0, reopened: 0, skippedInfo: 0, repeated: 0 };
    }
    const { fresh, seen, reopened } = await this.split(read.findings, actor.organizationId);
    return {
      ...base,
      problem: null,
      sample: read.findings.slice(0, 5).map(({ key: _key, description: _d, solution: _s, ...f }) => f),
      invalid: read.invalid.slice(0, 20),
      invalidCount: read.invalid.length,
      created: fresh.length,
      existing: seen.length - reopened.length,
      reopened: reopened.length,
      skippedInfo: read.skippedInfo,
      repeated: read.repeated,
    };
  }

  async runImport(file: Express.Multer.File | undefined, raw: any, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const { table, mapping, includeInfo, sourceName } = this.plan(file, raw);
    const read = readFindings(table, mapping, { includeInfo });
    const { fresh, seen, reopened } = await this.split(read.findings, actor.organizationId);
    const policy = await this.policy(actor.organizationId);
    const importId = randomUUID();
    const now = new Date();
    const who = nameOf(actor);
    const from = sourceName ?? text(file!.originalname, 100) ?? 'CSV';
    const midday = atNoon(new Date(`${today(now)}T12:00:00.000Z`));

    await this.withNumbers(actor.organizationId, async (tx, first) => {
      const rows = fresh.map(({ key, ...f }, i) => ({
        ...f,
        id: randomUUID(),
        organizationId: actor.organizationId,
        number: first + i,
        externalKey: key,
        importId,
        source: 'IMPORT',
        sourceName: from,
        lastSeenAt: now,
        dueAt: dueFrom(f.discoveredAt, f.severity, policy),
        createdById: actor.id,
      }));
      if (rows.length) {
        await tx.vulnerability.createMany({ data: rows });
        await tx.vulnerabilityEvent.createMany({
          data: rows.map((r) => ({ vulnerabilityId: r.id, kind: 'IMPORTED', userName: who, detail: `Importada de ${from}` })),
        });
      }
      const reopenedIds = new Set(reopened.map((v) => v.id));
      const stillThere = seen.filter((v) => !reopenedIds.has(v.id)).map((v) => v.id);
      if (stillThere.length) {
        // what people decided stays as it is; only the date it was last seen changes
        await tx.vulnerability.updateMany({ where: { id: { in: stillThere } }, data: { lastSeenAt: now } });
      }
      for (const v of reopened) {
        const row = await tx.vulnerability.findUnique({ where: { id: v.id }, select: { severity: true } });
        const dueAt = dueFrom(midday, row.severity, policy);
        await tx.vulnerability.update({
          where: { id: v.id },
          data: {
            status: 'OPEN', resolvedAt: null, resolution: null, lastSeenAt: now, dueAt, dueManual: false, reminderStage: null,
            events: { create: { kind: 'REOPENED', userName: who, detail: `Reaberta: voltou a aparecer em ${from}. Novo prazo: ${dayPt(dueAt)}` } },
          },
        });
      }
    });

    return {
      importId,
      created: fresh.length,
      existing: seen.length - reopened.length,
      reopened: reopened.length,
      invalidCount: read.invalid.length,
      skippedInfo: read.skippedInfo,
      repeated: read.repeated,
    };
  }

  /** Takes back an import made by mistake: only the records nobody touched since. */
  async undoImport(importId: string, actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const rows: any[] = await this.db.vulnerability.findMany({
      where: { organizationId: actor.organizationId, importId },
      include: { events: { select: { kind: true } }, evidences: { select: { id: true } } },
    });
    if (!rows.length) throw new NotFoundException('Importação não encontrada');
    const ids = rows.filter(untouched).map((r) => r.id);
    if (ids.length) await this.db.vulnerability.deleteMany({ where: { id: { in: ids }, organizationId: actor.organizationId } });
    return { deleted: ids.length, kept: rows.length - ids.length };
  }

  // ── Export ──────────────────────────────────────────────────

  async exportCsv(actor: Actor) {
    const perms = await this.permissions.getUserPermissions(actor.id);
    const rows = await this.all(actor.organizationId);
    return toCsv([
      ['Referência', 'Título', 'Ativo afetado', 'Porta', 'Gravidade', 'CVSS', 'CVE', 'Estado', 'Responsável', 'Detetada em',
        'Prazo', 'Fora de prazo', 'Fechada em', 'Justificação', 'Aceite por', 'Rever em', 'Risco', 'Evidências', 'Origem'],
      ...rows.map((v) => [
        refOf(v.number), v.title, v.asset, v.port, SEVERITY_PT[v.severity], v.cvssScore?.toString().replace('.', ','), v.cve,
        STATUS_PT[v.status], nameOf(v.owner), dayPt(v.discoveredAt), dayPt(v.dueAt), isOverdue(v) ? 'Sim' : 'Não',
        dayPt(v.resolvedAt), v.resolution, v.acceptedByName, dayPt(v.acceptedUntil),
        perms.risks >= 1 ? v.risk?.title : '',
        perms.evidence >= 1 ? v.evidences.map((l: any) => l.evidence.title).join(' | ') : '',
        v.source === 'IMPORT' ? v.sourceName : 'Manual',
      ]),
    ]);
  }

  async reportData(actor: Actor) {
    await this.assertAddon(actor.organizationId);
    const [org, rows, policy] = await Promise.all([
      this.db.organization.findUnique({ where: { id: actor.organizationId }, select: { name: true } }),
      this.all(actor.organizationId),
      this.policy(actor.organizationId),
    ]);
    return {
      organization: org?.name ?? '',
      generatedBy: nameOf(actor) ?? '',
      policy,
      summary: summarise(rows),
      rows: rows.map((v) => ({
        ref: refOf(v.number),
        title: v.title,
        asset: v.asset,
        severity: v.severity as string,
        status: v.status as string,
        owner: nameOf(v.owner),
        discoveredAt: v.discoveredAt as Date,
        dueAt: v.dueAt as Date | null,
        resolvedAt: v.resolvedAt as Date | null,
        acceptedUntil: v.acceptedUntil as Date | null,
        acceptedByName: v.acceptedByName as string | null,
        resolution: v.resolution as string | null,
        evidences: v.evidences.length as number,
        overdue: isOverdue(v),
      })),
    };
  }
}

/** Nothing was done about it yet. */
export function untouched(v: { status: string; events: Array<{ kind: string }>; evidences: unknown[] }) {
  return v.status === 'OPEN' && !v.evidences.length && v.events.every((e) => e.kind === 'CREATED' || e.kind === 'IMPORTED');
}

export function summarise(
  rows: Array<{ severity: string; status: string; dueAt: Date | null; resolvedAt: Date | null; discoveredAt: Date }>,
  now = new Date(),
) {
  const bySeverity = SEVERITIES.map((severity) => {
    const mine = rows.filter((r) => r.severity === severity);
    const active = mine.filter((r) => ACTIVE_STATUSES.includes(r.status as any));
    const resolved = mine.filter((r) => r.status === 'RESOLVED' && r.resolvedAt);
    const measured = resolved.map(metDeadline).filter((m) => m !== null);
    const days = resolved.map((r) => Math.max(0, Math.round((atNoon(r.resolvedAt!).getTime() - atNoon(r.discoveredAt).getTime()) / 86400000)));
    return {
      severity,
      active: active.length,
      overdue: active.filter((r) => isOverdue(r, now)).length,
      resolved: resolved.length,
      accepted: mine.filter((r) => r.status === 'RISK_ACCEPTED').length,
      falsePositive: mine.filter((r) => r.status === 'FALSE_POSITIVE').length,
      total: mine.length,
      metDeadline: measured.filter(Boolean).length,
      measured: measured.length,
      averageDays: days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : null,
    };
  });
  const sum = (k: 'active' | 'overdue' | 'resolved' | 'accepted' | 'total' | 'metDeadline' | 'measured') =>
    bySeverity.reduce((a, s) => a + s[k], 0);
  return {
    total: sum('total'),
    active: sum('active'),
    overdue: sum('overdue'),
    resolved: sum('resolved'),
    accepted: sum('accepted'),
    // null while nothing was corrected: no percentage to claim
    withinDeadline: sum('measured') ? Math.round((sum('metDeadline') / sum('measured')) * 100) : null,
    bySeverity,
  };
}
