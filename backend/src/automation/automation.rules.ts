// What a rule may be made of: for each trigger, the conditions it understands and the actions that make sense on
// the record it brings. The screen is built from this catalogue and the API refuses anything outside it.
import { BadRequestException } from '@nestjs/common';
import { intBetween, oneOf, required, text, textList, boolStrict } from '../common/utils/input';

export const TRIGGERS = [
  'RISK_SCORE_HIGH', 'AUDIT_DUE_SOON', 'CONTROL_EXPIRING', 'CAPA_OVERDUE',
  'TASK_OVERDUE', 'FORM_SUBMITTED', 'APPROVAL_RESOLVED', 'MANUAL',
] as const;
export type Trigger = (typeof TRIGGERS)[number];

export const ACTION_TYPES = ['CREATE_TASK', 'SEND_NOTIFICATION', 'UPDATE_RAG_STATUS', 'ASSIGN_USER', 'CREATE_APPROVAL'] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

export const MAX_CONDITIONS = 20;
export const MAX_ACTIONS = 10;
export const MAX_PEOPLE = 20;
const MAX_JSON_CHARS = 5000; // per condition / action

export const NOTIFY_ROLES = [
  'ADMIN', 'CISO', 'COMPLIANCE_MANAGER', 'CONSULTANT', 'INTERNAL_AUDITOR',
  'EXTERNAL_AUDITOR', 'LEGAL', 'HEAD_RH', 'TECNICO_IT', 'VIEWER',
] as const;
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
const RAG = ['RED', 'AMBER', 'GREEN'] as const;
const AUDIT_TYPES = ['INTERNAL', 'EXTERNAL', 'CERTIFICATION', 'SURVEILLANCE'] as const;
const DOMAINS = [
  'SECURITY', 'PRIVACY', 'AI_GOVERNANCE', 'ETHICS_SPEAKUP', 'WORKFORCE', 'THIRD_PARTY', 'AUDIT_ASSURANCE',
  'REGULATORY_CHANGE', 'AML_FINANCIAL', 'ESG', 'DATA_RECORDS', 'RESILIENCE', 'QUALITY', 'CORPORATE',
] as const;
const APPROVAL_ENTITIES = [
  'POLICY', 'CAPA', 'AUDIT', 'RISK', 'BOARD_REPORT', 'SOA_STATEMENT', 'EVIDENCE', 'PROJECT', 'DOCUMENT',
] as const;

export interface ConditionDef {
  field: string;
  operator: 'gte' | 'lte' | 'eq' | 'in';
  kind: 'int' | 'text' | 'enum' | 'multi' | 'project' | 'form';
  min?: number;
  max?: number;
  default?: number;
  options?: readonly string[];
}

export interface TriggerDef {
  conditions: ConditionDef[];
  actions: ActionType[];
  /** The record has a person in charge who can be notified or given the follow-up task. */
  hasOwner: boolean;
  /** The record belongs to a project, so "the record's project" can be chosen for the RAG status. */
  hasProject: boolean;
  /** Something that happens once (not a state the record is in): only what happens after activation counts. */
  event: boolean;
  /** Module whose records the rule reads (and writes, when it assigns somebody). */
  module: string | null;
}

const daysBefore = (dflt: number): ConditionDef => ({ field: 'daysBefore', operator: 'lte', kind: 'int', min: 1, max: 365, default: dflt });
const daysOverdue: ConditionDef = { field: 'daysOverdue', operator: 'gte', kind: 'int', min: 0, max: 365, default: 0 };

export const CATALOG: Record<Trigger, TriggerDef> = {
  RISK_SCORE_HIGH: {
    conditions: [
      { field: 'score', operator: 'gte', kind: 'int', min: 1, max: 25, default: 12 },
      { field: 'category', operator: 'eq', kind: 'text' },
    ],
    actions: ['CREATE_TASK', 'SEND_NOTIFICATION', 'ASSIGN_USER', 'CREATE_APPROVAL', 'UPDATE_RAG_STATUS'],
    hasOwner: true, hasProject: true, event: false, module: 'risks',
  },
  AUDIT_DUE_SOON: {
    conditions: [daysBefore(14), { field: 'auditType', operator: 'eq', kind: 'enum', options: AUDIT_TYPES }],
    actions: ['CREATE_TASK', 'SEND_NOTIFICATION', 'ASSIGN_USER', 'CREATE_APPROVAL', 'UPDATE_RAG_STATUS'],
    hasOwner: false, hasProject: true, event: false, module: 'audits',
  },
  CONTROL_EXPIRING: {
    conditions: [daysBefore(30), { field: 'domain', operator: 'eq', kind: 'enum', options: DOMAINS }],
    actions: ['CREATE_TASK', 'SEND_NOTIFICATION', 'ASSIGN_USER', 'UPDATE_RAG_STATUS'],
    hasOwner: false, hasProject: false, event: false, module: 'soa',
  },
  CAPA_OVERDUE: {
    conditions: [daysOverdue],
    actions: ['CREATE_TASK', 'SEND_NOTIFICATION', 'ASSIGN_USER', 'CREATE_APPROVAL', 'UPDATE_RAG_STATUS'],
    hasOwner: true, hasProject: false, event: false, module: 'capa',
  },
  TASK_OVERDUE: {
    conditions: [
      daysOverdue,
      { field: 'priority', operator: 'in', kind: 'multi', options: PRIORITIES },
      { field: 'projectId', operator: 'eq', kind: 'project' },
    ],
    actions: ['SEND_NOTIFICATION', 'CREATE_TASK', 'ASSIGN_USER', 'UPDATE_RAG_STATUS'],
    hasOwner: true, hasProject: true, event: false, module: 'tasks',
  },
  FORM_SUBMITTED: {
    conditions: [{ field: 'formId', operator: 'eq', kind: 'form' }],
    actions: ['CREATE_APPROVAL', 'CREATE_TASK', 'SEND_NOTIFICATION', 'UPDATE_RAG_STATUS'],
    hasOwner: false, hasProject: false, event: true, module: null,
  },
  APPROVAL_RESOLVED: {
    conditions: [
      { field: 'status', operator: 'eq', kind: 'enum', options: ['APPROVED', 'REJECTED'] },
      { field: 'entityType', operator: 'eq', kind: 'enum', options: APPROVAL_ENTITIES },
    ],
    actions: ['CREATE_TASK', 'SEND_NOTIFICATION', 'CREATE_APPROVAL', 'UPDATE_RAG_STATUS'],
    // the person in charge is whoever asked for the approval
    hasOwner: true, hasProject: false, event: true, module: 'approvals',
  },
  MANUAL: {
    conditions: [],
    actions: ['CREATE_TASK', 'SEND_NOTIFICATION', 'UPDATE_RAG_STATUS'],
    hasOwner: false, hasProject: false, event: false, module: null,
  },
};

export interface Condition { field: string; operator: string; value: any }
export interface Action { type: ActionType; params: Record<string, any> }

/** Plain JSON object (not an array, not null) with a size cap. */
function jsonObject(v: unknown, label: string): Record<string, any> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new BadRequestException(`${label} inválido`);
  if (JSON.stringify(v).length > MAX_JSON_CHARS) throw new BadRequestException(`${label} demasiado grande`);
  return v as Record<string, any>;
}

const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

export function parseConditions(trigger: Trigger, input: unknown): Condition[] {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) throw new BadRequestException('conditions deve ser uma lista');
  if (input.length > MAX_CONDITIONS) throw new BadRequestException(`No máximo ${MAX_CONDITIONS} condições`);
  const seen = new Set<string>();
  const out: Condition[] = [];
  for (const raw of input) {
    const c = jsonObject(raw, 'Condição');
    const def = CATALOG[trigger].conditions.find((d) => d.field === c.field);
    if (!def || (c.operator !== undefined && c.operator !== def.operator)) {
      throw new BadRequestException('Esta condição não é suportada por este gatilho');
    }
    if (seen.has(def.field)) throw new BadRequestException('Há uma condição repetida');
    seen.add(def.field);
    // A field left empty on the screen is "no condition".
    if (empty(c.value)) continue;
    let value: any;
    if (def.kind === 'int') value = intBetween(c.value, def.min, def.max, 'Valor da condição');
    else if (def.kind === 'enum') value = oneOf(c.value, def.options, 'Valor da condição');
    else if (def.kind === 'multi') {
      value = [...new Set(textList(c.value, 'Valor da condição', 20, 40))];
      for (const v of value) oneOf(v, def.options, 'Valor da condição');
    } else value = required(c.value, 'Valor da condição', 200);
    out.push({ field: def.field, operator: def.operator, value });
  }
  return out;
}

/** The value of a condition, or the default of the trigger when it was not set. */
export function conditionValue(trigger: Trigger, conditions: Condition[], field: string): any {
  const set = conditions.find((c) => c.field === field);
  return set ? set.value : CATALOG[trigger].conditions.find((d) => d.field === field)?.default;
}

const idList = (v: unknown, label: string): string[] =>
  empty(v) ? [] : [...new Set(textList(v, label, MAX_PEOPLE, 100))];

const days = (v: unknown, dflt: number | null): number | null =>
  empty(v) ? dflt : intBetween(v, 0, 365, 'Prazo em dias');

/**
 * One action, with only the fields it uses. Rules saved by the first version of the screen kept the task title in
 * `message`, a single `role` and `assignTo`: they are read too, so that editing them does not start from nothing.
 */
function parseAction(trigger: Trigger, raw: unknown): Action {
  const action = jsonObject(raw, 'Ação');
  const type = oneOf(action.type, ACTION_TYPES, 'Tipo de ação') as ActionType;
  const def = CATALOG[trigger];
  if (!def.actions.includes(type)) {
    if (type === 'ASSIGN_USER') throw new BadRequestException('Este gatilho não tem um registo com responsável a atribuir');
    if (type === 'CREATE_APPROVAL') throw new BadRequestException('Este gatilho não tem um registo que possa ir a aprovação');
    throw new BadRequestException('Esta ação não está disponível para este gatilho');
  }
  const p = action.params === undefined || action.params === null ? {} : jsonObject(action.params, 'Parâmetros da ação');

  switch (type) {
    case 'CREATE_TASK': {
      const projectId = text(p.projectId, 100);
      if (!projectId) throw new BadRequestException('Escolha o projeto onde a tarefa é criada');
      let assignee = text(p.assignee ?? p.assignTo, 100);
      if (assignee === 'owner' && !def.hasOwner) throw new BadRequestException('Este gatilho não tem um registo com responsável a atribuir');
      assignee = assignee || null;
      return {
        type,
        params: {
          projectId,
          title: required(p.title ?? p.message, 'Título', 150),
          description: text(p.description, 2000),
          priority: empty(p.priority) ? 'MEDIUM' : oneOf(p.priority, PRIORITIES, 'Prioridade'),
          dueInDays: days(p.dueInDays, 7),
          assignee,
        },
      };
    }
    case 'SEND_NOTIFICATION': {
      const userIds = idList(p.userIds, 'Destinatários');
      const roles = empty(p.roles ?? p.role) ? [] : textList(p.roles ?? [p.role], 'Perfis', NOTIFY_ROLES.length, 40);
      for (const r of roles) oneOf(r, NOTIFY_ROLES, 'Perfil');
      const recordOwner = empty(p.recordOwner) ? false : boolStrict(p.recordOwner, 'recordOwner');
      if (recordOwner && !def.hasOwner) throw new BadRequestException('Este gatilho não tem um registo com responsável a atribuir');
      const message = required(p.message, 'Mensagem', 1000);
      if (!userIds.length && !roles.length && !recordOwner) throw new BadRequestException('Escolha pelo menos um destinatário');
      return { type, params: { title: text(p.title, 150), message, userIds, roles, recordOwner } };
    }
    case 'UPDATE_RAG_STATUS': {
      const projectId = text(p.projectId, 100);
      if (!projectId && !def.hasProject) throw new BadRequestException('Escolha o projeto cujo estado RAG é atualizado');
      return { type, params: { status: oneOf(p.status, RAG, 'Estado RAG'), projectId: projectId || null } };
    }
    case 'ASSIGN_USER': {
      const userId = text(p.userId, 100);
      if (!userId) throw new BadRequestException('Escolha a pessoa a atribuir');
      return { type, params: { userId, overwrite: empty(p.overwrite) ? false : boolStrict(p.overwrite, 'overwrite') } };
    }
    default: {
      const approverIds = idList(p.approverIds, 'Aprovadores');
      if (!approverIds.length) throw new BadRequestException('Pelo menos 1 aprovador é obrigatório');
      const threshold = empty(p.threshold) ? 1 : intBetween(p.threshold, 1, MAX_PEOPLE, 'Mínimo de aprovações');
      if (threshold > approverIds.length) throw new BadRequestException('O mínimo de aprovações não pode ser superior ao número de aprovadores');
      return {
        type,
        params: {
          title: required(p.title, 'Título', 150),
          description: text(p.description, 2000),
          approverIds,
          threshold,
          dueInDays: days(p.dueInDays, null),
        },
      };
    }
  }
}

export function parseActions(trigger: Trigger, input: unknown): Action[] {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) throw new BadRequestException('actions deve ser uma lista');
  if (input.length > MAX_ACTIONS) throw new BadRequestException(`No máximo ${MAX_ACTIONS} ações`);
  return input.map((a) => parseAction(trigger, a));
}

/** What a person must be allowed to do to make the rule do it for them. */
export function requiredPermissions(trigger: Trigger, actions: Action[]): Array<[string, number]> {
  const needs = new Map<string, number>();
  const need = (module: string | null, level: number) => {
    if (module) needs.set(module, Math.max(level, needs.get(module) ?? 0));
  };
  need(CATALOG[trigger].module, 1);
  for (const { type } of actions) {
    if (type === 'CREATE_TASK') need('tasks', 2);
    if (type === 'UPDATE_RAG_STATUS') need('projects', 2);
    if (type === 'CREATE_APPROVAL') need('approvals', 2);
    if (type === 'ASSIGN_USER') need(CATALOG[trigger].module, 2);
  }
  return [...needs];
}
