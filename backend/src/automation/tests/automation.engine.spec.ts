import { ADMIN, DAY, dayFromNow, followUp, lateTask, notifyAdmin, ORG, OTHER, setup } from './harness';

const rule = (extra: Record<string, unknown> = {}) => ({
  name: 'Regra', trigger: 'TASK_OVERDUE', conditions: [], actions: [notifyAdmin], ...extra,
});
type Setup = ReturnType<typeof setup>;
const notes = (s: Setup) => s.rows('notification');
const logs = (s: Setup) => s.rows('automationLog');
const titles = (s: Setup) => logs(s).map((l) => l.result.source.title).sort();

afterEach(() => {
  delete process.env.AUTOMATION_MAX_PER_RULE_RUN;
  delete process.env.AUTOMATION_MAX_PER_RULE_DAY;
});

describe('safety when a rule is switched on', () => {
  it('never runs a rule that nobody switched on since the engine exists', async () => {
    const s = setup();
    lateTask(s.db);
    s.db.automationRule.add({ ...rule(), organizationId: ORG, createdById: ADMIN });
    expect(await s.engine.tick()).toBe(0);
    expect(notes(s)).toHaveLength(0);
  });

  it('leaves what was already late alone, and acts on what becomes late afterwards', async () => {
    const s = setup();
    lateTask(s.db, { title: 'Antiga' });
    await s.service.create(ORG, ADMIN, rule());
    await s.engine.tick();
    expect(notes(s)).toHaveLength(0);

    lateTask(s.db, { title: 'Nova' });
    await s.engine.tick();
    expect(titles(s)).toEqual(['Nova']);
  });

  it('acts on what already meets the conditions only when asked to', async () => {
    const s = setup();
    lateTask(s.db, { title: 'Antiga' });
    await s.service.create(ORG, ADMIN, rule({ includeExisting: true }));
    await s.engine.tick();
    expect(titles(s)).toEqual(['Antiga']);
  });

  it('starts from now again when switched off and on, or when what it watches changes', async () => {
    const s = setup();
    const created = await s.service.create(ORG, ADMIN, rule({ conditions: [{ field: 'daysOverdue', value: 30 }] }));
    lateTask(s.db);
    // the change makes the task match: it is part of the past
    await s.service.update(created.id, ORG, ADMIN, { conditions: [] });
    await s.engine.tick();
    expect(notes(s)).toHaveLength(0);

    await s.service.update(created.id, ORG, ADMIN, { isActive: false });
    lateTask(s.db, { title: 'Enquanto desligada' });
    await s.engine.tick();
    await s.service.update(created.id, ORG, ADMIN, { isActive: true });
    await s.engine.tick();
    expect(notes(s)).toHaveLength(0);
  });

  it('does not pile up work while the plan or licence leaves automations out', async () => {
    const s = setup();
    await s.service.create(ORG, ADMIN, rule());
    s.db.organization.rows[0].plan = 'STARTER';
    lateTask(s.db);
    await s.engine.tick();
    s.db.organization.rows[0].plan = 'ENTERPRISE';
    await s.engine.tick();
    expect(notes(s)).toHaveLength(0);

    s.licence.enforced.mockReturnValue(true);
    s.licence.accessFor.mockResolvedValue({ level: 'READ_ONLY' });
    expect(await s.engine.eligible(ORG)).toBe(false);
    s.licence.enforced.mockReturnValue(false);
    s.db.planFeatureFlag.rows[0].isActive = false;
    expect(await s.engine.eligible(ORG)).toBe(false);
  });

  it('follows the access rule of the app: exceptions open it, an inactive organisation stays closed', async () => {
    const s = setup();
    const org = s.db.organization.rows[0];
    org.plan = 'CUSTOM';
    expect(await s.engine.eligible(ORG)).toBe(false);
    // while the rule is only being recorded, nothing stops running
    s.config.get.mockReturnValue('log');
    expect(await s.engine.eligible(ORG)).toBe(true);
    s.config.get.mockReturnValue('all');
    org.license = { featureFlags: [{ key: 'automation', expiresAt: null }] };
    expect(await s.engine.eligible(ORG)).toBe(true);
    org.isActive = false;
    expect(await s.engine.eligible(ORG)).toBe(false);
  });
});

describe('once per occurrence', () => {
  it('acts once, however many cycles pass, and again only if the date is moved and passes again', async () => {
    const s = setup();
    await s.service.create(ORG, ADMIN, rule({ actions: [followUp] }));
    const task = lateTask(s.db);
    await s.engine.tick();
    await s.engine.tick();
    await s.engine.tick();
    expect(s.rows('task')).toHaveLength(2);
    expect(s.rows('automationRule')[0].runCount).toBe(1);

    s.db.task.rows.find((t) => t.id === task.id).dueDate = dayFromNow(-1);
    await s.engine.tick();
    expect(s.rows('task')).toHaveLength(3);
  });

  it('is safe with two instances at the same time and never overlaps in one', async () => {
    const s = setup();
    await s.service.create(ORG, ADMIN, rule({ actions: [followUp] }));
    lateTask(s.db);
    const second = new (s.engine.constructor as any)(s.db, s.permissions, s.licence, s.actions, s.entitlements);
    await Promise.all([s.engine.tick(), second.tick(), s.engine.tick()]);
    expect(s.rows('task')).toHaveLength(2);
  });

  it('does not chain: a late task made by an automation gets no further task', async () => {
    const s = setup();
    await s.service.create(ORG, ADMIN, rule({ actions: [followUp, notifyAdmin] }));
    lateTask(s.db);
    await s.engine.tick();
    const made = s.db.task.rows[1];
    // the fake service writes no relation: put it back, late
    made.project = { organizationId: ORG, status: 'ACTIVE' };
    made.dueDate = dayFromNow(-1);
    made.status = 'TODO';
    await s.engine.tick();
    expect(s.rows('task')).toHaveLength(2);
    expect(logs(s)[1].result.actions.map((a: any) => a.code)).toEqual(['CHAIN', 'NOTIFIED']);
  });
});

describe('ceilings', () => {
  it('handles a few per cycle and stops at the daily ceiling, saying so', async () => {
    process.env.AUTOMATION_MAX_PER_RULE_RUN = '3';
    process.env.AUTOMATION_MAX_PER_RULE_DAY = '5';
    const s = setup();
    await s.service.create(ORG, ADMIN, rule());
    for (let i = 0; i < 9; i++) lateTask(s.db, { title: `T${i}` });
    expect(await s.engine.tick()).toBe(3);
    expect(s.rows('automationRule')[0].limitHitAt).toBeNull();
    expect(await s.engine.tick()).toBe(2);
    expect(s.rows('automationRule')[0].limitHitAt).toBeInstanceOf(Date);
    expect(await s.engine.tick()).toBe(0);
    // the rest waits for the next day, it is not lost
    expect(await s.engine.tick(new Date(Date.now() + DAY))).toBe(3);
  });

  it('goes through more records than one page', async () => {
    const s = setup();
    for (let i = 0; i < 1203; i++) lateTask(s.db);
    await s.service.create(ORG, ADMIN, rule());
    expect(s.rows('automationOccurrence')).toHaveLength(1203);
  });
});

describe('each trigger finds its records, in its organisation only', () => {
  async function run(trigger: string, conditions: unknown[], fill: (s: Setup) => void, extra = {}) {
    const s = setup();
    await s.service.create(ORG, ADMIN, rule({ trigger, conditions, ...extra }));
    fill(s);
    await s.engine.tick();
    return s;
  }

  it('RISK_SCORE_HIGH', async () => {
    const s = await run('RISK_SCORE_HIGH', [{ field: 'score', value: 15 }], ({ db }) => db.risk.add(
      { organizationId: ORG, title: 'Alto', inherentScore: 20 },
      { organizationId: ORG, title: 'Baixo', inherentScore: 14 },
      { organizationId: ORG, title: 'Fechado', inherentScore: 25, status: 'CLOSED' },
      { organizationId: OTHER, title: 'Alheio', inherentScore: 25 },
    ));
    expect(titles(s)).toEqual(['Alto']);
    expect(notes(s)[0]).toMatchObject({ type: 'RISK_HIGH', userId: ADMIN, organizationId: ORG });
    expect(notes(s)[0].message).toContain('Alto');
  });

  it('AUDIT_DUE_SOON', async () => {
    const s = await run('AUDIT_DUE_SOON', [{ field: 'daysBefore', value: 7 }], ({ db }) => db.audit.add(
      { organizationId: ORG, title: 'A começar', startDate: dayFromNow(7) },
      { organizationId: ORG, title: 'A terminar', status: 'IN_PROGRESS', endDate: dayFromNow(2) },
      { organizationId: ORG, title: 'Longe', startDate: dayFromNow(8) },
      { organizationId: ORG, title: 'Feita', status: 'COMPLETED', startDate: dayFromNow(1), endDate: dayFromNow(1) },
      { organizationId: OTHER, title: 'Alheia', startDate: dayFromNow(1) },
    ));
    expect(titles(s)).toEqual(['A começar', 'A terminar']);
  });

  it('CONTROL_EXPIRING', async () => {
    const s = await run('CONTROL_EXPIRING', [], ({ db }) => db.unifiedControl.add(
      { organizationId: ORG, controlId: 'A1', title: 'revisão', nextReviewAt: dayFromNow(10), status: 'VERIFIED' },
      { organizationId: ORG, controlId: 'A2', title: 'data-alvo', targetDate: dayFromNow(30) },
      { organizationId: ORG, controlId: 'A3', title: 'já feito', targetDate: dayFromNow(3), status: 'IMPLEMENTED' },
      { organizationId: ORG, controlId: 'A4', title: 'não aplicável', nextReviewAt: dayFromNow(3), applicable: false },
      { organizationId: ORG, controlId: 'A5', title: 'longe', nextReviewAt: dayFromNow(31) },
      { organizationId: OTHER, controlId: 'A6', title: 'alheio', nextReviewAt: dayFromNow(3) },
    ));
    expect(titles(s)).toEqual(['A1 revisão', 'A2 data-alvo']);
  });

  it('CAPA_OVERDUE, in both CAPA registers', async () => {
    const s = await run('CAPA_OVERDUE', [], ({ db }) => {
      db.capa.add(
        { title: 'Registo CAPA', dueDate: dayFromNow(-1), createdBy: { organizationId: ORG } },
        { title: 'Hoje', dueDate: dayFromNow(0), createdBy: { organizationId: ORG } },
        { title: 'Fechada', status: 'CLOSED', dueDate: dayFromNow(-9), createdBy: { organizationId: ORG } },
        { title: 'Alheia', dueDate: dayFromNow(-9), createdBy: { organizationId: OTHER } },
      );
      db.capaRecord.add(
        { title: 'Qualidade', organizationId: ORG, dueDate: dayFromNow(-3) },
        { title: 'Alheia 2', organizationId: OTHER, dueDate: dayFromNow(-3) },
      );
    });
    expect(titles(s)).toEqual(['Qualidade', 'Registo CAPA']);
  });

  it('TASK_OVERDUE, with its conditions', async () => {
    const s = await run(
      'TASK_OVERDUE',
      [{ field: 'daysOverdue', value: 5 }, { field: 'priority', value: ['HIGH'] }, { field: 'projectId', value: 'p1' }],
      ({ db }) => {
        lateTask(db, { title: 'Conta', priority: 'HIGH', dueDate: dayFromNow(-6) });
        lateTask(db, { title: 'Pouco atraso', priority: 'HIGH', dueDate: dayFromNow(-5) });
        lateTask(db, { title: 'Prioridade baixa', priority: 'LOW', dueDate: dayFromNow(-9) });
        lateTask(db, { title: 'Feita', priority: 'HIGH', status: 'DONE', dueDate: dayFromNow(-9) });
        lateTask(db, { title: 'Alheia', priority: 'HIGH', dueDate: dayFromNow(-9) }, OTHER);
      },
    );
    expect(titles(s)).toEqual(['Conta']);
  });

  it('FORM_SUBMITTED, from the moment of activation', async () => {
    const s = setup();
    s.db.intakeForm.add({ id: 'f1', organizationId: ORG, title: 'Pedido' });
    const form = { organizationId: ORG, title: 'Pedido' };
    s.db.intakeSubmission.add({ intakeFormId: 'f1', form, submitterName: 'Antes', createdAt: new Date(Date.now() - DAY) });
    await s.service.create(ORG, ADMIN, rule({ trigger: 'FORM_SUBMITTED', conditions: [{ field: 'formId', value: 'f1' }], includeExisting: true }));
    const later = new Date(Date.now() + 1000);
    s.db.intakeSubmission.add(
      { intakeFormId: 'f1', form, submitterName: 'Depois', createdAt: later },
      { intakeFormId: 'f2', form, submitterName: 'Outro formulário', createdAt: later },
      { intakeFormId: 'f1', form: { organizationId: OTHER, title: 'x' }, submitterName: 'Alheio', createdAt: later },
    );
    await s.engine.tick();
    await s.engine.tick();
    expect(titles(s)).toEqual(['Pedido (Depois)']);
  });

  it('APPROVAL_RESOLVED, from the moment of activation', async () => {
    const s = await run('APPROVAL_RESOLVED', [{ field: 'status', value: 'REJECTED' }], ({ db }) => {
      const at = new Date(Date.now() + 1000);
      const base = { organizationId: ORG, entityType: 'RISK', entityId: 'r', requestedById: 'rui', status: 'REJECTED', resolvedAt: at };
      db.approvalRequest.add(
        { ...base, title: 'Rejeitada' },
        { ...base, title: 'Aprovada', status: 'APPROVED' },
        { ...base, title: 'Antiga', resolvedAt: new Date(Date.now() - DAY) },
        { ...base, title: 'Alheia', organizationId: OTHER },
      );
    });
    expect(titles(s)).toEqual(['Rejeitada']);
  });
});

describe('each action does what it says', () => {
  async function onRisk(actions: unknown[], risk: Record<string, unknown> = {}, prepare?: (s: Setup) => void) {
    const s = setup();
    prepare?.(s);
    await s.service.create(ORG, ADMIN, rule({ trigger: 'RISK_SCORE_HIGH', actions }));
    s.db.risk.add({ id: 'risk-x', organizationId: ORG, title: 'Fuga', inherentScore: 20, ...risk });
    await s.engine.tick();
    return { s, result: logs(s)[0]?.result.actions[0], log: logs(s)[0] };
  }

  it('CREATE_TASK: in the chosen project, to the owner of the record, with a due date', async () => {
    const { s, result } = await onRisk(
      [{ type: 'CREATE_TASK', params: { projectId: 'p1', title: 'Tratar', assignee: 'owner', dueInDays: 3, priority: 'HIGH' } }],
      { ownerId: 'rui' },
    );
    expect(s.rows('task')[0]).toMatchObject({
      projectId: 'p1', title: 'Tratar: Fuga', assigneeId: 'rui', createdById: ADMIN, priority: 'HIGH', dueDate: dayFromNow(3),
    });
    expect(result).toMatchObject({ status: 'ok', code: 'TASK_CREATED' });
    expect(s.rows('auditLog')[0]).toMatchObject({ entity: 'Task', userId: ADMIN, organizationId: ORG });
  });

  it('CREATE_TASK: says when there was nobody to give it to', async () => {
    const { s, result } = await onRisk([{ type: 'CREATE_TASK', params: { projectId: 'p1', title: 'T', assignee: 'owner' } }]);
    expect(s.rows('task')[0].assigneeId).toBeNull();
    expect(result.code).toBe('TASK_CREATED_UNASSIGNED');
  });

  it('SEND_NOTIFICATION: roles and owner, active people of the organisation, once each', async () => {
    const { s, result } = await onRisk(
      [{ type: 'SEND_NOTIFICATION', params: { message: 'Ver', roles: ['COMPLIANCE_MANAGER'], recordOwner: true } }],
      { ownerId: 'rui' },
    );
    expect(notes(s).map((n) => n.userId)).toEqual(['rui']);
    expect(result).toMatchObject({ status: 'ok', code: 'NOTIFIED', params: { sent: 1, muted: 0, errors: 0 } });
  });

  it('SEND_NOTIFICATION: the name of the record stays with who may see it', async () => {
    const { s } = await onRisk([{ type: 'SEND_NOTIFICATION', params: { message: 'Ver', userIds: ['eva'] } }]);
    expect(notes(s)[0].message).toBe('Ver');
    expect(notes(s)[0].entityId).toBeUndefined();
  });

  it('SEND_NOTIFICATION: follows the preferences of each person', async () => {
    const muted = await onRisk([notifyAdmin], {}, ({ db }) =>
      db.notificationPreference.add({ userId: ADMIN, type: 'RISK_HIGH', inApp: false, email: false }));
    expect(notes(muted.s)).toHaveLength(0);
    expect(muted.s.mail.sendNotification).not.toHaveBeenCalled();
    expect(muted.result).toMatchObject({ status: 'skipped', code: 'ALL_MUTED' });

    const mailOnly = await onRisk([notifyAdmin], {}, ({ db }) =>
      db.notificationPreference.add({ userId: ADMIN, type: 'RISK_HIGH', inApp: false, email: true }));
    // kept, but not shown in the application
    expect(notes(mailOnly.s)).toMatchObject([{ inApp: false, emailSent: true }]);
    expect(mailOnly.s.mail.sendNotification).toHaveBeenCalledTimes(1);

    const summary = await onRisk([notifyAdmin], {}, ({ db }) => { db.user.rows[0].notificationSettings = { frequency: 'daily' }; });
    expect(notes(summary.s)).toMatchObject([{ emailPending: true }]);
    expect(summary.s.mail.sendNotification).not.toHaveBeenCalled();

    const noMail = await onRisk([notifyAdmin], {}, ({ db }) => { db.user.rows[0].notificationSettings = { emailEnabled: false }; });
    expect(notes(noMail.s)).toHaveLength(1);
    expect(noMail.s.mail.sendNotification).not.toHaveBeenCalled();
  });

  it('SEND_NOTIFICATION: with nobody to receive it is a failure, not a success', async () => {
    const { result, log } = await onRisk([{ type: 'SEND_NOTIFICATION', params: { message: 'x', recordOwner: true } }]);
    expect(result).toMatchObject({ status: 'failed', code: 'NO_RECIPIENTS' });
    expect(log.success).toBe(false);
  });

  it('UPDATE_RAG_STATUS: the project of the record, keeping what people wrote', async () => {
    const { s, result } = await onRisk([{ type: 'UPDATE_RAG_STATUS', params: { status: 'RED' } }], { projectId: 'p1' });
    expect(s.db.project.rows[0].ragStatus).toBe('RED');
    expect(s.db.project.rows[0].statusNarrative).toBeUndefined();
    expect(result).toMatchObject({ code: 'RAG_SET', params: { project: 'ISO', rag: 'RED' } });
  });

  it('UPDATE_RAG_STATUS: never another organisation, and says when there is no project', async () => {
    const none = await onRisk([{ type: 'UPDATE_RAG_STATUS', params: { status: 'RED' } }]);
    expect(none.result).toMatchObject({ status: 'failed', code: 'NO_PROJECT' });
    const foreign = await onRisk([{ type: 'UPDATE_RAG_STATUS', params: { status: 'RED' } }], { projectId: 'p2' });
    expect(foreign.result).toMatchObject({ status: 'failed', code: 'PROJECT_GONE' });
    expect(foreign.s.db.project.rows[1].ragStatus).toBeNull();
  });

  it('ASSIGN_USER: only fills an empty place unless told to replace', async () => {
    const assign = { type: 'ASSIGN_USER', params: { userId: 'rui' } };
    const free = await onRisk([assign]);
    expect(free.s.db.risk.rows[0].ownerId).toBe('rui');
    expect(free.result).toMatchObject({ status: 'ok', code: 'ASSIGNED', params: { name: 'Rui Silva' } });

    const taken = await onRisk([assign], { ownerId: ADMIN });
    expect(taken.s.db.risk.rows[0].ownerId).toBe(ADMIN);
    expect(taken.result).toMatchObject({ status: 'skipped', code: 'HAS_OWNER' });

    const replaced = await onRisk([{ type: 'ASSIGN_USER', params: { userId: 'rui', overwrite: true } }], { ownerId: ADMIN });
    expect(replaced.s.db.risk.rows[0].ownerId).toBe('rui');
  });

  it.each([
    ['AUDIT_DUE_SOON', 'audit', { startDate: dayFromNow(1), title: 'A' }, 'leadAuditor', 'Rui Silva'],
    ['CONTROL_EXPIRING', 'unifiedControl', { controlId: 'C', title: 'c', nextReviewAt: dayFromNow(1) }, 'owner', 'Rui Silva'],
    ['CAPA_OVERDUE', 'capa', { title: 'c', dueDate: dayFromNow(-2), createdBy: { organizationId: ORG } }, 'assigneeId', 'rui'],
    ['CAPA_OVERDUE', 'capaRecord', { title: 'q', dueDate: dayFromNow(-2) }, 'responsibleId', 'rui'],
    ['TASK_OVERDUE', 'task', { title: 't', dueDate: dayFromNow(-2), project: { organizationId: ORG, status: 'ACTIVE' } }, 'assigneeId', 'rui'],
  ])('ASSIGN_USER on %s writes where that record keeps who is in charge (%s)', async (trigger, table, row, field, value) => {
    const s = setup();
    await s.service.create(ORG, ADMIN, rule({ trigger, actions: [{ type: 'ASSIGN_USER', params: { userId: 'rui' } }] }));
    (s.db as any)[table].add({ organizationId: ORG, ...(row as object) });
    await s.engine.tick();
    expect((s.db as any)[table].rows[0][field]).toBe(value);
  });

  it('CREATE_APPROVAL: on the record, in the name of who switched the rule on, telling the approvers', async () => {
    const { s, result } = await onRisk([{ type: 'CREATE_APPROVAL', params: { title: 'Rever', approverIds: ['rui'] } }]);
    expect(s.rows('approvalRequest')[0]).toMatchObject({
      organizationId: ORG, entityType: 'RISK', entityId: 'risk-x', requestedById: ADMIN, title: 'Rever: Fuga', threshold: 1,
    });
    expect(result).toMatchObject({ status: 'ok', code: 'APPROVAL_CREATED' });
    expect(notes(s).map((n) => n.userId)).toEqual(['rui']);
  });

  it('one action failing does not stop the others, and the history says which', async () => {
    const { log } = await onRisk([{ type: 'UPDATE_RAG_STATUS', params: { status: 'RED' } }, notifyAdmin]);
    expect(log.success).toBe(false);
    expect(log.result.actions.map((a: any) => a.status)).toEqual(['failed', 'ok']);
  });
});

describe('when something goes wrong', () => {
  it('stops the rule and says why when it can no longer run, without using up the records', async () => {
    const s = setup();
    await s.service.create(ORG, ADMIN, rule({ actions: [followUp] }));
    const [saved] = s.db.project.rows.splice(0, 1);
    lateTask(s.db);
    await s.engine.tick();
    await s.engine.tick();
    expect(s.rows('automationRule')[0].activatedAt).toBeNull();
    expect(logs(s)).toHaveLength(1);
    expect(logs(s)[0].result).toMatchObject({ note: 'PAUSED', reason: 'Projeto inválido' });
    expect(s.rows('automationOccurrence')).toHaveLength(0);
    s.db.project.rows.push(saved);
  });

  it('stops the rule when who switched it on is no longer active or lost the permission', async () => {
    for (const change of [{ status: 'SUSPENDED' }, { role: 'VIEWER' }]) {
      const s = setup();
      await s.service.create(ORG, ADMIN, rule({ actions: [followUp] }));
      Object.assign(s.db.user.rows[0], change);
      lateTask(s.db);
      await s.engine.tick();
      expect(s.rows('task')).toHaveLength(1);
      expect(logs(s)[0].result.note).toBe('PAUSED');
    }
  });

  it('tries an unexpected failure again, without repeating what was already done', async () => {
    const s = setup();
    await s.service.create(ORG, ADMIN, rule({ actions: [followUp, { type: 'UPDATE_RAG_STATUS', params: { status: 'RED' } }] }));
    lateTask(s.db);
    const update = jest.spyOn(s.db.project, 'updateMany').mockRejectedValueOnce(new Error('connection lost'));
    await s.engine.tick();
    expect(logs(s)[0].result).toMatchObject({ willRetry: true });
    expect(logs(s)[0].result.actions[1]).toMatchObject({ status: 'failed', code: 'UNEXPECTED' });
    await s.engine.tick();
    expect(s.rows('task')).toHaveLength(2);
    expect(s.db.project.rows[0].ragStatus).toBe('RED');
    expect(s.rows('automationOccurrence')[0]).toMatchObject({ status: 'DONE', attempts: 2 });
    expect(s.rows('automationRule')[0].runCount).toBe(1);
    update.mockRestore();
  });

  it('says that a run was interrupted instead of silently doing it again', async () => {
    const s = setup();
    const created = await s.service.create(ORG, ADMIN, rule());
    const task = lateTask(s.db);
    s.db.automationOccurrence.add({
      automationRuleId: created.id, organizationId: ORG, status: 'CLAIMED',
      key: `task:${task.id}:${task.dueDate.toISOString().slice(0, 10)}`,
      updatedAt: new Date(Date.now() - 3600_000),
    });
    await s.engine.tick();
    expect(notes(s)).toHaveLength(0);
    expect(logs(s)[0].result.note).toBe('INTERRUPTED');
    expect(s.rows('automationOccurrence')[0].status).toBe('FAILED');
  });
});

describe('manual rules', () => {
  const manual = rule({ trigger: 'MANUAL', actions: [followUp] });

  it('runs when asked, every time, and reports each action', async () => {
    const s = setup();
    const created = await s.service.create(ORG, ADMIN, manual);
    await s.engine.tick();
    expect(s.rows('task')).toHaveLength(0);
    expect(await s.service.triggerManual(created.id, ORG, ADMIN)).toEqual({
      success: true,
      actions: [{ type: 'CREATE_TASK', status: 'ok', code: 'TASK_CREATED', params: { title: 'Seguimento' } }],
    });
    await s.service.triggerManual(created.id, ORG, ADMIN);
    expect(s.rows('task')).toHaveLength(2);
  });

  it('refuses a second press at the same moment, a rule switched off and a rule that is not manual', async () => {
    const s = setup();
    const created = await s.service.create(ORG, ADMIN, manual);
    const pressed = await Promise.allSettled([
      s.service.triggerManual(created.id, ORG, ADMIN),
      s.service.triggerManual(created.id, ORG, ADMIN),
    ]);
    expect(pressed.map((p) => p.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(s.rows('task')).toHaveLength(1);

    await s.service.update(created.id, ORG, ADMIN, { isActive: false });
    await expect(s.service.triggerManual(created.id, ORG, ADMIN)).rejects.toThrow('Ative a regra');
    const other = await s.service.create(ORG, ADMIN, rule());
    await expect(s.service.triggerManual(other.id, ORG, ADMIN)).rejects.toThrow('manual');
  });
});
