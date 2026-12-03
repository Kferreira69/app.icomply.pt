import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AiGovernanceService } from '../ai-governance.service';
import { AiInventoryService } from '../ai-inventory.service';
import { parseClassification, suggestLevel, systemFields, usesDerogation } from '../ai-inventory.rules';

const ORG = 'org-1';
// values the server fills in by itself, whatever a form sends along
const serverSet = { id: 'id-x', organizationId: 'org-x', createdAt: '2000-01-01' };

function make(addon: boolean) {
  const prisma: any = {
    aiSystem: {
      findFirst: jest.fn().mockResolvedValue({ id: 's1', organizationId: ORG }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'new', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 's1', ...data })),
      delete: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    aiRisk: {
      findUnique: jest.fn().mockResolvedValue({ id: 'r1', organizationId: ORG, likelihood: 4, impact: 2 }),
      create: jest.fn().mockImplementation(async ({ data }: any) => data),
      update: jest.fn().mockImplementation(async ({ data }: any) => data),
    },
    aiImpactAssessment: {
      create: jest.fn().mockImplementation(async ({ data }: any) => data),
      count: jest.fn().mockResolvedValue(1),
      updateMany: jest.fn(),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ firstName: 'Ana', lastName: 'Silva' }) },
    organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Org' }) },
  };
  prisma.$transaction = jest.fn(async (run: any) => run(prisma));
  const licensing: any = { hasActiveAddon: jest.fn().mockResolvedValue(addon) };
  return { prisma, inventory: new AiInventoryService(prisma, licensing), governance: new AiGovernanceService(prisma) };
}

describe('AI Act screening', () => {
  it.each([
    [[], 'MINIMAL'],
    [['T_INTERACTS_PEOPLE'], 'LIMITED'],
    [['H_EMPLOYMENT'], 'HIGH'],
    [['H_SAFETY_PRODUCT', 'D_NARROW_TASK'], 'HIGH'],
    [['H_EMPLOYMENT', 'D_PREPARATORY'], 'MINIMAL'],
    [['H_EMPLOYMENT', 'D_PREPARATORY', 'T_DEEPFAKE'], 'LIMITED'],
    [['H_EMPLOYMENT', 'D_PREPARATORY', 'H_PROFILING'], 'HIGH'],
    [['H_EMPLOYMENT', 'P_SOCIAL_SCORING'], 'UNACCEPTABLE'],
    [['P_INTIMATE_CONTENT'], 'UNACCEPTABLE'],
  ])('%j suggests %s', (criteria, level) => {
    expect(suggestLevel(criteria as string[])).toBe(level);
  });

  it('only counts the exception where it can be used', () => {
    expect(usesDerogation(['H_EDUCATION', 'D_NARROW_TASK'])).toBe(true);
    expect(usesDerogation(['D_NARROW_TASK'])).toBe(false);
    expect(usesDerogation(['H_EDUCATION', 'D_NARROW_TASK', 'H_PROFILING'])).toBe(false);
  });

  it('asks for a justification when the choice differs or the exception is used', () => {
    expect(() => parseClassification({ criteria: ['H_EDUCATION'], level: 'LIMITED' })).toThrow(BadRequestException);
    expect(() => parseClassification({ criteria: ['H_EDUCATION', 'D_NARROW_TASK'], level: 'MINIMAL' })).toThrow(BadRequestException);
    expect(parseClassification({ criteria: ['H_EDUCATION'], level: 'HIGH' })).toEqual({ criteria: ['H_EDUCATION'], suggested: 'HIGH', level: 'HIGH', rationale: '' });
    expect(() => parseClassification({ criteria: ['X'], level: 'HIGH' })).toThrow(BadRequestException);
    expect(() => parseClassification({ level: 'HIGH' })).toThrow(BadRequestException);
  });
});

describe('system fields', () => {
  it('keeps the fields of the form and validates them', () => {
    const data = systemFields({ ...serverSet, name: ' Bot ', purpose: '', vendor: '' }, true);
    expect(data).toEqual({ name: 'Bot', purpose: '', vendor: null });
    expect(() => systemFields({ name: 'a', aiActRiskLevel: 'HUGE' }, true)).toThrow(BadRequestException);
    expect(() => systemFields({ documentationUrl: 'javascript:x' }, false)).toThrow(BadRequestException);
    expect(() => systemFields({ humanOversight: 'maybe' }, false)).toThrow(BadRequestException);
  });
});

describe('AI Inventory without the add-on', () => {
  it('registers a system', async () => {
    const { governance, prisma } = make(false);
    await governance.createSystem(ORG, { ...serverSet, name: 'Bot', purpose: 'Apoio', aiActRiskLevel: 'LIMITED' });
    expect(prisma.aiSystem.create.mock.calls[0][0].data).toEqual({ name: 'Bot', purpose: 'Apoio', aiActRiskLevel: 'LIMITED', organizationId: ORG });
  });

  it('refuses everything that is part of the add-on', async () => {
    const { inventory, prisma } = make(false);
    for (const call of [
      () => inventory.updateSystem(ORG, 's1', { name: 'x' }),
      () => inventory.deleteSystem(ORG, 's1'),
      () => inventory.setRetirement(ORG, 's1', { retired: true, reason: 'fim' }),
      () => inventory.classify(ORG, 'u1', 's1', { criteria: [], level: 'MINIMAL' }),
      () => inventory.setLinks(ORG, 's1', { controlCodes: [] }),
      () => inventory.exportWorkbook(ORG),
    ]) {
      await expect(call()).rejects.toBeInstanceOf(ForbiddenException);
    }
    expect(prisma.aiSystem.update).not.toHaveBeenCalled();
    expect(prisma.aiSystem.delete).not.toHaveBeenCalled();
    expect(await inventory.features(ORG)).toEqual({ addon: false });
  });

  it('reads what is recorded', async () => {
    const { inventory } = make(false);
    await expect(inventory.getSystem(ORG, 's1')).resolves.toMatchObject({ id: 's1' });
  });
});

describe('AI Inventory with the add-on', () => {
  it('looks the system up in the organisation', async () => {
    const { inventory, prisma } = make(true);
    prisma.aiSystem.findFirst.mockResolvedValue(null);
    await expect(inventory.updateSystem(ORG, 's9', { name: 'x' })).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.aiSystem.findFirst.mock.calls[0][0].where).toEqual({ id: 's9', organizationId: ORG });
  });

  it('retires with a reason and brings back', async () => {
    const { inventory, prisma } = make(true);
    await expect(inventory.setRetirement(ORG, 's1', { retired: true })).rejects.toBeInstanceOf(BadRequestException);
    await inventory.setRetirement(ORG, 's1', { retired: true, reason: 'Substituído' });
    expect(prisma.aiSystem.update.mock.calls[0][0].data).toMatchObject({ retiredReason: 'Substituído', retiredAt: expect.any(Date) });
    await inventory.setRetirement(ORG, 's1', { retired: false });
    expect(prisma.aiSystem.update.mock.calls[1][0].data).toEqual({ retiredAt: null, retiredReason: null });
    expect(prisma.aiSystem.delete).not.toHaveBeenCalled();
  });

  it('records the questionnaire with who answered and sets the level', async () => {
    const { inventory, prisma } = make(true);
    await inventory.classify(ORG, 'u1', 's1', { criteria: ['H_EMPLOYMENT'], level: 'HIGH', rationale: 'Triagem de candidaturas' });
    const data = prisma.aiSystem.update.mock.calls[0][0].data;
    expect(data.aiActRiskLevel).toBe('HIGH');
    expect(data.classification).toMatchObject({ suggested: 'HIGH', assessedBy: 'Ana Silva', rationale: 'Triagem de candidaturas' });
  });

  it('links known controls, in the order of the standard, and only usable assessments', async () => {
    const { inventory, prisma } = make(true);
    await expect(inventory.setLinks(ORG, 's1', { controlCodes: ['Z.9'] })).rejects.toBeInstanceOf(BadRequestException);
    await inventory.setLinks(ORG, 's1', { controlCodes: ['8.4', '6.1.4'], assessmentIds: ['a1'] });
    expect(prisma.aiSystem.update.mock.calls[0][0].data).toEqual({ iso42001Controls: ['6.1.4', '8.4'] });
    expect(prisma.aiImpactAssessment.updateMany).toHaveBeenCalledTimes(2);

    prisma.aiImpactAssessment.count.mockResolvedValue(0);
    await expect(inventory.setLinks(ORG, 's1', { assessmentIds: ['a2'] })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('exports an Excel file', async () => {
    const { inventory, prisma } = make(true);
    prisma.aiSystem.findMany.mockResolvedValue([{ name: '=1+1', purpose: 'p', status: 'DEPLOYED', aiActRiskLevel: 'HIGH', risks: [], impactAssessments: [], iso42001Controls: [] }]);
    const file = await inventory.exportWorkbook(ORG);
    expect(file.subarray(0, 2).toString()).toBe('PK');
    const ExcelJS = (await import('exceljs') as any);
    const workbook = new (ExcelJS.default ?? ExcelJS).Workbook();
    await workbook.xlsx.load(file);
    const cell = workbook.getWorksheet('Inventário de IA').getRow(5).getCell(1);
    expect(cell.value).toBe('=1+1'); // kept as text, not as a formula
  });
});

describe('risks and impact assessments', () => {
  it('computes the score and checks the system', async () => {
    const { governance, prisma } = make(false);
    await governance.createRisk(ORG, { title: 't', description: 'd', likelihood: 5, impact: 2, aiSystemId: 's1' });
    expect(prisma.aiRisk.create.mock.calls[0][0].data).toMatchObject({ riskScore: 10, aiSystemId: 's1', organizationId: ORG });
    await governance.updateRisk(ORG, 'r1', { impact: 5 });
    expect(prisma.aiRisk.update.mock.calls[0][0].data).toEqual({ impact: 5, riskScore: 20 });
    prisma.aiSystem.findFirst.mockResolvedValue(null);
    await expect(governance.createRisk(ORG, { title: 't', description: 'd', aiSystemId: 'unknown' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates an assessment owned by who creates it', async () => {
    const { governance, prisma } = make(false);
    await governance.createAssessment(ORG, { ...serverSet, title: 'AIIA' }, 'u1');
    expect(prisma.aiImpactAssessment.create.mock.calls[0][0].data).toEqual({ title: 'AIIA', organizationId: ORG, ownerId: 'u1' });
  });
});
