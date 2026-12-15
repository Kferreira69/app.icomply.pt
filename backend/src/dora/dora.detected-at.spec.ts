import { BadRequestException, NotFoundException } from '@nestjs/common';
import { translateMessage } from '../common/i18n/errors/translate';
import { DoraService } from './dora.service';

const STORED = new Date('2026-03-10T09:15:42.123Z'); // seconds the screen never shows

const setup = (stored: Record<string, unknown> = {}) => {
  const prisma: any = {
    doraIncident: {
      findFirst: jest.fn().mockResolvedValue({ id: 'i1', organizationId: 'org1', detectedAt: STORED, resolvedAt: null, ...stored }),
      update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'i1', title: 'Falha de rede', ...data })),
      delete: jest.fn().mockResolvedValue({}),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}), findMany: jest.fn().mockResolvedValue([]) },
  };
  prisma.$transaction = jest.fn((run: (tx: unknown) => unknown) => run(prisma));
  return { prisma, service: new DoraService(prisma) };
};

const save = (service: DoraService, body: Record<string, unknown>) => service.updateIncident('org1', 'u1', 'i1', body as any);

describe('DORA incident: correcting the detection date', () => {
  it('saves the new date and, in the same transaction, who changed it and from what', async () => {
    const { prisma, service } = setup();
    await save(service, { detectedAt: '2026-03-09T18:00:00.000Z' });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.doraIncident.update.mock.calls[0][0].data).toStrictEqual({ detectedAt: new Date('2026-03-09T18:00:00.000Z') });
    expect(prisma.auditLog.create.mock.calls[0][0].data).toStrictEqual({
      organizationId: 'org1',
      userId: 'u1',
      action: 'UPDATE_DETECTED_AT',
      entity: 'dora',
      entityId: 'i1',
      metadata: {
        title: 'Falha de rede',
        detectedAtBefore: '2026-03-10T09:15:42.123Z',
        detectedAtAfter: '2026-03-09T18:00:00.000Z',
      },
    });
  });

  it('does not save the date when the record of the change cannot be written', async () => {
    const { prisma, service } = setup();
    prisma.auditLog.create.mockRejectedValue(new Error('no room'));
    await expect(save(service, { detectedAt: '2026-03-09T18:00:00.000Z' })).rejects.toThrow('no room');
  });

  it.each([
    ['not sent', { status: 'CLOSED' }],
    ['sent empty', { detectedAt: '' }],
    ['the same minute as the stored one', { detectedAt: '2026-03-10T09:15:00.000Z' }],
  ])('records nothing and keeps the stored date when it is %s', async (_, body) => {
    const { prisma, service } = setup();
    await save(service, body);
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
    expect(prisma.doraIncident.update.mock.calls[0][0].data).not.toHaveProperty('detectedAt');
  });

  it.each([
    ['removed', { detectedAt: null }, {}],
    ['not a date', { detectedAt: 'ontem' }, {}],
    ['in the future', { detectedAt: new Date(Date.now() + 3_600_000).toISOString() }, {}],
    ['after the stored resolution', { detectedAt: '2026-03-12T08:00:00.000Z' }, { resolvedAt: new Date('2026-03-11T08:00:00.000Z') }],
    ['after the resolution sent with it', { detectedAt: '2026-03-09T08:00:00.000Z', resolvedAt: '2026-03-08T08:00:00.000Z' }, {}],
  ])('refuses a detection date that is %s', async (_, body, stored) => {
    const { prisma, service } = setup(stored);
    await expect(save(service, body)).rejects.toThrow(BadRequestException);
    expect(prisma.doraIncident.update).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('accepts a later detection when the same save clears the resolution', async () => {
    const { prisma, service } = setup({ resolvedAt: new Date('2026-03-11T08:00:00.000Z') });
    await save(service, { detectedAt: '2026-03-12T08:00:00.000Z', resolvedAt: null });
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it('changes nothing on an incident of another organisation', async () => {
    const { prisma, service } = setup();
    prisma.doraIncident.findFirst.mockResolvedValue(null);
    await expect(save(service, { detectedAt: '2026-03-09T18:00:00.000Z' })).rejects.toThrow(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('reads the corrections of that incident, of that organisation, with who made each one', async () => {
    const { prisma, service } = setup();
    const at = new Date('2026-03-11T10:00:00.000Z');
    const metadata = { detectedAtBefore: '2026-03-10T09:15:42.123Z', detectedAtAfter: '2026-03-09T18:00:00.000Z' };
    prisma.auditLog.findMany.mockResolvedValue([
      { createdAt: at, metadata, user: { firstName: 'Ana', lastName: 'Silva' } },
      { createdAt: at, metadata, user: null },
    ]);

    const incident = await service.getIncident('org1', 'i1');

    expect(prisma.auditLog.findMany.mock.calls[0][0].where).toStrictEqual({
      organizationId: 'org1', entity: 'dora', entityId: 'i1', action: 'UPDATE_DETECTED_AT',
    });
    expect(incident.detectionCorrections).toStrictEqual([
      { at, from: metadata.detectedAtBefore, to: metadata.detectedAtAfter, by: 'Ana Silva' },
      { at, from: metadata.detectedAtBefore, to: metadata.detectedAtAfter, by: null },
    ]);
  });

  it('answers the refusals in the language of the user', () => {
    expect(translateMessage('Data de deteção não pode ser no futuro', 'en')).toBe('Detection date cannot be in the future');
    expect(translateMessage('Data de resolução não pode ser anterior à data de deteção', 'en'))
      .toBe('Resolution date cannot be earlier than the detection date');
  });
});

describe('DORA incident: a resolution cannot come before the detection', () => {
  const EARLIER = '2026-03-10T08:00:00.000Z';
  const LATER = '2026-03-10T11:00:00.000Z';

  it('refuses a resolution before the stored detection when only the resolution is sent', async () => {
    const { prisma, service } = setup();
    await expect(save(service, { resolvedAt: EARLIER })).rejects.toThrow('Data de resolução não pode ser anterior à data de deteção');
    expect(prisma.doraIncident.update).not.toHaveBeenCalled();
  });

  it('refuses it too when the screen sends the unchanged detection date along', async () => {
    const { prisma, service } = setup();
    await expect(save(service, { detectedAt: '2026-03-10T09:15:00.000Z', resolvedAt: EARLIER })).rejects.toThrow(BadRequestException);
    expect(prisma.doraIncident.update).not.toHaveBeenCalled();
  });

  it.each([
    ['after the detection', LATER],
    ['in the same minute as the detection', '2026-03-10T09:15:00.000Z'],
    ['cleared', null],
  ])('accepts a resolution that is %s', async (_, resolvedAt) => {
    const { prisma, service } = setup();
    await save(service, { resolvedAt });
    expect(prisma.doraIncident.update).toHaveBeenCalledTimes(1);
  });

  it('still saves the other fields of a record whose stored dates are already out of order', async () => {
    const { prisma, service } = setup({ resolvedAt: new Date(EARLIER) });
    await save(service, { status: 'CLOSED', resolvedAt: EARLIER });
    expect(prisma.doraIncident.update).toHaveBeenCalledTimes(1);
  });

  it('refuses to register an incident resolved before it was detected', async () => {
    const { prisma, service } = setup();
    prisma.doraIncident.create = jest.fn().mockResolvedValue({ id: 'i2' });
    const body = { title: 'Falha', severity: 'MINOR', category: 'AVAILABILITY', detectedAt: LATER, resolvedAt: EARLIER };

    await expect(service.createIncident('org1', 'u1', body as any)).rejects.toThrow('Data de resolução não pode ser anterior à data de deteção');
    expect(prisma.doraIncident.create).not.toHaveBeenCalled();

    await service.createIncident('org1', 'u1', { ...body, resolvedAt: LATER } as any);
    expect(prisma.doraIncident.create).toHaveBeenCalledTimes(1);
  });
});
