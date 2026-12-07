import { BadRequestException, Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { oneOf, text } from '../common/utils/input';
import { organizationPeople } from '../common/utils/people';
import { RaciRole, RaciEntityType } from '../generated/prisma/client';

@Injectable()
export class RaciService {
  constructor(private prisma: PrismaService) {}

  /** Who can be given a role */
  listPeople(organizationId: string) {
    return organizationPeople(this.prisma, organizationId);
  }

  /** Get all RACI assignments for a specific entity */
  async getForEntity(entityType: RaciEntityType, entityId: string, organizationId: string) {
    oneOf(entityType, Object.values(RaciEntityType), 'Tipo de registo');
    const assignments = await this.prisma.raciAssignment.findMany({
      where: { entityType, entityId, organizationId },
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true, email: true, avatarUrl: true, role: true },
        },
      },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
    });

    // Group by role for easy rendering
    const grouped: Record<RaciRole, typeof assignments> = { R: [], A: [], C: [], I: [] };
    for (const a of assignments) grouped[a.role].push(a);
    return { assignments, grouped };
  }

  /** Assign a user to an entity with a RACI role */
  async assign(
    organizationId: string,
    entityType: RaciEntityType,
    entityId: string,
    userId: string,
    role: RaciRole,
    notes?: string,
  ) {
    // from the body and the URL: a value that is not in the enums would make the database fail (500)
    oneOf(role, Object.values(RaciRole), 'Papel');
    // Verify user belongs to org
    const user = await this.prisma.user.findFirst({ where: { id: userId, organizationId } });
    if (!user) throw new NotFoundException('User not found in this organization');
    await this.assertRecord(organizationId, entityType, entityId);

    if (notes != null && typeof notes !== 'string') throw new BadRequestException('Notas inválidas');
    const note = text(notes, 5000);
    return this.prisma.raciAssignment.upsert({
      where: { entityType_entityId_userId_role: { entityType, entityId, userId, role } },
      create: { organizationId, entityType, entityId, userId, role, notes: note },
      update: { notes: note },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true, avatarUrl: true } },
      },
    });
  }

  /** Remove a RACI assignment */
  async remove(id: string, organizationId: string) {
    const assignment = await this.prisma.raciAssignment.findFirst({ where: { id, organizationId } });
    if (!assignment) throw new NotFoundException('RACI assignment not found');
    await this.prisma.raciAssignment.delete({ where: { id } });
    return { success: true };
  }

  /** Bulk set RACI for an entity (replace all assignments) */
  async bulkSet(
    organizationId: string,
    entityType: RaciEntityType,
    entityId: string,
    assignments: Array<{ userId: string; role: RaciRole; notes?: string }>,
  ) {
    // Everything is checked before the current assignments are removed.
    oneOf(entityType, Object.values(RaciEntityType), 'Tipo de registo');
    if (!Array.isArray(assignments)) throw new BadRequestException('assignments deve ser uma lista');
    const rows = assignments.map(a => ({
      organizationId,
      entityType,
      entityId,
      userId: text(a?.userId, 100) ?? '',
      role: oneOf(a?.role, Object.values(RaciRole), 'Papel'),
      notes: text(a?.notes),
    }));
    const userIds = [...new Set(rows.map(r => r.userId))];
    if (userIds.length) {
      const found = await this.prisma.user.count({ where: { id: { in: userIds }, organizationId } });
      if (found !== userIds.length) throw new NotFoundException('User not found in this organization');
      await this.assertRecord(organizationId, entityType, entityId);
    }

    await this.prisma.raciAssignment.deleteMany({ where: { organizationId, entityType, entityId } });
    if (rows.length === 0) return { assignments: [], grouped: { R: [], A: [], C: [], I: [] } };

    await this.prisma.raciAssignment.createMany({ data: rows, skipDuplicates: true });
    return this.getForEntity(entityType, entityId, organizationId);
  }

  private async assertRecord(organizationId: string, entityType: RaciEntityType, entityId: string) {
    const known = Object.values(RaciEntityType).includes(entityType) && !!text(entityId, 100);
    if (!known || !(await this.records(entityType, [entityId], organizationId)).length) {
      throw new NotFoundException('Registo não encontrado');
    }
  }

  /** The names of the records, by "type:id". A record of another organisation stays without one. */
  private async entityNames(organizationId: string, refs: Array<{ entityType: RaciEntityType; entityId: string }>) {
    const idsByType = new Map<RaciEntityType, Set<string>>();
    for (const ref of refs) {
      idsByType.set(ref.entityType, (idsByType.get(ref.entityType) ?? new Set()).add(ref.entityId));
    }

    const names = new Map<string, string>();
    await Promise.all([...idsByType].map(async ([type, ids]) => {
      for (const record of await this.records(type, [...ids], organizationId)) {
        names.set(`${type}:${record.id}`, record.title ?? record.name);
      }
    }));
    return names;
  }

  private async records(type: RaciEntityType, ids: string[], organizationId: string): Promise<Array<{ id: string; title?: string; name?: string }>> {
    const id = { in: ids };
    const titled = { where: { id, organizationId }, select: { id: true, title: true } };
    const named = { where: { id, organizationId }, select: { id: true, name: true } };
    switch (type) {
      case 'RISK': return this.prisma.risk.findMany(titled);
      case 'POLICY': return this.prisma.policy.findMany(titled);
      case 'AUDIT': return this.prisma.audit.findMany(titled);
      case 'BOARD_REPORT': return this.prisma.boardReport.findMany(titled);
      case 'VENDOR': return this.prisma.vendor.findMany(named);
      case 'PROJECT': return this.prisma.project.findMany(named);
      case 'PROCESS': return this.prisma.dataProcessingActivity.findMany(named);
      case 'CAPA':
        return this.prisma.capa.findMany({ where: { id, createdBy: { organizationId } }, select: { id: true, title: true } });
      case 'TASK':
        return this.prisma.task.findMany({ where: { id, project: { organizationId } }, select: { id: true, title: true } });
      case 'INCIDENT':
        return [
          ...(await this.prisma.itsmIncident.findMany(titled)),
          ...(await this.prisma.nis2IncidentNotification.findMany(titled)),
        ];
      case 'CONTROL':
        return [
          ...(await this.prisma.unifiedControl.findMany(titled)),
          // Framework controls are the catalogue every organisation shares.
          ...(await this.prisma.control.findMany({ where: { id }, select: { id: true, title: true } })),
        ];
      default: return [];
    }
  }

  /** Get all entities where a user has a RACI role ("O meu papel") */
  async getForUser(userId: string, organizationId: string, entityType?: RaciEntityType) {
    if (entityType) oneOf(entityType, Object.values(RaciEntityType), 'Tipo de registo');
    const where: any = { userId, organizationId };
    if (entityType) where.entityType = entityType;

    const assignments = await this.prisma.raciAssignment.findMany({
      where,
      orderBy: [{ entityType: 'asc' }, { role: 'asc' }],
    });
    const names = await this.entityNames(organizationId, assignments);
    return assignments.map(a => ({ ...a, entityName: names.get(`${a.entityType}:${a.entityId}`) }));
  }

  /** Get matrix: all assignments for a given entityType in the org */
  async getMatrix(organizationId: string, entityType: RaciEntityType) {
    oneOf(entityType, Object.values(RaciEntityType), 'Tipo de registo');
    const assignments = await this.prisma.raciAssignment.findMany({
      where: { organizationId, entityType },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true, avatarUrl: true } },
      },
      orderBy: [{ entityId: 'asc' }, { role: 'asc' }],
    });

    // Group by entityId into an array of rows
    const rowMap = new Map<string, { entityId: string; assignments: typeof assignments }>();
    for (const a of assignments) {
      if (!rowMap.has(a.entityId)) rowMap.set(a.entityId, { entityId: a.entityId, assignments: [] });
      rowMap.get(a.entityId)!.assignments.push(a);
    }

    // Get unique users involved
    const userMap = new Map<string, (typeof assignments[0]['user'])>();
    for (const a of assignments) userMap.set(a.user.id, a.user);

    const names = await this.entityNames(organizationId, assignments);

    return {
      matrix: Array.from(rowMap.values()).map(row => ({ ...row, entityName: names.get(`${entityType}:${row.entityId}`) })),
      users: Array.from(userMap.values()),
    };
  }

  /** Summary stats for dashboard */
  async getSummary(organizationId: string) {
    const [total, byEntityType, allUsers, roles] = await Promise.all([
      this.prisma.raciAssignment.count({ where: { organizationId } }),
      this.prisma.raciAssignment.groupBy({
        by: ['entityType'],
        where: { organizationId },
        _count: { id: true },
      }),
      this.prisma.raciAssignment.findMany({
        where: { organizationId },
        select: { userId: true },
        distinct: ['userId'],
      }),
      this.prisma.raciAssignment.findMany({
        where: { organizationId },
        select: { entityType: true, entityId: true, role: true },
      }),
    ]);

    // Records of every kind, not only controls.
    const record = (r: { entityType: string; entityId: string }) => `${r.entityType}:${r.entityId}`;
    const entitiesCovered = new Set(roles.map(record)).size;
    const entitiesWithoutAccountable = entitiesCovered - new Set(roles.filter(r => r.role === 'A').map(record)).size;

    return {
      total,
      byEntityType: Object.fromEntries(byEntityType.map(r => [r.entityType, r._count.id])),
      usersWithRoles: allUsers.length,
      entitiesCovered,
      entitiesWithoutAccountable,
    };
  }
}
