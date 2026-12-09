import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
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
    await service.update('p1', ORG, { content: 'linha 1\nlinha 2', description: 'Outra descrição' }, 'me');
    expect(written(prisma)).toMatchObject({ version: '1.0', description: 'Outra descrição' });
    expect(written(prisma)).not.toHaveProperty('status');
    expect(prisma.policyVersion.create).not.toHaveBeenCalled();
  });

  it('is not triggered by sending the same title back', async () => {
    const { service, prisma } = make({ title: 'Política de acessos' });
    await service.update('p1', ORG, { title: 'Política de acessos' }, 'me');
    expect(written(prisma)).not.toHaveProperty('status');
    expect(prisma.policyVersion.create).not.toHaveBeenCalled();
  });

  it('lets a draft be renamed without creating a version', async () => {
    const { service, prisma } = make({ status: 'DRAFT', title: 'Antigo' });
    await service.update('p1', ORG, { title: 'Novo' }, 'me');
    expect(written(prisma)).toMatchObject({ title: 'Novo', version: '1.0' });
    expect(prisma.policyVersion.create).not.toHaveBeenCalled();
  });

  it('treats a new title as a new version that needs approval again, keeping the text', async () => {
    const { service, prisma } = make({ title: 'Política de acessos', content: 'texto atual', approverId: 'boss', approvedAt: new Date() });
    await service.update('p1', ORG, { title: 'Política de controlo de acessos' }, 'me');
    expect(written(prisma)).toMatchObject({ version: '1.1', status: 'DRAFT', approverId: null, approvedAt: null });
    expect(prisma.policyVersion.create.mock.calls[0][0].data).toMatchObject({
      policyId: 'p1',
      version: '1.1',
      content: 'texto atual',
      changedById: 'me',
      changeNote: 'Título alterado em v1.1 (voltou a rascunho: exige nova aprovação)',
    });
  });

  it('writes in the history that the approval was withdrawn, after the note typed by the author', async () => {
    const { service, prisma } = make();
    await service.update('p1', ORG, { content: 'outro texto', changeNote: 'Prazo de 30 dias' }, 'me');
    expect(prisma.policyVersion.create.mock.calls[0][0].data.changeNote).toBe(
      'Prazo de 30 dias (voltou a rascunho: exige nova aprovação)',
    );
  });

  it('does not add that remark to the history of a draft', async () => {
    const { service, prisma } = make({ status: 'DRAFT' });
    await service.update('p1', ORG, { content: 'outro texto' }, 'me');
    expect(prisma.policyVersion.create.mock.calls[0][0].data.changeNote).toBe('Atualizado para v1.1');
  });
});

describe('listing policies', () => {
  const list = (status?: unknown, category?: unknown) => {
    const prisma: any = { policy: { findMany: jest.fn().mockResolvedValue([]) } };
    const service = new PoliciesService(prisma, {} as any);
    return { promise: service.findAll(ORG, status, category), prisma };
  };

  it('filters by real states and categories, and an empty value means all', async () => {
    const a = list('APPROVED', 'INFORMATION_SECURITY');
    await a.promise;
    expect(a.prisma.policy.findMany.mock.calls[0][0].where).toEqual({
      organizationId: ORG,
      status: 'APPROVED',
      category: 'INFORMATION_SECURITY',
    });
    const b = list('', undefined);
    await b.promise;
    expect(b.prisma.policy.findMany.mock.calls[0][0].where).toEqual({ organizationId: ORG });
  });

  it.each([
    ['PUBLISHED', undefined],
    [undefined, 'MARKETING'],
    [['APPROVED'], undefined],
    [{ not: 'APPROVED' }, undefined],
  ])('answers 400 (not a database error) to the filter %j / %j', async (status, category) => {
    const { promise, prisma } = list(status, category);
    await expect(promise).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.policy.findMany).not.toHaveBeenCalled();
  });
});

describe('moving a policy between states', () => {
  it.each(['APPROVED', 'IN_REVIEW', 'ARCHIVED'])('does not accept a %s policy for review', async (status) => {
    const { service, prisma } = make({ status });
    await expect(service.submitForReview('p1', ORG)).rejects.toThrow('Só um rascunho');
    expect(prisma.policy.update).not.toHaveBeenCalled();
  });

  it('sends a draft for review', async () => {
    const { service, prisma } = make({ status: 'DRAFT' });
    await service.submitForReview('p1', ORG);
    expect(written(prisma)).toEqual({ status: 'IN_REVIEW' });
  });

  it.each(['APPROVED', 'IN_REVIEW', 'ARCHIVED'])('leaves no approver on a %s policy taken back to draft', async (status) => {
    const { service, prisma } = make({ status });
    await service.revertToDraft('p1', ORG);
    expect(written(prisma)).toEqual({ status: 'DRAFT', approverId: null, approvedAt: null });
  });

  it('keeps who approved it when a policy is archived', async () => {
    const { service, prisma } = make();
    await service.archive('p1', ORG);
    expect(written(prisma)).toEqual({ status: 'ARCHIVED' });
  });
});
