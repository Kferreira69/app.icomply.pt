import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { CATALOG, parseActions, parseConditions, TRIGGERS } from '../automation.rules';
import { ADMIN, followUp, lateTask, notifyAdmin, ORG, OTHER, setup } from './harness';

const valid = { name: 'Regra', trigger: 'TASK_OVERDUE', conditions: [], actions: [notifyAdmin] };

describe('automation catalogue', () => {
  const sample: Record<string, any> = {
    CREATE_TASK: followUp,
    SEND_NOTIFICATION: notifyAdmin,
    UPDATE_RAG_STATUS: { type: 'UPDATE_RAG_STATUS', params: { status: 'RED', projectId: 'p1' } },
    ASSIGN_USER: { type: 'ASSIGN_USER', params: { userId: 'rui' } },
    CREATE_APPROVAL: { type: 'CREATE_APPROVAL', params: { title: 'Rever', approverIds: ['rui'] } },
  };

  it('accepts exactly the actions each trigger offers and refuses the rest with a reason', () => {
    for (const trigger of TRIGGERS) {
      for (const [type, action] of Object.entries(sample)) {
        const attempt = () => parseActions(trigger, [action]);
        if (CATALOG[trigger].actions.includes(type as any)) expect(attempt).not.toThrow();
        else expect(attempt).toThrow(BadRequestException);
      }
    }
    expect(() => parseActions('MANUAL', [sample.ASSIGN_USER])).toThrow('responsável');
    expect(() => parseActions('TASK_OVERDUE', [sample.CREATE_APPROVAL])).toThrow('aprovação');
  });

  it('refuses an action that is missing what it needs', () => {
    const bad = [
      { type: 'CREATE_TASK', params: { title: 'x' } },
      { type: 'CREATE_TASK', params: { projectId: 'p1' } },
      { type: 'SEND_NOTIFICATION', params: { message: 'x' } },
      { type: 'SEND_NOTIFICATION', params: { userIds: ['rui'] } },
      { type: 'UPDATE_RAG_STATUS', params: { status: 'BLUE', projectId: 'p1' } },
      { type: 'ASSIGN_USER', params: {} },
      { type: 'CREATE_APPROVAL', params: { title: 'x', approverIds: ['rui'], threshold: 2 } },
      { type: 'DROP_TABLE' },
    ];
    for (const action of bad) expect(() => parseActions('RISK_SCORE_HIGH', [action])).toThrow(BadRequestException);
    // a control has no project of its own
    expect(() => parseActions('CONTROL_EXPIRING', [{ type: 'UPDATE_RAG_STATUS', params: { status: 'RED' } }])).toThrow('RAG');
    expect(() => parseActions('RISK_SCORE_HIGH', [{ type: 'UPDATE_RAG_STATUS', params: { status: 'RED' } }])).not.toThrow();
    // an audit has nobody in charge to give the task to
    expect(() => parseActions('AUDIT_DUE_SOON', [{ ...followUp, params: { ...followUp.params, assignee: 'owner' } }])).toThrow();
  });

  it('reads rules written by the first version of the screen', () => {
    const [task] = parseActions('CAPA_OVERDUE', [{ type: 'CREATE_TASK', params: { projectId: 'p1', message: 'Antiga', assignTo: 'owner' } }]);
    expect(task.params).toMatchObject({ title: 'Antiga', assignee: 'owner', dueInDays: 7, priority: 'MEDIUM' });
    const [note] = parseActions('RISK_SCORE_HIGH', [{ type: 'SEND_NOTIFICATION', params: { message: 'x', role: 'CISO' } }]);
    expect(note.params.roles).toEqual(['CISO']);
  });

  it('only accepts the conditions of the trigger, within range', () => {
    expect(parseConditions('RISK_SCORE_HIGH', [{ field: 'score', operator: 'gte', value: '8' }]))
      .toEqual([{ field: 'score', operator: 'gte', value: 8 }]);
    expect(parseConditions('TASK_OVERDUE', [{ field: 'projectId', value: '' }])).toEqual([]);
    for (const bad of [
      [{ field: 'score', operator: 'lt', value: 8 }],
      [{ field: 'score', value: 99 }],
      [{ field: 'organizationId', value: OTHER }],
      [{ field: 'score', value: 8 }, { field: 'score', value: 9 }],
      ['text'],
    ]) expect(() => parseConditions('RISK_SCORE_HIGH', bad)).toThrow(BadRequestException);
  });
});

describe('AutomationService', () => {
  it('forces organisation and creator, ignores protected columns and switches the new rule on', async () => {
    const { service, rows } = setup();
    await service.create(ORG, ADMIN, {
      ...valid, organizationId: OTHER, createdById: 'x', runCount: 99, lastRunAt: 'x', activatedById: 'foreign',
    });
    expect(rows('automationRule')[0]).toMatchObject({
      organizationId: ORG, createdById: ADMIN, activatedById: ADMIN, isActive: true, runCount: 0, lastRunAt: null,
    });
    expect(rows('automationRule')[0].activatedAt).toBeInstanceOf(Date);
  });

  it('saves switched off when asked, and does not switch on a rule with no action', async () => {
    const { service, rows } = setup();
    await service.create(ORG, ADMIN, { ...valid, isActive: false, actions: [] });
    expect(rows('automationRule')[0]).toMatchObject({ isActive: false, activatedAt: null });
    await expect(service.create(ORG, ADMIN, { ...valid, actions: [] })).rejects.toThrow('pelo menos uma ação');
    await expect(service.update(rows('automationRule')[0].id, ORG, ADMIN, { isActive: true })).rejects.toThrow('pelo menos uma ação');
  });

  it('refuses people, projects and forms of another organisation or no longer active', async () => {
    const { service, db } = setup();
    db.intakeForm.add({ id: 'foreign-form', organizationId: OTHER, title: 'x' });
    const attempts = [
      { actions: [{ type: 'CREATE_TASK', params: { projectId: 'p2', title: 'x' } }] },
      { actions: [{ type: 'SEND_NOTIFICATION', params: { message: 'x', userIds: ['foreign'] } }] },
      { actions: [{ type: 'ASSIGN_USER', params: { userId: 'gone' } }] },
      { conditions: [{ field: 'projectId', value: 'p2' }] },
      { trigger: 'FORM_SUBMITTED', conditions: [{ field: 'formId', value: 'foreign-form' }] },
    ];
    for (const change of attempts) {
      await expect(service.create(ORG, ADMIN, { ...valid, ...change })).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('does not let a rule do what the person could not do by hand', async () => {
    const { service } = setup();
    await expect(service.create(ORG, 'eva', { ...valid, actions: [followUp] })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.preview(ORG, 'eva', { trigger: 'RISK_SCORE_HIGH' })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('is scoped to the organisation', async () => {
    const { service, rows } = setup();
    await service.create(ORG, ADMIN, valid);
    const id = rows('automationRule')[0].id;
    await expect(service.update(id, OTHER, 'foreign', { isActive: false })).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.remove(id, OTHER)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.getLogs(id, OTHER)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.triggerManual(id, OTHER, 'foreign')).rejects.toBeInstanceOf(NotFoundException);
    expect(rows('automationRule')[0].isActive).toBe(true);
    expect(await service.findAll(OTHER)).toEqual([]);
  });

  it('counts what already meets the conditions, only in the organisation', async () => {
    const { service, db } = setup();
    lateTask(db);
    lateTask(db, {}, OTHER);
    expect(await service.preview(ORG, ADMIN, { trigger: 'TASK_OVERDUE' })).toEqual({ count: 1 });
    expect(await service.preview(ORG, ADMIN, { trigger: 'FORM_SUBMITTED' })).toEqual({ count: null });
  });

  it('shows the state of each rule: a rule from before the engine waits to be switched on', async () => {
    const { service, db } = setup();
    db.automationRule.add({ organizationId: ORG, name: 'Antiga', trigger: 'TASK_OVERDUE', conditions: [], actions: [], createdById: ADMIN });
    await service.create(ORG, ADMIN, valid);
    await service.create(ORG, ADMIN, { ...valid, isActive: false });
    expect((await service.findAll(ORG)).map((r: any) => r.state).sort()).toEqual(['ACTIVE', 'INACTIVE', 'NEEDS_ACTIVATION']);
    expect(await service.getSummary(ORG)).toMatchObject({ total: 3, active: 1, needsActivation: 1, inactive: 1 });
  });

  it('translates the reasons kept in the history', async () => {
    const { service, db, rows } = setup();
    await service.create(ORG, ADMIN, valid);
    const id = rows('automationRule')[0].id;
    db.automationLog.add({ automationRuleId: id, success: false, result: { note: 'PAUSED', reason: 'Projeto inválido' } });
    const [log] = await service.getLogs(id, ORG, 'en');
    expect(log.result.reason).not.toBe('Projeto inválido');
  });
});
