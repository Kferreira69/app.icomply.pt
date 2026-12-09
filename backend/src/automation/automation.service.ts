import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { AutomationTrigger } from '../generated/prisma/client';
import { boolStrict, oneOf, required, text } from '../common/utils/input';
import { activePeople } from '../common/utils/people';
import { requestedLanguage } from '../common/i18n/language';
import { translateMessage } from '../common/i18n/errors/translate';
import { CATALOG, NOTIFY_ROLES, parseActions, parseConditions, Trigger, TRIGGERS } from './automation.rules';
import { AutomationEngine, Config, Rule } from './automation.engine';

/**
 * INACTIVE: switched off. NEEDS_ACTIVATION: saved as on but never switched on by a person since the engine exists,
 * or stopped because it could no longer run; it does nothing. ACTIVE: runs.
 */
export type RuleState = 'INACTIVE' | 'NEEDS_ACTIVATION' | 'ACTIVE';

export const ruleState = (r: { isActive: boolean; activatedAt: Date | null; trigger: string }): RuleState => {
  if (!r.isActive) return 'INACTIVE';
  return r.trigger === 'MANUAL' || r.activatedAt ? 'ACTIVE' : 'NEEDS_ACTIVATION';
};

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);

@Injectable()
export class AutomationService {
  constructor(
    private prisma: PrismaService,
    private engine: AutomationEngine,
  ) {}

  // Only these fields can be written from a request. organizationId, createdById, runCount, lastRunAt,
  // activatedAt and the rest of the body are ignored.
  private changes(dto: any, current: { trigger: Trigger; conditions: unknown } | null) {
    const creating = !current;
    const data: any = {};
    if (creating || dto?.name !== undefined) data.name = required(dto?.name, 'Nome', 200);
    if (dto?.description !== undefined) data.description = text(dto.description, 2000);
    if (creating || dto?.trigger !== undefined) data.trigger = oneOf(dto?.trigger, TRIGGERS, 'Trigger') as AutomationTrigger;
    const trigger: Trigger = data.trigger ?? current.trigger;
    if (creating || dto?.conditions !== undefined) data.conditions = parseConditions(trigger, dto?.conditions);
    if (creating || dto?.actions !== undefined) data.actions = parseActions(trigger, dto?.actions);
    if (dto?.isActive !== undefined) data.isActive = boolStrict(dto.isActive, 'isActive');
    return data;
  }

  private includeExisting(dto: any, trigger: Trigger): boolean {
    if (dto?.includeExisting === undefined || dto.includeExisting === null) return false;
    return boolStrict(dto.includeExisting, 'includeExisting') && !CATALOG[trigger].event;
  }

  /**
   * Switches a rule on from this moment. What already meets the conditions is noted as seen, unless the person
   * asked for it to be acted on too; events (forms, approvals) only count from now.
   */
  private async arm(
    rule: { id: string; organizationId: string }, config: Config, userId: string, includeExisting: boolean,
  ) {
    const now = new Date();
    if (includeExisting) {
      await this.prisma.automationOccurrence.deleteMany({ where: { automationRuleId: rule.id, status: 'BASELINE' } });
    } else {
      await this.engine.baseline(rule, config, now);
    }
    return this.prisma.automationRule.update({
      where: { id: rule.id },
      data: { isActive: true, activatedAt: now, activatedById: userId, limitHitAt: null, lastCheckedAt: null },
    });
  }

  async create(organizationId: string, userId: string, dto: any) {
    const data = this.changes(dto, null);
    const activate = data.isActive !== false;
    const config: Config = { trigger: data.trigger, conditions: data.conditions, actions: data.actions };
    if (activate && !config.actions.length) throw new BadRequestException('Acrescente pelo menos uma ação antes de ativar a regra');
    await this.engine.assertUsable(organizationId, userId, config);
    const includeExisting = this.includeExisting(dto, config.trigger);

    // saved switched off first: the timer must not see it before the past is noted
    const rule = await this.prisma.automationRule.create({
      data: { ...data, isActive: false, organizationId, createdById: userId },
    });
    return activate ? this.arm(rule, config, userId, includeExisting) : rule;
  }

  private async findRule(id: string, organizationId: string): Promise<any> {
    const rule = await this.prisma.automationRule.findFirst({ where: { id, organizationId } });
    if (!rule) throw new NotFoundException('Automation rule not found');
    return rule;
  }

  async update(id: string, organizationId: string, userId: string, dto: any) {
    const rule = await this.findRule(id, organizationId);
    const data = this.changes(dto, rule);
    const trigger: Trigger = data.trigger ?? rule.trigger;

    // switching off needs nothing else to be right
    if (data.isActive === false) {
      return this.prisma.automationRule.update({ where: { id }, data: { ...data, activatedAt: null } });
    }

    const armed = rule.isActive && !!rule.activatedAt;
    const switchOn = data.isActive === true && !armed;
    const configSent = data.trigger !== undefined || data.conditions !== undefined || data.actions !== undefined;
    if (!switchOn && !configSent) {
      delete data.isActive;
      return this.prisma.automationRule.update({ where: { id }, data });
    }

    const config = this.engine.parse(trigger, data.conditions ?? rule.conditions, data.actions ?? rule.actions);
    const changedScope = trigger !== rule.trigger
      || (data.conditions !== undefined && !same(data.conditions, rule.conditions));
    const changed = changedScope || (data.actions !== undefined && !same(data.actions, rule.actions));
    if ((armed || switchOn) && !config.actions.length) {
      throw new BadRequestException('Acrescente pelo menos uma ação antes de ativar a regra');
    }
    if (switchOn || changed) await this.engine.assertUsable(organizationId, userId, config);
    const includeExisting = this.includeExisting(dto, trigger);
    delete data.isActive;

    // Switched on now, or watching something different: starts again from this moment.
    if (switchOn || (armed && changedScope)) {
      await this.prisma.automationRule.update({ where: { id }, data: { ...data, activatedAt: null } });
      return this.arm(rule, config, userId, includeExisting);
    }
    return this.prisma.automationRule.update({
      where: { id },
      // whoever last changed what it does is who it now acts for
      data: { ...data, ...(armed && changed ? { activatedById: userId } : {}) },
    });
  }

  async findAll(organizationId: string) {
    const rules = await this.prisma.automationRule.findMany({
      where: { organizationId },
      include: {
        createdBy: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { logs: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rules.map((r: any) => ({ ...r, state: ruleState(r) }));
  }

  async remove(id: string, organizationId: string) {
    await this.findRule(id, organizationId);
    await this.prisma.automationRule.delete({ where: { id } });
    return { success: true };
  }

  async getLogs(id: string, organizationId: string, acceptLanguage?: string) {
    await this.findRule(id, organizationId);
    const logs: any[] = await this.prisma.automationLog.findMany({
      where: { automationRuleId: id },
      orderBy: { triggeredAt: 'desc' },
      take: 50,
    });
    const lang = requestedLanguage(acceptLanguage);
    const say = (message: string) => translateMessage(message, lang);
    // reasons written by the modules themselves are put in the reader's language on the way out
    return logs.map((log) => {
      const result = log.result;
      if (!result || Array.isArray(result)) return log;
      return {
        ...log,
        result: {
          ...result,
          ...(result.reason ? { reason: say(result.reason) } : {}),
          ...(result.actions
            ? {
              actions: result.actions.map((a: any) =>
                (a.params?.reason ? { ...a, params: { ...a.params, reason: say(a.params.reason) } } : a)),
            }
            : {}),
        },
      };
    });
  }

  async triggerManual(id: string, organizationId: string, userId: string) {
    const rule = await this.findRule(id, organizationId);
    return this.engine.runManual(rule as Rule, userId);
  }

  async getSummary(organizationId: string) {
    const [total, active, needsActivation, recentLogs, eligible] = await Promise.all([
      this.prisma.automationRule.count({ where: { organizationId } }),
      this.prisma.automationRule.count({
        where: { organizationId, isActive: true, OR: [{ activatedAt: { not: null } }, { trigger: 'MANUAL' }] },
      }),
      this.prisma.automationRule.count({
        where: { organizationId, isActive: true, activatedAt: null, trigger: { not: 'MANUAL' } },
      }),
      this.prisma.automationLog.count({
        where: {
          rule: { organizationId },
          triggeredAt: { gte: new Date(Date.now() - 7 * 24 * 3600 * 1000) },
        },
      }),
      this.engine.eligible(organizationId),
    ]);
    return {
      total,
      active,
      needsActivation,
      inactive: total - active - needsActivation,
      triggersLast7Days: recentLogs,
      engine: { running: this.engine.enabled(), eligible, intervalSeconds: this.engine.intervalSeconds() },
    };
  }

  /** What the screen needs to build a rule: the catalogue and the choices of this organisation. */
  async options(organizationId: string) {
    const [people, projects, forms] = await Promise.all([
      activePeople(this.prisma, organizationId),
      this.prisma.project.findMany({
        where: { organizationId, status: { not: 'ARCHIVED' } },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.intakeForm.findMany({
        where: { organizationId },
        select: { id: true, title: true },
        orderBy: { title: 'asc' },
      }),
    ]);
    return { triggers: CATALOG, roles: NOTIFY_ROLES, people, projects, forms };
  }

  /** How many records already meet the conditions, shown before switching a rule on. */
  async preview(organizationId: string, userId: string, dto: any) {
    const trigger = oneOf(dto?.trigger, TRIGGERS, 'Trigger') as Trigger;
    const conditions = parseConditions(trigger, dto?.conditions);
    // only someone allowed to see those records learns how many there are
    await this.engine.assertUsable(organizationId, userId, { trigger, conditions, actions: [] });
    if (CATALOG[trigger].event || trigger === 'MANUAL') return { count: null };
    return { count: await this.engine.countMatching(organizationId, { trigger, conditions, actions: [] }) };
  }
}
