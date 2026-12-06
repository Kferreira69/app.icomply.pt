import { GdprService } from '../gdpr.service';

const build = (mode: string, sendFails = false) => {
  const prisma: any = {
    dataProcessingActivity: { groupBy: jest.fn(async () => []) },
    dpia: { groupBy: jest.fn(async () => []) },
    breachNotification: { groupBy: jest.fn(async () => []) },
    dataSubjectRequest: {
      groupBy: jest.fn(async () => [{ status: 'RECEIVED', _count: 2 }, { status: 'IN_PROGRESS', _count: 1 }, { status: 'COMPLETED', _count: 4 }]),
      create: jest.fn(async ({ data }: any) => ({ id: 'abcdef12-0000', ...data })),
    },
    organization: { findUnique: jest.fn(async () => ({ id: 'o1', name: 'Acme' })) },
    dsarEvent: { create: jest.fn() },
  };
  const mail: any = {
    getMode: () => mode,
    sendDsarConfirmation: jest.fn(async () => { if (sendFails) throw new Error('smtp down'); }),
  };
  const service = new GdprService(prisma, mail, { hasActiveAddon: jest.fn(async () => false) } as any);
  return { service, prisma, mail };
};

describe('GDPR dashboard', () => {
  it('counts the requests of data subjects still open', async () => {
    const { service } = build('smtp');
    const stats: any = await service.getDashboard('o1');
    expect(stats.dsar).toEqual({ total: 7, open: 3 });
  });
});

describe('public request: the confirmation e-mail', () => {
  const dto = { type: 'ACCESS', subjectEmail: 'ana@example.test', subjectName: 'Ana' };

  it('is reported as sent only when it was', async () => {
    const { service, mail } = build('smtp');
    expect((await service.submitPublicDsar('acme', dto) as any).confirmationSent).toBe(true);
    expect(mail.sendDsarConfirmation).toHaveBeenCalledTimes(1);
  });

  it('is not reported when there is no mail provider, and nothing is attempted', async () => {
    const { service, mail } = build('stub');
    const result: any = await service.submitPublicDsar('acme', dto);
    expect(result.success).toBe(true);
    expect(result.confirmationSent).toBe(false);
    expect(mail.sendDsarConfirmation).not.toHaveBeenCalled();
  });

  it('keeps the request when sending fails, and says it was not sent', async () => {
    const { service, prisma } = build('smtp', true);
    const result: any = await service.submitPublicDsar('acme', dto);
    expect(result.success).toBe(true);
    expect(result.confirmationSent).toBe(false);
    expect(prisma.dataSubjectRequest.create).toHaveBeenCalledTimes(1);
  });
});
