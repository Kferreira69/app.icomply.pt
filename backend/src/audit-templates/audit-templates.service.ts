import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { oneOf, required, text } from '../common/utils/input';

export const AUDIT_TEMPLATE_TYPES = ['INTERNAL', 'EXTERNAL', 'CERTIFICATION', 'SURVEILLANCE'] as const;
const MAX_ITEMS = 300;

/** The checklist is stored as it is read back by the screen: nothing but these four fields of each item. */
export function checklistOf(value: unknown) {
  if (!Array.isArray(value)) throw new BadRequestException('A lista de verificação tem de ser uma lista');
  if (value.length > MAX_ITEMS) throw new BadRequestException(`A lista de verificação aceita no máximo ${MAX_ITEMS} itens`);
  return value.map((item: any) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new BadRequestException('Cada item da lista de verificação tem de ter secção e pergunta');
    }
    const id = text(item.id, 100);
    return {
      ...(id && { id }),
      section: text(item.section, 300) ?? '',
      question: required(item.question, 'A pergunta do item', 2000),
      required: item.required !== false,
    };
  });
}

@Injectable()
export class AuditTemplatesService {
  constructor(private prisma: PrismaService) {}

  async findAll(organizationId: string, framework?: unknown) {
    // ?framework[not]=x would reach the database as a filter, not as a name
    const name = typeof framework === 'string' ? framework : undefined;
    return this.prisma.auditTemplate.findMany({
      where: {
        OR: [{ organizationId: null }, { organizationId }],
        ...(name && { framework: name }),
      },
      orderBy: [{ organizationId: 'asc' }, { createdAt: 'desc' }],
    });
  }

  async create(organizationId: string, userId: string, dto: any) {
    return this.prisma.auditTemplate.create({
      data: {
        organizationId,
        createdById: userId,
        name:          required(dto?.name, 'Nome', 200),
        type:          oneOf(dto?.type, AUDIT_TEMPLATE_TYPES, 'Tipo'),
        framework:     text(dto?.framework, 60),
        description:   text(dto?.description, 2000),
        checklistItems: dto?.checklistItems === undefined || dto.checklistItems === null ? [] : checklistOf(dto.checklistItems),
      },
    });
  }

  async update(id: string, organizationId: string, dto: any) {
    const t = await this.prisma.auditTemplate.findFirst({ where: { id, organizationId } });
    if (!t) throw new NotFoundException('Template not found');
    const data = {
      ...(dto?.name          !== undefined && { name: required(dto.name, 'Nome', 200) }),
      ...(dto?.type          !== undefined && { type: oneOf(dto.type, AUDIT_TEMPLATE_TYPES, 'Tipo') }),
      ...(dto?.framework     !== undefined && { framework: text(dto.framework, 60) }),
      ...(dto?.description   !== undefined && { description: text(dto.description, 2000) }),
      ...(dto?.checklistItems !== undefined && { checklistItems: checklistOf(dto.checklistItems) }),
    };
    return this.prisma.auditTemplate.update({ where: { id }, data });
  }

  async remove(id: string, organizationId: string) {
    const t = await this.prisma.auditTemplate.findFirst({ where: { id, organizationId } });
    if (!t) throw new NotFoundException('Template not found');
    return this.prisma.auditTemplate.delete({ where: { id } });
  }
}
