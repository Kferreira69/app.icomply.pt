import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Nis2IncidentsService } from '../nis2-incidents.service';

const ORG = 'org-1';
const USER = 'user-1';

function make() {
  const model: any = {
    findFirst: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'n1', ...data })),
    update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'n1', ...data })),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  // an organisation outside Portugal: these cases follow the order of the directive (the Portuguese rule has its own spec)
  const organization = { findUnique: jest.fn().mockResolvedValue({ country: 'ES' }) };
  const prisma: any = { nis2IncidentNotification: model, organization, user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) } };
  return { service: new Nis2IncidentsService(prisma, {} as any), prisma, model };
}

const valid = (over: any = {}) => ({ title: 'Ransomware', severity: 'MAJOR', ...over });

describe('Nis2IncidentsService — input handling', () => {
  describe('create', () => {
    it('forces the caller organisation, responsible, DRAFT status and generated ref, whatever the body says', async () => {
      const { service, model } = make();
      await service.create(ORG, USER, valid({
        organizationId: 'org-extra', responsibleId: 'u-extra', status: 'FINAL_REPORT_SENT', incidentRef: 'X',
        submittedAt: '2000-01-01', earlyWarningAt: '2000-01-01', finalReportText: 'x', id: 'z',
      }));
      const { data } = model.create.mock.calls[0][0];
      expect(data.organizationId).toBe(ORG);
      expect(data.responsibleId).toBe(USER);
      expect(data.status).toBe('DRAFT');
      expect(data.incidentRef).toMatch(/^NIS2-INC-\d{6}$/);
      for (const k of ['submittedAt', 'earlyWarningAt', 'finalReportText', 'id']) expect(data).not.toHaveProperty(k);
    });

    it('accepts what the page sends and defaults the dates to now', async () => {
      const { service, model } = make();
      await service.create(ORG, USER, {
        title: 'Incidente', description: '', severity: 'SIGNIFICANT', incidentDate: '', detectionDate: '',
        affectedSystems: ['ERP', ' '], affectedServices: [], authorityCountry: 'pt',
      });
      const { data } = model.create.mock.calls[0][0];
      expect(data.incidentDate).toBeInstanceOf(Date);
      expect(data.detectionDate).toBeInstanceOf(Date);
      expect(data.affectedSystems).toEqual(['ERP']);
      expect(data.authorityCountry).toBe('PT');
      expect(data.description).toBeNull();
    });

    it('rejects a missing title, invalid severity, bad dates and non-list arrays with 400', async () => {
      const { service, model } = make();
      await expect(service.create(ORG, USER, valid({ title: '  ' }))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, USER, valid({ severity: 'HACKED' }))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, USER, { title: 'x' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, USER, valid({ incidentDate: 'nope' }))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, USER, valid({ affectedSystems: 'ERP' }))).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, USER, valid({ affectedSystems: Array.from({ length: 51 }, () => 'x') }))).rejects.toBeInstanceOf(BadRequestException);
      expect(model.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('is scoped to the organisation; a foreign incident is a 404', async () => {
      const { service, model } = make();
      await expect(service.update('n1', ORG, { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(model.findFirst.mock.calls[0][0].where).toEqual({ id: 'n1', organizationId: ORG });
      expect(model.update).not.toHaveBeenCalled();
    });

    it('ignores protected fields (organization, ref, workflow timestamps, status other than CLOSED)', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'n1' });
      await service.update('n1', ORG, {
        title: 'New', rootCause: 'r', organizationId: 'org-extra', incidentRef: 'X', id: 'z',
        earlyWarningAt: '2000-01-01', initialReportAt: '2000-01-01', finalReportAt: '2000-01-01', submittedAt: '2000-01-01', createdAt: '2000-01-01',
      });
      const { where, data } = model.update.mock.calls[0][0];
      expect(where).toEqual({ id: 'n1' });
      expect(Object.keys(data).sort()).toEqual(['rootCause', 'title']);
    });

    it('lets a user close an incident but not rewind the submission workflow', async () => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'n1' });
      await service.update('n1', ORG, { status: 'CLOSED' });
      expect(model.update.mock.calls[0][0].data.status).toBe('CLOSED');
      await expect(service.update('n1', ORG, { status: 'DRAFT' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('n1', ORG, { status: 'FINAL_REPORT_SENT' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects invalid severity/dates and a responsible from another organisation with 400', async () => {
      const { service, prisma, model } = make();
      model.findFirst.mockResolvedValue({ id: 'n1' });
      await expect(service.update('n1', ORG, { severity: 'HACKED' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('n1', ORG, { incidentDate: 'nope' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('n1', ORG, { detectionDate: null })).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findFirst.mockResolvedValueOnce(null);
      await expect(service.update('n1', ORG, { responsibleId: 'u-foreign' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'u-foreign', organizationId: ORG });
      expect(model.update).not.toHaveBeenCalled();
    });
  });

  describe('submitNotification', () => {
    it('rejects an unknown type with 400 instead of crashing', async () => {
      const { service, model } = make();
      await expect(service.submitNotification('n1', ORG, 'WHATEVER' as any)).rejects.toBeInstanceOf(BadRequestException);
      expect(model.findFirst).not.toHaveBeenCalled();
    });

    it('is org-scoped (404 for a foreign incident) and sets the matching workflow fields', async () => {
      const { service, model } = make();
      await expect(service.submitNotification('n1', ORG, 'EARLY_WARNING')).rejects.toBeInstanceOf(NotFoundException);
      model.findFirst.mockResolvedValue({ id: 'n1', detectionDate: new Date(), authorityCountry: 'PT' });
      await service.submitNotification('n1', ORG, 'EARLY_WARNING');
      const { data } = model.updateMany.mock.calls[0][0];
      expect(data.status).toBe('EARLY_WARNING_SENT');
      expect(data.earlyWarningAt).toBeInstanceOf(Date);
    });

    const on = (done: Record<string, Date> = {}) => {
      const { service, model } = make();
      model.findFirst.mockResolvedValue({ id: 'n1', detectionDate: new Date(), authorityCountry: 'PT', ...done });
      return { service, model };
    };
    const when = new Date('2026-12-01T00:00:00Z');

    it('refuses a stage while an earlier one is missing', async () => {
      const nothing = on();
      await expect(nothing.service.submitNotification('n1', ORG, 'INITIAL_REPORT')).rejects.toBeInstanceOf(ConflictException);
      await expect(nothing.service.submitNotification('n1', ORG, 'FINAL_REPORT')).rejects.toBeInstanceOf(ConflictException);
      expect(nothing.model.updateMany).not.toHaveBeenCalled();

      const onlyEarly = on({ earlyWarningAt: when });
      await expect(onlyEarly.service.submitNotification('n1', ORG, 'FINAL_REPORT')).rejects.toThrow('relatório inicial');
      expect(onlyEarly.model.updateMany).not.toHaveBeenCalled();
    });

    it('records each stage once, so the date of a sent notification is never overwritten', async () => {
      const { service, model } = on({ earlyWarningAt: when });
      await expect(service.submitNotification('n1', ORG, 'EARLY_WARNING')).rejects.toBeInstanceOf(ConflictException);
      expect(model.updateMany).not.toHaveBeenCalled();
    });

    it('refuses when another request registered the stage first (the write itself checks that it is still empty)', async () => {
      const { service, model } = on({ earlyWarningAt: when });
      model.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.submitNotification('n1', ORG, 'INITIAL_REPORT')).rejects.toBeInstanceOf(ConflictException);
      expect(model.updateMany.mock.calls[0][0].where).toEqual({ id: 'n1', organizationId: ORG, initialReportAt: null });
    });

    it('closes the workflow with the final report once the other two are on record', async () => {
      const { service, model } = on({ earlyWarningAt: when, initialReportAt: when });
      await service.submitNotification('n1', ORG, 'FINAL_REPORT');
      const { data } = model.updateMany.mock.calls[0][0];
      expect(data.status).toBe('FINAL_REPORT_SENT');
      expect(data.finalReportAt).toBeInstanceOf(Date);
      expect(data.submittedAt).toBe(data.finalReportAt);
    });

    it('lets an old record with a gap be completed without moving its status back', async () => {
      const { service, model } = on({ finalReportAt: when });
      await service.submitNotification('n1', ORG, 'EARLY_WARNING');
      const { data } = model.updateMany.mock.calls[0][0];
      expect(data.status).toBe('FINAL_REPORT_SENT');
      expect(data.submittedAt).toBeUndefined();
    });
  });
});

describe('Nis2IncidentsService — reference and report', () => {
  it('never reuses a reference of the organisation', async () => {
    const { service, model } = make();
    model.findFirst.mockResolvedValueOnce({ id: 'taken' }).mockResolvedValue(null);
    await service.create(ORG, USER, valid());
    // the first candidate was taken: a second one was looked up, and the stored one is free
    expect(model.findFirst).toHaveBeenCalledTimes(2);
    expect(model.findFirst.mock.calls[0][0].where).toMatchObject({ organizationId: ORG });
    expect(model.create.mock.calls[0][0].data.incidentRef).toBe(`NIS2-INC-${model.findFirst.mock.calls[1][0].where.incidentRef.slice(-6)}`);
  });

  it('refuses a report type that does not exist instead of answering "Template not available"', async () => {
    const { service, model } = make();
    await expect(service.generateReport('n1', ORG, 'WHATEVER')).rejects.toBeInstanceOf(BadRequestException);
    expect(model.findFirst).not.toHaveBeenCalled();
  });

  it('writes a report without "undefined" when the incident has no responsible or description', async () => {
    const { service, model, prisma } = make();
    prisma.organization = { findUnique: jest.fn().mockResolvedValue({ name: 'ACME', vatNumber: null, country: 'PT' }) };
    model.findFirst.mockResolvedValue({
      id: 'n1', incidentRef: 'NIS2-INC-000001', title: 'T', severity: 'MAJOR', description: null, responsible: null,
      detectionDate: new Date('2026-03-01T00:00:00Z'), incidentDate: new Date('2026-03-01T00:00:00Z'), authorityCountry: 'PT',
    });
    for (const type of ['EARLY_WARNING', 'INITIAL_REPORT', 'FINAL_REPORT']) {
      const text = await service.generateReport('n1', ORG, type);
      expect(text).not.toMatch(/undefined|null/);
    }
  });
});
