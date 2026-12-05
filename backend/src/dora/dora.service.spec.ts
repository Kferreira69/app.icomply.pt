import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DoraService } from './dora.service';

const setup = () => {
  const prisma = {
    doraIncident: {
      findFirst: jest.fn().mockResolvedValue({ id: 'i1', organizationId: 'org1' }),
      update: jest.fn().mockResolvedValue({}),
    },
    doraTest: {
      findFirst: jest.fn().mockResolvedValue({ id: 't1', organizationId: 'org1' }),
      update: jest.fn().mockResolvedValue({}),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) },
  };
  return { prisma, service: new DoraService(prisma as any) };
};

// A whole record as the API returns it, sent back with a few edits.
const readBack = {
  id: 'another-id',
  organizationId: 'org2',
  reportedById: 'u9',
  createdAt: '2020-01-01T00:00:00.000Z',
  updatedAt: '2020-01-01T00:00:00.000Z',
  organization: { connect: { id: 'org2' } },
  reportedBy: { connect: { id: 'u9' } },
  conductedBy: { connect: { id: 'u9' } },
  itsmIncidents: { connect: [{ id: 'x' }] },
};

const written = (fn: jest.Mock) => fn.mock.calls[0][0].data;

describe('DoraService.updateIncident', () => {
  it('writes the editable fields and nothing else', async () => {
    const { prisma, service } = setup();
    await service.updateIncident('org1', 'i1', {
      ...readBack,
      title: ' Falha de rede ',
      description: 'Descrição',
      severity: 'MAJOR',
      category: 'AVAILABILITY',
      status: 'RESOLVED',
      affectedSystems: ['ERP', ' CRM '],
      detectedAt: '2026-01-01T10:00',
      resolvedAt: '2026-01-02T10:00:00.000Z',
      rootCause: 'Cabo',
      impact: '',
      estimatedLoss: 1500,
      reportedToRegulator: true,
      initialReportAt: '2026-01-01T12:00:00.000Z',
      intermediaryReportAt: '',
      finalReportAt: undefined,
      regulatoryRef: 'REF-1',
    } as any);

    expect(prisma.doraIncident.update.mock.calls[0][0].where).toEqual({ id: 'i1' });
    expect(written(prisma.doraIncident.update)).toStrictEqual({
      title: 'Falha de rede',
      description: 'Descrição',
      severity: 'MAJOR',
      category: 'AVAILABILITY',
      status: 'RESOLVED',
      affectedSystems: ['ERP', 'CRM'],
      rootCause: 'Cabo',
      impact: null,
      estimatedLoss: 1500,
      reportedToRegulator: true,
      regulatoryRef: 'REF-1',
      resolvedAt: new Date('2026-01-02T10:00:00.000Z'),
      initialReportAt: new Date('2026-01-01T12:00:00.000Z'),
    });
  });

  it('leaves alone what was not sent', async () => {
    const { prisma, service } = setup();
    await service.updateIncident('org1', 'i1', { status: 'CLOSED' } as any);
    expect(written(prisma.doraIncident.update)).toStrictEqual({ status: 'CLOSED' });
  });

  it.each([
    [{ title: '  ' }],
    [{ severity: 'HUGE' }],
    [{ status: null }],
    [{ affectedSystems: 'ERP' }],
    [{ estimatedLoss: 'muito' }],
    [{ reportedToRegulator: 'talvez' }],
    [{ resolvedAt: 'ontem' }],
  ])('refuses %j', async (body) => {
    const { prisma, service } = setup();
    await expect(service.updateIncident('org1', 'i1', body as any)).rejects.toThrow(BadRequestException);
    expect(prisma.doraIncident.update).not.toHaveBeenCalled();
  });

  it('does not find an incident that the organisation does not have', async () => {
    const { prisma, service } = setup();
    prisma.doraIncident.findFirst.mockResolvedValue(null);
    await expect(service.updateIncident('org1', 'i1', { title: 'x' })).rejects.toThrow(NotFoundException);
    expect(prisma.doraIncident.update).not.toHaveBeenCalled();
  });
});

describe('DoraService.updateTest', () => {
  it('writes the editable fields and nothing else', async () => {
    const { prisma, service } = setup();
    await service.updateTest('org1', 't1', {
      ...readBack,
      title: 'Teste anual',
      testType: 'TLPT',
      status: 'COMPLETED',
      scope: 'Produção',
      provider: 'Fornecedor',
      plannedDate: '2026-03-01',
      executedDate: '2026-03-02',
      nextTestDate: '',
      remediationDeadline: '2026-04-01',
      findings: 'Duas',
      criticalFindings: 1,
      highFindings: 0,
      remediationStatus: 'Em curso',
    } as any);

    expect(written(prisma.doraTest.update)).toStrictEqual({
      title: 'Teste anual',
      testType: 'TLPT',
      status: 'COMPLETED',
      scope: 'Produção',
      provider: 'Fornecedor',
      findings: 'Duas',
      criticalFindings: 1,
      highFindings: 0,
      remediationStatus: 'Em curso',
      plannedDate: new Date('2026-03-01'),
      executedDate: new Date('2026-03-02'),
      remediationDeadline: new Date('2026-04-01'),
    });
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
  });

  it('takes as conductor a user of the organisation, or clears it', async () => {
    const { prisma, service } = setup();
    await service.updateTest('org1', 't1', { conductedById: 'u2' });
    expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'u2', organizationId: 'org1' });
    expect(written(prisma.doraTest.update)).toStrictEqual({ conductedById: 'u2' });

    prisma.doraTest.update.mockClear();
    await service.updateTest('org1', 't1', { conductedById: '' });
    expect(written(prisma.doraTest.update)).toStrictEqual({ conductedById: null });
  });

  it('refuses a conductor the organisation does not have', async () => {
    const { prisma, service } = setup();
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(service.updateTest('org1', 't1', { conductedById: 'u9' })).rejects.toThrow(BadRequestException);
    expect(prisma.doraTest.update).not.toHaveBeenCalled();
  });

  it.each([[{ testType: 'OTHER' }], [{ criticalFindings: -1 }], [{ highFindings: 1.5 }], [{ plannedDate: 'amanhã' }]])(
    'refuses %j',
    async (body) => {
      const { prisma, service } = setup();
      await expect(service.updateTest('org1', 't1', body as any)).rejects.toThrow(BadRequestException);
      expect(prisma.doraTest.update).not.toHaveBeenCalled();
    },
  );
});
