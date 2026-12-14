// A small in-memory stand-in for Prisma: enough of `where` to prove that the queries of the engine keep to one
// organisation and to the right records, and the unique (rule, key) constraint that idempotency rests on.
// Relations a query filters on are written inside the row (task.project, capa.createdBy, submission.form).

type Row = Record<string, any>;

const OPERATORS = ['equals', 'in', 'notIn', 'not', 'gte', 'gt', 'lt', 'lte', 'has', 'mode'];

function matches(row: Row, where: any): boolean {
  if (!where) return true;
  return Object.entries(where).every(([field, cond]: [string, any]) => {
    if (cond === undefined) return true;
    if (field === 'OR') return cond.some((w: any) => matches(row, w));
    if (field === 'rule') return matches(row.rule ?? {}, cond);
    if (field === 'userId_type') return matches(row, cond); // compound unique key
    const value = row[field];
    if (cond === null) return value === null || value === undefined;
    if (cond instanceof Date) return value instanceof Date && value.getTime() === cond.getTime();
    if (typeof cond !== 'object') return value === cond;
    const keys = Object.keys(cond);
    if (!keys.every((k) => OPERATORS.includes(k))) return matches(value ?? {}, cond);
    return keys.every((op) => {
      const arg = cond[op];
      switch (op) {
        case 'mode': return true;
        case 'equals': return cond.mode === 'insensitive' ? String(value).toLowerCase() === String(arg).toLowerCase() : value === arg;
        case 'in': return arg.includes(value);
        case 'notIn': return !arg.includes(value);
        case 'not': return arg === null ? value !== null && value !== undefined : value !== arg;
        case 'gte': return value !== null && value !== undefined && value >= arg;
        case 'gt': return value !== null && value !== undefined && value > arg;
        case 'lt': return value !== null && value !== undefined && value < arg;
        case 'lte': return value !== null && value !== undefined && value <= arg;
        case 'has': return (value ?? []).includes(arg);
        default: return false;
      }
    });
  });
}

let sequence = 0;
const nextId = (name: string) => `${name}-${String(++sequence).padStart(6, '0')}`;

function table(name: string, defaults: () => Row = () => ({}), unique?: (a: Row, b: Row) => boolean) {
  const rows: Row[] = [];
  const duplicate = (data: Row) => !!unique && rows.some((r) => unique(r, data));
  const insert = (data: Row) => {
    const row = { id: nextId(name), createdAt: new Date(), updatedAt: new Date(), ...defaults(), ...data };
    rows.push(row);
    return row;
  };
  const apply = (row: Row, data: Row) => {
    for (const [k, v] of Object.entries(data)) {
      if (v === undefined) continue;
      if (v && typeof v === 'object' && 'increment' in v) row[k] = (row[k] ?? 0) + (v as any).increment;
      else row[k] = v;
    }
    if (!('updatedAt' in data)) row.updatedAt = new Date();
    return row;
  };
  const copy = (r: Row | undefined) => (r ? { ...r } : null);
  return {
    rows,
    add: (...items: Row[]) => items.map(insert),
    findMany: async (args: any = {}) => {
      let out = rows.filter((r) => matches(r, args.where));
      const order = Array.isArray(args.orderBy) ? args.orderBy[0] : args.orderBy;
      if (order?.id) out = [...out].sort((a, b) => a.id.localeCompare(b.id));
      if (args.cursor) out = out.slice(out.findIndex((r) => r.id === args.cursor.id));
      if (args.skip) out = out.slice(args.skip);
      if (args.take) out = out.slice(0, args.take);
      return out.map((r) => ({ ...r }));
    },
    findFirst: async (args: any = {}) => copy(rows.find((r) => matches(r, args.where))),
    findUnique: async (args: any = {}) => copy(rows.find((r) => matches(r, args.where))),
    count: async (args: any = {}) => rows.filter((r) => matches(r, args.where)).length,
    create: async ({ data }: any) => {
      if (duplicate(data)) throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
      return { ...insert(data) };
    },
    createMany: async ({ data, skipDuplicates }: any) => {
      let count = 0;
      for (const item of data) {
        if (duplicate(item)) {
          if (skipDuplicates) continue;
          throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
        }
        insert(item);
        count++;
      }
      return { count };
    },
    update: async ({ where, data }: any) => {
      const row = rows.find((r) => matches(r, where));
      if (!row) throw Object.assign(new Error('Record not found'), { code: 'P2025' });
      return { ...apply(row, data) };
    },
    updateMany: async ({ where, data }: any) => {
      const found = rows.filter((r) => matches(r, where));
      found.forEach((r) => apply(r, data));
      return { count: found.length };
    },
    delete: async ({ where }: any) => rows.splice(rows.findIndex((r) => matches(r, where)), 1)[0],
    deleteMany: async ({ where }: any) => {
      const keep = rows.filter((r) => !matches(r, where));
      const count = rows.length - keep.length;
      rows.splice(0, rows.length, ...keep);
      return { count };
    },
  };
}

export function fakePrisma() {
  return {
    automationRule: table('rule', () => ({
      isActive: true, activatedAt: null, activatedById: null, lastRunAt: null, runCount: 0, lastCheckedAt: null, limitHitAt: null,
    })),
    automationOccurrence: table(
      'occ',
      () => ({ attempts: 0, doneActions: [], createdIds: [], source: null }),
      (a, b) => a.automationRuleId === b.automationRuleId && a.key === b.key,
    ),
    automationLog: table('log', () => ({ triggeredAt: new Date() })),
    organization: table('org'),
    planFeatureFlag: table('flag'),
    featureFlag: table('grant'),
    whistleblowReport: table('report'),
    dataSubjectRequest: table('dsar'),
    user: table('user', () => ({ status: 'ACTIVE', role: 'ADMIN', permissions: [], orgRoleId: null, notificationSettings: null })),
    project: table('project', () => ({ status: 'ACTIVE', ragStatus: null })),
    task: table('task', () => ({ status: 'TODO', priority: 'MEDIUM', assigneeId: null, dueDate: null })),
    risk: table('risk', () => ({ status: 'IDENTIFIED', ownerId: null, projectId: null, category: null })),
    audit: table('audit', () => ({ status: 'PLANNED', type: 'INTERNAL', startDate: null, endDate: null, leadAuditor: null, projectId: null })),
    unifiedControl: table('control', () => ({
      applicable: true, status: 'IN_PROGRESS', domain: 'SECURITY', owner: null, nextReviewAt: null, targetDate: null,
    })),
    capa: table('capa', () => ({ status: 'OPEN', assigneeId: null })),
    capaRecord: table('caparec', () => ({ status: 'OPEN', responsibleId: null })),
    intakeForm: table('form'),
    intakeSubmission: table('submission', () => ({ submitterName: null })),
    approvalRequest: table('approval', () => ({ status: 'PENDING', resolvedAt: null })),
    notification: table('notification'),
    notificationPreference: table('preference'),
    auditLog: table('trail'),
  };
}

export type FakePrisma = ReturnType<typeof fakePrisma>;
