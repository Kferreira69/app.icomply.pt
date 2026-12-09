import { BadRequestException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AuditsService } from '../audits.service';
import { CreateAuditDto } from '../dto/create-audit.dto';

const ORG = 'org-1';

function make(over: { project?: any } = {}) {
  const prisma: any = {
    audit: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue({ id: 'a1', organizationId: ORG, participants: [], findings: [] }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'a-new', ...data })),
    },
    project: { findFirst: jest.fn().mockResolvedValue('project' in over ? over.project : { id: 'p1' }) },
    finding: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue({ id: 'f1' }),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'f1', ...data })),
    },
    control: { findUnique: jest.fn() },
    capa: { create: jest.fn() },
  };
  return { service: new AuditsService(prisma, {} as any), prisma };
}

describe('AuditsService — query string filters', () => {
  it('turns the filters into plain values', async () => {
    const { service, prisma } = make();
    await service.findAll(ORG, 'p1', 'PLANNED');
    expect(prisma.audit.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG, projectId: 'p1', status: 'PLANNED' });
    await service.findAll(ORG);
    expect(prisma.audit.findMany.mock.calls[1][0].where).toEqual({ organizationId: ORG });
  });

  it('refuses operators, lists and unknown statuses (?status[not]=x, ?projectId=a&projectId=b)', async () => {
    const { service, prisma } = make();
    await expect(service.findAll(ORG, undefined, { not: 'DONE' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.findAll(ORG, ['a', 'b'])).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.findAll(ORG, undefined, 'WHATEVER')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listFindings(ORG, { contains: 'x' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listFindings(ORG, undefined, { in: ['OPEN'] })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listFindings(ORG, undefined, 'WHATEVER')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.audit.findMany).not.toHaveBeenCalled();
    expect(prisma.finding.findMany).not.toHaveBeenCalled();
  });

  it('lists findings always through the organisation of the audit', async () => {
    const { service, prisma } = make();
    await service.listFindings(ORG, 'a1', 'OPEN');
    expect(prisma.finding.findMany.mock.calls[0][0].where).toEqual({ audit: { organizationId: ORG }, auditId: 'a1', status: 'OPEN' });
  });
});

describe('AuditsService — create and nested findings', () => {
  it('only accepts a project of the organisation', async () => {
    const { service, prisma } = make({ project: null });
    await expect(service.create({ title: 'Auditoria', projectId: 'foreign' } as any, ORG)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.project.findFirst.mock.calls[0][0].where).toEqual({ id: 'foreign', organizationId: ORG });
    expect(prisma.audit.create).not.toHaveBeenCalled();
  });

  it('does not copy protected columns from the body and checks the dates', async () => {
    const { service, prisma } = make();
    await service.create({ title: ' Auditoria ', type: 'EXTERNAL', status: 'COMPLETED', organizationId: 'x', score: 99 } as any, ORG);
    const data = prisma.audit.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ title: 'Auditoria', type: 'EXTERNAL', organizationId: ORG });
    for (const k of ['status', 'score', 'completedAt']) expect(data).not.toHaveProperty(k);
    await expect(service.create({ title: 'A', startDate: '2026-02-01', endDate: '2026-01-01' } as any, ORG)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('the nested route also requires the finding to belong to that audit', async () => {
    const { service, prisma } = make();
    await service.updateFinding('f1', { status: 'CLOSED' }, ORG, 'a1');
    expect(prisma.finding.findFirst.mock.calls[0][0].where).toEqual({ id: 'f1', auditId: 'a1', audit: { organizationId: ORG } });
    prisma.finding.findFirst.mockResolvedValue(null);
    await expect(service.updateFinding('f1', { status: 'CLOSED' }, ORG, 'other-audit')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('the DTO accepts a project id that is not a UUID (seed data such as demo-project-001)', async () => {
    const dto = plainToInstance(CreateAuditDto, { title: 'Auditoria', projectId: 'demo-project-001' });
    expect(await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).toHaveLength(0);
  });
});
