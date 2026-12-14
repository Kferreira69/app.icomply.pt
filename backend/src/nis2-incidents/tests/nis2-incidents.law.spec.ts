import { BadRequestException, ConflictException } from '@nestjs/common';
import { Nis2IncidentsService } from '../nis2-incidents.service';

const ORG = 'org-1';
const DETECTED = new Date('2026-03-01T08:00:00Z');
const later = (hours: number) => new Date(DETECTED.getTime() + hours * 3600000);

function make(current: any = {}, country = 'PT') {
  const model: any = {
    findFirst: jest.fn().mockResolvedValue({ id: 'n1', detectionDate: DETECTED, status: 'DRAFT', ...current }),
    update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'n1', ...data })),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  const prisma: any = { nis2IncidentNotification: model, organization: { findUnique: jest.fn().mockResolvedValue({ country }) } };
  const service = new Nis2IncidentsService(prisma, {} as any);
  const send = async (type: any) => {
    await service.submitNotification('n1', ORG, type);
    return model.updateMany.mock.calls[0][0].data;
  };
  return { service, model, send };
}

describe('NIS2 notifications of a Portuguese organisation', () => {
  it('records the end of impact once its date is known, and then asks for the final report', async () => {
    await expect(make({ earlyWarningAt: later(1) }).send('IMPACT_END')).rejects.toThrow('Indique primeiro a data do fim do impacto significativo');
    const data = await make({ earlyWarningAt: later(1), impactEndedAt: later(30) }).send('IMPACT_END');
    expect(data.impactEndNotifiedAt).toBeInstanceOf(Date);
    expect(data.status).toBe('IMPACT_END_SENT');
    await expect(make({ earlyWarningAt: later(1) }).send('FINAL_REPORT')).rejects.toThrow('fim de impacto significativo');
  });

  it('takes the final report without the 72 hour update', async () => {
    const data = await make({ earlyWarningAt: later(1), impactEndNotifiedAt: later(30) }).send('FINAL_REPORT');
    expect(data.status).toBe('FINAL_REPORT_SENT');
  });

  it('closes an incident resolved within two hours with the end of impact alone', async () => {
    const data = await make({ resolvedAt: later(1), impactEndedAt: later(1) }).send('IMPACT_END');
    expect(data.status).toBe('CLOSED');
  });

  it('refuses a date that has not happened yet', async () => {
    const { service, model } = make();
    await expect(service.update('n1', ORG, { impactEndedAt: new Date(Date.now() + 3600000).toISOString() })).rejects.toBeInstanceOf(BadRequestException);
    expect(model.update).not.toHaveBeenCalled();
    await service.update('n1', ORG, { impactEndedAt: later(5).toISOString(), resolvedAt: '' });
    expect(model.update.mock.calls[0][0].data).toEqual({ impactEndedAt: later(5), resolvedAt: null });
  });

  it('has no end-of-impact notification outside Portugal', async () => {
    await expect(make({ impactEndedAt: later(5) }, 'ES').send('IMPACT_END')).rejects.toBeInstanceOf(BadRequestException);
    await expect(make({}, 'ES').send('INITIAL_REPORT')).rejects.toBeInstanceOf(ConflictException);
  });
});
