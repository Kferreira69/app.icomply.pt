import { BadRequestException, Injectable, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { oneOf } from '../common/utils/input';

// ── Module list ───────────────────────────────────────────────
export const ALL_MODULES = [
  'dashboard',
  'diagnostic',
  'projects',
  'tasks',
  'risks',
  'evidence',
  'audits',
  'capa',
  'reports',
  'policies',
  'gdpr',
  'nis2',
  'dora',
  'denuncias',
  'vendors',
  'soa',
  'excelImport',
  'aiAssistant',
  'trustCenter',
  'users',
  'settings',
  'translations',
  // Wave 2+3 governance domains
  'hrCompliance',
  'aiGovernance',
  'esg',
  'bcp',
  'itsm',
  'aml',
  'iso27701',
  'soc2',
  'cis',
  'tisax',
  'antiBribery',
  'workforce',
  'quality',
  'environment',
  'regulatoryChange',
  'iguard',
  'governance',
  'automation',
  'approvals',
] as const;

export type AppModule = (typeof ALL_MODULES)[number];

// 0 = No access | 1 = Read only | 2 = Full access
// Rows = modules, Cols = roles (in order: ADMIN, CM, CONSULTANT, INT_AUD, EXT_AUD, VIEWER)
type RoleKey = 'SUPER_ADMIN' | 'SUPPORT' | 'ADMIN' | 'CISO' | 'COMPLIANCE_MANAGER' | 'CONSULTANT' | 'INTERNAL_AUDITOR' | 'EXTERNAL_AUDITOR' | 'LEGAL' | 'HEAD_RH' | 'TECNICO_IT' | 'VIEWER';
// SUPPORT is deliberately absent from every row: it is handled before the matrix is consulted (no module access).
type ModuleMatrix = Record<string, Partial<Record<RoleKey, number>>>;

const MODULE_MATRIX: ModuleMatrix = {
  //                              SA   ADM  CISO  CM   CON  IAUD EAUD LEGAL HRH  TIT  VIEW
  dashboard:         { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:2, EXTERNAL_AUDITOR:1, LEGAL:1, HEAD_RH:1, TECNICO_IT:1, VIEWER:1 },
  diagnostic:        { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:0, EXTERNAL_AUDITOR:0, LEGAL:0, HEAD_RH:0, TECNICO_IT:1, VIEWER:0 },
  projects:          { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:1, LEGAL:1, HEAD_RH:1, TECNICO_IT:1, VIEWER:1 },
  tasks:             { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:0, LEGAL:1, HEAD_RH:1, TECNICO_IT:2, VIEWER:1 },
  risks:             { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:1, LEGAL:1, HEAD_RH:1, TECNICO_IT:1, VIEWER:0 },
  evidence:          { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:2, EXTERNAL_AUDITOR:1, LEGAL:1, HEAD_RH:1, TECNICO_IT:2, VIEWER:0 },
  audits:            { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:1, INTERNAL_AUDITOR:2, EXTERNAL_AUDITOR:1, LEGAL:1, HEAD_RH:0, TECNICO_IT:0, VIEWER:0 },
  capa:              { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:2, EXTERNAL_AUDITOR:1, LEGAL:1, HEAD_RH:1, TECNICO_IT:1, VIEWER:1 },
  policies:          { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:1, LEGAL:2, HEAD_RH:1, TECNICO_IT:1, VIEWER:1 },
  reports:           { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:2, EXTERNAL_AUDITOR:1, LEGAL:1, HEAD_RH:1, TECNICO_IT:1, VIEWER:1 },
  soa:               { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:2, EXTERNAL_AUDITOR:1, LEGAL:1, HEAD_RH:0, TECNICO_IT:1, VIEWER:0 },
  nis2:              { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:1, LEGAL:1, HEAD_RH:0, TECNICO_IT:1, VIEWER:0 },
  dora:              { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:1, LEGAL:1, HEAD_RH:0, TECNICO_IT:1, VIEWER:0 },
  gdpr:              { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:1, LEGAL:2, HEAD_RH:1, TECNICO_IT:0, VIEWER:0 },
  vendors:           { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:0, LEGAL:1, HEAD_RH:0, TECNICO_IT:1, VIEWER:0 },
  iguard:            { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:1, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:0, LEGAL:0, HEAD_RH:0, TECNICO_IT:2, VIEWER:0 },
  aiAssistant:       { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:0, LEGAL:1, HEAD_RH:1, TECNICO_IT:1, VIEWER:1 },
  trustCenter:       { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:1, LEGAL:1, HEAD_RH:1, TECNICO_IT:1, VIEWER:1 },
  excelImport:       { SUPER_ADMIN:2, ADMIN:2, CISO:1, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:0, EXTERNAL_AUDITOR:0, LEGAL:0, HEAD_RH:0, TECNICO_IT:1, VIEWER:0 },
  translations:      { SUPER_ADMIN:2, ADMIN:2, CISO:0, COMPLIANCE_MANAGER:1, CONSULTANT:0, INTERNAL_AUDITOR:0, EXTERNAL_AUDITOR:0, LEGAL:0, HEAD_RH:0, TECNICO_IT:0, VIEWER:0 },
  users:             { SUPER_ADMIN:2, ADMIN:2, CISO:0, COMPLIANCE_MANAGER:1, CONSULTANT:0, INTERNAL_AUDITOR:0, EXTERNAL_AUDITOR:0, LEGAL:0, HEAD_RH:0, TECNICO_IT:0, VIEWER:0 },
  settings:          { SUPER_ADMIN:2, ADMIN:2, CISO:0, COMPLIANCE_MANAGER:1, CONSULTANT:0, INTERNAL_AUDITOR:0, EXTERNAL_AUDITOR:0, LEGAL:0, HEAD_RH:0, TECNICO_IT:0, VIEWER:0 },
  denuncias:         { SUPER_ADMIN:2, ADMIN:2, CISO:1, COMPLIANCE_MANAGER:2, CONSULTANT:1, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:0, LEGAL:2, HEAD_RH:1, TECNICO_IT:0, VIEWER:0 },
  hrCompliance:      { SUPER_ADMIN:2, ADMIN:2, CISO:1, COMPLIANCE_MANAGER:2, CONSULTANT:1, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:0, LEGAL:1, HEAD_RH:2, TECNICO_IT:0, VIEWER:0 },
  aiGovernance:      { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:0, LEGAL:1, HEAD_RH:0, TECNICO_IT:1, VIEWER:0 },
  esg:               { SUPER_ADMIN:2, ADMIN:2, CISO:1, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:1, LEGAL:1, HEAD_RH:1, TECNICO_IT:0, VIEWER:0 },
  bcp:               { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:1, LEGAL:1, HEAD_RH:0, TECNICO_IT:1, VIEWER:0 },
  itsm:              { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:0, LEGAL:0, HEAD_RH:0, TECNICO_IT:2, VIEWER:0 },
  aml:               { SUPER_ADMIN:2, ADMIN:2, CISO:1, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:1, LEGAL:2, HEAD_RH:0, TECNICO_IT:0, VIEWER:0 },
  iso27701:          { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:1, LEGAL:1, HEAD_RH:0, TECNICO_IT:1, VIEWER:0 },
  soc2:              { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:1, LEGAL:0, HEAD_RH:0, TECNICO_IT:1, VIEWER:0 },
  cis:               { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:0, LEGAL:0, HEAD_RH:0, TECNICO_IT:2, VIEWER:0 },
  tisax:             { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:1, LEGAL:0, HEAD_RH:0, TECNICO_IT:1, VIEWER:0 },
  antiBribery:       { SUPER_ADMIN:2, ADMIN:2, CISO:1, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:1, LEGAL:2, HEAD_RH:0, TECNICO_IT:0, VIEWER:0 },
  workforce:         { SUPER_ADMIN:2, ADMIN:2, CISO:0, COMPLIANCE_MANAGER:2, CONSULTANT:1, INTERNAL_AUDITOR:0, EXTERNAL_AUDITOR:0, LEGAL:0, HEAD_RH:2, TECNICO_IT:0, VIEWER:1 },
  quality:           { SUPER_ADMIN:2, ADMIN:2, CISO:1, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:1, LEGAL:0, HEAD_RH:1, TECNICO_IT:1, VIEWER:0 },
  environment:       { SUPER_ADMIN:2, ADMIN:2, CISO:1, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:1, LEGAL:2, HEAD_RH:1, TECNICO_IT:1, VIEWER:0 },
  regulatoryChange:  { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:2, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:1, LEGAL:2, HEAD_RH:0, TECNICO_IT:0, VIEWER:0 },
  governance:        { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:1, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:0, LEGAL:2, HEAD_RH:0, TECNICO_IT:0, VIEWER:0 },
  automation:        { SUPER_ADMIN:2, ADMIN:2, CISO:1, COMPLIANCE_MANAGER:2, CONSULTANT:1, INTERNAL_AUDITOR:0, EXTERNAL_AUDITOR:0, LEGAL:0, HEAD_RH:0, TECNICO_IT:2, VIEWER:0 },
  approvals:         { SUPER_ADMIN:2, ADMIN:2, CISO:2, COMPLIANCE_MANAGER:2, CONSULTANT:1, INTERNAL_AUDITOR:1, EXTERNAL_AUDITOR:1, LEGAL:2, HEAD_RH:1, TECNICO_IT:1, VIEWER:1 },
};

@Injectable()
export class PermissionsService {
  constructor(private prisma: PrismaService) {}

  // ── Get all permissions for a user ───────────────────────────
  async getUserPermissions(userId: string): Promise<Record<string, number>> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, permissions: true, orgRoleId: true, orgRole: { select: { permissions: true, isActive: true } } },
    });
    if (!user) return {};

    const role = user.role as RoleKey;

    // A support agent works only in the support desk: no module access at all, whatever the matrix
    // default or any per-user override / custom role says.
    if (role === 'SUPPORT') {
      return Object.fromEntries(ALL_MODULES.map(m => [m, 0]));
    }

    // If the user has an active custom org role assigned, its permissions
    // JSON ({ module: 'none'|'read'|'write' }) fully replaces the base
    // MODULE_MATRIX lookup for module access checks.
    if (user.orgRoleId && user.orgRole?.isActive && user.orgRole.permissions) {
      const customPerms = user.orgRole.permissions as Record<string, string>;
      const LEVEL_MAP: Record<string, number> = { none: 0, read: 1, write: 2 };
      const result: Record<string, number> = {};
      for (const mod of ALL_MODULES) {
        const val = customPerms[mod];
        result[mod] = val !== undefined ? (LEVEL_MAP[val] ?? 0) : 0;
      }
      return result;
    }

    // Build from matrix — fallback to 1 if module not in matrix
    const result: Record<string, number> = {};
    for (const mod of ALL_MODULES) {
      const row = MODULE_MATRIX[mod];
      result[mod] = row ? (row[role] ?? 1) : 1;
    }

    // Apply per-user overrides stored in DB (only for non-super-admin roles)
    if (role !== 'SUPER_ADMIN' && role !== 'ADMIN') {
      for (const perm of user.permissions) {
        result[perm.module] = perm.level;
      }
    }

    return result;
  }

  /** Permissions of someone of the same organisation; anyone else does not exist for the caller. */
  async getColleaguePermissions(organizationId: string, userId: string): Promise<Record<string, number>> {
    const colleague = await this.prisma.user.findFirst({ where: { id: userId, organizationId }, select: { id: true } });
    if (!colleague) throw new NotFoundException('User not found');
    return this.getUserPermissions(userId);
  }

  /**
   * The body is typed inline, so the global ValidationPipe does not look at it: only the known modules and
   * the levels 0, 1 and 2 are accepted (a repeated module keeps the last level).
   */
  static parseChanges(permissions: unknown): Array<{ module: string; level: number }> {
    if (!Array.isArray(permissions) || permissions.length === 0 || permissions.length > ALL_MODULES.length * 2) {
      throw new BadRequestException('Indique a lista de permissões a guardar');
    }
    const byModule = new Map<string, number>();
    for (const item of permissions) {
      const module = oneOf(item?.module, ALL_MODULES, 'Módulo');
      if (item.level !== 0 && item.level !== 1 && item.level !== 2) {
        throw new BadRequestException('O nível de acesso tem de ser 0 (sem acesso), 1 (leitura) ou 2 (acesso total)');
      }
      byModule.set(module, item.level);
    }
    return [...byModule].map(([module, level]) => ({ module, level }));
  }

  // ── Upsert permissions for a user ────────────────────────────
  async setUserPermissions(
    requesterId: string,
    targetUserId: string,
    permissions: Array<{ module: string; level: number }>,
  ): Promise<Record<string, number>> {
    const changes = PermissionsService.parseChanges(permissions);

    // Verify requester is ADMIN/SUPER_ADMIN in the same org
    const [requester, target] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: requesterId }, select: { role: true, organizationId: true } }),
      this.prisma.user.findUnique({ where: { id: targetUserId }, select: { organizationId: true, role: true } }),
    ]);

    if (!requester || !target) throw new ForbiddenException('User not found');
    if (requester.organizationId !== target.organizationId) throw new ForbiddenException('Cross-org');
    if (!['SUPER_ADMIN', 'ADMIN'].includes(requester.role)) throw new ForbiddenException('Only admins can manage permissions');
    if (requesterId === targetUserId) throw new ForbiddenException('Não pode alterar as suas próprias permissões');

    // All or none: a half-saved list would leave the person with a mix of the old and the new levels
    await this.prisma.$transaction(
      changes.map(({ module, level }) =>
        this.prisma.userPermission.upsert({
          where: { userId_module: { userId: targetUserId, module } },
          create: { userId: targetUserId, module, level },
          update: { level },
        }),
      ),
    );

    return this.getUserPermissions(targetUserId);
  }

  // ── Check single permission ───────────────────────────────────
  async checkPermission(userId: string, module: string, minLevel: number): Promise<void> {
    const perms = await this.getUserPermissions(userId);
    if ((perms[module] ?? 0) < minLevel) {
      throw new ForbiddenException(`Sem permissão para aceder ao módulo: ${module}`);
    }
  }
}
