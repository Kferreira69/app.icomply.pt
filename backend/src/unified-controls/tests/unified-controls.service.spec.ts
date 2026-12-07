import { BadRequestException, NotFoundException } from '@nestjs/common';
import { FRAMEWORK_CATALOGUE, UnifiedControlsService } from '../unified-controls.service';

const ORG = 'org-1';
const echo = async ({ data }: any) => ({ id: 'x', ...data });

function make() {
  const prisma: any = {
    unifiedControl: {
      create: jest.fn().mockImplementation(echo),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(echo),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      upsert: jest.fn().mockResolvedValue({ id: 'u' }),
      count: jest.fn().mockResolvedValue(0),
    },
    regulatoryObligation: {
      create: jest.fn().mockImplementation(echo),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(echo),
    },
    unifiedControlEvidence: {
      upsert: jest.fn().mockResolvedValue({ id: 'l' }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    evidence: { findFirst: jest.fn().mockResolvedValue({ id: 'e1' }) },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) },
  };
  return { service: new UnifiedControlsService(prisma), prisma };
}

const control = { domain: 'SECURITY', controlId: 'UC-1', title: 'T' };

describe('UnifiedControlsService input handling', () => {
  describe('create', () => {
    it('forces the organisation and ignores protected fields', async () => {
      const { service, prisma } = make();
      await service.create(ORG, {
        ...control,
        frameworkMappings: ['GDPR', 'NIS2'],
        status: 'PLANNED',
        automationLevel: '',
        testingFrequency: 'MONTHLY',
        organizationId: 'org-extra',
        id: 'forced',
        createdAt: '2000-01-01',
      });
      const data = prisma.unifiedControl.create.mock.calls[0][0].data;
      expect(data.organizationId).toBe(ORG);
      expect(data.frameworkMappings).toEqual(['GDPR', 'NIS2']);
      expect(data.automationLevel).toBeNull();
      expect(data).not.toHaveProperty('id');
      expect(data).not.toHaveProperty('createdAt');
    });

    it('rejects invalid domain / status / enums / dates / lists and missing required fields', async () => {
      const { service, prisma } = make();
      await expect(service.create(ORG, { ...control, domain: 'NOPE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, { ...control, status: 'DONE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, { ...control, automationLevel: 'ROBOT' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, { ...control, targetDate: 'xx' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, { ...control, frameworkMappings: 'GDPR' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, { ...control, applicable: 'maybe' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, { domain: 'SECURITY', title: 'T' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.unifiedControl.create).not.toHaveBeenCalled();
    });

    it('reports a duplicate control code as a 400', async () => {
      const { service, prisma } = make();
      prisma.unifiedControl.create.mockRejectedValue({ code: 'P2002' });
      await expect(service.create(ORG, control)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('update', () => {
    it('is org scoped (foreign control -> 404)', async () => {
      const { service, prisma } = make();
      await expect(service.update(ORG, 'c1', { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.unifiedControl.findFirst.mock.calls[0][0].where).toEqual({ id: 'c1', organizationId: ORG });
      expect(prisma.unifiedControl.update).not.toHaveBeenCalled();
    });

    it('moves nothing to another organisation and validates values', async () => {
      const { service, prisma } = make();
      prisma.unifiedControl.findFirst.mockResolvedValue({ id: 'c1' });
      await service.update(ORG, 'c1', { status: 'IMPLEMENTED', owner: 'a@b.c', targetDate: null, organizationId: 'org-extra', id: 'other', createdAt: 'x' });
      const call = prisma.unifiedControl.update.mock.calls[0][0];
      expect(call.where).toEqual({ id: 'c1' });
      expect(call.data).toEqual({ status: 'IMPLEMENTED', owner: 'a@b.c', targetDate: null });
      await expect(service.update(ORG, 'c1', { status: 'X' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update(ORG, 'c1', { domain: 'X' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update(ORG, 'c1', { testingFrequency: 'HOURLY' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('bulkUpdateStatus', () => {
    it('scopes every update to the organisation and only writes status / notes', async () => {
      const { service, prisma } = make();
      const res = await service.bulkUpdateStatus(ORG, [
        { id: 'a', status: 'IMPLEMENTED', notes: 'n', organizationId: 'org-extra', domain: 'X' } as any,
        { id: 'b', status: 'PLANNED' },
      ]);
      expect(res).toEqual({ updated: 2 });
      const calls = prisma.unifiedControl.updateMany.mock.calls.map((c: any) => c[0]);
      expect(calls[0]).toEqual({ where: { id: 'a', organizationId: ORG }, data: { status: 'IMPLEMENTED', implementationNotes: 'n' } });
      expect(calls[1]).toEqual({ where: { id: 'b', organizationId: ORG }, data: { status: 'PLANNED' } });
    });

    it('rejects empty, oversized, invalid-status and id-less batches', async () => {
      const { service, prisma } = make();
      await expect(service.bulkUpdateStatus(ORG, [])).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdateStatus(ORG, undefined as any)).rejects.toBeInstanceOf(BadRequestException);
      const many = Array.from({ length: 201 }, (_, i) => ({ id: `c${i}`, status: 'PLANNED' }));
      await expect(service.bulkUpdateStatus(ORG, many)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdateStatus(ORG, [{ id: 'a', status: 'NOPE' }])).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.bulkUpdateStatus(ORG, [{ status: 'PLANNED' } as any])).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.unifiedControl.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('seedFromCatalogue', () => {
    it('only seeds known domains, rejects non-arrays and prototype keys', async () => {
      const { service, prisma } = make();
      await expect(service.seedFromCatalogue(ORG, 'SECURITY' as any)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.seedFromCatalogue(ORG, [])).rejects.toBeInstanceOf(BadRequestException);
      const res = await service.seedFromCatalogue(ORG, ['constructor', '__proto__', 'toString', 'NOPE']);
      expect(res).toEqual({ seeded: 0 });
      expect(prisma.unifiedControl.upsert).not.toHaveBeenCalled();
      const ok = await service.seedFromCatalogue(ORG, ['PRIVACY']);
      expect(ok.seeded).toBeGreaterThan(0);
      expect(prisma.unifiedControl.upsert.mock.calls[0][0].create.organizationId).toBe(ORG);
    });
  });

  describe('evidence links', () => {
    it('link requires the control and the evidence to belong to the organisation', async () => {
      const { service, prisma } = make();
      await expect(service.linkEvidence(ORG, 'c1', 'e1')).rejects.toBeInstanceOf(NotFoundException); // foreign control
      prisma.unifiedControl.findFirst.mockResolvedValue({ id: 'c1' });
      prisma.evidence.findFirst.mockResolvedValue(null);
      await expect(service.linkEvidence(ORG, 'c1', 'e-foreign')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.evidence.findFirst.mock.calls[0][0].where).toEqual({ id: 'e-foreign', uploadedBy: { organizationId: ORG } });
      expect(prisma.unifiedControlEvidence.upsert).not.toHaveBeenCalled();
    });

    it('unlink verifies the control belongs to the organisation first', async () => {
      const { service, prisma } = make();
      await expect(service.unlinkEvidence(ORG, 'c-foreign', 'e1')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.unifiedControlEvidence.deleteMany).not.toHaveBeenCalled();
      prisma.unifiedControl.findFirst.mockResolvedValue({ id: 'c1' });
      await service.unlinkEvidence(ORG, 'c1', 'e1');
      expect(prisma.unifiedControlEvidence.deleteMany).toHaveBeenCalledWith({ where: { controlId: 'c1', evidenceId: 'e1' } });
    });
  });

  describe('obligations', () => {
    const ob = { domain: 'PRIVACY', regulation: 'GDPR', title: 'Art 30' };

    it('create forces the organisation, parses dates and ignores protected fields', async () => {
      const { service, prisma } = make();
      await service.createObligation(ORG, { ...ob, complianceDate: '2030-01-01', priority: 'HIGH', organizationId: 'org-extra', lastUpdatedBy: 'x', id: 'forced' });
      const data = prisma.regulatoryObligation.create.mock.calls[0][0].data;
      expect(data.organizationId).toBe(ORG);
      expect(data.complianceDate).toBeInstanceOf(Date);
      expect(data).not.toHaveProperty('lastUpdatedBy');
      expect(data).not.toHaveProperty('id');
    });

    it('create rejects bad enums / dates / missing fields / foreign owner', async () => {
      const { service, prisma } = make();
      await expect(service.createObligation(ORG, { ...ob, domain: 'X' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createObligation(ORG, { ...ob, status: 'X' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createObligation(ORG, { ...ob, priority: 'X' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createObligation(ORG, { ...ob, effectiveDate: 'nope' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createObligation(ORG, { domain: 'PRIVACY', title: 'T' })).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.createObligation(ORG, { ...ob, ownerId: 'foreign' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'foreign', organizationId: ORG });
      expect(prisma.regulatoryObligation.create).not.toHaveBeenCalled();
    });

    it('update is org scoped and cannot change the organisation', async () => {
      const { service, prisma } = make();
      await expect(service.updateObligation(ORG, 'o1', { status: 'COMPLIANT' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.regulatoryObligation.findFirst.mock.calls[0][0].where).toEqual({ id: 'o1', organizationId: ORG });
      prisma.regulatoryObligation.findFirst.mockResolvedValue({ id: 'o1' });
      await service.updateObligation(ORG, 'o1', { status: 'COMPLIANT', organizationId: 'org-extra' });
      expect(prisma.regulatoryObligation.update.mock.calls[0][0].data).toEqual({ status: 'COMPLIANT' });
    });
  });

  describe('the domain of a control and of an obligation', () => {
    it('is required, with a message that says so (not a list of values) when the form leaves it out', async () => {
      const { service, prisma } = make();
      for (const domain of [undefined, null, '', '   ']) {
        await expect(service.create(ORG, { controlId: 'UC-1', title: 'T', domain })).rejects.toThrow('Domínio é obrigatório');
      }
      await expect(service.createObligation(ORG, { regulation: 'R', title: 'T' })).rejects.toThrow('Domínio é obrigatório');
      await expect(service.create(ORG, { ...control, domain: 'NOPE' })).rejects.toThrow('Domínio inválido');
      expect(prisma.unifiedControl.create).not.toHaveBeenCalled();
      expect(prisma.regulatoryObligation.create).not.toHaveBeenCalled();
    });

    it('is not asked again when a control is edited without touching it, but cannot be emptied', async () => {
      const { service, prisma } = make();
      prisma.unifiedControl.findFirst.mockResolvedValue({ id: 'c1' });
      await service.update(ORG, 'c1', { title: 'Novo' });
      expect(prisma.unifiedControl.update.mock.calls[0][0].data).toEqual({ title: 'Novo' });
      await expect(service.update(ORG, 'c1', { domain: '' })).rejects.toThrow('Domínio é obrigatório');
    });

    it('accepts every domain the screen offers', async () => {
      const { service, prisma } = make();
      for (const domain of ['SECURITY', 'PRIVACY', 'AI_GOVERNANCE', 'ETHICS_SPEAKUP', 'WORKFORCE', 'THIRD_PARTY', 'AUDIT_ASSURANCE',
        'REGULATORY_CHANGE', 'AML_FINANCIAL', 'ESG', 'DATA_RECORDS', 'RESILIENCE', 'QUALITY', 'CORPORATE']) {
        await service.create(ORG, { ...control, domain });
        expect(prisma.unifiedControl.create.mock.calls.pop()[0].data.domain).toBe(domain);
      }
    });
  });

  describe('list query hardening', () => {
    it('answers 400 to a domain that is not one, in both lists, instead of failing in the database', async () => {
      const { service } = make();
      const prisma: any = (service as any).prisma;
      prisma.unifiedControl.findMany = jest.fn().mockResolvedValue([]);
      prisma.regulatoryObligation.findMany = jest.fn().mockResolvedValue([]);
      for (const domain of ['NOPE', ['SECURITY', 'PRIVACY'], { equals: 'SECURITY' }]) {
        await expect(service.list(ORG, { domain })).rejects.toBeInstanceOf(BadRequestException);
        await expect(service.listObligations(ORG, { domain })).rejects.toBeInstanceOf(BadRequestException);
      }
      expect(prisma.unifiedControl.findMany).not.toHaveBeenCalled();
      expect(prisma.regulatoryObligation.findMany).not.toHaveBeenCalled();
      await service.list(ORG, { domain: 'PRIVACY' });
      await service.listObligations(ORG, { domain: '' });
      expect(prisma.unifiedControl.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG, domain: 'PRIVACY' });
      expect(prisma.regulatoryObligation.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG });
    });


    it('ignores non-string filters and caps the page size', async () => {
      const { service } = make();
      const prisma: any = (service as any).prisma;
      prisma.unifiedControl.findMany = jest.fn().mockResolvedValue([]);
      await service.list(ORG, { status: { not: 'X' }, limit: '100000', page: '-3' });
      const call = prisma.unifiedControl.findMany.mock.calls[0][0];
      expect(call.where).toEqual({ organizationId: ORG });
      expect(call.take).toBe(500);
      expect(call.skip).toBe(0);
    });
  });
});

describe('UnifiedControlsService gap impact', () => {
  it('selects what the gaps list needs to assign a control', async () => {
    const { service, prisma } = make();
    prisma.unifiedControl.findMany = jest.fn().mockResolvedValue([]);
    await service.getGapImpact(ORG);
    expect(prisma.unifiedControl.findMany.mock.calls[0][0].select).toMatchObject({ id: true, owner: true, targetDate: true });
  });
});

describe('UnifiedControlsService coverage', () => {
  it('a verified control counts as implemented in the dashboard and in the framework coverage', async () => {
    const { service, prisma } = make();
    prisma.unifiedControl.groupBy = jest.fn().mockResolvedValue([
      { domain: 'SECURITY', status: 'VERIFIED', _count: { id: 1 } },
      { domain: 'SECURITY', status: 'IMPLEMENTED', _count: { id: 1 } },
      { domain: 'SECURITY', status: 'PLANNED', _count: { id: 2 } },
    ]);
    prisma.regulatoryObligation.groupBy = jest.fn().mockResolvedValue([]);
    prisma.regulatoryObligation.count = jest.fn().mockResolvedValue(0);
    const dashboard = await service.getDashboard(ORG);
    expect(dashboard).toMatchObject({ totalControls: 4, implementedControls: 2, overallCompliance: 50 });
    expect(dashboard.byDomain).toEqual([{ domain: 'SECURITY', total: 4, implemented: 2, compliance: 50 }]);

    prisma.unifiedControl.findMany = jest.fn().mockResolvedValue([
      { status: 'VERIFIED', frameworkMappings: ['ISO27001:A.8.2'] },
      { status: 'PLANNED', frameworkMappings: ['ISO27001:A.8.8'] },
    ]);
    expect(await service.getCoverageMatrix(ORG)).toEqual([{ framework: 'ISO27001', total: 2, implemented: 1, coverage: 50 }]);
  });
});

describe('UnifiedControlsService gap list', () => {
  it('includes the controls marked GAP and lists them first, even beyond the 20 shown', async () => {
    const { service, prisma } = make();
    const rows = [
      ...Array.from({ length: 22 }, (_, i) => ({ controlId: `P${i}`, status: 'PLANNED', frameworkMappings: [] })),
      { controlId: 'G1', status: 'GAP', frameworkMappings: ['GDPR:Art33'] },
    ];
    prisma.unifiedControl.findMany = jest.fn().mockResolvedValue(rows);
    const result = await service.getGapImpact(ORG);
    expect(prisma.unifiedControl.findMany.mock.calls[0][0].where.status.in).toContain('GAP');
    expect(result.totalGaps).toBe(23);
    expect(result.gaps).toHaveLength(20);
    expect(result.gaps[0].controlId).toBe('G1');
  });
});

describe('UnifiedControlsService AI Act code', () => {
  const stored = [
    { id: 'a', status: 'NOT_STARTED', frameworkMappings: ['AI_Act:Art9'] },
    { id: 'b', status: 'IMPLEMENTED', frameworkMappings: ['EUAI_Act:Art9', 'GDPR:Art35'] },
    { id: 'c', status: 'GAP', frameworkMappings: ['EUAI_Act'] },
  ];
  const withControls = () => {
    const { service, prisma } = make();
    prisma.unifiedControl.findMany = jest.fn().mockResolvedValue(stored);
    return service;
  };

  it('uses a single code for the AI Act in the catalogue', () => {
    const mappings = Object.values(FRAMEWORK_CATALOGUE).flat().flatMap((entry) => entry.mappings);
    const aiAct = mappings.map((m) => m.split(':')[0]).filter((f) => /AI_?Act/i.test(f));
    expect(new Set(aiAct)).toEqual(new Set(['AI_Act']));
  });

  it('counts controls imported with the old code under the same framework', async () => {
    const coverage = await withControls().getCoverageMatrix(ORG);
    expect(coverage.find((f) => f.framework === 'AI_Act')).toMatchObject({ total: 3, implemented: 1 });
    expect(coverage.map((f) => f.framework)).not.toContain('EUAI_Act');

    const impact = await withControls().getGapImpact(ORG);
    expect(impact.frameworkImpact.map((f) => f.framework)).not.toContain('EUAI_Act');
  });

  it('lists the old code as the current one, keeping the clause', async () => {
    const rows = await withControls().list(ORG);
    expect(rows.map((r) => r.frameworkMappings)).toEqual([['AI_Act:Art9'], ['AI_Act:Art9', 'GDPR:Art35'], ['AI_Act']]);
  });
});

describe('UnifiedControlsService framework counts', () => {
  it('counts a control once per framework, however many clauses it maps', async () => {
    const { service, prisma } = make();
    prisma.unifiedControl.findMany = jest.fn().mockResolvedValue([
      { id: 'a', status: 'GAP', frameworkMappings: ['GDPR:Art33', 'GDPR:Art34', 'ISO27001:A.5.24'] },
      { id: 'b', status: 'IMPLEMENTED', frameworkMappings: ['GDPR:Art35'] },
    ]);

    const coverage = await service.getCoverageMatrix(ORG);
    expect(coverage.find((f) => f.framework === 'GDPR')).toMatchObject({ total: 2, implemented: 1, coverage: 50 });

    const impact = await service.getGapImpact(ORG);
    expect(impact.frameworkImpact).toContainEqual({ framework: 'ISO27001', gapCount: 1 });
    // The mock ignores the status filter, so both controls reach the gap list.
    expect(impact.frameworkImpact).toContainEqual({ framework: 'GDPR', gapCount: 2 });
  });
});

describe('UnifiedControlsService obligations list', () => {
  const stored = ['LOW', 'MEDIUM', 'CRITICAL', 'HIGH', 'CRITICAL'].map((priority, i) => ({ id: `o${i}`, priority }));
  const withObligations = () => {
    const made = make();
    made.prisma.regulatoryObligation.findMany = jest.fn().mockImplementation(async () => stored.map((o) => ({ ...o })));
    return made;
  };

  it('puts the most severe first and keeps the date order within a priority', async () => {
    const { service, prisma } = withObligations();
    const rows = await service.listObligations(ORG);
    expect(rows.map((o: any) => o.id)).toEqual(['o2', 'o4', 'o3', 'o1', 'o0']);
    expect(prisma.regulatoryObligation.findMany.mock.calls[0][0]).toEqual({
      where: { organizationId: ORG },
      orderBy: [{ complianceDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
  });

  it('pages after ordering, so a critical obligation is never left for the last page', async () => {
    const { service } = withObligations();
    const ids = async (page: number) => (await service.listObligations(ORG, { page, limit: 2 })).map((o: any) => o.id);
    expect(await ids(1)).toEqual(['o2', 'o4']);
    expect(await ids(2)).toEqual(['o3', 'o1']);
    expect(await ids(3)).toEqual(['o0']);
  });
});

describe('UnifiedControlsService gap analysis without controls', () => {
  it('says how many controls the organisation has, so none at all is not read as no gaps', async () => {
    const { service, prisma } = make();
    prisma.unifiedControl.findMany = jest.fn().mockResolvedValue([]);
    expect(await service.getGapImpact(ORG)).toMatchObject({ totalControls: 0, totalGaps: 0 });

    prisma.unifiedControl.count.mockResolvedValue(3);
    expect(await service.getGapImpact(ORG)).toMatchObject({ totalControls: 3, totalGaps: 0 });
    expect(prisma.unifiedControl.count).toHaveBeenLastCalledWith({ where: { organizationId: ORG } });
  });
});
