import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { GdprService } from '../gdpr.service';
import { changes, parseRisks, parseScreening } from '../dpia-common';
import { Prisma } from '../../generated/prisma/client';

const ORG = 'org-1';
const USER = 'user-1';

function make(addon: boolean) {
  const prisma: any = {
    dpia: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'new', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'd1', ...data })),
    },
    dataProcessingActivity: { findFirst: jest.fn().mockResolvedValue({ id: 'act1' }) },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) },
  };
  const licensing: any = { hasActiveAddon: jest.fn().mockResolvedValue(addon) };
  const service = new GdprService(prisma, {} as any, licensing);
  const created = () => prisma.dpia.create.mock.calls[0][0].data;
  const updated = () => prisma.dpia.update.mock.calls.at(-1)[0].data;
  return { service, prisma, licensing, created, updated };
}

const risk = { id: 'r1', description: 'Acesso indevido', likelihood: 4, severity: 5, measures: 'Cifra', residualLikelihood: 2, residualSeverity: 3 };

/** A record as the database returns it (JSON keys come back in another order). */
const stored = {
  id: 'd1', organizationId: ORG, title: 'Videovigilância', description: 'Câmaras', status: 'DRAFT', reviewedAt: null,
  activityId: 'act1', outcome: 'MEDIUM_RISK', dpoConsultation: 'Sem reservas', supervisoryAuthorityConsulted: false,
  screening: { rationale: null, criteria: ['LARGE_SCALE'] },
  risks: [{ residualSeverity: 3, severity: 5, id: 'r1', measures: 'Cifra', likelihood: 4, residualLikelihood: 2, description: 'Acesso indevido' }],
  dpoName: 'Rui', dpoAdvice: 'FAVOURABLE', dpoOpinionAt: new Date('2026-11-30'), subjectsViews: null,
};

describe('DPIA without the add-on', () => {
  it('creates and edits the free text; a new assessment is always a draft', async () => {
    const { service, created, licensing } = make(false);
    await service.createDpia(
      { title: ' T ', description: 'D', necessityTest: 'n', status: 'COMPLETED', organizationId: 'other', ownerId: 'other' }, USER, ORG,
    );
    expect(created()).toEqual({ title: 'T', description: 'D', necessityTest: 'n', organizationId: ORG, ownerId: USER, status: 'DRAFT' });
    expect(licensing.hasActiveAddon).not.toHaveBeenCalled();
  });

  it('accepts the stored values sent back unchanged and changes only the free text and the status', async () => {
    const { service, prisma, updated, licensing } = make(false);
    prisma.dpia.findFirst.mockResolvedValue(stored);
    await service.updateDpia('d1', ORG, {
      riskAssessment: 'novo texto', status: 'IN_REVIEW', activityId: 'act1', outcome: 'MEDIUM_RISK',
      dpoConsultation: 'Sem reservas', supervisoryAuthorityConsulted: false,
      screening: { criteria: ['LARGE_SCALE'], rationale: '' }, risks: [risk], dpoName: 'Rui', dpoAdvice: 'FAVOURABLE',
      dpoOpinionAt: '2026-11-30', subjectsViews: '',
    });
    expect(updated()).toEqual({ riskAssessment: 'novo texto', status: 'IN_REVIEW' });
    expect(licensing.hasActiveAddon).not.toHaveBeenCalled();
  });

  it.each([
    ['activityId', 'act2'],
    ['outcome', 'LOW_RISK'],
    ['dpoConsultation', 'Outro'],
    ['supervisoryAuthorityConsulted', true],
    ['screening', { criteria: ['NEW_TECHNOLOGY'] }],
    ['risks', []],
    ['dpoName', 'Ana'],
    ['dpoAdvice', 'CONDITIONS'],
    ['dpoOpinionAt', '2026-12-01'],
    ['subjectsViews', 'Ouvidos'],
  ])('refuses to change %s', async (field, value) => {
    const { service, prisma } = make(false);
    prisma.dpia.findFirst.mockResolvedValue(stored);
    await expect(service.updateDpia('d1', ORG, { [field]: value })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.dpia.update).not.toHaveBeenCalled();
  });

  it('reports the add-on state', async () => {
    await expect(make(false).service.dpiaFeatures(ORG)).resolves.toEqual({ addon: false });
    await expect(make(true).service.dpiaFeatures(ORG)).resolves.toEqual({ addon: true });
  });
});

describe('DPIA with the add-on', () => {
  it('records the guided assessment, linked to an activity of the organisation', async () => {
    const { service, prisma, created } = make(true);
    await service.createDpia({
      title: 'T', description: 'D', activityId: 'act1', outcome: 'HIGH_RISK_PROCEED', screening: { criteria: ['LARGE_SCALE', 'LARGE_SCALE'] },
      risks: [{ description: 'Perda', likelihood: '3', severity: 4 }], dpoName: 'Rui', dpoAdvice: 'CONDITIONS', dpoOpinionAt: '2026-12-01',
      supervisoryAuthorityConsulted: true, subjectsViews: 'Comissão de trabalhadores ouvida',
    }, USER, ORG);
    const data = created();
    expect(data.screening).toEqual({ criteria: ['LARGE_SCALE'], rationale: null });
    expect(data.risks).toEqual([expect.objectContaining({ description: 'Perda', likelihood: 3, severity: 4, residualLikelihood: null, residualSeverity: null })]);
    expect(data.risks[0].id).toBeTruthy();
    expect(data.dpoOpinionAt).toEqual(new Date('2026-12-01'));
    expect(prisma.dataProcessingActivity.findFirst.mock.calls[0][0].where).toEqual({ id: 'act1', organizationId: ORG });
  });

  it('rejects an unknown activity and invalid values', async () => {
    const { service, prisma } = make(true);
    prisma.dataProcessingActivity.findFirst.mockResolvedValue(null);
    await expect(service.createDpia({ title: 'T', description: 'D', activityId: 'x' }, USER, ORG)).rejects.toBeInstanceOf(BadRequestException);
    for (const bad of [{ outcome: 'MAYBE' }, { dpoAdvice: 'YES' }, { dpoOpinionAt: 'ontem' }, { screening: { criteria: ['X'] } }, { risks: 'x' }]) {
      await expect(service.createDpia({ title: 'T', description: 'D', ...bad }, USER, ORG)).rejects.toBeInstanceOf(BadRequestException);
    }
    await expect(service.createDpia({ description: 'D' }, USER, ORG)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.dpia.create).not.toHaveBeenCalled();
  });

  it('clears the questionnaire and the risks when asked', async () => {
    const { service, prisma, updated } = make(true);
    prisma.dpia.findFirst.mockResolvedValue(stored);
    await service.updateDpia('d1', ORG, { screening: null, risks: [] });
    expect(updated().risks).toEqual([]);
    expect(updated().screening).toBe(Prisma.DbNull);
  });
});

describe('DPIA status', () => {
  it('maps the old status names and dates the conclusion once, when it happens', async () => {
    const { service, prisma, updated } = make(false);
    prisma.dpia.findFirst.mockResolvedValue({ ...stored, status: 'DRAFT' });
    await service.updateDpia('d1', ORG, { status: 'APPROVED' });
    expect(updated().status).toBe('COMPLETED');
    expect(updated().reviewedAt).toBeInstanceOf(Date);

    prisma.dpia.findFirst.mockResolvedValue({ ...stored, status: 'COMPLETED', reviewedAt: new Date('2026-01-01') });
    await service.updateDpia('d1', ORG, { status: 'COMPLETED', reviewedAt: '2000-01-01' });
    expect(updated()).toEqual({ status: 'COMPLETED' });

    await service.updateDpia('d1', ORG, { status: 'IN_PROGRESS' });
    expect(updated()).toEqual({ status: 'IN_REVIEW' });
    await expect(service.updateDpia('d1', ORG, { status: 'constructor' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('looks the record up in the organisation', async () => {
    const { service, prisma } = make(true);
    await expect(service.updateDpia('d1', ORG, { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.dpia.findFirst.mock.calls[0][0].where).toEqual({ id: 'd1', organizationId: ORG });
  });
});

describe('DPIA input rules', () => {
  it('requires both values of the residual risk, or neither, between 1 and 5', () => {
    const base = { description: 'R', likelihood: 1, severity: 1 };
    expect(() => parseRisks([{ ...base, residualLikelihood: 2 }])).toThrow(BadRequestException);
    expect(() => parseRisks([{ ...base, likelihood: 6 }])).toThrow(BadRequestException);
    expect(() => parseRisks([{ ...base, description: ' ' }])).toThrow(BadRequestException);
    expect(() => parseRisks(new Array(51).fill(base))).toThrow(BadRequestException);
    expect(parseRisks(null)).toEqual([]);
    expect(() => parseScreening({ criteria: 'LARGE_SCALE' })).toThrow(BadRequestException);
  });

  it('treats absent and empty values as the same and ignores the order of keys', () => {
    expect(changes('', null)).toBe(false);
    expect(changes(false, undefined)).toBe(false);
    expect(changes([], null)).toBe(false);
    expect(changes({ a: 1, b: [2] }, { b: [2], a: 1 })).toBe(false);
    expect(changes('x', null)).toBe(true);
    expect(changes(null, 'x')).toBe(true);
    expect(changes(new Date('2026-01-02'), new Date('2026-01-01'))).toBe(true);
  });
});
