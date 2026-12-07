import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AuditorPortalService } from '../auditor-portal.service';
import { LINK_UNAVAILABLE } from '../../common/security/public-link';

const DAY = 86_400_000;
const ahead = () => new Date(Date.now() + DAY);
const stored = { id: 's1', organizationId: 'org1', auditorName: 'Ana', token: 'old-token', isActive: true, expiresAt: ahead() };

function setup(session: Record<string, unknown> | null = stored) {
  const prisma = {
    auditorSession: {
      findFirst: jest.fn(async () => session),
      findUnique: jest.fn(async () => session),
      update: jest.fn(async ({ data }: any) => ({ ...session, ...data })),
    },
    auditLog: { create: jest.fn(async () => ({})) },
    $transaction: jest.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
  };
  const trail = () => (prisma.auditLog.create.mock.calls as any[]).map((c) => c[0].data);
  return { prisma, trail, service: new AuditorPortalService(prisma as any, {} as any, {} as any) };
}

describe('the link of an auditor access', () => {
  it('gives the same answer to an unknown, switched off or expired link', async () => {
    for (const session of [null, { ...stored, isActive: false }, { ...stored, expiresAt: new Date(0) }]) {
      const { service } = setup(session);
      await expect(service.getPortal('tk')).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.getPortal('tk')).rejects.toThrow(LINK_UNAVAILABLE);
      await expect(service.getEvidenceFile('tk', 'e1')).rejects.toThrow(LINK_UNAVAILABLE);
    }
  });

  it('is replaced, switched off and on and moved, each written in the trail without the token', async () => {
    const { prisma, trail, service } = setup();
    const rotated: any = await service.rotateLink('s1', 'org1', 'u1');
    expect(rotated.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    await service.deactivateSession('s1', 'org1', 'u1');
    await service.setLink('s1', 'org1', 'u1', { expiresAt: new Date(Date.now() + 10 * DAY).toISOString() });
    await service.setLink('s1', 'org1', 'u1', { enabled: false });
    expect(trail().map((d) => d.action)).toEqual(['LINK_ROTATED', 'LINK_DISABLED', 'LINK_EXPIRY_CHANGED', 'LINK_DISABLED']);
    expect(trail()[0]).toMatchObject({ organizationId: 'org1', userId: 'u1', entity: 'auditor-portal', entityId: 's1' });
    expect(JSON.stringify(trail())).not.toContain(rotated.token);
    expect(prisma.auditorSession.findFirst).toHaveBeenCalledWith({ where: { id: 's1', organizationId: 'org1' } });
  });

  it('is switched on again only with an end that has not passed', async () => {
    const lapsed = { ...stored, isActive: false, expiresAt: new Date(0) };
    const { prisma, trail, service } = setup(lapsed);
    await expect(service.setLink('s1', 'org1', 'u1', { enabled: true })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.auditorSession.update).not.toHaveBeenCalled();
    await service.setLink('s1', 'org1', 'u1', { enabled: true, expiresAt: ahead().toISOString() });
    expect(trail().map((d) => d.action)).toEqual(['LINK_EXPIRY_CHANGED', 'LINK_ENABLED']);
  });

  it.each([
    ['no end', null],
    ['a past end', '2020-01-01'],
    ['an end years away', new Date(Date.now() + 5 * 365 * DAY).toISOString()],
  ])('refuses %s', async (_name, expiresAt) => {
    const { prisma, service } = setup();
    await expect(service.setLink('s1', 'org1', 'u1', { expiresAt })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.auditorSession.update).not.toHaveBeenCalled();
  });

  it('is not known to another organisation', async () => {
    const { service } = setup(null);
    await expect(service.rotateLink('s1', 'org2', 'u1')).rejects.toBeInstanceOf(NotFoundException);
  });
});
