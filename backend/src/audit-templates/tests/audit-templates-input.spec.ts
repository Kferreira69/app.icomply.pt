import { BadRequestException } from '@nestjs/common';
import { AuditTemplatesService } from '../audit-templates.service';

function setup() {
  const prisma = {
    auditTemplate: {
      create: jest.fn(async ({ data }: any) => ({ id: 't1', ...data })),
      update: jest.fn(async ({ data }: any) => ({ id: 't1', ...data })),
      findFirst: jest.fn().mockResolvedValue({ id: 't1', organizationId: 'o1' }),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
  return { prisma, service: new AuditTemplatesService(prisma as any) };
}

describe('AuditTemplatesService.create', () => {
  it('stores only the fields it knows, with the checklist cleaned', async () => {
    const { prisma, service } = setup();
    await service.create('o1', 'u1', {
      name: '  Auditoria  ', type: 'INTERNAL', framework: 'ISO 27001', organizationId: 'outra', isGlobal: true,
      checklistItems: [{ section: 'A', question: 'Q?', required: false, extra: 'x' }, { question: 'B' }],
    });
    const data = prisma.auditTemplate.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ organizationId: 'o1', name: 'Auditoria', type: 'INTERNAL' });
    expect(data).not.toHaveProperty('isGlobal');
    expect(data.checklistItems).toEqual([
      { section: 'A', question: 'Q?', required: false },
      { section: '', question: 'B', required: true },
    ]);
  });

  it.each([
    ['no name', { type: 'INTERNAL' }],
    ['a type that does not exist', { name: 'N', type: 'OUTRO' }],
    ['a checklist that is not a list', { name: 'N', type: 'INTERNAL', checklistItems: 'x' }],
    ['an item that is not an object', { name: 'N', type: 'INTERNAL', checklistItems: ['x'] }],
    ['an item without a question', { name: 'N', type: 'INTERNAL', checklistItems: [{ section: 'A' }] }],
    ['too many items', { name: 'N', type: 'INTERNAL', checklistItems: Array.from({ length: 301 }, () => ({ question: 'q' })) }],
  ])('refuses %s', async (_name, body) => {
    const { prisma, service } = setup();
    await expect(service.create('o1', 'u1', body)).rejects.toThrow(BadRequestException);
    expect(prisma.auditTemplate.create).not.toHaveBeenCalled();
  });
});

describe('AuditTemplatesService.update and findAll', () => {
  it('changes only what was sent, and checks it', async () => {
    const { prisma, service } = setup();
    await service.update('t1', 'o1', { description: 'Nova' });
    expect(prisma.auditTemplate.update.mock.calls[0][0].data).toEqual({ description: 'Nova' });
    await expect(service.update('t1', 'o1', { type: 'OUTRO' })).rejects.toThrow(BadRequestException);
  });

  it('does not take the framework filter from an object in the query string', async () => {
    const { prisma, service } = setup();
    await service.findAll('o1', { not: 'x' });
    expect(prisma.auditTemplate.findMany.mock.calls[0][0].where).toEqual({ OR: [{ organizationId: null }, { organizationId: 'o1' }] });
  });
});
