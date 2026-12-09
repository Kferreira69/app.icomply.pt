import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { ControlStatus } from '../generated/prisma/client';
import { assertPlatformAdmin } from '../common/platform-admin';
import { oneOf } from '../common/utils/input';

@Injectable()
export class ControlsService {
  constructor(private prisma: PrismaService) {}

  // Controls are one catalogue shared by every customer; what hangs from them is not.
  private ownTasks(organizationId: string) {
    return { project: { organizationId } };
  }

  private ownEvidences(organizationId: string) {
    return { uploadedBy: { organizationId } };
  }

  async findAll(organizationId: string, frameworkId?: unknown, status?: unknown) {
    // The query string is not validated by the pipe: ?frameworkId[not]=x would be read as a filter,
    // and a status that does not exist would fail in the database
    const framework = typeof frameworkId === 'string' && frameworkId ? frameworkId : undefined;
    const wanted = status === undefined || status === '' ? undefined : oneOf(status, Object.values(ControlStatus), 'Estado');
    return this.prisma.control.findMany({
      where: {
        ...(framework && { frameworkId: framework }),
        ...(wanted && { status: wanted }),
      },
      orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }],
      include: {
        framework: { select: { name: true, code: true } },
        requirement: { select: { code: true, title: true } },
        _count: {
          select: {
            tasks: { where: this.ownTasks(organizationId) },
            evidences: { where: this.ownEvidences(organizationId) },
          },
        },
      },
    });
  }

  async findOne(organizationId: string, id: string) {
    const ctrl = await this.prisma.control.findUnique({
      where: { id },
      include: {
        framework: true,
        requirement: true,
        tasks: { where: this.ownTasks(organizationId), select: { id: true, title: true, status: true } },
        evidences: { where: this.ownEvidences(organizationId), select: { id: true, title: true, status: true } },
      },
    });
    if (!ctrl) throw new NotFoundException('Control not found');
    return ctrl;
  }

  // The status is a column of the shared record, so only the platform may change it.
  async updateStatus(userId: string, id: string, status: ControlStatus) {
    await assertPlatformAdmin(this.prisma, userId);
    const value = oneOf(status, Object.values(ControlStatus), 'Estado');
    const ctrl = await this.prisma.control.findUnique({ where: { id }, select: { id: true } });
    if (!ctrl) throw new NotFoundException('Control not found');
    return this.prisma.control.update({ where: { id }, data: { status: value } });
  }
}
