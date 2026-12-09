import { BadRequestException, Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { oneOf } from '../common/utils/input';

export const HUB_ROLES = ['MANAGER', 'VIEWER', 'AUDITOR'] as const;

@Injectable()
export class ClientHubService {
  constructor(private prisma: PrismaService) {}

  async getHubDashboard(consultancyOrgId: string) {
    const memberships = await (this.prisma as any).clientHubMembership.findMany({
      where: { hubOrgId: consultancyOrgId, isActive: true },
      include: { clientOrg: { select: { id: true, name: true, slug: true, industry: true, plan: true, isActive: true } } },
    });
    // Fetch summary stats for each client
    const clients = await Promise.all(memberships.map(async (m: any) => {
      const orgId = m.clientOrgId;
      const [overdueTasks, highRisks, openCapas] = await Promise.all([
        this.prisma.task.count({ where: { project: { organizationId: orgId }, status: { notIn: ['DONE','CANCELLED'] }, dueDate: { lt: new Date() } } }),
        this.prisma.risk.count({ where: { organizationId: orgId, inherentScore: { gte: 15 }, status: { notIn: ['CLOSED','ACCEPTED'] } } }),
        this.prisma.capa.count({ where: { createdBy: { organizationId: orgId }, status: { notIn: ['CLOSED'] } } }),
      ]);
      const alertScore = overdueTasks * 2 + highRisks * 3 + openCapas;
      const health = alertScore === 0 ? 'GOOD' : alertScore < 5 ? 'ATTENTION' : 'CRITICAL';
      return { ...m.clientOrg, overdueTasks, highRisks, openCapas, health, role: m.role };
    }));
    return { clients, total: clients.length, critical: clients.filter(c => c.health === 'CRITICAL').length };
  }

  /**
   * Linking an organisation shows its figures to another one, so until the linked organisation can give its consent
   * only the platform operator does it, and by the exact identifier or name (never part of a name).
   */
  async addClient(consultancyOrgId: string, userId: string, dto: any) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { organization: { select: { name: true } } } });
    if (user?.role !== 'SUPER_ADMIN' || !user.organization.name.toLowerCase().includes('contemporary constellation')) {
      throw new ForbiddenException('A ligação de organizações é feita pela iComply, com o consentimento de ambas. Contacte o suporte.');
    }
    const slug = typeof dto?.clientSlug === 'string' ? dto.clientSlug.trim() : '';
    const name = typeof dto?.clientName === 'string' ? dto.clientName.trim() : '';
    if (!slug && !name) throw new BadRequestException('Indique o identificador ou o nome completo da organização.');
    const role = dto?.role === undefined || dto?.role === null || dto?.role === '' ? 'MANAGER' : oneOf(dto.role, HUB_ROLES, 'Papel');
    const clientOrg = await this.prisma.organization.findFirst({
      where: slug ? { slug } : { name: { equals: name, mode: 'insensitive' } },
    });
    if (!clientOrg) throw new NotFoundException('Organização não encontrada: confirme o identificador ou o nome completo.');
    if (clientOrg.id === consultancyOrgId) throw new ForbiddenException('Não é possível ligar a própria organização.');
    return (this.prisma as any).clientHubMembership.upsert({
      where: { hubOrgId_clientOrgId: { hubOrgId: consultancyOrgId, clientOrgId: clientOrg.id } },
      create: { hubOrgId: consultancyOrgId, clientOrgId: clientOrg.id, role, addedById: userId },
      update: { isActive: true, role },
    });
  }

  async removeClient(consultancyOrgId: string, clientOrgId: string) {
    const m = await (this.prisma as any).clientHubMembership.findFirst({ where: { hubOrgId: consultancyOrgId, clientOrgId } });
    if (!m) throw new NotFoundException();
    return (this.prisma as any).clientHubMembership.update({ where: { id: m.id }, data: { isActive: false } });
  }
}
