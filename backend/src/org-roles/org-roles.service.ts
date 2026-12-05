import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { CreateOrgRoleDto } from './dto/create-org-role.dto';
import { UpdateOrgRoleDto } from './dto/update-org-role.dto';

const PERMISSION_LEVELS: unknown[] = ['none', 'read', 'write'];

function assertLevels(permissions?: Record<string, unknown> | null) {
  if (Object.values(permissions ?? {}).some((level) => !PERMISSION_LEVELS.includes(level))) {
    throw new BadRequestException('Nível de permissão inválido');
  }
}

@Injectable()
export class OrgRolesService {
  constructor(private prisma: PrismaService) {}

  async list(organizationId: string) {
    return this.prisma.orgRole.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(organizationId: string, dto: CreateOrgRoleDto) {
    assertLevels(dto.permissions);
    const exists = await this.prisma.orgRole.findFirst({
      where: { organizationId, name: dto.name },
    });
    if (exists) throw new ConflictException('Já existe um role personalizado com esse nome');

    return this.prisma.orgRole.create({
      data: {
        organizationId,
        name: dto.name,
        description: dto.description,
        permissions: dto.permissions ?? {},
      },
    });
  }

  async update(id: string, organizationId: string, dto: UpdateOrgRoleDto) {
    const role = await this.prisma.orgRole.findFirst({ where: { id, organizationId } });
    if (!role) throw new NotFoundException('Role personalizado não encontrado');
    assertLevels(dto.permissions);

    if (dto.name !== undefined && dto.name !== role.name) {
      const exists = await this.prisma.orgRole.findFirst({ where: { organizationId, name: dto.name } });
      if (exists) throw new ConflictException('Já existe um role personalizado com esse nome');
    }

    return this.prisma.orgRole.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.permissions != null && { permissions: dto.permissions }),
      },
    });
  }

  async remove(id: string, organizationId: string) {
    const role = await this.prisma.orgRole.findFirst({ where: { id, organizationId } });
    if (!role) throw new NotFoundException('Role personalizado não encontrado');

    const usersCount = await this.prisma.user.count({ where: { orgRoleId: id } });
    if (usersCount > 0) {
      throw new ConflictException(
        `Não é possível eliminar: ${usersCount} utilizador(es) têm este role atribuído. Reatribua-os primeiro.`,
      );
    }

    return this.prisma.orgRole.delete({ where: { id } });
  }
}
