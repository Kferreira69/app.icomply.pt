import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ClientHubService } from './client-hub.service';

function make(user: { role: string; org: string }) {
  const prisma: any = {
    user: { findUnique: jest.fn().mockResolvedValue({ role: user.role, organization: { name: user.org } }) },
    organization: { findFirst: jest.fn().mockResolvedValue({ id: 'other' }) },
    clientHubMembership: { upsert: jest.fn().mockResolvedValue({}) },
  };
  return { prisma, service: new ClientHubService(prisma) };
}

describe('linking organisations', () => {
  it('is refused to a customer, whatever its role', async () => {
    const { service, prisma } = make({ role: 'ADMIN', org: 'Consultora X' });
    await expect(service.addClient('hub', 'u', { clientName: 'Acme' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.organization.findFirst).not.toHaveBeenCalled();
  });

  it('never matches part of a name or an empty value', async () => {
    const { service, prisma } = make({ role: 'SUPER_ADMIN', org: 'Contemporary Constellation' });
    await expect(service.addClient('hub', 'u', { clientSlug: '', clientName: '' })).rejects.toBeInstanceOf(BadRequestException);
    await service.addClient('hub', 'u', { clientSlug: '', clientName: 'Acme' });
    expect(prisma.organization.findFirst).toHaveBeenCalledWith({ where: { name: { equals: 'Acme', mode: 'insensitive' } } });
  });
});

describe('the role given to a linked organisation', () => {
  it('is one of the known roles, and MANAGER when it is not sent', async () => {
    const { service, prisma } = make({ role: 'SUPER_ADMIN', org: 'Contemporary Constellation' });
    await service.addClient('hub', 'u', { clientName: 'Acme' });
    expect(prisma.clientHubMembership.upsert.mock.calls[0][0].create.role).toBe('MANAGER');
    await service.addClient('hub', 'u', { clientName: 'Acme', role: 'VIEWER' });
    expect(prisma.clientHubMembership.upsert.mock.calls[1][0].update.role).toBe('VIEWER');
    await expect(service.addClient('hub', 'u', { clientName: 'Acme', role: 'ROOT' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.addClient('hub', 'u', { clientName: 'Acme', role: { a: 1 } })).rejects.toBeInstanceOf(BadRequestException);
  });
});
