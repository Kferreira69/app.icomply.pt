import 'reflect-metadata';
import { PoliciesController } from '../policies.controller';
import { PoliciesService } from '../policies.service';
import { REQUIRE_MODULE_KEY } from '../../permissions/require-module.decorator';

const ORG = 'org-1';

function make(over: any = {}) {
  const current = { id: 'p1', organizationId: ORG, version: '1.0', status: 'APPROVED', content: 'linha 1\r\nlinha 2', ...over };
  const prisma: any = {
    policy: {
      findFirst: jest.fn().mockResolvedValue(current),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ ...current, ...data })),
    },
    policyVersion: { create: jest.fn().mockResolvedValue({}) },
  };
  return { service: new PoliciesService(prisma, {} as any), prisma };
}

const written = (prisma: any) => prisma.policy.update.mock.calls[0][0].data;

describe('who can accept a policy', () => {
  it('asks for read access only, while changing a policy still asks for write access', () => {
    const level = (method: keyof PoliciesController) =>
      Reflect.getMetadata(REQUIRE_MODULE_KEY, PoliciesController.prototype[method] as any);
    expect(level('acknowledge')).toEqual({ module: 'policies', minLevel: 1 });
    for (const method of ['create', 'update', 'approve', 'archive', 'remove'] as const) {
      expect(level(method)).toEqual({ module: 'policies', minLevel: 2 });
    }
  });
});

describe('editing the text of a policy', () => {
  it.each(['APPROVED', 'IN_REVIEW'])('sends a %s policy back to draft, with no approver', async (status) => {
    const { service, prisma } = make({ status });
    await service.update('p1', ORG, { content: 'outro texto' }, 'me');
    expect(written(prisma)).toMatchObject({ version: '1.1', status: 'DRAFT', approverId: null, approvedAt: null });
  });

  it.each(['DRAFT', 'ARCHIVED'])('leaves the status of a %s policy as it is', async (status) => {
    const { service, prisma } = make({ status });
    await service.update('p1', ORG, { content: 'outro texto' }, 'me');
    expect(written(prisma)).not.toHaveProperty('status');
  });

  it('is not triggered by the same text with other line endings, nor by changing other fields', async () => {
    const { service, prisma } = make();
    await service.update('p1', ORG, { content: 'linha 1\nlinha 2', title: 'Novo título' }, 'me');
    expect(written(prisma)).toMatchObject({ version: '1.0', title: 'Novo título' });
    expect(written(prisma)).not.toHaveProperty('status');
    expect(prisma.policyVersion.create).not.toHaveBeenCalled();
  });
});
