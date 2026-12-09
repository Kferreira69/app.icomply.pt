import { BadRequestException } from '@nestjs/common';
import { queryYear } from '../../common/utils/query';
import { EsgService } from '../esg.service';

const ORG = 'org-1';

function make(over: { report?: any; metric?: any } = {}) {
  const prisma: any = {
    esgReport: {
      findFirst: jest.fn().mockResolvedValue(over.report ?? { id: 'r1', organizationId: ORG, status: 'DRAFT', publishedAt: null }),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'r1', ...data })),
    },
    esgMetric: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(over.metric ?? { id: 'm1', organizationId: ORG, status: 'REPORTED', verifiedAt: null, verifiedBy: null }),
      findUnique: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'm1', ...data })),
      upsert: jest.fn().mockImplementation(async (args: any) => ({ id: 'm1', ...args.create })),
    },
  };
  return { service: new EsgService(prisma), prisma };
}

describe('EsgService — filters', () => {
  it('only filters by known pillars / frameworks, and refuses operators and lists', async () => {
    const { service, prisma } = make();
    await service.listMetrics(ORG, 2026, 'ENVIRONMENTAL', 'GRI');
    expect(prisma.esgMetric.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG, year: 2026, pillar: 'ENVIRONMENTAL', framework: 'GRI' });
    await expect(service.listMetrics(ORG, 2026, { contains: 'x' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listMetrics(ORG, 2026, undefined, ['GRI', 'CSRD'])).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.listMetrics(ORG, 2026, 'NOPE')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.esgMetric.findMany).toHaveBeenCalledTimes(1);
  });

  it('the year of the query string is a four-digit year or a 400 (never NaN in the query)', () => {
    expect(queryYear('2026', 'Ano')).toBe(2026);
    expect(queryYear(undefined, 'Ano')).toBe(new Date().getFullYear());
    for (const bad of ['abc', '20x6', '1999', '2101', '99999', ['2026', '2027'], { gt: '1' }]) {
      expect(() => queryYear(bad, 'Ano')).toThrow(BadRequestException);
    }
  });
});

describe('EsgService — stamps', () => {
  it('publishedAt is stamped on the transition, kept when saved again and cleared when reopened', async () => {
    const draft = make();
    await draft.service.updateReport('r1', ORG, { status: 'PUBLISHED' });
    expect(draft.prisma.esgReport.update.mock.calls[0][0].data.publishedAt).toBeInstanceOf(Date);

    const before = new Date('2026-01-10');
    const published = make({ report: { id: 'r1', organizationId: ORG, status: 'PUBLISHED', publishedAt: before } });
    await published.service.updateReport('r1', ORG, { status: 'PUBLISHED' });
    expect(published.prisma.esgReport.update.mock.calls[0][0].data.publishedAt).toBe(before);
    await published.service.updateReport('r1', ORG, { title: 'Só o título' });
    expect(published.prisma.esgReport.update.mock.calls[1][0].data).not.toHaveProperty('publishedAt');
    await published.service.updateReport('r1', ORG, { status: 'DRAFT' });
    expect(published.prisma.esgReport.update.mock.calls[2][0].data.publishedAt).toBeNull();
  });

  it('a metric gets verifiedAt / verifiedBy from the session when it becomes VERIFIED, never from the body', async () => {
    const { service, prisma } = make();
    await service.updateMetric('m1', ORG, { status: 'VERIFIED', verifiedBy: 'someone-else', verifiedAt: '2020-01-01' }, 'me');
    const data = prisma.esgMetric.update.mock.calls[0][0].data;
    expect(data).toMatchObject({ status: 'VERIFIED', verifiedBy: 'me' });
    expect(data.verifiedAt).toBeInstanceOf(Date);
    expect(data.verifiedAt.getFullYear()).toBeGreaterThanOrEqual(2026);
  });

  it('keeps the stamp when a verified metric is saved again, and clears it when it stops being verified', async () => {
    const at = new Date('2026-02-02');
    const { service, prisma } = make({ metric: { id: 'm1', organizationId: ORG, status: 'VERIFIED', verifiedAt: at, verifiedBy: 'a' } });
    await service.updateMetric('m1', ORG, { status: 'VERIFIED', notes: 'n' }, 'me');
    expect(prisma.esgMetric.update.mock.calls[0][0].data).not.toHaveProperty('verifiedAt');
    await service.updateMetric('m1', ORG, { status: 'REPORTED' }, 'me');
    expect(prisma.esgMetric.update.mock.calls[1][0].data).toMatchObject({ verifiedAt: null, verifiedBy: null });
    await service.updateMetric('m1', ORG, { notes: 'só notas' }, 'me');
    expect(prisma.esgMetric.update.mock.calls[2][0].data).not.toHaveProperty('verifiedAt');
  });
});
