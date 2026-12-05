import 'reflect-metadata';
import { organizationPeople } from './people';
import { ApprovalsController } from '../../approvals/approvals.controller';
import { RaciController } from '../../raci/raci.controller';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { REQUIRE_MODULE_KEY } from '../../permissions/require-module.decorator';

describe('organizationPeople', () => {
  it('lists the members of the organisation by name, without contact details or support agents', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    await organizationPeople({ user: { findMany } } as any, 'org1');

    expect(findMany.mock.calls[0][0]).toStrictEqual({
      where: { organizationId: 'org1', status: { in: ['ACTIVE', 'INVITED'] }, role: { not: 'SUPPORT' } },
      select: { id: true, firstName: true, lastName: true, avatarUrl: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
  });

  it('is offered to those who can request an approval or give a RACI role', () => {
    expect(Reflect.getMetadata(REQUIRE_MODULE_KEY, ApprovalsController.prototype.listPeople)).toEqual({ module: 'approvals', minLevel: 2 });
    expect(Reflect.getMetadata(ROLES_KEY, RaciController.prototype.listPeople)).toEqual(['COMPLIANCE_MANAGER']);
  });
});
