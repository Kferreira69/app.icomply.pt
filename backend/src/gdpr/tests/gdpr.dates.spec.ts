import { BadRequestException } from '@nestjs/common';
import { GdprService } from '../gdpr.service';

const ORG = 'org-1';
const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const plusDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);

function make(current: any = {}) {
  const echo = async ({ data }: any) => ({ id: 'x', ...current, ...data });
  const prisma: any = {
    breachNotification: {
      findFirst: jest.fn().mockResolvedValue({ id: 'b1', ...current }),
      create: jest.fn().mockImplementation(echo),
      update: jest.fn().mockImplementation(echo),
    },
    dataSubjectRequest: {
      findFirst: jest.fn().mockResolvedValue({ id: 'r1', ...current }),
      create: jest.fn().mockImplementation(echo),
      update: jest.fn().mockImplementation(echo),
    },
    dsarEvent: { create: jest.fn() },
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

describe('data subject request dates', () => {
  const request = { requestType: 'ACCESS', subjectName: 'Ana', subjectEmail: 'ana@example.pt' };
  const received = new Date('2026-03-01T09:00:00Z');
  const stored = { status: 'IN_PROGRESS', receivedAt: received, dueAt: plusDays(received, 30), respondedAt: null, extendedAt: null };
  const written = (prisma: any) => prisma.dataSubjectRequest.update.mock.calls[0][0].data;
  const events = (prisma: any) => prisma.dsarEvent.create.mock.calls.map((c: any) => c[0].data.type);

  it('counts the deadline from the reception, not from the registration', async () => {
    const { service, prisma } = make();
    await service.createDsar({ ...request, receivedAt: '2026-03-01' }, ORG);
    const data = prisma.dataSubjectRequest.create.mock.calls[0][0].data;
    expect(iso(data.receivedAt)).toBe('2026-03-01');
    expect(iso(data.dueAt)).toBe('2026-03-31');
  });

  it('refuses a reception date in the future', async () => {
    const { service } = make(stored);
    const receivedAt = iso(plusDays(new Date(), 2));
    await expect(service.createDsar({ ...request, receivedAt }, ORG)).rejects.toThrow('Data de receção não pode ser no futuro');
    await expect(service.updateDsar('r1', ORG, { receivedAt })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('moves a default deadline with the reception date and records both changes', async () => {
    const { service, prisma } = make(stored);
    await service.updateDsar('r1', ORG, { receivedAt: '2026-02-20', dueAt: iso(stored.dueAt) });
    expect(iso(written(prisma).dueAt)).toBe('2026-03-22');
    expect(events(prisma)).toEqual(['RECEIVED_CHANGED', 'DUE_CHANGED']);
  });

  it('keeps a deadline that was chosen or extended', async () => {
    const chosen = make({ ...stored, dueAt: new Date('2026-03-15T00:00:00Z') });
    await chosen.service.updateDsar('r1', ORG, { receivedAt: '2026-02-20' });
    expect(written(chosen.prisma)).not.toHaveProperty('dueAt');

    const extended = make({ ...stored, extendedAt: received });
    await extended.service.updateDsar('r1', ORG, { receivedAt: '2026-02-20' });
    expect(written(extended.prisma)).not.toHaveProperty('dueAt');
  });

  it('does not treat saving the same reception day again as a change', async () => {
    const { service, prisma } = make(stored);
    await service.updateDsar('r1', ORG, { receivedAt: '2026-03-01' });
    expect(written(prisma)).not.toHaveProperty('receivedAt');
    expect(events(prisma)).toEqual([]);
  });

  it('refuses a reception date later than the response', async () => {
    const { service } = make({ ...stored, status: 'COMPLETED', respondedAt: new Date('2026-03-05T00:00:00Z') });
    await expect(service.updateDsar('r1', ORG, { receivedAt: '2026-03-06' })).rejects.toThrow('posterior à data de resposta');
  });

  it('dates the answer when a request is refused', async () => {
    const { service, prisma } = make(stored);
    await service.updateDsar('r1', ORG, { status: 'REJECTED' });
    expect(written(prisma).respondedAt).toBeInstanceOf(Date);
  });

  it('does not invent a date when an already refused request is saved again', async () => {
    const { service, prisma } = make({ ...stored, status: 'REJECTED' });
    await service.updateDsar('r1', ORG, { status: 'REJECTED', responseNotes: 'nota' });
    expect(written(prisma)).not.toHaveProperty('respondedAt');
  });
});
