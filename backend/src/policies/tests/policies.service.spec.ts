import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PoliciesService } from '../policies.service';

const ORG = 'org-1';

const policy = (over: any = {}) => ({
  id: 'p1', organizationId: ORG, version: '1.0', status: 'APPROVED', content: 'old', ownerId: 'owner', ...over,
});

function make() {
  const prisma: any = {
    policy: {
      findFirst: jest.fn().mockResolvedValue(policy()),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'p-new', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'p1', ...data })),
    },
    policyVersion: { create: jest.fn().mockResolvedValue({}) },
    framework: { findUnique: jest.fn().mockResolvedValue({ id: 'f1' }) },
  };
  const attachments: any = { lastUploaderId: jest.fn(), deleteAllFilesOfPolicy: jest.fn() };
  return { service: new PoliciesService(prisma, attachments), prisma };
}

describe('PoliciesService input handling', () => {
  describe('create', () => {
    it('forces owner / organisation / version / DRAFT status and ignores approval columns', async () => {
      const { service, prisma } = make();
      await service.create({
        title: ' Política ', content: 'texto', category: 'COMPLIANCE', tags: ['a'], reviewDate: '2027-01-01',
        status: 'APPROVED', approverId: 'x', approvedAt: '2020-01-01', ownerId: 'extra', organizationId: 'extra', version: '9.9',
      } as any, 'me', ORG);
      const data = prisma.policy.create.mock.calls[0][0].data;
      expect(data).toMatchObject({
        title: 'Política', content: 'texto', category: 'COMPLIANCE', tags: ['a'], ownerId: 'me', organizationId: ORG, version: '1.0', status: 'DRAFT',
      });
      expect(data.reviewDate).toBeInstanceOf(Date);
      for (const k of ['approverId', 'approvedAt']) expect(data).not.toHaveProperty(k);
      expect(prisma.policyVersion.create.mock.calls[0][0].data).toMatchObject({ policyId: 'p-new', version: '1.0', content: 'texto', changedById: 'me' });
    });

    it('requires title and content and validates the category / dates', async () => {
      const { service, prisma } = make();
      await expect(service.create({ content: 'x' } as any, 'me', ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create({ title: 'x' } as any, 'me', ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create({ title: 'x', content: 'y', category: 'WHATEVER' } as any, 'me', ORG)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create({ title: 'x', content: 'y', expiresAt: 'nope' } as any, 'me', ORG)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.policy.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('is scoped to the organisation', async () => {
      const { service, prisma } = make();
      prisma.policy.findFirst.mockResolvedValue(null);
      await expect(service.update('p1', ORG, { title: 'x' }, 'me')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.policy.findFirst.mock.calls[0][0].where).toEqual({ id: 'p1', organizationId: ORG });
      expect(prisma.policy.update).not.toHaveBeenCalled();
    });

    it('cannot bypass the approval workflow: status / approver / approvedAt / owner / version / org are ignored', async () => {
      const { service, prisma } = make();
      prisma.policy.findFirst.mockResolvedValue(policy({ status: 'DRAFT' }));
      await service.update('p1', ORG, {
        title: 'Novo', status: 'APPROVED', approverId: 'me', approvedAt: '2020-01-01', ownerId: 'me',
        organizationId: 'extra', version: '9.9', id: 'z',
      } as any, 'me');
      expect(prisma.policy.update.mock.calls[0][0].data).toEqual({ title: 'Novo', version: '1.0' });
    });

    it('clears the review and effective dates when they are sent empty', async () => {
      const { service, prisma } = make();
      await service.update('p1', ORG, { reviewDate: '', effectiveDate: '' }, 'me');
      expect(prisma.policy.update.mock.calls[0][0].data).toEqual({ reviewDate: null, effectiveDate: null, version: '1.0' });
    });

    it('bumps the version and snapshots the content when the content changes', async () => {
      const { service, prisma } = make();
      await service.update('p1', ORG, { content: 'new text', changeNote: ' revisão ', status: 'ARCHIVED' } as any, 'me');
      expect(prisma.policyVersion.create.mock.calls[0][0].data).toMatchObject({
        policyId: 'p1', version: '1.1', content: 'new text', changedById: 'me', changeNote: 'revisão (voltou a rascunho: exige nova aprovação)',
      });
      const data = prisma.policy.update.mock.calls[0][0].data;
      // the approval did not cover the new text, so the policy is a draft again
      expect(data).toEqual({ content: 'new text', version: '1.1', status: 'DRAFT', approverId: null, approvedAt: null });
    });

    it('rejects invalid category / date / unknown framework / empty content', async () => {
      const { service, prisma } = make();
      await expect(service.update('p1', ORG, { category: 'NOPE' } as any, 'me')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('p1', ORG, { reviewDate: 'zzz' } as any, 'me')).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('p1', ORG, { content: '  ' } as any, 'me')).rejects.toBeInstanceOf(BadRequestException);
      prisma.framework.findUnique.mockResolvedValue(null);
      await expect(service.update('p1', ORG, { frameworkId: 'ghost' } as any, 'me')).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.policy.update).not.toHaveBeenCalled();
      expect(prisma.policyVersion.create).not.toHaveBeenCalled();
    });
  });
});
