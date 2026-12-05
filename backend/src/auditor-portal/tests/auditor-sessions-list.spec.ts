import { AuditorPortalService } from '../auditor-portal.service';

describe('auditor sessions list', () => {
  it('brings every request of each access, so none is left unanswered out of sight', async () => {
    const prisma: any = { auditorSession: { findMany: jest.fn().mockResolvedValue([]) } };
    const service = new AuditorPortalService(prisma, {} as any, {} as any);

    await service.listSessions('o1');

    expect(prisma.auditorSession.findMany).toHaveBeenCalledWith({
      where: { organizationId: 'o1' },
      include: { requests: { orderBy: { createdAt: 'desc' } } },
      orderBy: { createdAt: 'desc' },
    });
  });
});
