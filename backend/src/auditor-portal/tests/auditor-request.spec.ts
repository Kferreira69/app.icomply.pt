import { NotFoundException } from '@nestjs/common';
import { AuditorPortalService } from '../auditor-portal.service';

const DAY = 86_400_000;

function setup(session: Record<string, unknown> | null) {
  const prisma = {
    auditorSession: { findUnique: jest.fn(async () => session), update: jest.fn() },
    auditorRequest: { create: jest.fn(async ({ data }: any) => data), count: jest.fn(async () => 0) },
  };
  return { prisma, service: new AuditorPortalService(prisma as any, {} as any, {} as any) };
}

describe('AuditorPortalService.createRequest', () => {
  it('records the request of a session within its validity', async () => {
    const { service } = setup({ id: 's1', isActive: true, expiresAt: new Date(Date.now() + DAY) });
    await expect(service.createRequest('tk', { subject: 'Dúvida' })).resolves.toMatchObject({ sessionId: 's1', status: 'OPEN' });
  });

  it('refuses an expired session that was never opened again, and closes it', async () => {
    const { prisma, service } = setup({ id: 's1', isActive: true, expiresAt: new Date(Date.now() - DAY) });
    await expect(service.createRequest('tk', { subject: 'Dúvida' })).rejects.toThrow(NotFoundException);
    expect(prisma.auditorRequest.create).not.toHaveBeenCalled();
    expect(prisma.auditorSession.update).toHaveBeenCalledWith({ where: { token: 'tk' }, data: { isActive: false } });
  });

  it.each([
    ['revoked', { id: 's1', isActive: false, expiresAt: new Date(Date.now() + DAY) }],
    ['unknown', null],
  ])('refuses a %s session', async (_, session) => {
    const { prisma, service } = setup(session);
    await expect(service.createRequest('tk', { subject: 'Dúvida' })).rejects.toThrow(NotFoundException);
    expect(prisma.auditorRequest.create).not.toHaveBeenCalled();
  });
});

describe('a request without a subject', () => {
  it('is refused and nothing is written', async () => {
    const { prisma, service } = setup({ id: 's1', isActive: true, expiresAt: new Date(Date.now() + DAY) });
    await expect(service.createRequest('tk', { message: 'sem assunto' })).rejects.toThrow('Assunto é obrigatório');
    expect(prisma.auditorRequest.create).not.toHaveBeenCalled();
  });
});
