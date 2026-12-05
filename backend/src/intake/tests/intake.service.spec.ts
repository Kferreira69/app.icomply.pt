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
    intakeSubmission: {
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 's1', ...data })),
      findMany: jest.fn().mockResolvedValue([{ id: 's1' }]),
      count: jest.fn().mockResolvedValue(45),
    },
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

  describe('retired file type', () => {
    const upload = field({ id: 'doc', type: 'file', label: 'Certificado' });

    it('cannot be added to a form, new or existing', async () => {
      const { service, prisma } = make({ id: 'f1', organizationId: ORG, fields: [field()] });
      await expect(service.create(ORG, 'u', { title: 'x', fields: [upload] })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.update('f1', ORG, { fields: [field(), upload] })).rejects.toBeInstanceOf(BadRequestException);
      // Nor by turning another question of the form into it.
      await expect(service.update('f1', ORG, { fields: [field({ type: 'file' })] })).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.intakeForm.create).not.toHaveBeenCalled();
      expect(prisma.intakeForm.update).not.toHaveBeenCalled();
    });

    it('does not stop a form that already has it from being saved, and is no longer demanded', async () => {
      const { service, prisma } = make({ id: 'f1', organizationId: ORG, fields: [field(), upload] });
      await service.update('f1', ORG, { fields: [field(), upload] });
      expect(prisma.intakeForm.update.mock.calls[0][0].data.fields[1]).toEqual(
        { id: 'doc', type: 'file', label: 'Certificado', required: false },
      );
    });

    it('is not shown to visitors, nor asked of them, nor recorded', async () => {
      const { service, prisma } = open({ fields: [field(), upload] });
      expect((await service.getPublicForm('tok')).fields).toEqual([field()]);
      await service.submitPublic('tok', { answers: { q1: 'a', doc: 'C:\\fakepath\\x.pdf' } });
      expect(prisma.intakeSubmission.create.mock.calls[0][0].data.answers).toEqual({ q1: 'a' });
    });
  });

  describe('getSubmissions', () => {
    it('is scoped to the organisation: another one learns nothing', async () => {
      const { service, prisma } = make(null);
      await expect(service.getSubmissions('f1', ORG)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.intakeForm.findFirst.mock.calls[0][0].where).toEqual({ id: 'f1', organizationId: ORG });
      expect(prisma.intakeSubmission.findMany).not.toHaveBeenCalled();
      expect(prisma.intakeSubmission.count).not.toHaveBeenCalled();
    });

    it('pages the answers of that form, newest first, without the submitter address', async () => {
      const { service, prisma } = make();
      const res = await service.getSubmissions('f1', ORG, 3, 20);
      expect(res).toEqual({ data: [{ id: 's1' }], total: 45, page: 3, limit: 20, totalPages: 3 });
      const query = prisma.intakeSubmission.findMany.mock.calls[0][0];
      expect(query).toMatchObject({ where: { intakeFormId: 'f1' }, skip: 40, take: 20 });
      expect(query.orderBy[0]).toEqual({ createdAt: 'desc' });
      expect(query.select).toEqual({ id: true, answers: true, submitterName: true, submitterEmail: true, createdAt: true });
    });

    it('keeps page and limit within bounds, whatever the query string says', async () => {
      const { service, prisma } = make();
      for (const [page, limit, skip, take] of [
        [-3, 1000, 0, 100], [0, -5, 0, 1], [2.7, 10.9, 10, 10], [Infinity, 20, 1_999_980, 20],
      ]) {
        prisma.intakeSubmission.findMany.mockClear();
        await service.getSubmissions('f1', ORG, page, limit);
        expect(prisma.intakeSubmission.findMany.mock.calls[0][0]).toMatchObject({ skip, take });
      }
    });
  });
});
