import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AmlService } from '../aml.service';

const ORG = 'org-1';

const model = () => ({
  findFirst: jest.fn().mockResolvedValue(null),
  findMany: jest.fn().mockResolvedValue([]),
  create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'new', ...data })),
  update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'x', ...data })),
});

function make() {
  const prisma: any = {
    amlCase: model(),
    amlScreening: model(),
    amlPolicy: model(),
    amlRiskAssessment: model(),
    amlTrainingRecord: model(),
    amlRegulatoryUpdate: model(),
    amlAuditItem: model(),
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u1' }) },
  };
  const identity: any = {
    verifyIndividual: jest.fn().mockResolvedValue({ status: 'APPROVED', provider: 'sumsub', id: 'v1', providerRefId: 'ref1' }),
    verifyBusiness: jest.fn().mockResolvedValue({ status: 'REJECTED', provider: 'sumsub', id: 'v2' }),
  };
  return { service: new AmlService(prisma, identity), prisma, identity };
}

const FORBIDDEN = { organizationId: 'extra', id: 'extra-id', caseId: 'X', createdAt: '2000-01-01', closedAt: '2000-01-01', reportedAt: '2000-01-01' };
const expectNoForbidden = (data: any, keep: string[] = []) => {
  for (const k of Object.keys(FORBIDDEN)) {
    if (!keep.includes(k)) expect(data).not.toHaveProperty(k);
  }
};

describe('AmlService input handling', () => {
  describe('cases', () => {
    it('create forces the caller organisation and generates the case id', async () => {
      const { service, prisma } = make();
      await service.createCase(ORG, { subjectName: ' João ', caseType: 'SAR', ...FORBIDDEN });
      const data = prisma.amlCase.create.mock.calls[0][0].data;
      expect(data.organizationId).toBe(ORG);
      expect(data.caseId).toMatch(/^AML-\d{6}$/);
      expect(data).toMatchObject({ subjectName: 'João', caseType: 'SAR' });
      expectNoForbidden(data, ['organizationId', 'caseId']);
    });

    it('create requires a subject name and validates enums and the assignee organisation', async () => {
      const { service, prisma } = make();
      await expect(service.createCase(ORG, {})).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createCase(ORG, { subjectName: 'a', riskLevel: 'EXTREME' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createCase(ORG, { subjectName: 'a', status: 'DONE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createCase(ORG, { subjectName: 'a', reportedToFIU: 'maybe' })).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.createCase(ORG, { subjectName: 'a', assigneeId: 'stranger' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'stranger', organizationId: ORG });
      expect(prisma.amlCase.create).not.toHaveBeenCalled();
    });

    it('update is org-scoped and a foreign case is a 404', async () => {
      const { service, prisma } = make();
      await expect(service.updateCase('c1', ORG, { status: 'CLOSED' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.amlCase.findFirst.mock.calls[0][0].where).toEqual({ id: 'c1', organizationId: ORG });
      expect(prisma.amlCase.update).not.toHaveBeenCalled();
    });

    it('update ignores protected fields but keeps the server-managed closedAt / reportedAt', async () => {
      const { service, prisma } = make();
      prisma.amlCase.findFirst.mockResolvedValue({ id: 'c1' });
      await service.updateCase('c1', ORG, { status: 'CLOSED', reportedToFIU: true, findings: ' f ', ...FORBIDDEN });
      const call = prisma.amlCase.update.mock.calls[0][0];
      expect(call.where).toEqual({ id: 'c1' });
      expect(call.data).toMatchObject({ status: 'CLOSED', reportedToFIU: true, findings: 'f' });
      expect(call.data.closedAt).toBeInstanceOf(Date);
      expect(call.data.closedAt.getFullYear()).toBeGreaterThan(2000);
      expect(call.data.reportedAt.getFullYear()).toBeGreaterThan(2000);
      for (const k of ['organizationId', 'id', 'caseId', 'createdAt']) expect(call.data).not.toHaveProperty(k);
    });
  });

  describe('screenings', () => {

    it('rejects invalid enums and a case from another organisation', async () => {
      const { service, prisma } = make();
      await expect(service.createScreening(ORG, { subjectName: 'a', result: 'NOPE' }, 'me')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createScreening(ORG, { subjectName: 'a', screeningType: 'X' }, 'me')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createScreening(ORG, {}, 'me')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createScreening(ORG, { subjectName: 'a', caseId: 'foreign' }, 'me')).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.amlCase.findFirst.mock.calls[0][0].where).toEqual({ id: 'foreign', organizationId: ORG });
      expect(prisma.amlScreening.create).not.toHaveBeenCalled();
    });

  });

  describe('policies', () => {
    it('create forces the organisation, validates category/status/dates and the owner organisation', async () => {
      const { service, prisma } = make();
      await service.createPolicy(ORG, { title: 'AML policy', category: 'KYC', version: '2.0', effectiveDate: '2026-01-01', ...FORBIDDEN });
      const data = prisma.amlPolicy.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, title: 'AML policy', category: 'KYC', version: '2.0' });
      expect(data.effectiveDate).toBeInstanceOf(Date);
      expectNoForbidden(data, ['organizationId']);

      await expect(service.createPolicy(ORG, { title: 'x', category: 'OTHER' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createPolicy(ORG, { title: 'x', status: 'LIVE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createPolicy(ORG, { title: 'x', effectiveDate: 'not-a-date' })).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.createPolicy(ORG, { title: 'x', ownerId: 'stranger' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('update is org-scoped and cannot move the record or rename protected columns', async () => {
      const { service, prisma } = make();
      await expect(service.updatePolicy('p1', ORG, { title: 'n' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.amlPolicy.findFirst.mock.calls[0][0].where).toEqual({ id: 'p1', organizationId: ORG });
      prisma.amlPolicy.findFirst.mockResolvedValue({ id: 'p1' });
      await service.updatePolicy('p1', ORG, { title: 'n', ...FORBIDDEN });
      const data = prisma.amlPolicy.update.mock.calls[0][0].data;
      expect(data).toEqual({ title: 'n' });
    });
  });

  describe('risk assessments', () => {
    it('create forces the organisation and bounds the score', async () => {
      const { service, prisma } = make();
      await service.createRiskAssessment(ORG, { entityName: 'Acme', score: '70', overallRisk: 'HIGH', nextReviewAt: '2027-01-01T00:00:00.000Z', ...FORBIDDEN });
      const data = prisma.amlRiskAssessment.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, entityName: 'Acme', score: 70, overallRisk: 'HIGH' });
      expectNoForbidden(data, ['organizationId']);

      await expect(service.createRiskAssessment(ORG, { entityName: 'a', score: 101 })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createRiskAssessment(ORG, { entityName: 'a', score: 'abc' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createRiskAssessment(ORG, { entityName: 'a', overallRisk: 'X' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createRiskAssessment(ORG, { entityName: 'a', entityType: 'X' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('update is org-scoped and ignores protected fields', async () => {
      const { service, prisma } = make();
      await expect(service.updateRiskAssessment('r1', ORG, { score: 1 })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.amlRiskAssessment.findFirst.mock.calls[0][0].where).toEqual({ id: 'r1', organizationId: ORG });
      prisma.amlRiskAssessment.findFirst.mockResolvedValue({ id: 'r1' });
      await service.updateRiskAssessment('r1', ORG, { score: 20, assessedById: 'extra', ...FORBIDDEN });
      expect(prisma.amlRiskAssessment.update.mock.calls[0][0].data).toEqual({ score: 20 });
    });
  });

  describe('training records', () => {
    it('create forces the organisation and validates enums and dates', async () => {
      const { service, prisma } = make();
      await service.createTraining(ORG, { employeeName: 'A', trainingTitle: 'T', status: 'COMPLETED', completedAt: '2026-05-01', ...FORBIDDEN });
      const data = prisma.amlTrainingRecord.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, employeeName: 'A', trainingTitle: 'T', status: 'COMPLETED' });
      expect(data.completedAt).toBeInstanceOf(Date);
      expectNoForbidden(data, ['organizationId']);

      await expect(service.createTraining(ORG, { employeeName: 'A' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createTraining(ORG, { employeeName: 'A', trainingTitle: 'T', status: 'X' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createTraining(ORG, { employeeName: 'A', trainingTitle: 'T', expiresAt: 'soon' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('update is org-scoped', async () => {
      const { service, prisma } = make();
      await expect(service.updateTraining('t1', ORG, { status: 'EXPIRED' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.amlTrainingRecord.findFirst.mock.calls[0][0].where).toEqual({ id: 't1', organizationId: ORG });
      prisma.amlTrainingRecord.findFirst.mockResolvedValue({ id: 't1' });
      await service.updateTraining('t1', ORG, { status: 'EXPIRED', ...FORBIDDEN });
      expect(prisma.amlTrainingRecord.update.mock.calls[0][0].data).toEqual({ status: 'EXPIRED' });
    });
  });

  describe('regulatory updates', () => {
    it('create forces the organisation, requires title and a valid publication date, and only allows http(s) urls', async () => {
      const { service, prisma } = make();
      await service.createRegulatoryUpdate(ORG, { title: 'FATF', publishedAt: '2026-03-01T00:00:00.000Z', url: 'https://fatf.org/x', status: 'NEW', reviewedById: 'extra', ...FORBIDDEN });
      const data = prisma.amlRegulatoryUpdate.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, title: 'FATF', url: 'https://fatf.org/x' });
      expect(data.publishedAt).toBeInstanceOf(Date);
      expectNoForbidden(data, ['organizationId']);
      expect(data).not.toHaveProperty('reviewedById');

      await expect(service.createRegulatoryUpdate(ORG, { title: 'x' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createRegulatoryUpdate(ORG, { title: 'x', publishedAt: 'garbage' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createRegulatoryUpdate(ORG, { title: 'x', publishedAt: '2026-01-01', url: 'javascript:alert(1)' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createRegulatoryUpdate(ORG, { title: 'x', publishedAt: '2026-01-01', impactLevel: 'X' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createRegulatoryUpdate(ORG, { title: 'x', publishedAt: '2026-01-01', status: 'X' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('update is org-scoped and does not require the publication date again', async () => {
      const { service, prisma } = make();
      await expect(service.updateRegulatoryUpdate('u1', ORG, { status: 'REVIEWED' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.amlRegulatoryUpdate.findFirst.mock.calls[0][0].where).toEqual({ id: 'u1', organizationId: ORG });
      prisma.amlRegulatoryUpdate.findFirst.mockResolvedValue({ id: 'u1' });
      await service.updateRegulatoryUpdate('u1', ORG, { status: 'REVIEWED', ...FORBIDDEN });
      expect(prisma.amlRegulatoryUpdate.update.mock.calls[0][0].data).toEqual({ status: 'REVIEWED' });
    });
  });

  describe('audit items', () => {
    it('create forces the organisation and validates enums and dates', async () => {
      const { service, prisma } = make();
      await service.createAuditItem(ORG, { requirement: 'Art. 35', category: 'KYC_DDC', dueDate: '2026-12-31', capaId: 'extra', ...FORBIDDEN });
      const data = prisma.amlAuditItem.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, requirement: 'Art. 35', category: 'KYC_DDC' });
      expect(data.dueDate).toBeInstanceOf(Date);
      expectNoForbidden(data, ['organizationId']);
      expect(data).not.toHaveProperty('capaId');

      await expect(service.createAuditItem(ORG, {})).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createAuditItem(ORG, { requirement: 'x', category: 'X' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createAuditItem(ORG, { requirement: 'x', status: 'X' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createAuditItem(ORG, { requirement: 'x', dueDate: 'tomorrow-ish' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('update is org-scoped', async () => {
      const { service, prisma } = make();
      await expect(service.updateAuditItem('a1', ORG, { status: 'COMPLIANT' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.amlAuditItem.findFirst.mock.calls[0][0].where).toEqual({ id: 'a1', organizationId: ORG });
      prisma.amlAuditItem.findFirst.mockResolvedValue({ id: 'a1' });
      await service.updateAuditItem('a1', ORG, { status: 'COMPLIANT', ...FORBIDDEN });
      expect(prisma.amlAuditItem.update.mock.calls[0][0].data).toEqual({ status: 'COMPLIANT' });
    });
  });
});
