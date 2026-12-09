import { AuditLogsService } from '../audit-logs.service';

function setup() {
  const prisma = {
    auditLog: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
  };
  return { prisma, service: new AuditLogsService(prisma as any) };
}

describe('AuditLogsService.findAll: the query string', () => {
  it('keeps the page and the page size within bounds', async () => {
    const { prisma, service } = setup();
    expect(await service.findAll('o1', -4, 1_000_000)).toMatchObject({ page: 1, limit: 200 });
    expect(prisma.auditLog.findMany.mock.calls[0][0]).toMatchObject({ skip: 0, take: 200 });
    await service.findAll('o1', 3, 0);
    expect(prisma.auditLog.findMany.mock.calls[1][0]).toMatchObject({ skip: 2, take: 1 });
  });

  it('always filters by the organisation, and reads entity and user as plain text only', async () => {
    const { prisma, service } = setup();
    await service.findAll('o1', 1, 50, { contains: 'x' }, ['a']);
    expect(prisma.auditLog.findMany.mock.calls[0][0].where).toEqual({ organizationId: 'o1' });
    await service.findAll('o1', 1, 50, 'Risk', 'u1');
    expect(prisma.auditLog.findMany.mock.calls[1][0].where).toEqual({ organizationId: 'o1', entity: 'Risk', userId: 'u1' });
  });
});
