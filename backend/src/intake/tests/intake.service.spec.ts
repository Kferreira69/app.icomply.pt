import { BadRequestException, NotFoundException } from '@nestjs/common';
import { IntakeService } from '../intake.service';

const ORG = 'org-1';

function make(existing: any = { id: 'f1', organizationId: ORG }) {
  const prisma: any = {
    intakeForm: {
      findFirst: jest.fn().mockResolvedValue(existing),
      findUnique: jest.fn().mockResolvedValue({ id: 'f1', isActive: true }),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'f1', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'f1', ...data })),
    },
    intakeSubmission: { create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 's1', ...data })) },
  };
  return { service: new IntakeService(prisma), prisma };
}

const field = (over: any = {}) => ({ id: 'q1', type: 'text', label: 'Nome', required: true, ...over });

describe('IntakeService', () => {
  describe('create', () => {
    it('forces organisation/creator, generates the public token, rebuilds fields from known keys', async () => {
      const { service, prisma } = make();
      await service.create(ORG, 'user-1', {
        title: ' Formulário ', fields: [field({ extra: '<script>', options: [' a ', ''] })],
        organizationId: 'org-2', createdById: 'x', publicToken: 'chosen', isActive: false,
      });
      const data = prisma.intakeForm.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ organizationId: ORG, createdById: 'user-1', title: 'Formulário', isActive: false });
      expect(data.publicToken).not.toBe('chosen');
      expect(data.fields).toEqual([{ id: 'q1', type: 'text', label: 'Nome', required: true, options: ['a'] }]);
    });

    it('rejects bad field types, oversize forms and missing title', async () => {
      const { service } = make();
      await expect(service.create(ORG, 'u', { title: 'x', fields: [field({ type: 'script' })] })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'u', { title: 'x', fields: Array(101).fill(field()) })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'u', { title: 'x', fields: 'nope' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(ORG, 'u', { title: '', fields: [] })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('update', () => {
    it('is scoped to the organisation', async () => {
      const { service, prisma } = make(null);
      await expect(service.update('f1', ORG, { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.intakeForm.findFirst.mock.calls[0][0].where).toEqual({ id: 'f1', organizationId: ORG });
      expect(prisma.intakeForm.update).not.toHaveBeenCalled();
    });

    it('cannot move the form, change its token or creator', async () => {
      const { service, prisma } = make();
      await service.update('f1', ORG, { title: 'Novo', isActive: false, organizationId: 'org-2', publicToken: 'x', createdById: 'y', id: 'z' });
      expect(prisma.intakeForm.update.mock.calls[0][0].data).toEqual({ title: 'Novo', isActive: false });
    });
  });

  describe('submitPublic', () => {
    it('stores only the known submission fields, size-capped', async () => {
      const { service, prisma } = make();
      await service.submitPublic('tok', { answers: { q1: 'a' }, submitterName: 'Ana', intakeFormId: 'other', id: 'z' } as any);
      const data = prisma.intakeSubmission.create.mock.calls[0][0].data;
      expect(data.intakeFormId).toBe('f1');
      expect(data).not.toHaveProperty('id');
      await expect(service.submitPublic('tok', { answers: 'x' as any })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.submitPublic('tok', { answers: { a: 'x'.repeat(200_000) } })).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
