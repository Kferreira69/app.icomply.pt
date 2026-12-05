import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CapaService } from '../capa.service';

const ORG = 'org-1';
const echo = async ({ data }: any) => ({ id: 'x', ...data });

function make() {
  const prisma: any = {
    capa: {
      create: jest.fn().mockImplementation(echo),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(echo),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) },
    finding: { findFirst: jest.fn().mockResolvedValue({ id: 'f1' }) },
  };
  const permissions: any = { getUserPermissions: jest.fn().mockResolvedValue({ capa: 2, audits: 2 }) };
  return { service: new CapaService(prisma, permissions), prisma, permissions };
}

describe('CapaService input handling', () => {
  describe('create', () => {
    const dto: any = { title: 'T', description: 'D' };

    it('sets createdById from the caller and ignores protected fields', async () => {
      const { service, prisma } = make();
      await service.create(
        { ...dto, createdById: 'u-extra', status: 'CLOSED', closedAt: '2020-01-01', verifiedAt: '2020-01-01', id: 'forced' } as any,
        'u1',
        ORG,
      );
      const data = prisma.capa.create.mock.calls[0][0].data;
      expect(data.createdById).toBe('u1');
      expect(data.title).toBe('T');
      expect(data).not.toHaveProperty('status');
      for (const k of ['closedAt', 'verifiedAt', 'id']) expect(data).not.toHaveProperty(k);
    });

    it('rejects an assignee from another organisation and a finding from another organisation', async () => {
      const { service, prisma } = make();
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.create({ ...dto, assigneeId: 'foreign' } as any, 'u1', ORG)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'foreign', organizationId: ORG });

      prisma.user.findFirst.mockResolvedValue({ id: 'u2' });
      prisma.finding.findFirst.mockResolvedValue(null);
      await expect(service.create({ ...dto, findingId: 'foreign' } as any, 'u1', ORG)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.finding.findFirst.mock.calls[0][0].where).toEqual({ id: 'foreign', audit: { organizationId: ORG } });
      expect(prisma.capa.create).not.toHaveBeenCalled();
    });

    it('requires title and description', async () => {
      const { service } = make();
      await expect(service.create({ title: 'T' } as any, 'u1', ORG)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('update', () => {
    it('is scoped to the organisation (foreign CAPA -> 404)', async () => {
      const { service, prisma } = make();
      await expect(service.update('c1', ORG, { status: 'CLOSED' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.capa.findFirst.mock.calls[0][0].where).toEqual({ id: 'c1', createdBy: { organizationId: ORG } });
      expect(prisma.capa.update).not.toHaveBeenCalled();
    });

    it('ignores createdById / id / closedAt supplied by the caller and stamps closedAt itself', async () => {
      const { service, prisma } = make();
      prisma.capa.findFirst.mockResolvedValue({ id: 'c1' });
      await service.update('c1', ORG, {
        status: 'CLOSED',
        createdById: 'u-extra',
        id: 'other',
        closedAt: '1999-01-01',
        verifiedAt: '1999-01-01',
        rootCause: 'cause',
      });
      const call = prisma.capa.update.mock.calls[0][0];
      expect(call.where).toEqual({ id: 'c1' });
      expect(call.data.rootCause).toBe('cause');
      expect(call.data.closedAt.getFullYear()).toBeGreaterThan(2000);
      expect(call.data).not.toHaveProperty('createdById');
      expect(call.data).not.toHaveProperty('id');
      expect(call.data).not.toHaveProperty('verifiedAt');
    });

    it('rejects an invalid status / ragStatus / date and foreign references', async () => {
      const { service, prisma } = make();
      prisma.capa.findFirst.mockResolvedValue({ id: 'c1' });
      await expect(service.update('c1', ORG, { status: 'WHATEVER' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('c1', ORG, { ragStatus: 'PURPLE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('c1', ORG, { dueDate: 'nope' })).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.update('c1', ORG, { assigneeId: 'foreign' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.capa.update).not.toHaveBeenCalled();
    });

    it('accepts the fields the page sends and an empty assignee clears it', async () => {
      const { service, prisma } = make();
      prisma.capa.findFirst.mockResolvedValue({ id: 'c1' });
      await service.update('c1', ORG, {
        title: 'N', description: 'D', rootCause: 'r', correctiveAction: 'c', preventiveAction: 'p', dueDate: '2030-01-31', status: 'IN_PROGRESS', assigneeId: '',
      });
      const data = prisma.capa.update.mock.calls[0][0].data;
      expect(data.dueDate).toBeInstanceOf(Date);
      expect(data.assigneeId).toBeNull();
      expect(data.status).toBe('IN_PROGRESS');
    });
  });
});

describe('CapaService form options and clearing fields', () => {
  it('offers only the organisation\'s active people (no support agents) and its findings', async () => {
    const { service, prisma } = make();
    prisma.user.findMany = jest.fn().mockResolvedValue([{ id: 'u2' }]);
    prisma.finding.findMany = jest.fn().mockResolvedValue([{ id: 'f1' }]);
    await expect(service.options('u1', ORG)).resolves.toEqual({ assignees: [{ id: 'u2' }], findings: [{ id: 'f1' }] });
    expect(prisma.user.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG, status: 'ACTIVE', role: { not: 'SUPPORT' } });
    expect(prisma.user.findMany.mock.calls[0][0].select).toEqual({ id: true, firstName: true, lastName: true });
    expect(prisma.finding.findMany.mock.calls[0][0].where).toEqual({ audit: { organizationId: ORG } });
  });

  it('keeps the findings from someone without access to audits', async () => {
    const { service, prisma, permissions } = make();
    permissions.getUserPermissions.mockResolvedValue({ capa: 2, audits: 0 });
    prisma.user.findMany = jest.fn().mockResolvedValue([]);
    prisma.finding.findMany = jest.fn();
    await expect(service.options('u1', ORG)).resolves.toEqual({ assignees: [], findings: [] });
    expect(prisma.finding.findMany).not.toHaveBeenCalled();
  });

  it('empties the optional fields sent as null', async () => {
    const { service, prisma } = make();
    prisma.capa.findFirst.mockResolvedValue({ id: 'c1', status: 'OPEN' });
    await service.update('c1', ORG, { rootCause: null, correctiveAction: null, preventiveAction: null, dueDate: null, assigneeId: null, findingId: null });
    expect(prisma.capa.update.mock.calls[0][0].data).toEqual({
      rootCause: null, correctiveAction: null, preventiveAction: null, dueDate: null, assigneeId: null, findingId: null,
    });
  });
});
