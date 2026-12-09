import { BadRequestException } from '@nestjs/common';
import { ApprovalsService } from './approvals.service';

/** One request with these votes, [approver, decision]. The vote of `u1` is the one being cast. */
function setup(votes: Array<[string, string | null]>, threshold: number, written = 1) {
  const rows = votes.map(([approverId, decision], i) => ({ id: `v${i}`, approverId, decision }));
  const prisma = {
    approvalRequest: {
      findFirst: jest.fn(async () => ({ id: 'r1', status: 'PENDING', threshold, votes: rows })),
      findUnique: jest.fn(async () => ({ id: 'r1' })),
      update: jest.fn(async () => ({})),
      findMany: jest.fn(),
      create: jest.fn(),
    },
    approvalVote: {
      updateMany: jest.fn(async ({ where, data }: any) => {
        if (written) rows.find((r) => r.id === where.id)!.decision = data.decision;
        return { count: written };
      }),
      findMany: jest.fn(async () => rows),
    },
    user: { findMany: jest.fn() },
  };
  return { prisma, service: new ApprovalsService(prisma as any) };
}
const resolved = (prisma: any) => prisma.approvalRequest.update.mock.calls[0]?.[0]?.data?.status;

describe('ApprovalsService.vote: the decision', () => {
  it.each([['PENDING'], ['SIM'], [undefined], [{ a: 1 }]])('refuses %j before writing anything', async (decision) => {
    const { prisma, service } = setup([['u1', null], ['u2', null]], 1);
    await expect(service.vote('r1', 'u1', 'org1', decision as any)).rejects.toThrow(BadRequestException);
    expect(prisma.approvalVote.updateMany).not.toHaveBeenCalled();
  });

  it('does not count a second vote of the same approver sent at the same time', async () => {
    const { prisma, service } = setup([['u1', null], ['u2', null]], 1, 0);
    await expect(service.vote('r1', 'u1', 'org1', 'APPROVED' as any)).rejects.toThrow('Já votaste');
    expect(prisma.approvalRequest.update).not.toHaveBeenCalled();
  });
});

describe('ApprovalsService.vote: when the request is resolved', () => {
  it('approves when the minimum is reached', async () => {
    const { prisma, service } = setup([['u1', null], ['u2', 'APPROVED'], ['u3', null]], 2);
    await service.vote('r1', 'u1', 'org1', 'APPROVED' as any);
    expect(resolved(prisma)).toBe('APPROVED');
  });

  it('stays open while the minimum can still be reached', async () => {
    const { prisma, service } = setup([['u1', null], ['u2', null], ['u3', null]], 2);
    await service.vote('r1', 'u1', 'org1', 'REJECTED' as any);
    expect(prisma.approvalRequest.update).not.toHaveBeenCalled();
  });

  it('rejects when too few are left to reach the minimum', async () => {
    const { prisma, service } = setup([['u1', null], ['u2', 'REJECTED'], ['u3', null]], 2);
    await service.vote('r1', 'u1', 'org1', 'REJECTED' as any);
    expect(resolved(prisma)).toBe('REJECTED');
  });

  it('does not stay open forever after an abstention that makes the minimum unreachable', async () => {
    // two approvers, both must approve: one abstains, the other approves, and nobody is left to vote
    const { prisma, service } = setup([['u1', null], ['u2', 'ABSTAIN']], 2);
    await service.vote('r1', 'u1', 'org1', 'APPROVED' as any);
    expect(resolved(prisma)).toBe('REJECTED');
  });
});

describe('ApprovalsService.create: the approvers and the filters', () => {
  it('refuses approvers that are not a list, instead of reading the length of a text', async () => {
    const { prisma, service } = setup([], 1);
    await expect(service.create('org1', 'u1', { entityType: 'POLICY', entityId: 'p1', title: 't', approverIds: 'abc' } as any))
      .rejects.toThrow(BadRequestException);
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });

  it('takes an approver chosen twice once', async () => {
    const { prisma, service } = setup([], 1);
    prisma.user.findMany.mockResolvedValue([{ id: 'u2' }]);
    await service.create('org1', 'u1', { entityType: 'POLICY', entityId: 'p1', title: 't', approverIds: ['u2', 'u2'] });
    expect(prisma.approvalRequest.create.mock.calls[0][0].data.votes).toEqual({ create: [{ approverId: 'u2' }] });
  });

  it('refuses a type or a status that does not exist in the filters', async () => {
    const { prisma, service } = setup([], 1);
    await expect(service.getForEntity('OUTRO' as any, 'x', 'org1')).rejects.toThrow(BadRequestException);
    await expect(service.getAll('org1', 'OUTRO' as any)).rejects.toThrow(BadRequestException);
    expect(prisma.approvalRequest.findMany).not.toHaveBeenCalled();
  });
});
