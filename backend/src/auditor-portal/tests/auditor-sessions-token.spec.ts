import { AuditorPortalController } from '../auditor-portal.controller';
import { AuditorPortalService } from '../auditor-portal.service';

const row = { id: 's1', token: 'secret-link', auditorName: 'A', requests: [] };

const setup = (auditsLevel: number) => {
  const prisma = { auditorSession: { findMany: jest.fn(async () => [row]) } };
  const service = new AuditorPortalService(prisma as any, {} as any, {} as any);
  const permissions = { getUserPermissions: jest.fn(async () => ({ audits: auditsLevel })) };
  return new AuditorPortalController(service, permissions as any);
};

describe('Auditor accesses list', () => {
  it('keeps the link away from who only reads audits', async () => {
    const [session] = await setup(1).listSessions('org-1', 'u1');
    expect(session).toEqual({ id: 's1', auditorName: 'A', requests: [] });
  });

  it('gives it to who manages accesses', async () => {
    const [session] = await setup(2).listSessions('org-1', 'u1');
    expect(session.token).toBe('secret-link');
  });
});
