import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { AutomationTrigger } from '../generated/prisma/client';
import { boolStrict, oneOf, required, text } from '../common/utils/input';

const AUTOMATION_TRIGGERS = [
  'RISK_SCORE_HIGH', 'AUDIT_DUE_SOON', 'CONTROL_EXPIRING', 'CAPA_OVERDUE',
  'TASK_OVERDUE', 'FORM_SUBMITTED', 'APPROVAL_RESOLVED', 'MANUAL',
] as const;
const AUTOMATION_ACTION_TYPES = ['CREATE_TASK', 'SEND_NOTIFICATION', 'UPDATE_RAG_STATUS', 'ASSIGN_USER', 'CREATE_APPROVAL'] as const;
const MAX_CONDITIONS = 20;
const MAX_ACTIONS = 20;
const MAX_JSON_CHARS = 5000; // per condition / action

// Plain JSON object (not an array, not null) with a size cap.
function jsonObject(v: unknown, label: string): Record<string, any> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new BadRequestException(`${label} inválido`);
  if (JSON.stringify(v).length > MAX_JSON_CHARS) throw new BadRequestException(`${label} demasiado grande`);
  return v as Record<string, any>;
}

@Injectable()
export class AutomationService {
  constructor(private prisma: PrismaService) {}

  // Only these fields can be written from a request. organizationId, createdById, runCount, lastRunAt and the
  // rest of the body are ignored.
  private changes(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.name !== undefined) data.name = required(dto?.name, 'Nome', 200);
    if (dto?.description !== undefined) data.description = text(dto.description, 2000);
    if (creating || dto?.trigger !== undefined) data.trigger = oneOf(dto?.trigger, AUTOMATION_TRIGGERS, 'Trigger') as AutomationTrigger;
    if (dto?.conditions !== undefined) {
      if (!Array.isArray(dto.conditions)) throw new BadRequestException('conditions deve ser uma lista');
      if (dto.conditions.length > MAX_CONDITIONS) throw new BadRequestException(`No máximo ${MAX_CONDITIONS} condições`);
      data.conditions = dto.conditions.map((c: unknown) => jsonObject(c, 'Condição'));
    } else if (creating) {
      data.conditions = [];
    }
    if (dto?.actions !== undefined) {
      if (!Array.isArray(dto.actions)) throw new BadRequestException('actions deve ser uma lista');
      if (dto.actions.length > MAX_ACTIONS) throw new BadRequestException(`No máximo ${MAX_ACTIONS} ações`);
      data.actions = dto.actions.map((a: unknown) => {
        const action = jsonObject(a, 'Ação');
        oneOf(action.type, AUTOMATION_ACTION_TYPES, 'Tipo de ação');
        if (action.params !== undefined && action.params !== null) jsonObject(action.params, 'Parâmetros da ação');
        return action;
      });
    } else if (creating) {
      data.actions = [];
    }
    if (dto?.isActive !== undefined) data.isActive = boolStrict(dto.isActive, 'isActive');
    return data;
  }

  async create(organizationId: string, userId: string, dto: any) {
    return this.prisma.automationRule.create({
      data: { ...this.changes(dto, true), organizationId, createdById: userId },
    });
  }

  async findAll(organizationId: string) {
    return this.prisma.automationRule.findMany({
      where: { organizationId },
      include: {
        createdBy: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { logs: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async update(id: string, organizationId: string, dto: any) {
    const rule = await this.prisma.automationRule.findFirst({ where: { id, organizationId } });
    if (!rule) throw new NotFoundException('Automation rule not found');
    return this.prisma.automationRule.update({ where: { id }, data: this.changes(dto, false) });
  }

  async remove(id: string, organizationId: string) {
    const rule = await this.prisma.automationRule.findFirst({ where: { id, organizationId } });
    if (!rule) throw new NotFoundException('Automation rule not found');
    await this.prisma.automationRule.delete({ where: { id } });
    return { success: true };
  }

  async getLogs(id: string, organizationId: string) {
    const rule = await this.prisma.automationRule.findFirst({ where: { id, organizationId } });
    if (!rule) throw new NotFoundException('Automation rule not found');
    return this.prisma.automationLog.findMany({
      where: { automationRuleId: id },
      orderBy: { triggeredAt: 'desc' },
      take: 50,
    });
  }

  async triggerManual(id: string, organizationId: string) {
    const rule = await this.prisma.automationRule.findFirst({ where: { id, organizationId } });
    if (!rule) throw new NotFoundException('Automation rule not found');

    // Execute actions
    const result = await this.executeActions(rule.actions as any[], organizationId);

    await this.prisma.automationRule.update({
      where: { id },
      data: { lastRunAt: new Date(), runCount: { increment: 1 } },
    });

    await this.prisma.automationLog.create({
      data: {
        automationRuleId: id,
        success: result.success,
        result: result.details,
        errorMessage: result.error,
      },
    });

    return result;
  }

  async getSummary(organizationId: string) {
    const [total, active, recentLogs] = await Promise.all([
      this.prisma.automationRule.count({ where: { organizationId } }),
      this.prisma.automationRule.count({ where: { organizationId, isActive: true } }),
      this.prisma.automationLog.count({
        where: {
          rule: { organizationId },
          triggeredAt: { gte: new Date(Date.now() - 7 * 24 * 3600 * 1000) },
        },
      }),
    ]);
    return { total, active, inactive: total - active, triggersLast7Days: recentLogs };
  }

  private async executeActions(actions: any[], organizationId: string) {
    const details: any[] = [];
    try {
      for (const action of actions) {
        if (action.type === 'SEND_NOTIFICATION') {
          // Notifications are handled by notification service — log intent
          details.push({ type: action.type, status: 'queued', params: action.params });
        } else {
          details.push({ type: action.type, status: 'executed', params: action.params });
        }
      }
      return { success: true, details };
    } catch (e: any) {
      return { success: false, details, error: e.message };
    }
  }
}
