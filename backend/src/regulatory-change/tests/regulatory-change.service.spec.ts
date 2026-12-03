import { BadRequestException, NotFoundException } from '@nestjs/common';
import { RegulatoryChangeService } from '../regulatory-change.service';

const ORG = 'org-1';
const echo = async ({ data }: any) => ({ id: 'x', ...data });

function make() {
  const prisma: any = {
    regulatoryChange: {
      create: jest.fn().mockImplementation(echo),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(echo),
      delete: jest.fn().mockResolvedValue({}),
    },
    complianceCalendarItem: {
      create: jest.fn().mockImplementation(echo),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(echo),
      delete: jest.fn().mockResolvedValue({}),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) },
  };
  return { service: new RegulatoryChangeService(prisma), prisma };
}

describe('RegulatoryChangeService input handling', () => {
  describe('createChange', () => {
    it('forces organisation, reference and default responsible; ignores protected fields', async () => {
      const { service, prisma } = make();
      await service.createChange(ORG, 'u1', {
        title: 'NIS2',
        frameworks: ['NIS2', 'DORA'],
        impact: 'HIGH',
        organizationId: 'org-extra',
        referenceId: 'REG-HACK',
        implementedAt: '2020-01-01',
        verifiedAt: '2020-01-01',
        id: 'forced',
      });
      const data = prisma.regulatoryChange.create.mock.calls[0][0].data;
      expect(data.organizationId).toBe(ORG);
      expect(data.referenceId).toMatch(/^REG-\d{6}$/);
      expect(data.responsibleId).toBe('u1');
      expect(data.frameworks).toEqual(['NIS2', 'DORA']);
      for (const k of ['implementedAt', 'verifiedAt', 'id']) expect(data).not.toHaveProperty(k);
    });

    it('rejects invalid enums, dates, frameworks, missing title and foreign responsible', async () => {
      const { service, prisma } = make();
      await expect(service.createChange(ORG, 'u1', { title: 'T', impact: 'HUGE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createChange(ORG, 'u1', { title: 'T', status: 'DONE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createChange(ORG, 'u1', { title: 'T', deadlineDate: 'xx' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createChange(ORG, 'u1', { title: 'T', frameworks: 'GDPR' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createChange(ORG, 'u1', { impact: 'HIGH' })).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.createChange(ORG, 'u1', { title: 'T', responsibleId: 'foreign' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.regulatoryChange.create).not.toHaveBeenCalled();
    });
  });

  describe('updateChange', () => {
    it('is org scoped (foreign -> 404)', async () => {
      const { service, prisma } = make();
      await expect(service.updateChange(ORG, 'r1', { status: 'IMPLEMENTED' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.regulatoryChange.findFirst.mock.calls[0][0].where).toEqual({ id: 'r1', organizationId: ORG });
    });

    it('ignores organisation / reference / timestamps and stamps implementedAt itself', async () => {
      const { service, prisma } = make();
      prisma.regulatoryChange.findFirst.mockResolvedValue({ id: 'r1', implementedAt: null, verifiedAt: null });
      await service.updateChange(ORG, 'r1', {
        status: 'IMPLEMENTED',
        organizationId: 'org-extra',
        referenceId: 'REG-HACK',
        verifiedAt: '1999-01-01',
        implementedAt: '1999-01-01',
      });
      const data = prisma.regulatoryChange.update.mock.calls[0][0].data;
      expect(data.status).toBe('IMPLEMENTED');
      expect(data.implementedAt.getFullYear()).toBeGreaterThan(2000);
      expect(data).not.toHaveProperty('organizationId');
      expect(data).not.toHaveProperty('referenceId');
      expect(data).not.toHaveProperty('verifiedAt');
    });

    it('rejects invalid values', async () => {
      const { service, prisma } = make();
      prisma.regulatoryChange.findFirst.mockResolvedValue({ id: 'r1' });
      await expect(service.updateChange(ORG, 'r1', { impact: 'X' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateChange(ORG, 'r1', { effectiveDate: 'nope' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('calendar', () => {
    const body = { title: 'Deadline', eventType: 'DEADLINE', eventDate: '2030-05-01' };

    it('create forces organisation and ignores protected fields', async () => {
      const { service, prisma } = make();
      await service.createCalendarItem(ORG, 'u1', { ...body, recurrence: 'NONE', organizationId: 'org-extra', completedAt: '2020-01-01', id: 'x' });
      const data = prisma.complianceCalendarItem.create.mock.calls[0][0].data;
      expect(data.organizationId).toBe(ORG);
      expect(data.responsibleId).toBe('u1');
      expect(data.eventDate).toBeInstanceOf(Date);
      expect(data).not.toHaveProperty('completedAt');
      expect(data).not.toHaveProperty('id');
    });

    it('create rejects bad eventType / recurrence / status / date, missing date and title', async () => {
      const { service } = make();
      await expect(service.createCalendarItem(ORG, 'u1', { ...body, eventType: 'PARTY' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createCalendarItem(ORG, 'u1', { ...body, recurrence: 'DAILY' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createCalendarItem(ORG, 'u1', { ...body, status: 'LOST' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createCalendarItem(ORG, 'u1', { ...body, eventDate: 'bad' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createCalendarItem(ORG, 'u1', { title: 'T', eventType: 'DEADLINE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.createCalendarItem(ORG, 'u1', { eventType: 'DEADLINE', eventDate: '2030-01-01' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a regulatory change (and a responsible) from another organisation', async () => {
      const { service, prisma } = make();
      await expect(service.createCalendarItem(ORG, 'u1', { ...body, regulatoryChangeId: 'foreign' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.regulatoryChange.findFirst.mock.calls[0][0].where).toEqual({ id: 'foreign', organizationId: ORG });
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.createCalendarItem(ORG, 'u1', { ...body, responsibleId: 'foreign' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.complianceCalendarItem.create).not.toHaveBeenCalled();
    });

    it('update is org scoped, accepts the page status PENDING and stamps completedAt', async () => {
      const { service, prisma } = make();
      await expect(service.updateCalendarItem(ORG, 'e1', { status: 'COMPLETED' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.complianceCalendarItem.findFirst.mock.calls[0][0].where).toEqual({ id: 'e1', organizationId: ORG });

      prisma.complianceCalendarItem.findFirst.mockResolvedValue({ id: 'e1', completedAt: null });
      await service.updateCalendarItem(ORG, 'e1', { status: 'PENDING', organizationId: 'org-extra' });
      expect(prisma.complianceCalendarItem.update.mock.calls[0][0].data).toEqual({ status: 'PENDING' });
      await service.updateCalendarItem(ORG, 'e1', { status: 'COMPLETED', completedAt: '1999-01-01' });
      const data = prisma.complianceCalendarItem.update.mock.calls[1][0].data;
      expect(data.completedAt.getFullYear()).toBeGreaterThan(2000);
    });
  });
});
