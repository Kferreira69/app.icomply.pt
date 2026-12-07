import { BadRequestException } from '@nestjs/common';
import { DoraService } from './dora.service';

const setup = () => {
  const prisma = {
    doraIncident: {
      create: jest.fn().mockResolvedValue({}),
      findFirst: jest.fn().mockResolvedValue({ id: 'i1', organizationId: 'org1', detectedAt: new Date('2026-01-01T10:00') }),
      update: jest.fn().mockResolvedValue({}),
    },
    doraTest: {
      create: jest.fn().mockResolvedValue({}),
      findFirst: jest.fn().mockResolvedValue({ id: 't1', organizationId: 'org1' }),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  return { prisma, service: new DoraService(prisma as any) };
};

const written = (fn: jest.Mock) => fn.mock.calls[0][0].data;

// What the "Registar Incidente" and "Registar Teste" forms send.
const incident = {
  title: 'Falha de rede',
  description: '',
  severity: 'MAJOR',
  category: 'AVAILABILITY',
  status: 'OPEN',
  affectedSystems: ['ERP'],
  detectedAt: '2026-01-01T10:00',
  resolvedAt: '2026-01-02T10:00',
  rootCause: 'Cabo',
  impact: '',
  estimatedLoss: null,
  reportedToRegulator: true,
  regulatoryRef: 'REF-1',
};
const resilienceTest = {
  title: 'Teste anual',
  testType: 'TLPT',
  status: 'COMPLETED',
  scope: null,
  provider: 'Fornecedor',
  plannedDate: '2026-03-01',
  executedDate: '2026-03-02',
  nextTestDate: '2027-03-02',
  findings: null,
  criticalFindings: 2,
  highFindings: 5,
  remediationStatus: null,
};

describe('DoraService.createIncident', () => {
  it('keeps every field of the form', async () => {
    const { prisma, service } = setup();
    await service.createIncident('org1', 'u1', incident as any);

    expect(written(prisma.doraIncident.create)).toStrictEqual({
      organizationId: 'org1',
      reportedById: 'u1',
      title: 'Falha de rede',
      description: '',
      severity: 'MAJOR',
      category: 'AVAILABILITY',
      status: 'OPEN',
      affectedSystems: ['ERP'],
      detectedAt: new Date('2026-01-01T10:00'),
      resolvedAt: new Date('2026-01-02T10:00'),
      rootCause: 'Cabo',
      impact: null,
      estimatedLoss: null,
      reportedToRegulator: true,
      regulatoryRef: 'REF-1',
    });
  });

  it('takes the organisation and the reporter from the session, never from the request', async () => {
    const { prisma, service } = setup();
    await service.createIncident('org1', 'u1', {
      ...incident,
      id: 'x',
      organizationId: 'org2',
      reportedById: 'u9',
      organization: { connect: { id: 'org2' } },
      itsmIncidents: { connect: [{ id: 'x' }] },
    } as any);

    const data = written(prisma.doraIncident.create);
    expect(data).toMatchObject({ organizationId: 'org1', reportedById: 'u1' });
    expect(Object.keys(data)).not.toEqual(expect.arrayContaining(['id']));
    expect(data.organization).toBeUndefined();
    expect(data.itsmIncidents).toBeUndefined();
  });

  it.each([
    [{ title: ' ' }],
    [{ severity: undefined }],
    [{ category: 'OTHER' }],
    [{ status: 'DONE' }],
    [{ detectedAt: '' }],
    [{ detectedAt: 'ontem' }],
    [{ resolvedAt: 'ontem' }],
  ])('refuses %j', async (change) => {
    const { prisma, service } = setup();
    await expect(service.createIncident('org1', 'u1', { ...incident, ...change } as any)).rejects.toThrow(BadRequestException);
    expect(prisma.doraIncident.create).not.toHaveBeenCalled();
  });
});

describe('DoraService.createTest', () => {
  it('keeps every field of the form', async () => {
    const { prisma, service } = setup();
    await service.createTest('org1', 'u1', { ...resilienceTest, organizationId: 'org2', conductedById: 'u9' } as any);

    expect(written(prisma.doraTest.create)).toStrictEqual({
      organizationId: 'org1',
      conductedById: 'u1',
      title: 'Teste anual',
      testType: 'TLPT',
      status: 'COMPLETED',
      scope: null,
      provider: 'Fornecedor',
      plannedDate: new Date('2026-03-01'),
      executedDate: new Date('2026-03-02'),
      nextTestDate: new Date('2027-03-02'),
      findings: null,
      criticalFindings: 2,
      highFindings: 5,
      remediationStatus: null,
    });
  });

  it.each([[{ title: undefined }], [{ testType: 'OTHER' }], [{ plannedDate: '' }], [{ criticalFindings: -1 }]])(
    'refuses %j',
    async (change) => {
      const { prisma, service } = setup();
      await expect(service.createTest('org1', 'u1', { ...resilienceTest, ...change } as any)).rejects.toThrow(BadRequestException);
      expect(prisma.doraTest.create).not.toHaveBeenCalled();
    },
  );
});

describe('DoraService: clearing optional fields', () => {
  it('clears what an incident edit sends as null', async () => {
    const { prisma, service } = setup();
    await service.updateIncident('org1', 'u1', 'i1', {
      resolvedAt: null, rootCause: null, regulatoryRef: null, estimatedLoss: null, impact: '',
    } as any);

    expect(written(prisma.doraIncident.update)).toStrictEqual({
      rootCause: null, impact: null, estimatedLoss: null, regulatoryRef: null, resolvedAt: null,
    });
  });

  it('clears what a test edit sends as null, and never the planned date', async () => {
    const { prisma, service } = setup();
    await service.updateTest('org1', 't1', {
      executedDate: null, nextTestDate: null, scope: null, provider: null, plannedDate: null,
    } as any);

    expect(written(prisma.doraTest.update)).toStrictEqual({
      scope: null, provider: null, executedDate: null, nextTestDate: null,
    });
  });
});
