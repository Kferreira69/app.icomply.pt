import { ConflictException } from '@nestjs/common';
import { Nis2IncidentsService } from '../nis2-incidents.service';

const ORG = 'org-1';
const SENT = new Date('2026-03-01T08:00:00Z');

function make(current: any) {
  const model: any = {
    findFirst: jest.fn().mockResolvedValue({ id: 'n1', detectionDate: SENT, authorityCountry: 'PT', ...current }),
    update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'n1', ...data })),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  const organization = { findUnique: jest.fn().mockResolvedValue({ country: 'PT' }) };
  return { service: new Nis2IncidentsService({ nis2IncidentNotification: model, organization } as any, {} as any), model };
}

describe('time of sending of a NIS2 notice', () => {
  it.each([
    ['EARLY_WARNING', 'earlyWarningAt'],
    ['INITIAL_REPORT', 'initialReportAt'],
    ['IMPACT_END', 'impactEndNotifiedAt'],
    ['FINAL_REPORT', 'finalReportAt'],
  ] as const)('keeps the original one when %s is submitted again', async (type, field) => {
    const { service, model } = make({ status: 'FINAL_REPORT_SENT', [field]: SENT });
    await expect(service.submitNotification('n1', ORG, type)).rejects.toBeInstanceOf(ConflictException);
    expect(model.updateMany).not.toHaveBeenCalled();
  });

  it('records a notice that was missing without taking the status back', async () => {
    const { service, model } = make({ status: 'CLOSED' });
    await service.submitNotification('n1', ORG, 'EARLY_WARNING');
    const { data } = model.updateMany.mock.calls[0][0];
    expect(data.earlyWarningAt).toBeInstanceOf(Date);
    expect(data.status).toBe('CLOSED');
  });

  it('moves the status forward in the ordinary sequence', async () => {
    const { service, model } = make({ status: 'EARLY_WARNING_SENT', earlyWarningAt: SENT });
    await service.submitNotification('n1', ORG, 'INITIAL_REPORT');
    expect(model.updateMany.mock.calls[0][0].data.status).toBe('INITIAL_REPORT_SENT');
  });
});
