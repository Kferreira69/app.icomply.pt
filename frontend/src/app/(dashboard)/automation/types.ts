// What the API sends: the catalogue of what each trigger accepts, and the rules.

export type ConditionDef = {
  field: string;
  operator: string;
  kind: 'int' | 'text' | 'enum' | 'multi' | 'project' | 'form';
  min?: number;
  max?: number;
  default?: number;
  options?: string[];
};

export type TriggerDef = {
  conditions: ConditionDef[];
  actions: string[];
  hasOwner: boolean;
  hasProject: boolean;
  event: boolean;
};

export type Person = { id: string; firstName: string; lastName: string };

export type Options = {
  triggers: Record<string, TriggerDef>;
  roles: string[];
  people: Person[];
  projects: { id: string; name: string }[];
  forms: { id: string; title: string }[];
};

export type Action = { type: string; params: Record<string, any> };
export type Condition = { field: string; operator: string; value: any };
export type RuleState = 'ACTIVE' | 'INACTIVE' | 'NEEDS_ACTIVATION';

export type Rule = {
  id: string;
  name: string;
  description?: string | null;
  trigger: string;
  conditions: Condition[];
  actions: Action[];
  state: RuleState;
  runCount: number;
  lastRunAt?: string | null;
  lastCheckedAt?: string | null;
  limitHitAt?: string | null;
};

/** A rule not yet saved (a ready-made example). */
export type Draft = Pick<Rule, 'name' | 'description' | 'trigger' | 'conditions' | 'actions'>;

export const personName = (p: Person) => `${p.firstName} ${p.lastName}`.trim();

export const newAction = (type: string): Action => {
  const params: Record<string, Record<string, any>> = {
    CREATE_TASK: { projectId: '', title: '', description: '', priority: 'MEDIUM', dueInDays: 7, assignee: '' },
    SEND_NOTIFICATION: { title: '', message: '', userIds: [], roles: [], recordOwner: false },
    UPDATE_RAG_STATUS: { status: 'AMBER', projectId: '' },
    ASSIGN_USER: { userId: '', overwrite: false },
    CREATE_APPROVAL: { title: '', description: '', approverIds: [], threshold: 1, dueInDays: '' },
  };
  return { type, params: { ...params[type] } };
};

/** Fills the form from a stored action, including those written by the first version of this screen. */
export const toFormAction = (stored: Action): Action => {
  const base = newAction(stored.type);
  const p: Record<string, any> = stored.params ?? {};
  const params = { ...base.params };
  for (const key of Object.keys(params)) if (p[key] !== undefined && p[key] !== null) params[key] = p[key];
  if (stored.type === 'CREATE_TASK') {
    params.title ||= p.message ?? '';
    params.assignee ||= p.assignTo ?? '';
  }
  if (stored.type === 'SEND_NOTIFICATION' && !params.roles.length && p.role) params.roles = [p.role];
  return { type: stored.type, params };
};
