import { BadRequestException } from '@nestjs/common';
import { GdprService } from '../gdpr.service';

const ORG = 'org-1';
const DAY = 86_400_000;
const plusDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);

function make(current: any = {}) {
  const echo = async ({ data }: any) => ({ id: 'x', ...current, ...data });
  const prisma: any = {
    breachNotification: {
      findFirst: jest.fn().mockResolvedValue({ id: 'b1', ...current }),
      create: jest.fn().mockImplementation(echo),
      update: jest.fn().mockImplementation(echo),
    },
  };
  const licensing: any = { hasActiveAddon: jest.fn().mockResolvedValue(false) };
  return { service: new GdprService(prisma, {} as any, licensing), prisma };
}

describe('data breach notice dates', () => {
  const base = { title: 'T', description: 'D', discoveredAt: '2026-03-10T10:00:40.000Z' };
  const stored = {
    discoveredAt: new Date('2026-03-10T10:00:00Z'), supervisoryAuthorityNotifiedAt: new Date('2026-03-11T10:00:00Z'), dataSubjectsNotifiedAt: null,
  };

  it.each(['supervisoryAuthorityNotifiedAt', 'dataSubjectsNotifiedAt'])('refuses %s before the detection', async (field) => {
    const { service, prisma } = make();
    await expect(service.createBreach({ ...base, [field]: '2026-03-09T10:00:00Z' }, 'me', ORG)).rejects.toThrow('anterior à data de deteção');
    expect(prisma.breachNotification.create).not.toHaveBeenCalled();
  });

  it('refuses a notice in the future', async () => {
    const { service } = make();
    await expect(
      service.createBreach({ ...base, supervisoryAuthorityNotifiedAt: plusDays(new Date(), 2).toISOString() }, 'me', ORG),
    ).rejects.toThrow('não pode ser no futuro');
  });

  it('accepts a notice in the minute of the detection, and empty dates', async () => {
    const { service, prisma } = make();
    await service.createBreach({ ...base, supervisoryAuthorityNotifiedAt: '2026-03-10T10:00:00.000Z', dataSubjectsNotifiedAt: '' }, 'me', ORG);
    expect(prisma.breachNotification.create.mock.calls[0][0].data.dataSubjectsNotifiedAt).toBeNull();
  });

  it('checks an update against what is already recorded', async () => {
    const { service } = make(stored);
    await expect(service.updateBreach('b1', ORG, { dataSubjectsNotifiedAt: '2026-03-01T00:00:00Z' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.updateBreach('b1', ORG, { discoveredAt: '2026-03-12T00:00:00Z' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('keeps an older record with inconsistent dates editable in its other fields', async () => {
    const { service, prisma } = make({ ...stored, supervisoryAuthorityNotifiedAt: new Date('2026-03-01T00:00:00Z') });
    await service.updateBreach('b1', ORG, { rootCause: 'causa' });
    expect(prisma.breachNotification.update).toHaveBeenCalled();
  });
});
