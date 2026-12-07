import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';

const MAX_LIMIT = 200;

@Injectable()
export class AuditLogsService {
  constructor(private prisma: PrismaService) {}

  async findAll(organizationId: string, page = 1, limit = 50, entity?: unknown, userId?: unknown) {
    // The pipe only turns the numbers into numbers: a negative page, a huge page size or a filter sent
    // as an object (?entity[not]=x) are kept within bounds here.
    const pageNumber = Number.isInteger(page) && page >= 1 ? page : 1;
    const take = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), MAX_LIMIT) : 50;
    const skip = (pageNumber - 1) * take;
    const where: any = {
      organizationId,
      ...(typeof entity === 'string' && entity && { entity }),
      ...(typeof userId === 'string' && userId && { userId }),
    };

    const [data, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return { data, total, page: pageNumber, limit: take, totalPages: Math.ceil(total / take) };
  }
}
