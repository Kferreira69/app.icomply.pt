// Runs the automation rules. A timer in each instance asks the database which records meet the switched-on rules;
// the unique (rule, occurrence) line is what makes sure each one is acted on once, with any number of instances.
import {
  BadRequestException, ForbiddenException, HttpException, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../common/prisma/prisma.service';
import { PermissionsService } from '../permissions/permissions.service';
import { LicenceAccessService } from '../licensing/licence-access.service';
import { Action, Condition, parseActions, parseConditions, requiredPermissions, Trigger } from './automation.rules';
import { matchingRecords, SourceRecord, startOfDay } from './automation.sources';
import { ActionResult, AutomationActions } from './automation.actions';

const PLAN_RANK: Record<string, number> = { FREE: 0, STARTER: 1, PROFESSIONAL: 2, ENTERPRISE: 3 };
const MAX_ATTEMPTS = 3;
const STALE_CLAIM_MS = 15 * 60 * 1000;
const FIRST_RUN_MS = 60_000;

const fromEnv = (name: string, dflt: number, min: number) => {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n >= min ? n : dflt;
};

export interface Rule {
  id: string;
  organizationId: string;
  name: string;
  trigger: Trigger;
  conditions: unknown;
  actions: unknown;
  isActive: boolean;
  activatedAt: Date | null;
  activatedById: string | null;
  createdById: string;
  lastRunAt: Date | null;
}

export interface Config { trigger: Trigger; conditions: Condition[]; actions: Action[] }

@Injectable()
export class AutomationEngine implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AutomationEngine.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private stopped = false;

  constructor(
    private prisma: PrismaService,
    private permissions: PermissionsService,
    private licence: LicenceAccessService,
    private actions: AutomationActions,
  ) {}

  private get db(): any {
    return this.prisma;
  }

  // ── Timer ─────────────────────────────────────────────────

  enabled() {
    return (process.env.AUTOMATION_ENGINE ?? '').toLowerCase() !== 'off';
  }

  intervalSeconds() {
    return fromEnv('AUTOMATION_INTERVAL_SECONDS', 300, 30);
  }

  private limits() {
    return {
      perRuleRun: fromEnv('AUTOMATION_MAX_PER_RULE_RUN', 25, 1),
      perRuleDay: fromEnv('AUTOMATION_MAX_PER_RULE_DAY', 100, 1),
      perCycle: fromEnv('AUTOMATION_MAX_PER_CYCLE', 200, 1),
    };
  }

  onApplicationBootstrap() {
    if (!this.enabled() || process.env.NODE_ENV === 'test') return;
    this.schedule(Math.min(FIRST_RUN_MS, this.intervalSeconds() * 1000));
  }

  onModuleDestroy() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  /** The next cycle is only booked when this one ends, so two never overlap. */
  private schedule(ms: number) {
    this.timer = setTimeout(() => {
      this.tick()
        .catch((e) => this.logger.error(`Automation cycle failed: ${e?.message}`))
        .finally(() => { if (!this.stopped) this.schedule(this.intervalSeconds() * 1000); });
    }, ms);
    this.timer.unref?.();
  }

  // ── Cycle ─────────────────────────────────────────────────

  async tick(now = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      await this.closeInterrupted(now);
      const rules: Rule[] = await this.db.automationRule.findMany({
        where: { isActive: true, activatedAt: { not: null }, trigger: { not: 'MANUAL' } },
        // the one waiting longest goes first
        orderBy: { lastCheckedAt: { sort: 'asc', nulls: 'first' } },
      });
      const eligible = new Map<string, boolean>();
      let done = 0;
      for (const rule of rules) {
        if (done >= this.limits().perCycle) break;
        try {
          if (!eligible.has(rule.organizationId)) eligible.set(rule.organizationId, await this.eligible(rule.organizationId));
          done += await this.runRule(rule, now, eligible.get(rule.organizationId), this.limits().perCycle - done);
        } catch (e: any) {
          this.logger.error(`Automation rule ${rule.id} failed: ${e?.message}`);
        }
      }
      return done;
    } finally {
      this.running = false;
    }
  }

  /** Whether the organisation's plan and licence include automations today. */
  async eligible(organizationId: string): Promise<boolean> {
    if (!(await this.planAllows(organizationId))) return false;
    if (this.licence.enforced() && (await this.licence.accessFor(organizationId)).level !== 'FULL') return false;
    return true;
  }

  /**
   * The only place here that reads the plan. The cycle has no request, so no guard covers it: when the app gets a
   * single access rule (plan, extra modules, add-ons and exceptions), this method must ask that rule instead.
   */
  private async planAllows(organizationId: string): Promise<boolean> {
    const [flag, org] = await Promise.all([
      this.db.planFeatureFlag.findUnique({ where: { key: 'automation' }, select: { isActive: true, requiredPlan: true } }),
      this.db.organization.findUnique({ where: { id: organizationId }, select: { isActive: true, plan: true, isDemoMode: true } }),
    ]);
    if (!org?.isActive || flag?.isActive === false) return false;
    // as on the screen: a demonstration organisation sees everything and an unknown plan (CUSTOM) is never locked
    return org.isDemoMode || !flag || !(org.plan in PLAN_RANK) || PLAN_RANK[org.plan] >= PLAN_RANK[flag.requiredPlan];
  }

  private async runRule(rule: Rule, now: Date, eligible: boolean, budget: number): Promise<number> {
    // While the organisation may not use automations, what comes up is noted as seen: nothing piles up to be done later.
    if (!eligible) {
      await this.baseline(rule, this.storedConditions(rule), now, rule.activatedAt);
      await this.db.automationRule.update({ where: { id: rule.id }, data: { lastCheckedAt: now } });
      return 0;
    }

    const actorId = rule.activatedById ?? rule.createdById;
    let config: Config;
    try {
      config = this.parse(rule.trigger, rule.conditions, rule.actions);
      await this.assertUsable(rule.organizationId, actorId, config, true);
    } catch (e: any) {
      if (!(e instanceof HttpException)) throw e;
      await this.pause(rule, e.message);
      return 0;
    }

    const { perRuleRun, perRuleDay } = this.limits();
    const today = await this.db.automationOccurrence.count({
      where: { automationRuleId: rule.id, status: { not: 'BASELINE' }, createdAt: { gte: startOfDay(now) } },
    });
    const room = Math.max(0, Math.min(perRuleRun, perRuleDay - today, budget));
    let used = 0;
    let waiting = false;

    const retries = await this.db.automationOccurrence.findMany({
      where: { automationRuleId: rule.id, status: 'RETRY' },
      orderBy: { createdAt: 'asc' },
      take: Math.min(perRuleRun, budget),
    });
    for (const occurrence of retries) {
      const claimed = await this.db.automationOccurrence.updateMany({
        where: { id: occurrence.id, status: 'RETRY' },
        data: { status: 'CLAIMED' },
      });
      if (claimed.count) await this.run(rule, config.actions, actorId, occurrence, occurrence.source as SourceRecord, now);
    }

    for await (const page of matchingRecords(this.db, rule.organizationId, rule.trigger, config.conditions, { now, since: rule.activatedAt })) {
      if (!page.length) continue;
      const seen = new Set(
        (await this.db.automationOccurrence.findMany({
          where: { automationRuleId: rule.id, key: { in: page.map((r) => r.key) } },
          select: { key: true },
        })).map((o: { key: string }) => o.key),
      );
      for (const record of page) {
        if (seen.has(record.key)) continue;
        seen.add(record.key);
        if (used >= room) { waiting = true; break; }
        // switched off or changed while this cycle was going
        if (!(await this.stillArmed(rule))) return used;
        const occurrence = await this.claim(rule, record, now);
        if (!occurrence) continue;
        await this.run(rule, config.actions, actorId, occurrence, record, now);
        used++;
      }
      if (waiting) break;
    }

    await this.db.automationRule.update({
      where: { id: rule.id },
      data: { lastCheckedAt: now, limitHitAt: waiting && today + used >= perRuleDay ? now : null },
    });
    return used;
  }

  private async stillArmed(rule: Rule) {
    return !!(await this.db.automationRule.findFirst({
      where: { id: rule.id, isActive: true, activatedAt: rule.activatedAt },
      select: { id: true },
    }));
  }

  /** Takes the occurrence for this instance; null when another already has it. */
  private async claim(rule: Rule, record: SourceRecord, now: Date) {
    try {
      return await this.db.automationOccurrence.create({
        data: {
          automationRuleId: rule.id,
          organizationId: rule.organizationId,
          key: record.key,
          status: 'CLAIMED',
          source: record,
          createdAt: now,
        },
      });
    } catch (e: any) {
      if (e?.code === 'P2002') return null;
      throw e;
    }
  }

  private async run(
    rule: Rule, actions: Action[], actorId: string, occurrence: any, record: SourceRecord, now: Date,
  ): Promise<ActionResult[]> {
    const fromAutomation = (record.kind === 'TASK' || record.kind === 'APPROVAL')
      && !!(await this.db.automationOccurrence.findFirst({
        where: { organizationId: rule.organizationId, createdIds: { has: record.id } },
        select: { id: true },
      }));
    const ctx = { organizationId: rule.organizationId, rule, actorId, fromAutomation, now };
    const done = new Set<number>(occurrence.doneActions ?? []);
    const createdIds: string[] = [...(occurrence.createdIds ?? [])];
    const results: ActionResult[] = [];
    let again = false;

    for (let i = 0; i < actions.length; i++) {
      if (done.has(i)) continue;
      let result: ActionResult;
      let transient = false;
      try {
        result = await this.actions.execute(ctx, actions[i], record);
      } catch (e: any) {
        if (e instanceof HttpException) {
          // refused by the module that owns the record, in its own words
          result = { type: actions[i].type, status: 'failed', code: 'REFUSED', params: { reason: e.message } };
        } else {
          this.logger.error(`Automation rule ${rule.id}, action ${actions[i].type}: ${e?.message}`);
          result = { type: actions[i].type, status: 'failed', code: 'UNEXPECTED' };
          transient = true;
        }
      }
      results.push(result);
      if (result.createdId) createdIds.push(result.createdId);
      if (transient) again = true;
      else done.add(i);
      // written action by action, so that another attempt never repeats what was already done
      await this.db.automationOccurrence.update({
        where: { id: occurrence.id },
        data: { doneActions: [...done], createdIds },
      });
    }

    const attempts = (occurrence.attempts ?? 0) + 1;
    const willRetry = again && attempts < MAX_ATTEMPTS && rule.trigger !== 'MANUAL';
    const failed = results.filter((r) => r.status === 'failed');
    await this.db.automationOccurrence.update({
      where: { id: occurrence.id },
      data: { attempts, status: willRetry ? 'RETRY' : failed.length ? 'FAILED' : 'DONE' },
    });
    await this.db.automationLog.create({
      data: {
        automationRuleId: rule.id,
        success: failed.length === 0,
        result: {
          source: { kind: record.kind, title: record.title },
          actions: results.map(({ createdId: _createdId, ...r }) => r),
          ...(willRetry ? { willRetry: true } : {}),
        },
        errorMessage: failed.length ? failed.map((r) => `${r.type}: ${r.code}`).join('; ') : null,
      },
    });
    await this.db.automationRule.update({
      where: { id: rule.id },
      data: { lastRunAt: now, ...(attempts === 1 ? { runCount: { increment: 1 } } : {}) },
    });
    return results;
  }

  /** An instance that stopped half way leaves its line taken: it is said, not silently repeated. */
  private async closeInterrupted(now: Date) {
    const stuck = await this.db.automationOccurrence.findMany({
      where: { status: 'CLAIMED', updatedAt: { lt: new Date(now.getTime() - STALE_CLAIM_MS) } },
      take: 100,
    });
    for (const occurrence of stuck) {
      const closed = await this.db.automationOccurrence.updateMany({
        where: { id: occurrence.id, status: 'CLAIMED' },
        data: { status: 'FAILED' },
      });
      if (!closed.count) continue;
      const source = occurrence.source as SourceRecord | null;
      await this.db.automationLog.create({
        data: {
          automationRuleId: occurrence.automationRuleId,
          success: false,
          result: { note: 'INTERRUPTED', ...(source ? { source: { kind: source.kind, title: source.title } } : {}) },
          errorMessage: 'INTERRUPTED',
        },
      });
    }
  }

  /** The rule can no longer run as configured: it stops until somebody switches it on again, and says why. */
  private async pause(rule: Rule, reason: string) {
    const paused = await this.db.automationRule.updateMany({
      where: { id: rule.id, activatedAt: rule.activatedAt },
      data: { activatedAt: null },
    });
    if (!paused.count) return;
    await this.db.automationLog.create({
      data: { automationRuleId: rule.id, success: false, result: { note: 'PAUSED', reason }, errorMessage: reason },
    });
  }

  // ── Used by the service ───────────────────────────────────

  parse(trigger: Trigger, conditions: unknown, actions: unknown): Config {
    return { trigger, conditions: parseConditions(trigger, conditions), actions: parseActions(trigger, actions) };
  }

  private storedConditions(rule: Rule): Config {
    return { trigger: rule.trigger, conditions: parseConditions(rule.trigger, rule.conditions), actions: [] };
  }

  /**
   * Everything the rule refers to must still be there, and whoever it acts for must be allowed to do it.
   * While running, one recipient who left does not stop the others.
   */
  async assertUsable(organizationId: string, actorId: string, config: Config, running = false) {
    const active = (ids: string[]) => ids.length
      ? this.db.user.count({ where: { id: { in: ids }, organizationId, status: 'ACTIVE', role: { not: 'SUPPORT' } } })
      : 0;
    const gone = () => new BadRequestException('Uma ou mais pessoas escolhidas não estão ativas na organização');

    if (!(await active([actorId]))) {
      throw new ForbiddenException('Quem ativou a regra já não está ativo ou já não tem permissão: ative-a novamente');
    }
    const permissions = await this.permissions.getUserPermissions(actorId);
    for (const [module, level] of requiredPermissions(config.trigger, config.actions)) {
      if ((permissions[module] ?? 0) < level) {
        throw new ForbiddenException(running
          ? 'Quem ativou a regra já não está ativo ou já não tem permissão: ative-a novamente'
          : 'Não tem permissão sobre os registos que esta automação usa ou altera');
      }
    }

    const projects = new Set<string>();
    for (const c of config.conditions) {
      if (c.field === 'projectId') projects.add(c.value);
      if (c.field === 'formId' && !(await this.db.intakeForm.count({ where: { id: c.value, organizationId } }))) {
        throw new BadRequestException('Formulário inválido');
      }
    }
    for (const { type, params } of config.actions) {
      if (params.projectId) projects.add(params.projectId);
      let people: string[] = [];
      if (type === 'CREATE_TASK' && params.assignee && params.assignee !== 'owner') people = [params.assignee];
      if (type === 'ASSIGN_USER') people = [params.userId];
      if (type === 'CREATE_APPROVAL') people = params.approverIds;
      if (type === 'SEND_NOTIFICATION') {
        const some = await active(params.userIds);
        if (!running && some < params.userIds.length) throw gone();
        if (running && !some && !params.roles.length && !params.recordOwner) throw gone();
      }
      if (people.length && (await active(people)) < people.length) throw gone();
    }
    if (projects.size && (await this.db.project.count({ where: { id: { in: [...projects] }, organizationId } })) < projects.size) {
      throw new BadRequestException('Projeto inválido');
    }
  }

  /**
   * Notes everything that meets the rule at this moment as already seen, so that switching a rule on does not
   * act on the past. Returns how many records were noted.
   */
  async baseline(rule: Pick<Rule, 'id' | 'organizationId'>, config: Config, now: Date, since: Date | null = now): Promise<number> {
    let count = 0;
    for await (const page of matchingRecords(this.db, rule.organizationId, config.trigger, config.conditions, { now, since })) {
      if (!page.length) continue;
      const written = await this.db.automationOccurrence.createMany({
        data: page.map((r) => ({
          automationRuleId: rule.id,
          organizationId: rule.organizationId,
          key: r.key,
          status: 'BASELINE',
          createdAt: now,
        })),
        skipDuplicates: true,
      });
      count += written.count;
    }
    return count;
  }

  /** How many records meet the conditions today. */
  async countMatching(organizationId: string, config: Config, now = new Date()): Promise<number> {
    let count = 0;
    for await (const page of matchingRecords(this.db, organizationId, config.trigger, config.conditions, { now, since: null })) {
      count += page.length;
    }
    return count;
  }

  /** "Run" button of a manual rule: the person who presses it is the one acting. */
  async runManual(rule: Rule, userId: string, now = new Date()) {
    if (rule.trigger !== 'MANUAL') throw new BadRequestException('Só as regras de acionamento manual podem ser executadas à mão');
    if (!rule.isActive) throw new BadRequestException('Ative a regra antes de a executar');
    const config = this.parse(rule.trigger, rule.conditions, rule.actions);
    if (!config.actions.length) throw new BadRequestException('Acrescente pelo menos uma ação antes de ativar a regra');
    await this.assertUsable(rule.organizationId, userId, config);
    if (!(await this.eligible(rule.organizationId))) {
      throw new ForbiddenException('As automações não estão disponíveis no plano ou na licença desta organização');
    }
    // two presses at the same moment: only one gets through
    const turn = await this.db.automationRule.updateMany({
      where: { id: rule.id, lastRunAt: rule.lastRunAt },
      data: { lastRunAt: now },
    });
    if (!turn.count) throw new BadRequestException('A regra já está a ser executada');

    const record: SourceRecord = { key: `manual:${randomUUID()}`, kind: 'MANUAL', id: null, title: rule.name };
    const occurrence = await this.claim(rule, record, now);
    const results = await this.run(rule, config.actions, userId, occurrence, record, now);
    return {
      success: results.every((r) => r.status !== 'failed'),
      actions: results.map(({ createdId: _createdId, ...r }) => r),
    };
  }
}
