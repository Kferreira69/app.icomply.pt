import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ControlsService } from '../controls.service';

const setup = (user: any = null) => {
  const prisma = {
    control: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue({ id: 'c1' }),
      update: jest.fn().mockResolvedValue({}),
    },
    user: { findUnique: jest.fn().mockResolvedValue(user) },
  };
  return { prisma, service: new ControlsService(prisma as any) };
};

const OWN_TASKS = { project: { organizationId: 'org-1' } };
const OWN_EVIDENCES = { uploadedBy: { organizationId: 'org-1' } };

describe('The control catalogue is shared, what hangs from it is not', () => {
  it('counts only the records of the organisation that asks', async () => {
    const { prisma, service } = setup();
    await service.findAll('org-1');
    expect(prisma.control.findMany.mock.calls[0][0].include._count.select).toEqual({
      tasks: { where: OWN_TASKS },
      evidences: { where: OWN_EVIDENCES },
    });
  });

  it('lists only the tasks and evidences of the organisation that asks', async () => {
    const { prisma, service } = setup();
    await service.findOne('org-1', 'c1');
    const { include } = prisma.control.findUnique.mock.calls[0][0];
    expect(include.tasks.where).toEqual(OWN_TASKS);
    expect(include.evidences.where).toEqual(OWN_EVIDENCES);
  });

  it('keeps the shared status for the platform backoffice', async () => {
    for (const user of [
      { id: 'u1', role: 'COMPLIANCE_MANAGER', organizationId: 'org-1', organization: { name: 'Cliente' } },
      { id: 'u1', role: 'SUPER_ADMIN', organizationId: 'org-1', organization: { name: 'Cliente' } },
    ]) {
      const { prisma, service } = setup(user);
      await expect(service.updateStatus('u1', 'c1', 'IMPLEMENTED' as any)).rejects.toThrow(ForbiddenException);
      expect(prisma.control.update).not.toHaveBeenCalled();
    }
  });

  it('lets the platform backoffice change it', async () => {
    const { prisma, service } = setup({
      id: 'u1', role: 'SUPER_ADMIN', organizationId: 'org-0', organization: { name: 'Contemporary Constellation' },
    });
    await service.updateStatus('u1', 'c1', 'IMPLEMENTED' as any);
    expect(prisma.control.update).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { status: 'IMPLEMENTED' } });
    prisma.control.findUnique.mockResolvedValue(null);
    await expect(service.updateStatus('u1', 'c9', 'IMPLEMENTED' as any)).rejects.toThrow(NotFoundException);
  });
});

describe('The query string of the list of controls', () => {
  it('is read as a framework and a status, never as a filter', async () => {
    const { prisma, service } = setup();
    await service.findAll('org-1', { not: 'x' }, '');
    expect(prisma.control.findMany.mock.calls[0][0].where).toEqual({});
    await service.findAll('org-1', 'fw1', 'IMPLEMENTED');
    expect(prisma.control.findMany.mock.calls[1][0].where).toEqual({ frameworkId: 'fw1', status: 'IMPLEMENTED' });
  });

  it('refuses a status that does not exist', async () => {
    const { prisma, service } = setup();
    await expect(service.findAll('org-1', undefined, 'TALVEZ')).rejects.toThrow('Estado inválido');
    expect(prisma.control.findMany).not.toHaveBeenCalled();
  });
});
