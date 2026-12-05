import { BadRequestException } from '@nestjs/common';
import { ApprovalsService } from './approvals.service';

const setup = () => {
  const prisma = {
    user: { findMany: jest.fn().mockResolvedValue([{ id: 'u2' }]) },
    approvalRequest: { create: jest.fn().mockResolvedValue({}) },
  };
  return { prisma, service: new ApprovalsService(prisma as any) };
};

describe('ApprovalsService.create', () => {
  it('writes the fields of the form; the rest of the request is set by the service', async () => {
    const { prisma, service } = setup();
    await service.create('org1', 'u1', {
      entityType: 'POLICY',
      entityId: 'p1',
      title: 'Política',
      description: 'Rever',
      approverIds: ['u2'],
      dueDate: '2026-05-01',
      // a whole record sent back
      id: 'another-id',
      organizationId: 'org2',
      requestedById: 'u9',
      status: 'APPROVED',
      resolvedAt: '2026-01-01',
      createdAt: '2020-01-01',
    } as any);

    expect(prisma.approvalRequest.create.mock.calls[0][0].data).toStrictEqual({
      entityType: 'POLICY',
      entityId: 'p1',
      title: 'Política',
      description: 'Rever',
      organizationId: 'org1',
      requestedById: 'u1',
      threshold: 1,
      dueDate: new Date('2026-05-01'),
      votes: { create: [{ approverId: 'u2' }] },
    });
  });

  it('refuses an approver the organisation does not have', async () => {
    const { prisma, service } = setup();
    prisma.user.findMany.mockResolvedValue([]);
    await expect(
      service.create('org1', 'u1', { entityType: 'POLICY', entityId: 'p1', title: 't', approverIds: ['u9'] }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.approvalRequest.create).not.toHaveBeenCalled();
  });
});

describe('ApprovalsService.create values', () => {
  const ok = { entityType: 'POLICY' as const, entityId: 'p1', title: 't', approverIds: ['u2'] };

  it.each([
    ['entityType', 'OTHER'],
    ['entityId', ''],
    ['title', '   '],
    ['threshold', 0],
    ['threshold', 1000],
    ['dueDate', 'amanhã'],
  ])('refuses %s = %p', async (field, value) => {
    const { prisma, service } = setup();
    await expect(service.create('org1', 'u1', { ...ok, [field]: value } as any)).rejects.toThrow(BadRequestException);
    expect(prisma.approvalRequest.create).not.toHaveBeenCalled();
  });
});

describe('ApprovalsService.create minimum', () => {
  const ok = { entityType: 'POLICY' as const, entityId: 'p1', title: 't', approverIds: ['u2'] };

  it('refuses a minimum that the chosen approvers cannot reach', async () => {
    const { prisma, service } = setup();
    await expect(service.create('org1', 'u1', { ...ok, threshold: 2 })).rejects.toThrow(
      'O mínimo de aprovações não pode ser superior ao número de aprovadores',
    );
    expect(prisma.approvalRequest.create).not.toHaveBeenCalled();
  });

  it('accepts as many approvals as approvers', async () => {
    const { prisma, service } = setup();
    prisma.user.findMany.mockResolvedValue([{ id: 'u2' }, { id: 'u3' }]);
    await service.create('org1', 'u1', { ...ok, approverIds: ['u2', 'u3'], threshold: 2 });
    expect(prisma.approvalRequest.create.mock.calls[0][0].data.threshold).toBe(2);
  });
});
