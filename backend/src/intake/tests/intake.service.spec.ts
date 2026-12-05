import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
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

  const publicForm = (over: any = {}) => ({
    id: 'f1', title: 'Pedido', description: null, isActive: true, organization: { name: 'Acme', isActive: true },
    fields: [
      field(),
      field({ id: 'q2', type: 'checkbox', required: false, options: ['a', 'b'] }),
      field({ id: 'q3', type: 'select', required: false, options: ['x'] }),
      field({ id: 'q4', type: 'radio', required: true, options: [] }), // cannot be answered on the page
    ],
    ...over,
  });
  const open = (over: any = {}) => {
    const t = make();
    t.prisma.intakeForm.findUnique.mockResolvedValue(publicForm(over));
    return t;
  };

  describe('getPublicForm', () => {
    it('returns only what the page draws', async () => {
      const { service } = open();
      const res = await service.getPublicForm('tok');
      expect(Object.keys(res).sort()).toEqual(['description', 'fields', 'organization', 'title']);
      expect(res.organization).toEqual({ name: 'Acme' });
    });

    it('is closed when the form or the organisation is inactive', async () => {
      await expect(open({ isActive: false }).service.getPublicForm('tok')).rejects.toBeInstanceOf(ForbiddenException);
      await expect(open({ organization: { name: 'Acme', isActive: false } }).service.getPublicForm('tok')).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('submitPublic', () => {
    it('stores only the known submission fields and answers, and returns only the id', async () => {
      const { service, prisma } = open();
      const res = await service.submitPublic('tok', {
        answers: { q1: 'a', q2: ['b'], q3: 'x', other: 'dropped' }, submitterName: 'Ana', ipAddress: '1.2.3.4', intakeFormId: 'other', id: 'z',
      } as any);
      const data = prisma.intakeSubmission.create.mock.calls[0][0].data;
      expect(data.intakeFormId).toBe('f1');
      expect(data).not.toHaveProperty('id');
      expect(data.answers).toEqual({ q1: 'a', q2: ['b'], q3: 'x' });
      expect(res).toEqual({ id: 's1' });
    });

    it('refuses missing required answers and values the form does not offer', async () => {
      const { service, prisma } = open();
      for (const answers of [
        {}, { q1: '   ' }, { q1: ['a'] }, { q1: { nested: true } }, { q1: 'a', q2: 'b' }, { q1: 'a', q2: ['c'] },
        { q1: 'a', q3: 'y' }, { q1: 'x'.repeat(10_001) }, 'x', ['a'],
      ]) {
        await expect(service.submitPublic('tok', { answers: answers as any })).rejects.toBeInstanceOf(BadRequestException);
      }
      await expect(service.submitPublic('tok', { answers: { q1: 'x'.repeat(200_000) } })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.intakeSubmission.create).not.toHaveBeenCalled();
    });
  });
});
