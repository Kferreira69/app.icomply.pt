import { BadRequestException, NotFoundException } from '@nestjs/common';
import { QualityService } from '../quality.service';

const ORG = 'org-1';
const echo = async ({ data }: any) => ({ id: 'x', ...data });

function make() {
  const prisma: any = {
    capaRecord: {
      create: jest.fn().mockImplementation(echo),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(echo),
      delete: jest.fn().mockResolvedValue({}),
    },
    nonConformance: {
      create: jest.fn().mockImplementation(echo),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(echo),
    },
    qualityControl: {
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(echo),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) },
  };
  return { service: new QualityService(prisma), prisma };
}

describe('QualityService input handling', () => {
  describe('createCapa', () => {
    const body = { type: 'CORRECTIVE', title: ' T ', description: 'D' };

    it('forces the organisation, code and default responsible; ignores protected fields in the body', async () => {
      const { service, prisma } = make();
      await service.createCapa(ORG, 'u1', {
        ...body,
        organizationId: 'org-extra',
        capaId: 'CAPA-HACK',
        id: 'forced-id',
        verifiedById: 'u9',
        verifiedAt: '2020-01-01',
        closedAt: '2020-01-01',
        createdAt: '2000-01-01',
      });
      const data = prisma.capaRecord.create.mock.calls[0][0].data;
      expect(data.organizationId).toBe(ORG);
      expect(data.capaId).toMatch(/^CAPA-\d{6}$/);
      expect(data.responsibleId).toBe('u1');
      expect(data.title).toBe('T');
      for (const k of ['id', 'verifiedById', 'verifiedAt', 'closedAt', 'createdAt']) expect(data).not.toHaveProperty(k);
    });

    it('rejects an invalid type, status, source, date, and missing required fields', async () => {
      const { service } = make();
      await expect(service.createCapa(ORG, 'u1', { ...body, type: 'X' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createCapa(ORG, 'u1', { ...body, status: 'DONE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createCapa(ORG, 'u1', { ...body, sourceType: 'MARS' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createCapa(ORG, 'u1', { ...body, dueDate: 'not-a-date' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createCapa(ORG, 'u1', { type: 'CORRECTIVE', description: 'D' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a responsible user from another organisation', async () => {
      const { service, prisma } = make();
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.createCapa(ORG, 'u1', { ...body, responsibleId: 'foreign' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'foreign', organizationId: ORG });
      expect(prisma.capaRecord.create).not.toHaveBeenCalled();
    });
  });

  describe('updateCapa', () => {
    it('is scoped to the organisation (foreign record -> 404)', async () => {
      const { service, prisma } = make();
      await expect(service.updateCapa(ORG, 'c1', { status: 'CLOSED' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.capaRecord.findFirst.mock.calls[0][0].where).toEqual({ id: 'c1', organizationId: ORG });
      expect(prisma.capaRecord.update).not.toHaveBeenCalled();
    });

    it('only writes whitelisted fields and still stamps closedAt on close', async () => {
      const { service, prisma } = make();
      prisma.capaRecord.findFirst.mockResolvedValue({ id: 'c1', closedAt: null });
      await service.updateCapa(ORG, 'c1', {
        status: 'CLOSED',
        rootCause: 'cause',
        notAColumn: 'x',
        organizationId: 'org-extra',
        capaId: 'CAPA-HACK',
        verifiedById: 'u9',
        id: 'other',
      });
      const call = prisma.capaRecord.update.mock.calls[0][0];
      expect(call.where).toEqual({ id: 'c1' });
      expect(call.data.status).toBe('CLOSED');
      expect(call.data.rootCause).toBe('cause');
      expect(call.data.closedAt).toBeInstanceOf(Date);
      for (const k of ['notAColumn', 'organizationId', 'capaId', 'verifiedById', 'id']) expect(call.data).not.toHaveProperty(k);
    });

    it('rejects an invalid status', async () => {
      const { service, prisma } = make();
      prisma.capaRecord.findFirst.mockResolvedValue({ id: 'c1' });
      await expect(service.updateCapa(ORG, 'c1', { status: 'NOPE' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('non-conformances', () => {
    const body = { title: 'NC', category: 'PROCESS', severity: 'MINOR' };

    it('create forces organisation and code; description defaults to empty; ignores protected fields', async () => {
      const { service, prisma } = make();
      await service.createNC(ORG, { ...body, organizationId: 'org-extra', ncId: 'NC-HACK', closedAt: undefined, id: 'z', createdAt: '2000-01-01' });
      const data = prisma.nonConformance.create.mock.calls[0][0].data;
      expect(data.organizationId).toBe(ORG);
      expect(data.ncId).toMatch(/^NC-\d{6}$/);
      expect(data.description).toBe('');
      expect(data).not.toHaveProperty('id');
      expect(data).not.toHaveProperty('createdAt');
    });

    it('create rejects invalid category / severity / status / dates and a missing title', async () => {
      const { service } = make();
      await expect(service.createNC(ORG, { ...body, category: 'X' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createNC(ORG, { ...body, severity: 'X' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createNC(ORG, { ...body, status: 'X' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createNC(ORG, { ...body, detectedAt: 'xx' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createNC(ORG, { category: 'PROCESS', severity: 'MINOR' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('update is org scoped, ignores protected fields and stamps closedAt', async () => {
      const { service, prisma } = make();
      await expect(service.updateNC(ORG, 'n1', { status: 'CLOSED' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.nonConformance.findFirst.mock.calls[0][0].where).toEqual({ id: 'n1', organizationId: ORG });

      prisma.nonConformance.findFirst.mockResolvedValue({ id: 'n1', closedAt: null });
      await service.updateNC(ORG, 'n1', { status: 'CLOSED', organizationId: 'org-extra', ncId: 'NC-HACK' });
      const data = prisma.nonConformance.update.mock.calls[0][0].data;
      expect(data.status).toBe('CLOSED');
      expect(data.closedAt).toBeInstanceOf(Date);
      expect(data).not.toHaveProperty('organizationId');
      expect(data).not.toHaveProperty('ncId');
    });
  });

  describe('updateControl', () => {
    it('is org scoped (foreign control -> 404)', async () => {
      const { service, prisma } = make();
      await expect(service.updateControl(ORG, 'k1', { status: 'PARTIAL' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.qualityControl.findFirst.mock.calls[0][0].where).toEqual({ id: 'k1', organizationId: ORG });
    });

    it('ignores code / organisation / standard fields and validates the status', async () => {
      const { service, prisma } = make();
      prisma.qualityControl.findFirst.mockResolvedValue({ id: 'k1', completedAt: null });
      await service.updateControl(ORG, 'k1', {
        status: 'IMPLEMENTED',
        evidence: 'e',
        controlCode: 'X',
        organizationId: 'org-extra',
        clauseNumber: '9.9',
        id: 'other',
      });
      const data = prisma.qualityControl.update.mock.calls[0][0].data;
      expect(data.status).toBe('IMPLEMENTED');
      expect(data.evidence).toBe('e');
      expect(data.completedAt).toBeInstanceOf(Date);
      for (const k of ['controlCode', 'organizationId', 'clauseNumber', 'id']) expect(data).not.toHaveProperty(k);

      await expect(service.updateControl(ORG, 'k1', { status: 'WHATEVER' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateControl(ORG, 'k1', { targetDate: 'bad' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a responsible from another organisation', async () => {
      const { service, prisma } = make();
      prisma.qualityControl.findFirst.mockResolvedValue({ id: 'k1' });
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.updateControl(ORG, 'k1', { responsibleId: 'foreign' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});

describe('QualityService CAPA notes', () => {
  it('saves the notes and lets an empty value clear them', async () => {
    const { service, prisma } = make();
    prisma.capaRecord.findFirst.mockResolvedValue({ id: 'c1' });
    await service.createCapa(ORG, 'u1', { type: 'CORRECTIVE', title: 'T', description: 'D', notes: ' n ' });
    expect(prisma.capaRecord.create.mock.calls[0][0].data.notes).toBe('n');
    await service.updateCapa(ORG, 'c1', { notes: '' });
    expect(prisma.capaRecord.update.mock.calls[0][0].data).toEqual({ notes: null });
  });
});
