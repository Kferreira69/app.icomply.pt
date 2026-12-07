import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { DoraIncidentCategory, DoraIncidentSeverity, Prisma } from '../../generated/prisma/client';
import { DoraController } from '../../dora/dora.controller';
import { PermissionsService } from '../../permissions/permissions.service';
import { REQUIRE_MODULE_KEY } from '../../permissions/require-module.decorator';
import { ItsmController } from '../itsm.controller';
import { CHANGE_STATUSES, INCIDENT_CATEGORIES, INCIDENT_STATUSES, ItsmService, PROBLEM_STATUSES } from '../itsm.service';

const ORG = 'org-1';
const USER = 'user-1';

function model() {
  return {
    findFirst: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'new', ...data })),
    update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'x', ...data })),
  };
}

function make() {
  const prisma: any = {
    itsmChangeRequest: model(),
    itsmIncident: model(),
    itsmProblem: model(),
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) },
  };
  return { service: new ItsmService(prisma), prisma };
}

const extra = {
  organizationId: 'extra-org', id: 'extra-id', requesterId: 'extra', reporterId: 'extra',
  approverId: 'extra', doraIncidentId: 'extra', changeId: 'X', incidentId: 'X', problemId: 'X', slaBreached: true,
  approvedAt: '2000-01-01', implementedAt: '2000-01-01', resolvedAt: '2000-01-01', closedAt: '2000-01-01',
  createdAt: '2000-01-01', updatedAt: '2000-01-01',
};
const PROTECTED = Object.keys(extra);

describe('ItsmService workflow dates', () => {
  const cases = [
    ['updateChange', 'itsmChangeRequest', 'CAB_APPROVED', 'approvedAt'],
    ['updateChange', 'itsmChangeRequest', 'COMPLETED', 'implementedAt'],
    ['updateChange', 'itsmChangeRequest', 'REJECTED', 'closedAt'],
    ['updateChange', 'itsmChangeRequest', 'CANCELLED', 'closedAt'],
    ['updateIncident', 'itsmIncident', 'RESOLVED', 'resolvedAt'],
    ['updateIncident', 'itsmIncident', 'CLOSED', 'closedAt'],
    ['updateProblem', 'itsmProblem', 'RESOLVED', 'resolvedAt'],
    ['updateProblem', 'itsmProblem', 'CLOSED', 'closedAt'],
  ] as const;
  const dates = ['approvedAt', 'implementedAt', 'resolvedAt', 'closedAt'];

  it.each(cases)('%s dates the move to %s (%s %s) and not a later save', async (method, name, status, column) => {
    const { service, prisma } = make();
    prisma[name].findFirst.mockResolvedValue({ id: 'r1', status: 'OTHER' });
    await service[method]('r1', ORG, { status });
    expect(prisma[name].update.mock.calls[0][0].data[column]).toBeInstanceOf(Date);

    prisma[name].findFirst.mockResolvedValue({ id: 'r1', status });
    await service[method]('r1', ORG, { status, title: 'edited' });
    const data = prisma[name].update.mock.calls[1][0].data;
    for (const k of dates) expect(data).not.toHaveProperty(k);
  });
});

describe('ItsmService dashboard', () => {
  it('counts as open every record that has not finished', async () => {
    const stored: Record<string, readonly string[]> = {
      itsmChangeRequest: CHANGE_STATUSES, itsmIncident: INCIDENT_STATUSES, itsmProblem: PROBLEM_STATUSES,
    };
    // One record in each status the API accepts.
    const prisma: any = Object.fromEntries(Object.entries(stored).map(([name, statuses]) => [name, {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockImplementation(async ({ where }: any) => statuses.filter(s =>
        where.status === undefined ? true : where.status.notIn ? !where.status.notIn.includes(s) : s === where.status).length),
    }]));
    const dashboard = await new ItsmService(prisma).getDashboard(ORG);
    expect(dashboard.changes.open).toBe(CHANGE_STATUSES.length - 3);
    expect(dashboard.incidents.open).toBe(INCIDENT_STATUSES.length - 3);
    expect(dashboard.problems.open).toBe(PROBLEM_STATUSES.length - 2);
  });
});

describe('ItsmService input handling', () => {
  describe('changes', () => {
    it('create: organisation and requester come from the session, protected columns are dropped', async () => {
      const { service, prisma } = make();
      await service.createChange(ORG, { ...extra, title: ' T ', description: 'D', changeType: 'MAJOR', impactArea: ['a', ' b '], scheduledAt: '2030-01-02' }, USER);
      const data = prisma.itsmChangeRequest.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, requesterId: USER, title: 'T', description: 'D', changeType: 'MAJOR', impactArea: ['a', 'b'] });
      expect(data.scheduledAt).toBeInstanceOf(Date);
      expect(data.changeId).toMatch(/^CHG-/);
      for (const k of ['id', 'approverId', 'approvedAt', 'implementedAt', 'closedAt', 'createdAt', 'updatedAt']) expect(data).not.toHaveProperty(k);
    });

    it('create: requires title and description, validates enums and dates', async () => {
      const { service, prisma } = make();
      await expect(service.createChange(ORG, { description: 'D' }, USER)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createChange(ORG, { title: 'T' }, USER)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createChange(ORG, { title: 'T', description: 'D', changeType: 'WHATEVER' }, USER)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createChange(ORG, { title: 'T', description: 'D', status: 'NOPE' }, USER)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createChange(ORG, { title: 'T', description: 'D', scheduledAt: 'not-a-date' }, USER)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createChange(ORG, { title: 'T', description: 'D', impactArea: 'x' }, USER)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createChange(ORG, 'string-body', USER)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.itsmChangeRequest.create).not.toHaveBeenCalled();
    });

    it('update: looks the record up inside the organisation and 404s for a foreign one', async () => {
      const { service, prisma } = make();
      await expect(service.updateChange('c1', ORG, { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.itsmChangeRequest.findFirst.mock.calls[0][0].where).toEqual({ id: 'c1', organizationId: ORG });
      expect(prisma.itsmChangeRequest.update).not.toHaveBeenCalled();
    });

    it('update: ignores protected columns and keeps the workflow timestamps server-side', async () => {
      const { service, prisma } = make();
      prisma.itsmChangeRequest.findFirst.mockResolvedValue({ id: 'c1' });
      await service.updateChange('c1', ORG, { ...extra, status: 'CAB_APPROVED', notes: 'ok' });
      const call = prisma.itsmChangeRequest.update.mock.calls[0][0];
      expect(call.where).toEqual({ id: 'c1' });
      expect(call.data.status).toBe('CAB_APPROVED');
      expect(call.data.notes).toBe('ok');
      expect(call.data.approvedAt).toBeInstanceOf(Date);
      expect(call.data.approvedAt.getFullYear()).toBeGreaterThan(2020);
      for (const k of PROTECTED.filter(k => k !== 'approvedAt')) expect(call.data).not.toHaveProperty(k);
    });

    it('update: sets implementedAt / closedAt on the matching status; rejects an invalid status', async () => {
      const { service, prisma } = make();
      prisma.itsmChangeRequest.findFirst.mockResolvedValue({ id: 'c1' });
      await service.updateChange('c1', ORG, { status: 'COMPLETED' });
      expect(prisma.itsmChangeRequest.update.mock.calls[0][0].data.implementedAt).toBeInstanceOf(Date);
      await service.updateChange('c1', ORG, { status: 'REJECTED' });
      expect(prisma.itsmChangeRequest.update.mock.calls[1][0].data.closedAt).toBeInstanceOf(Date);
      await expect(service.updateChange('c1', ORG, { status: 'DONE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateChange('c1', ORG, { title: '' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('incidents', () => {
    it('create: organisation and reporter come from the session, protected columns are dropped', async () => {
      const { service, prisma } = make();
      await service.createIncident(ORG, { ...extra, title: 'T', description: 'D', priority: 'P1', affectedUsers: '12', affectedSystem: '' }, USER);
      const data = prisma.itsmIncident.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, reporterId: USER, priority: 'P1', affectedUsers: 12, affectedSystem: null });
      expect(data.incidentId).toMatch(/^INC-/);
      for (const k of ['id', 'slaBreached', 'resolvedAt', 'closedAt', 'createdAt', 'updatedAt']) expect(data).not.toHaveProperty(k);
    });

    it('rejects invalid enum, user count and a cross-organisation assignee', async () => {
      const { service, prisma } = make();
      const base = { title: 'T', description: 'D' };
      await expect(service.createIncident(ORG, { ...base, priority: 'P9' }, USER)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createIncident(ORG, { ...base, category: 'X' }, USER)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createIncident(ORG, { ...base, affectedUsers: -3 }, USER)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createIncident(ORG, { ...base, affectedUsers: 'abc' }, USER)).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.createIncident(ORG, { ...base, assigneeId: 'stranger' }, USER)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'stranger', organizationId: ORG });
      expect(prisma.itsmIncident.create).not.toHaveBeenCalled();
    });

    it('update: org-scoped lookup, protected columns ignored, resolvedAt set by the server', async () => {
      const { service, prisma } = make();
      await expect(service.updateIncident('i1', ORG, { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.itsmIncident.findFirst.mock.calls[0][0].where).toEqual({ id: 'i1', organizationId: ORG });

      prisma.itsmIncident.findFirst.mockResolvedValue({ id: 'i1' });
      await service.updateIncident('i1', ORG, { ...extra, status: 'RESOLVED', resolution: 'fixed', assigneeId: 'u2' });
      const data = prisma.itsmIncident.update.mock.calls[0][0].data;
      expect(data).toMatchObject({ status: 'RESOLVED', resolution: 'fixed', assigneeId: 'u2' });
      expect(data.resolvedAt.getFullYear()).toBeGreaterThan(2020);
      for (const k of ['organizationId', 'id', 'reporterId', 'slaBreached', 'closedAt', 'createdAt']) expect(data).not.toHaveProperty(k);
    });
  });

  describe('problems', () => {
    it('create: owner defaults to the caller, organisation from the session, protected columns dropped', async () => {
      const { service, prisma } = make();
      await service.createProblem(ORG, { ...extra, title: 'T', description: 'D', category: 'SOFTWARE', solution: 'S', affectedServices: 'API' }, USER);
      const data = prisma.itsmProblem.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, ownerId: USER, resolution: 'S', affectedSystem: 'API' });
      expect(data.problemId).toMatch(/^PRB-/);
      expect(data.category).toBe('SOFTWARE');
      for (const k of ['id', 'resolvedAt', 'closedAt', 'createdAt']) expect(data).not.toHaveProperty(k);
    });

    it('create/update: owner must belong to the organisation; invalid enums are rejected', async () => {
      const { service, prisma } = make();
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.createProblem(ORG, { title: 'T', description: 'D', ownerId: 'stranger' }, USER)).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findFirst.mockResolvedValue({ id: 'u2' });
      await expect(service.createProblem(ORG, { title: 'T', description: 'D', priority: 'URGENT' }, USER)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createProblem(ORG, { title: 'T', description: 'D', category: 'OTHERS' }, USER)).rejects.toBeInstanceOf(BadRequestException);

      prisma.itsmProblem.findFirst.mockResolvedValue({ id: 'p1' });
      await expect(service.updateProblem('p1', ORG, { status: 'OPEN' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateProblem('p1', ORG, { ownerId: '' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('update: org-scoped lookup and server-side closedAt', async () => {
      const { service, prisma } = make();
      await expect(service.updateProblem('p1', ORG, { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.itsmProblem.findFirst.mock.calls[0][0].where).toEqual({ id: 'p1', organizationId: ORG });

      prisma.itsmProblem.findFirst.mockResolvedValue({ id: 'p1' });
      await service.updateProblem('p1', ORG, { ...extra, status: 'CLOSED', rootCause: 'rc' });
      const data = prisma.itsmProblem.update.mock.calls[0][0].data;
      expect(data).toMatchObject({ status: 'CLOSED', rootCause: 'rc' });
      expect(data.closedAt.getFullYear()).toBeGreaterThan(2020);
      for (const k of ['organizationId', 'id', 'resolvedAt', 'createdAt']) expect(data).not.toHaveProperty(k);
    });
  });
});

describe('ItsmService escalation to DORA', () => {
  const createdAt = new Date('2026-12-01T09:30:00Z');
  const incident = {
    id: 'i1', organizationId: ORG, incidentId: 'INC-000001', title: 'Pagamentos em baixo',
    description: 'Sem resposta do gateway', category: 'SOFTWARE', priority: 'P1',
    affectedSystem: 'Gateway', createdAt,
  };

  function setup(over: Record<string, unknown> = {}, linked = 1) {
    const { service, prisma } = make();
    prisma.doraIncident = model();
    prisma.itsmIncident.updateMany = jest.fn().mockResolvedValue({ count: linked });
    prisma.$transaction = jest.fn().mockImplementation(async (run: any) => run(prisma));
    prisma.itsmIncident.findFirst.mockResolvedValue({ ...incident, ...over });
    return { service, prisma };
  }

  async function escalate(over: Record<string, unknown> = {}) {
    const { service, prisma } = setup(over);
    const result = await service.escalateToDora('i1', ORG, USER);
    return { result, prisma, data: prisma.doraIncident.create.mock.calls[0][0].data };
  }

  it('writes the incident with the columns of the DORA model', async () => {
    const { data, result, prisma } = await escalate();
    expect(prisma.itsmIncident.findFirst).toHaveBeenCalledWith({ where: { id: 'i1', organizationId: ORG } });
    for (const key of Object.keys(data)) expect(Object.keys(Prisma.DoraIncidentScalarFieldEnum)).toContain(key);
    expect(data).toEqual({
      organizationId: ORG,
      reportedById: USER,
      title: '[ITSM→DORA] Pagamentos em baixo',
      description: 'Escalado de incidente ITSM INC-000001:\n\nSem resposta do gateway',
      severity: 'MAJOR',
      category: 'AVAILABILITY',
      affectedSystems: ['Gateway'],
      detectedAt: createdAt,
    });
    expect(result.doraIncident).toMatchObject({ id: 'new', severity: 'MAJOR' });
  });

  it.each([['P1', 'MAJOR'], ['P2', 'MAJOR'], ['P3', 'SIGNIFICANT'], ['P4', 'MINOR']])(
    'maps priority %s to severity %s', async (priority, severity) => {
      const { data } = await escalate({ priority });
      expect(data.severity).toBe(severity);
      expect(Object.values(DoraIncidentSeverity)).toContain(data.severity);
    });

  it.each(INCIDENT_CATEGORIES.map(c => [c, c === 'SECURITY' ? 'CONFIDENTIALITY' : 'AVAILABILITY']))(
    'maps ITSM category %s to DORA category %s', async (category, expected) => {
      const { data } = await escalate({ category });
      expect(data.category).toBe(expected);
      expect(Object.values(DoraIncidentCategory)).toContain(data.category);
    });

  it('leaves the affected systems empty when the incident names none', async () => {
    const { data } = await escalate({ affectedSystem: null });
    expect(data.affectedSystems).toEqual([]);
  });

  it('marks the ITSM incident with the DORA incident it became', async () => {
    const { prisma } = await escalate();
    expect(prisma.itsmIncident.updateMany).toHaveBeenCalledWith({
      where: { id: 'i1', organizationId: ORG, doraIncidentId: null },
      data: { doraIncidentId: 'new' },
    });
  });

  it('does not escalate the same incident twice', async () => {
    const { service, prisma } = setup({ doraIncidentId: 'dora-1' });
    await expect(service.escalateToDora('i1', ORG, USER)).rejects.toThrow(ConflictException);
    expect(prisma.doraIncident.create).not.toHaveBeenCalled();
  });

  it('fails inside the transaction when another request escalated it first', async () => {
    const { service, prisma } = setup({}, 0);
    await expect(service.escalateToDora('i1', ORG, USER)).rejects.toThrow(ConflictException);
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  // The real permissions matrix, with only the user record faked.
  const attempt = async (record: Record<string, unknown>) => {
    const permissions = new PermissionsService({
      user: { findUnique: jest.fn().mockResolvedValue({ permissions: [], orgRoleId: null, orgRole: null, ...record }) },
    } as any);
    const service = { escalateToDora: jest.fn().mockResolvedValue('done') };
    const controller = new ItsmController(service as any, permissions);
    const result = controller.escalateToDora('i1', { id: USER, organizationId: ORG, role: record.role });
    return { result, service };
  };

  it.each(['ADMIN', 'CISO', 'COMPLIANCE_MANAGER', 'CONSULTANT', 'TECNICO_IT'])('lets %s escalate', async (role) => {
    const { result } = await attempt({ role });
    await expect(result).resolves.toBe('done');
  });

  const customRole = { orgRoleId: 'r1', orgRole: { isActive: true, permissions: { itsm: 'write', dora: 'read' } } };

  it.each([
    ['an IT technician whose DORA access was taken away', { role: 'TECNICO_IT', permissions: [{ module: 'dora', level: 0 }] }],
    ['another role that only reads DORA', { role: 'INTERNAL_AUDITOR' }],
    ['another role with a custom profile that only reads DORA', { role: 'VIEWER', ...customRole }],
  ])('refuses %s', async (_who, record) => {
    const { result, service } = await attempt(record);
    await expect(result).rejects.toThrow(ForbiddenException);
    expect(service.escalateToDora).not.toHaveBeenCalled();
  });

  it('gives the IT technician no other way to write in DORA', async () => {
    const { result } = await attempt({ role: 'TECNICO_IT' });
    await result;
    for (const method of ['createIncident', 'updateIncident', 'deleteIncident'] as const) {
      expect(Reflect.getMetadata(REQUIRE_MODULE_KEY, DoraController.prototype[method])).toEqual({ module: 'dora', minLevel: 2 });
    }
    const permissions = new PermissionsService({
      user: { findUnique: jest.fn().mockResolvedValue({ role: 'TECNICO_IT', permissions: [] }) },
    } as any);
    await expect(permissions.checkPermission(USER, 'dora', 2)).rejects.toThrow(ForbiddenException);
  });

  it('does not escalate an incident of another organisation', async () => {
    const { service, prisma } = make();
    prisma.doraIncident = model();
    await expect(service.escalateToDora('i1', ORG, USER)).rejects.toThrow(NotFoundException);
    expect(prisma.doraIncident.create).not.toHaveBeenCalled();
  });
});
