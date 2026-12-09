import { BadRequestException } from '@nestjs/common';
import { CapaService } from '../capa.service';

const ORG = 'org-1';

function make() {
  const prisma: any = { capa: { findMany: jest.fn().mockResolvedValue([]) } };
  return { service: new CapaService(prisma, {} as any), where: () => prisma.capa.findMany.mock.calls[0][0].where, prisma };
}

describe('CAPA list filter', () => {
  it('an unknown status, an object or an array is a 400 before the database', async () => {
    const { service, prisma } = make();
    await expect(service.findAll(ORG, 'DONE' as any)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.findAll(ORG, { not: 'CLOSED' } as any)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.findAll(ORG, ['OPEN', 'CLOSED'] as any)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.capa.findMany).not.toHaveBeenCalled();
  });

  it('"overdue" alone leaves out what is already closed or cancelled', async () => {
    const { service, where } = make();
    await service.findAll(ORG, undefined, true);
    expect(where().status).toEqual({ notIn: ['CLOSED', 'CANCELLED'] });
    expect(where().dueDate.lt).toBeInstanceOf(Date);
  });

  it('"overdue" together with a status applies both instead of one replacing the other', async () => {
    const { service, where } = make();
    await service.findAll(ORG, 'IN_PROGRESS', true);
    expect(where().status).toBe('IN_PROGRESS');
    expect(where().dueDate.lt).toBeInstanceOf(Date);
  });

  it('is always scoped to the organisation', async () => {
    const { service, where } = make();
    await service.findAll(ORG, 'OPEN');
    expect(where().createdBy).toEqual({ organizationId: ORG });
  });
});
