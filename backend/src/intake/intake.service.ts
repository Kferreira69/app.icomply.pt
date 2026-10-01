import { BadRequestException, Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { boolStrict, oneOf, required, text } from '../common/utils/input';
import { v4 as uuid } from 'uuid';

const INTAKE_FIELD_TYPES = ['text', 'textarea', 'email', 'phone', 'number', 'select', 'radio', 'checkbox', 'date', 'file'] as const;
const MAX_FIELDS = 100;
const MAX_OPTIONS = 100;

@Injectable()
export class IntakeService {
  constructor(private prisma: PrismaService) {}

  // The form definition is stored as JSON and rendered on a public page: rebuild every field from known keys.
  private parseFields(v: unknown) {
    if (!Array.isArray(v)) throw new BadRequestException('fields deve ser uma lista');
    if (v.length > MAX_FIELDS) throw new BadRequestException(`No máximo ${MAX_FIELDS} campos`);
    return v.map((f: any, i: number) => {
      if (!f || typeof f !== 'object' || Array.isArray(f)) throw new BadRequestException(`Campo ${i + 1} inválido`);
      const field: Record<string, any> = {
        id: required(f.id, `Id do campo ${i + 1}`, 100),
        type: oneOf(f.type, INTAKE_FIELD_TYPES, `Tipo do campo ${i + 1}`),
        label: text(f.label, 500) ?? '', // the builder lets it be blank
        required: f.required === true,
      };
      const placeholder = text(f.placeholder, 300);
      if (placeholder) field.placeholder = placeholder;
      if (f.options !== undefined && f.options !== null) {
        if (!Array.isArray(f.options) || f.options.length > MAX_OPTIONS) {
          throw new BadRequestException(`Opções do campo ${i + 1} inválidas (máx. ${MAX_OPTIONS})`);
        }
        field.options = f.options.map((o: unknown) => text(o, 300)).filter((o: string | null): o is string => !!o);
      }
      return field;
    });
  }

  // Only title / description / fields / isActive can be written from a request. organizationId, createdById,
  // publicToken and the rest of the body are ignored.
  private changes(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (dto?.description !== undefined) data.description = text(dto.description, 4000);
    if (creating || dto?.fields !== undefined) data.fields = this.parseFields(dto?.fields);
    if (dto?.isActive !== undefined) data.isActive = boolStrict(dto.isActive, 'isActive');
    return data;
  }

  async create(organizationId: string, userId: string, dto: any) {
    return this.prisma.intakeForm.create({
      data: {
        ...this.changes(dto, true),
        organizationId,
        createdById: userId,
        publicToken: uuid(),
      },
      include: { createdBy: { select: { id: true, firstName: true, lastName: true } } },
    });
  }

  async findAll(organizationId: string) {
    const forms = await this.prisma.intakeForm.findMany({
      where: { organizationId },
      include: {
        createdBy: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { submissions: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return forms;
  }

  async findOne(id: string, organizationId: string) {
    const form = await this.prisma.intakeForm.findFirst({
      where: { id, organizationId },
      include: {
        createdBy: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { submissions: true } },
      },
    });
    if (!form) throw new NotFoundException('Intake form not found');
    return form;
  }

  async findByToken(token: string) {
    const form = await this.prisma.intakeForm.findUnique({
      where: { publicToken: token },
      select: { id: true, title: true, description: true, fields: true, isActive: true, organization: { select: { name: true } } },
    });
    if (!form) throw new NotFoundException('Form not found');
    if (!form.isActive) throw new ForbiddenException('This form is no longer accepting submissions');
    return form;
  }

  async update(id: string, organizationId: string, dto: any) {
    await this.findOne(id, organizationId);
    return this.prisma.intakeForm.update({
      where: { id },
      data: this.changes(dto, false),
    });
  }

  async remove(id: string, organizationId: string) {
    await this.findOne(id, organizationId);
    await this.prisma.intakeForm.delete({ where: { id } });
    return { success: true };
  }

  async submitPublic(token: string, dto: {
    answers: Record<string, any>;
    submitterName?: string;
    submitterEmail?: string;
    ipAddress?: string;
  }) {
    const form = await this.findByToken(token);
    if (!dto?.answers || typeof dto.answers !== 'object' || Array.isArray(dto.answers)) {
      throw new BadRequestException('answers inválido');
    }
    if (JSON.stringify(dto.answers).length > 100_000) throw new BadRequestException('Respostas demasiado grandes');
    return this.prisma.intakeSubmission.create({
      data: {
        intakeFormId: form.id,
        answers: dto.answers,
        submitterName: text(dto.submitterName, 200),
        submitterEmail: text(dto.submitterEmail, 254),
        // Set by the server from the request headers, not typed by anyone: cut rather than refuse.
        ipAddress: String(dto.ipAddress ?? '').slice(0, 100) || null,
      },
    });
  }

  async getSubmissions(id: string, organizationId: string, page = 1, limit = 20) {
    await this.findOne(id, organizationId);
    const skip = (page - 1) * limit;
    const [data, total] = await Promise.all([
      this.prisma.intakeSubmission.findMany({
        where: { intakeFormId: id },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.intakeSubmission.count({ where: { intakeFormId: id } }),
    ]);
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async getSummary(organizationId: string) {
    const [total, active, totalSubmissions] = await Promise.all([
      this.prisma.intakeForm.count({ where: { organizationId } }),
      this.prisma.intakeForm.count({ where: { organizationId, isActive: true } }),
      this.prisma.intakeSubmission.count({
        where: { form: { organizationId } },
      }),
    ]);
    return { total, active, inactive: total - active, totalSubmissions };
  }
}
