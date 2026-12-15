import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from '../../common/guards/roles.guard';
import { UserRole } from '../../generated/prisma/client';
import { AuditLogsController } from '../audit-logs.controller';

// The main dashboard only asks for the audit trail for these roles
// (AUDIT_TRAIL_ROLES in frontend/src/app/(dashboard)/dashboard/page.tsx): change both together.
const DASHBOARD_ROLES = ['SUPER_ADMIN', 'ADMIN', 'CISO', 'COMPLIANCE_MANAGER', 'LEGAL'];

describe('GET /audit-logs — roles', () => {
  const guard = new RolesGuard(new Reflector());
  const allowed = (role: string) => {
    const context: any = {
      getHandler: () => AuditLogsController.prototype.findAll,
      getClass: () => AuditLogsController,
      switchToHttp: () => ({ getRequest: () => ({ user: { role }, originalUrl: '/api/v1/audit-logs' }) }),
    };
    try {
      return guard.canActivate(context);
    } catch (e) {
      if (e instanceof ForbiddenException) return false;
      throw e;
    }
  };

  it('is open to exactly the roles the dashboard asks it for', () => {
    expect(Object.values(UserRole).filter(allowed).sort()).toEqual([...DASHBOARD_ROLES].sort());
  });
});
