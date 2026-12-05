import { BadRequestException, Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { boolStrict, oneOf, required, text } from '../common/utils/input';
import { v4 as uuid } from 'uuid';

const INTAKE_FIELD_TYPES = ['text', 'textarea', 'email', 'phone', 'number', 'select', 'radio', 'checkbox', 'date'] as const;
// 'file' was offered by the API but never sent any file. Forms saved with it keep the question, so that old answers
// keep their wording; nobody is asked it any more.
const RETIRED_TYPE = 'file';
const MAX_FIELDS = 100;
const MAX_OPTIONS = 100;
const MAX_ANSWER = 10_000;
const MAX_PAGE_SIZE = 100;
const MAX_PAGE = 100_000;
const CHOICE_TYPES = ['select', 'radio', 'checkbox'];

const asked = (fields: unknown): any[] =>
  (Array.isArray(fields) ? (fields as any[]) : []).filter(f => f?.type !== RETIRED_TYPE);

@Injectable()
export class IntakeService {
  constructor(private prisma: PrismaService) {}

  // The form definition is stored as JSON and rendered on a public page: rebuild every field from known keys.
  private parseFields(v: unknown, stored?: unknown) {
    if (!Array.isArray(v)) throw new BadRequestException('fields deve ser uma lista');
    if (v.length > MAX_FIELDS) throw new BadRequestException(`No máximo ${MAX_FIELDS} campos`);
    const retired = new Set((Array.isArray(stored) ? (stored as any[]) : [])
      .filter(f => f?.type === RETIRED_TYPE).map(f => f.id));
    return v.map((f: any, i: number) => {
      if (!f || typeof f !== 'object' || Array.isArray(f)) throw new BadRequestException(`Campo ${i + 1} inválido`);
      const id = required(f.id, `Id do campo ${i + 1}`, 100);
      // Saving a form that already had the question must not fail, nor demand an answer nobody can give.
      const kept = f.type === RETIRED_TYPE && retired.has(id);
      const field: Record<string, any> = {
        id,
        type: kept ? RETIRED_TYPE : oneOf(f.type, INTAKE_FIELD_TYPES, `Tipo do campo ${i + 1}`),
        label: text(f.label, 500) ?? '', // the builder lets it be blank
        required: !kept && f.required === true,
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
  private changes(dto: any, creating: boolean, storedFields?: unknown) {
    const data: any = {};
    if (creating || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    if (dto?.description !== undefined) data.description = text(dto.description, 4000);
    if (creating || dto?.fields !== undefined) data.fields = this.parseFields(dto?.fields, storedFields);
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
      select: { id: true, title: true, description: true, fields: true, isActive: true, organization: { select: { name: true, isActive: true } } },
    });
    if (!form) throw new NotFoundException('Form not found');
    if (!form.isActive || form.organization?.isActive === false) {
      throw new ForbiddenException('This form is no longer accepting submissions');
    }
    return form;
  }

  /** What an anonymous visitor gets: what the page draws, no internal ids. */
  async getPublicForm(token: string) {
    const { title, description, fields, organization } = await this.findByToken(token);
    return { title, description, fields: asked(fields), organization: { name: organization?.name } };
  }

  // Keeps the answers to the questions of the form (anything else in the body is dropped), as text or, for
  // checkboxes, a list of the offered options.
  private parseAnswers(fields: unknown, answers: Record<string, any>) {
    const kept: [string, string | string[]][] = [];
    for (const field of asked(fields)) {
      const value = Object.prototype.hasOwnProperty.call(answers, field.id) ? answers[field.id] : undefined;
      const options: string[] = CHOICE_TYPES.includes(field.type) && Array.isArray(field.options) ? field.options : [];
      const empty = value === undefined || value === null || (typeof value === 'string' && !value.trim())
        || (Array.isArray(value) && !value.length);
      if (empty) {
        // A choice question with no options cannot be answered on the page, so it cannot be demanded.
        if (field.required && (!CHOICE_TYPES.includes(field.type) || options.length)) {
          throw new BadRequestException('Preencha todos os campos obrigatórios');
        }
        continue;
      }
      const list = field.type === 'checkbox';
      const values: unknown[] = list && Array.isArray(value) ? value : [value];
      const valid = (list === Array.isArray(value))
        && values.length <= MAX_OPTIONS
        && values.every(v => (typeof v === 'string' || typeof v === 'number')
          && String(v).length <= MAX_ANSWER
          && (!options.length || options.includes(String(v))));
      if (!valid) throw new BadRequestException('Há uma resposta com um valor não aceite');
      kept.push([field.id, list ? values.map(String) : String(value)]);
    }
    return Object.fromEntries(kept);
  }

  async update(id: string, organizationId: string, dto: any) {
    const form = await this.findOne(id, organizationId);
    return this.prisma.intakeForm.update({
      where: { id },
      data: this.changes(dto, false, form.fields),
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
    const submission = await this.prisma.intakeSubmission.create({
      data: {
        intakeFormId: form.id,
        answers: this.parseAnswers(form.fields, dto.answers),
        submitterName: text(dto.submitterName, 200),
        submitterEmail: text(dto.submitterEmail, 254),
        // Set by the server from the request headers, not typed by anyone: cut rather than refuse.
        ipAddress: String(dto.ipAddress ?? '').slice(0, 100) || null,
      },
    });
    // Not the stored row: it carries the address the server noted.
    return { id: submission.id };
  }

  async getSubmissions(id: string, organizationId: string, page = 1, limit = 20) {
    await this.findOne(id, organizationId);
    // Both come from the query string.
    const size = Math.min(Math.max(Math.trunc(limit) || 20, 1), MAX_PAGE_SIZE);
    const current = Math.min(Math.max(Math.trunc(page) || 1, 1), MAX_PAGE);
    const [data, total] = await Promise.all([
      this.prisma.intakeSubmission.findMany({
        where: { intakeFormId: id },
        // The address noted on submission stays on the server: reading the answers does not need it.
        select: { id: true, answers: true, submitterName: true, submitterEmail: true, createdAt: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (current - 1) * size,
        take: size,
      }),
      this.prisma.intakeSubmission.count({ where: { intakeFormId: id } }),
    ]);
    return { data, total, page: current, limit: size, totalPages: Math.ceil(total / size) };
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
