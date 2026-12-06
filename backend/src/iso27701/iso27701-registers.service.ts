import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { boolStrict, date, oneOf, required, text } from '../common/utils/input';

export const TRANSFER_MECHANISMS = ['SCC', 'BCR', 'ADEQUACY_DECISION', 'DEROGATION'] as const;
export const TRANSFER_STATUSES = ['ACTIVE', 'SUSPENDED', 'TERMINATED'] as const;
export const SUB_PROCESSOR_STATUSES = ['APPROVED', 'PENDING', 'TERMINATED'] as const;

type Body = Record<string, unknown>;
type Parsers = Record<string, (v: unknown) => unknown>;

const TRANSFER_FIELDS: Parsers = {
  destinationCountry: (v) => required(v, 'País', 200),
  destinationOrg: (v) => required(v, 'Destinatário', 300),
  mechanism: (v) => oneOf(v ?? 'SCC', TRANSFER_MECHANISMS, 'Mecanismo'),
  dataCategories: (v) => text(v, 5000),
  status: (v) => oneOf(v ?? 'ACTIVE', TRANSFER_STATUSES, 'Estado'),
  reviewDate: (v) => date(v, 'Data de revisão'),
  notes: (v) => text(v, 10000),
};

const SUB_PROCESSOR_FIELDS: Parsers = {
  subProcessorName: (v) => required(v, 'Nome', 300),
  country: (v) => required(v, 'País', 200),
  service: (v) => required(v, 'Serviço', 500),
  dataShared: (v) => text(v, 5000),
  dpaInPlace: (v) => boolStrict(v ?? false, 'Contrato DPA'),
  lastAuditDate: (v) => date(v, 'Data da auditoria'),
  status: (v) => oneOf(v ?? 'APPROVED', SUB_PROCESSOR_STATUSES, 'Estado'),
  notes: (v) => text(v, 10000),
};

const REGISTERS = {
  transfer: { model: 'iso27701Transfer', fields: TRANSFER_FIELDS, dateField: 'reviewDate' },
  subProcessor: { model: 'iso27701SubProcessor', fields: SUB_PROCESSOR_FIELDS, dateField: 'lastAuditDate' },
} as const;

export type RegisterName = keyof typeof REGISTERS;

/** International transfers and sub-processors of an organisation (ISO 27701). */
@Injectable()
export class Iso27701RegistersService {
  constructor(private prisma: PrismaService) {}

  async list(register: RegisterName, organizationId: string) {
    const rows = await this.model(register).findMany({ where: { organizationId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    return rows.map((row: any) => this.view(register, row));
  }

  /** With an `importKey` the call can be repeated: the record already there is returned and nothing is written. */
  async create(register: RegisterName, organizationId: string, body: Body) {
    const importKey = text(body?.importKey, 100);
    const existing = async () => importKey
      ? this.model(register).findFirst({ where: { organizationId, importKey } })
      : null;

    const found = await existing();
    if (found) return this.view(register, found);

    const data = this.parse(register, body ?? {}, false);
    try {
      return this.view(register, await this.model(register).create({ data: { ...data, organizationId, importKey } }));
    } catch (e: any) {
      const raced = e?.code === 'P2002' ? await existing() : null;
      if (raced) return this.view(register, raced);
      throw e;
    }
  }

  async update(register: RegisterName, organizationId: string, id: string, body: Body) {
    await this.find(register, organizationId, id);
    const data = this.parse(register, body ?? {}, true);
    await this.model(register).updateMany({ where: { id, organizationId }, data });
    return this.view(register, await this.find(register, organizationId, id));
  }

  async remove(register: RegisterName, organizationId: string, id: string) {
    const { count } = await this.model(register).deleteMany({ where: { id, organizationId } });
    if (!count) throw new NotFoundException('Registo não encontrado');
    return { deleted: true };
  }

  private model(register: RegisterName) {
    return (this.prisma as any)[REGISTERS[register].model];
  }

  private async find(register: RegisterName, organizationId: string, id: string) {
    const row = await this.model(register).findFirst({ where: { id, organizationId } });
    if (!row) throw new NotFoundException('Registo não encontrado');
    return row;
  }

  /** Only the listed fields are accepted; on update, only the ones that were sent. */
  private parse(register: RegisterName, body: Body, partial: boolean) {
    return Object.fromEntries(
      Object.entries(REGISTERS[register].fields as Parsers)
        .filter(([key]) => !partial || body[key] !== undefined)
        .map(([key, parser]) => [key, parser(body[key])]),
    );
  }

  /** The screen works with plain days, and never needs the organisation or the import key. */
  private view(register: RegisterName, row: any) {
    const { organizationId: _o, importKey: _k, ...rest } = row;
    const field = REGISTERS[register].dateField;
    return { ...rest, [field]: row[field] ? new Date(row[field]).toISOString().slice(0, 10) : '' };
  }
}
