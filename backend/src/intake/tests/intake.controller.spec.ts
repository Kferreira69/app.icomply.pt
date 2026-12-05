import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { IntakeController } from '../intake.controller';

/** Who may read the answers to a form: they carry names, emails and free text. */
describe('IntakeController.getSubmissions access', () => {
  const handler = IntakeController.prototype.getSubmissions;
  const guard = new RolesGuard(new Reflector());
  const as = (role: string) => ({
    getHandler: () => handler,
    getClass: () => IntakeController,
    switchToHttp: () => ({ getRequest: () => ({ user: { role }, originalUrl: '/api/v1/intake/f1/submissions' }) }),
  }) as unknown as ExecutionContext;

  it('asks for a session and checks the role', () => {
    expect(Reflect.getMetadata('__guards__', handler)).toEqual([JwtAuthGuard, RolesGuard]);
  });

  it.each(['SUPER_ADMIN', 'ADMIN', 'CISO', 'COMPLIANCE_MANAGER', 'LEGAL'])('lets %s in', (role) => {
    expect(guard.canActivate(as(role))).toBe(true);
  });

  it.each(['CONSULTANT', 'TECNICO_IT', 'HEAD_RH', 'INTERNAL_AUDITOR', 'EXTERNAL_AUDITOR', 'VIEWER', 'SUPPORT'])(
    'refuses %s',
    (role) => {
      expect(() => guard.canActivate(as(role))).toThrow(ForbiddenException);
    },
  );
});
