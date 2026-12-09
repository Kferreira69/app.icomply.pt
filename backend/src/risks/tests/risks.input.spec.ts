import { BadRequestException, NotFoundException } from '@nestjs/common';
import { RisksService } from '../risks.service';

const ORG = 'org-1';

const existing = (over: any = {}) => ({
  id: 'r1', organizationId: ORG, likelihood: 'POSSIBLE', impact: 'MODERATE', inherentScore: 9, residualScore: null, status: 'IDENTIFIED', ...over,
});

function make() {
  const prisma: any = {
    risk: {
      findFirst: jest.fn().mockResolvedValue(existing()),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'r-new', title: data.title, ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'r1', ...data })),
    },
    riskSnapshot: { create: jest.fn().mockResolvedValue({}) },
    project: { findFirst: jest.fn().mockResolvedValue({ id: 'p1' }) },
    framework: { count: jest.fn().mockImplementation(async ({ where }: any) => where.id.in.length) },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) },
  };
  const notifications: any = { create: jest.fn().mockResolvedValue({}) };
  return { service: new RisksService(prisma, notifications), prisma };
}

describe('RisksService input handling', () => {
  describe('create', () => {
    it('forces organizationId / ownerId and computes the score; protected columns in the body are ignored', async () => {
      const { service, prisma } = make();
      await service.create({
        title: ' Risco ', likelihood: 'LIKELY', impact: 'MAJOR', dueDate: '2026-12-01',
        organizationId: 'extra', ownerId: 'extra', inherentScore: 1, residualScore: 1, acceptedById: 'me', closedAt: 'x', id: 'z',
      } as any, ORG, 'me');
      const data = prisma.risk.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ title: 'Risco', likelihood: 'LIKELY', impact: 'MAJOR', organizationId: ORG, ownerId: 'me', inherentScore: 16 });
      expect(data.dueDate).toBeInstanceOf(Date);
      for (const k of ['residualScore', 'acceptedById', 'closedAt', 'id']) expect(data).not.toHaveProperty(k);
    });

    it('rejects a project from another organisation, unknown frameworks and bad enum values', async () => {
      const { service, prisma } = make();
      prisma.project.findFirst.mockResolvedValue(null);
      await expect(service.create({ title: 't', likelihood: 'LIKELY', impact: 'MAJOR', projectId: 'foreign' } as any, ORG, 'me')).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.project.findFirst.mock.calls[0][0].where).toEqual({ id: 'foreign', organizationId: ORG });
      prisma.framework.count.mockResolvedValue(0);
      await expect(service.create({ title: 't', likelihood: 'LIKELY', impact: 'MAJOR', frameworkIds: ['ghost'] } as any, ORG, 'me')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create({ title: 't', likelihood: 'HUGE', impact: 'MAJOR' } as any, ORG, 'me')).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.risk.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('is scoped to the organisation', async () => {
      const { service, prisma } = make();
      prisma.risk.findFirst.mockResolvedValue(null);
      await expect(service.update('r1', ORG, { title: 'x' } as any, 'me')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.risk.findFirst.mock.calls[0][0].where).toEqual({ id: 'r1', organizationId: ORG });
      expect(prisma.risk.update).not.toHaveBeenCalled();
    });

    it('cannot change organisation / owner / score / acceptance columns', async () => {
      const { service, prisma } = make();
      await service.update('r1', ORG, {
        title: 'Novo', likelihood: 'ALMOST_CERTAIN', organizationId: 'extra', ownerId: 'extra', inherentScore: 1,
        acceptedById: 'me', acceptedAt: 'x', closedAt: 'x', id: 'z',
      } as any, 'me');
      const data = prisma.risk.update.mock.calls[0][0].data;
      expect(data).toEqual({ title: 'Novo', likelihood: 'ALMOST_CERTAIN', inherentScore: 15 });
    });

    it('rejects a project from another organisation and a residual score out of range', async () => {
      const { service, prisma } = make();
      prisma.project.findFirst.mockResolvedValue(null);
      await expect(service.update('r1', ORG, { projectId: 'foreign' } as any, 'me')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('r1', ORG, { residualScore: 99 } as any, 'me')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('r1', ORG, { reviewDate: 'zzz' } as any, 'me')).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.risk.update).not.toHaveBeenCalled();
    });
  });

  describe('updateTreatmentPlan', () => {
    it('is scoped to the organisation', async () => {
      const { service, prisma } = make();
      prisma.risk.findFirst.mockResolvedValue(null);
      await expect(service.updateTreatmentPlan('r1', ORG, { treatmentType: 'MITIGATE' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.risk.update).not.toHaveBeenCalled();
    });

    it('accepts what the forms send and ignores everything else', async () => {
      const { service, prisma } = make();
      await service.updateTreatmentPlan('r1', ORG, {
        treatmentType: 'MITIGATE', treatmentStatus: 'COMPLETED', treatmentPlan: ' plano ', residualScore: '8', riskAppetite: '',
        treatmentDueDate: '2026-10-10', treatmentOwnerName: ' Ana ', targetResidualLevel: 'LOW', treatmentOwner: 'x', residualLevel: 'LOW',
        organizationId: 'extra', status: 'CLOSED', acceptedById: 'me', inherentScore: 1,
      });
      const data = prisma.risk.update.mock.calls[0][0].data;
      expect(data).toMatchObject({ treatmentType: 'MITIGATE', treatmentStatus: 'COMPLETED', treatmentPlan: 'plano', residualScore: 8 });
      expect(data.treatmentDueDate).toBeInstanceOf(Date);
      expect(data.treatmentCompletedAt).toBeInstanceOf(Date);
      expect(Object.keys(data).sort()).toEqual([
        'residualScore', 'riskAppetite', 'targetResidualLevel', 'treatmentCompletedAt', 'treatmentDueDate', 'treatmentOwnerId', 'treatmentOwnerName', 'treatmentPlan', 'treatmentStatus', 'treatmentType',
      ]);
      expect(data).toMatchObject({ treatmentOwnerName: 'Ana', targetResidualLevel: 'LOW' });
      expect(data.riskAppetite).toBeNull(); // '' clears it
    });

    it('rejects bad enums / numbers / dates and a treatment owner from another organisation', async () => {
      const { service, prisma } = make();
      await expect(service.updateTreatmentPlan('r1', ORG, { treatmentType: 'IGNORE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateTreatmentPlan('r1', ORG, { treatmentStatus: 'DONE' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateTreatmentPlan('r1', ORG, { residualScore: 'abc' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateTreatmentPlan('r1', ORG, { treatmentDueDate: 'zzz' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateTreatmentPlan('r1', ORG, { targetResidualLevel: 'NONE' })).rejects.toBeInstanceOf(BadRequestException);
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.updateTreatmentPlan('r1', ORG, { treatmentOwnerId: 'stranger' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'stranger', organizationId: ORG });
      expect(prisma.risk.update).not.toHaveBeenCalled();
    });
  });

  describe('acceptRisk', () => {
    it('is org scoped and records the acceptor from the session, not from the body', async () => {
      const { service, prisma } = make();
      await service.acceptRisk('r1', ORG, 'me', { rationale: ' aceitável ', acceptedById: 'extra', status: 'CLOSED' });
      const data = prisma.risk.update.mock.calls[0][0].data;
      expect(data).toMatchObject({ acceptedById: 'me', acceptanceRationale: 'aceitável', status: 'ACCEPTED', treatmentType: 'ACCEPT' });
      prisma.risk.findFirst.mockResolvedValue(null);
      await expect(service.acceptRisk('r1', ORG, 'me', {})).rejects.toBeInstanceOf(NotFoundException);
    });

    it('asks for the reasons of the acceptance, and does not accept a closed risk', async () => {
      const { service, prisma } = make();
      for (const rationale of [undefined, '', '   ']) {
        await expect(service.acceptRisk('r1', ORG, 'me', { rationale })).rejects.toThrow('Motivo da aceitação é obrigatório');
      }
      prisma.risk.findFirst.mockResolvedValue(existing({ status: 'CLOSED' }));
      await expect(service.acceptRisk('r1', ORG, 'me', { rationale: 'ok' })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.risk.update).not.toHaveBeenCalled();
    });
  });

  describe('the state of a risk', () => {
    const update = (service: RisksService, status: string) => service.update('r1', ORG, { status } as any, 'me');

    it('is never set to ACCEPTED by an edit: the message points to the accept action', async () => {
      const { service, prisma } = make();
      await expect(update(service, 'ACCEPTED')).rejects.toThrow('Aceitar risco');
      await expect(service.create({ title: 't', likelihood: 'LIKELY', impact: 'MAJOR', status: 'ACCEPTED' } as any, ORG, 'me'))
        .rejects.toThrow('Aceitar risco');
      expect(prisma.risk.update).not.toHaveBeenCalled();
      expect(prisma.risk.create).not.toHaveBeenCalled();
    });

    it('can only be CLOSED once the treatment is completed', async () => {
      const { service, prisma } = make();
      await expect(update(service, 'CLOSED')).rejects.toThrow('conclua primeiro o tratamento');
      prisma.risk.findFirst.mockResolvedValue(existing({ treatmentType: 'MITIGATE', treatmentStatus: 'IN_PROGRESS' }));
      await expect(update(service, 'CLOSED')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create({ title: 't', likelihood: 'LIKELY', impact: 'MAJOR', status: 'CLOSED' } as any, ORG, 'me'))
        .rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.risk.update).not.toHaveBeenCalled();

      prisma.risk.findFirst.mockResolvedValue(existing({ treatmentType: 'MITIGATE', treatmentStatus: 'COMPLETED' }));
      await update(service, 'CLOSED');
      const data = prisma.risk.update.mock.calls[0][0].data;
      expect(data.status).toBe('CLOSED');
      expect(data.closedAt).toBeInstanceOf(Date);
    });

    it('clears the closing date when a closed risk is reopened', async () => {
      const { service, prisma } = make();
      prisma.risk.findFirst.mockResolvedValue(existing({ status: 'CLOSED', treatmentStatus: 'COMPLETED', closedAt: new Date() }));
      await update(service, 'ASSESSED');
      expect(prisma.risk.update.mock.calls[0][0].data).toMatchObject({ status: 'ASSESSED', closedAt: null });
    });

    it('keeps an accepted risk accepted when the screen sends the same state back', async () => {
      const { service, prisma } = make();
      prisma.risk.findFirst.mockResolvedValue(existing({ status: 'ACCEPTED', treatmentType: 'ACCEPT', treatmentStatus: 'COMPLETED' }));
      await service.update('r1', ORG, { status: 'ACCEPTED', title: 'Novo' } as any, 'me');
      const data = prisma.risk.update.mock.calls[0][0].data;
      expect(data).toEqual({ title: 'Novo' });
    });

    it('withdraws the acceptance (who, when, why) when an accepted risk goes back to another state', async () => {
      const { service, prisma } = make();
      prisma.risk.findFirst.mockResolvedValue(existing({ status: 'ACCEPTED', treatmentType: 'ACCEPT', treatmentStatus: 'COMPLETED' }));
      await update(service, 'ASSESSED');
      expect(prisma.risk.update.mock.calls[0][0].data).toMatchObject({
        status: 'ASSESSED', acceptedAt: null, acceptedById: null, acceptanceRationale: null,
        treatmentType: null, treatmentStatus: null, treatmentCompletedAt: null,
      });
    });

    it('lets the other states be chosen freely', async () => {
      const { service, prisma } = make();
      for (const status of ['ASSESSED', 'MITIGATED']) {
        prisma.risk.update.mockClear();
        await update(service, status);
        expect(prisma.risk.update.mock.calls[0][0].data.status).toBe(status);
      }
      await expect(update(service, 'DONE')).rejects.toThrow('Estado inválido');
    });
  });

  describe('findAll', () => {
    const list = (service: RisksService, ...args: any[]) => (service.findAll as any)(ORG, ...args);

    function withList() {
      const made = make();
      made.prisma.risk.findMany = jest.fn().mockResolvedValue([]);
      made.prisma.risk.count = jest.fn().mockResolvedValue(0);
      return made;
    }

    it('filters by a real state, searches by title and pages from the first page', async () => {
      const { service, prisma } = withList();
      await list(service, 'p1', 'ASSESSED', undefined, undefined, ' vpn ');
      const call = prisma.risk.findMany.mock.calls[0][0];
      expect(call.where).toEqual({ organizationId: ORG, projectId: 'p1', status: 'ASSESSED', title: { contains: 'vpn', mode: 'insensitive' } });
      expect(call).toMatchObject({ skip: 0, take: 50 });
    });

    it('treats empty filters as "all"', async () => {
      const { service, prisma } = withList();
      await list(service, '', '', '', '', '');
      expect(prisma.risk.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG });
    });

    it.each([
      ['an unknown state', [undefined, 'NOPE']],
      ['a list of states', [undefined, ['ASSESSED', 'CLOSED']]],
      ['an object as the project', [{ id: 1 }]],
      ['an object as the search', [undefined, undefined, undefined, undefined, { a: 1 }]],
      ['page 0', [undefined, undefined, '0']],
      ['a negative page', [undefined, undefined, '-3']],
      ['a page that is not a number', [undefined, undefined, 'abc']],
      ['a limit of 0', [undefined, undefined, undefined, '0']],
      ['a limit over the maximum', [undefined, undefined, undefined, '100000']],
      ['a search that is too long', [undefined, undefined, undefined, undefined, 'x'.repeat(201)]],
    ])('answers 400 to %s', async (_label, args) => {
      const { service, prisma } = withList();
      await expect(list(service, ...(args as any[]))).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.risk.findMany).not.toHaveBeenCalled();
    });

    it('takes the page and the limit sent as text', async () => {
      const { service, prisma } = withList();
      await list(service, undefined, undefined, '3', '25');
      expect(prisma.risk.findMany.mock.calls[0][0]).toMatchObject({ skip: 50, take: 25 });
    });
  });
});
