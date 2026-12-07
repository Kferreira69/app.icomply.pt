import { CapaService } from '../capa.service';
import { QualityService } from '../../quality/quality.service';
import { AuditsService } from '../../audits/audits.service';

const ORG = 'org-1';
const EARLIER = new Date('2026-01-10T10:00:00Z');

function make(model: string, current: any) {
  const update = jest.fn().mockImplementation(async ({ data }: any) => ({ ...current, ...data }));
  const prisma: any = { [model]: { findFirst: jest.fn().mockResolvedValue(current), update } };
  return { prisma, written: () => update.mock.calls[0][0].data };
}

describe('closing date of a CAPA', () => {
  it('is removed when the CAPA is reopened', async () => {
    const { prisma, written } = make('capa', { id: 'c1', status: 'CLOSED', closedAt: EARLIER });
    await new CapaService(prisma, {} as any).update('c1', ORG, { status: 'IN_PROGRESS' });
    expect(written()).toMatchObject({ status: 'IN_PROGRESS', closedAt: null });
  });

  it('stays when a closed CAPA is saved again', async () => {
    const { prisma, written } = make('capa', { id: 'c1', status: 'CLOSED', closedAt: EARLIER });
    await new CapaService(prisma, {} as any).update('c1', ORG, { status: 'CLOSED', rootCause: 'causa' });
    expect(written()).not.toHaveProperty('closedAt');
  });

  it('is not touched by a change that says nothing about the status', async () => {
    const { prisma, written } = make('capa', { id: 'c1', status: 'CLOSED', closedAt: EARLIER });
    await new CapaService(prisma, {} as any).update('c1', ORG, { rootCause: 'causa' });
    expect(written()).not.toHaveProperty('closedAt');
  });

  it('follows the same rule in the quality module', async () => {
    const reopened = make('capaRecord', { id: 'c1', status: 'CLOSED', closedAt: EARLIER });
    await new QualityService(reopened.prisma).updateCapa(ORG, 'c1', { status: 'OPEN' });
    expect(reopened.written()).toMatchObject({ status: 'OPEN', closedAt: null });

    const again = make('capaRecord', { id: 'c1', status: 'IN_PROGRESS', closedAt: EARLIER });
    await new QualityService(again.prisma).updateCapa(ORG, 'c1', { status: 'CLOSED' });
    expect(again.written().closedAt.getTime()).toBeGreaterThan(EARLIER.getTime());
  });
});

describe('completion date of an audit', () => {
  it('is removed when the audit is reopened', async () => {
    const { prisma, written } = make('audit', { id: 'a1', status: 'COMPLETED', completedAt: EARLIER });
    await new AuditsService(prisma, {} as any).updateStatus('a1', 'IN_PROGRESS', ORG);
    expect(written()).toMatchObject({ status: 'IN_PROGRESS', completedAt: null });
  });

  it('stays when a completed audit is saved again, and is new when it is completed again', async () => {
    const same = make('audit', { id: 'a1', status: 'COMPLETED', completedAt: EARLIER });
    await new AuditsService(same.prisma, {} as any).updateStatus('a1', 'COMPLETED', ORG, 'resumo');
    expect(same.written()).not.toHaveProperty('completedAt');

    const again = make('audit', { id: 'a1', status: 'IN_PROGRESS', completedAt: EARLIER });
    await new AuditsService(again.prisma, {} as any).updateStatus('a1', 'COMPLETED', ORG);
    expect(again.written().completedAt.getTime()).toBeGreaterThan(EARLIER.getTime());
  });
});
