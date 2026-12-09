import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { boolStrict, num, oneOf, required, text, webUrl } from '../common/utils/input';
import { optionalEmail as email, plain } from '../common/utils/typed-text';

export const ADDRESS_TYPES = ['HQ', 'BILLING', 'OPERATIONAL'] as const;
export const CONTACT_ROLES = [
  'GENERAL', 'BILLING', 'DPO', 'COMPLIANCE_OFFICER', 'SECURITY_OFFICER', 'AML_OFFICER', 'AI_GOVERNANCE_LEAD', 'HR_LEAD',
] as const;

@Injectable()
export class OrgProfileService {
  constructor(private prisma: PrismaService) {}

  // ── Profile ───────────────────────────────────────────────────

  async getProfile(organizationId: string) {
    const org = await (this.prisma as any).organization.findUnique({
      where: { id: organizationId },
      include: {
        orgAddresses: true,
        orgContacts:  true,
        _count: { select: { users: true } },
      },
    });
    if (!org) throw new NotFoundException('Organization not found');
    return org;
  }

  async updateProfile(organizationId: string, dto: any) {
    const d = dto ?? {};
    const has = (key: string) => d[key] !== undefined;
    // dto is typed `any` and the screen sends every field as text (the numbers too, and "" for empty): what is
    // accepted is read here, so that a number is a number and nothing the form does not own can be written.
    const data: Record<string, unknown> = {};
    for (const [key, max] of [
      ['legalName', 200], ['tradeName', 200], ['industry', 80], ['size', 40], ['vatNumber', 40],
      ['groupName', 200], ['address', 500], ['phone', 40],
    ] as const) {
      if (has(key)) data[key] = text(plain(d[key], key), max);
    }
    // an empty country goes back to the default; a country that is not sent stays as it is
    if (has('country')) data.country = text(plain(d.country, 'País'), 60) || 'PT';
    if (has('website')) data.website = webUrl(plain(d.website, 'Website'), 'Website');
    if (has('logoUrl')) data.logoUrl = webUrl(plain(d.logoUrl, 'Logótipo'), 'Logótipo');
    if (has('billingEmail')) data.billingEmail = email(d.billingEmail, 'Email de faturação');
    if (has('employeeCount')) {
      const n = num(d.employeeCount, 'Nº de colaboradores');
      if (n !== null && (!Number.isInteger(n) || n < 0 || n > 10_000_000)) throw new BadRequestException('Nº de colaboradores inválido');
      data.employeeCount = n;
    }
    if (has('annualRevenue')) {
      const n = num(d.annualRevenue, 'Volume de negócios');
      if (n !== null && (n < 0 || n > 9_999_999_999_999)) throw new BadRequestException('Volume de negócios inválido');
      data.annualRevenue = n;
    }

    return (this.prisma as any).organization.update({
      where: { id: organizationId },
      data,
    });
  }

  // ── Addresses ─────────────────────────────────────────────────

  async listAddresses(organizationId: string) {
    return (this.prisma as any).orgAddress.findMany({
      where: { organizationId },
      orderBy: { type: 'asc' },
    });
  }

  async upsertAddress(organizationId: string, dto: any) {
    const d = dto ?? {};
    const type = oneOf(d.type, ADDRESS_TYPES, 'Tipo de morada');
    const fields = {
      street: text(plain(d.street, 'Rua'), 300),
      city: text(plain(d.city, 'Cidade'), 120),
      postalCode: text(plain(d.postalCode, 'Código postal'), 30),
      region: text(plain(d.region, 'Região'), 120),
      country: text(plain(d.country, 'País'), 60) || 'PT',
      isPrimary: d.isPrimary === undefined || d.isPrimary === null ? false : boolStrict(d.isPrimary, 'Principal'),
    };
    const existing = await (this.prisma as any).orgAddress.findFirst({
      where: { organizationId, type },
    });
    if (existing) {
      return (this.prisma as any).orgAddress.update({ where: { id: existing.id }, data: fields });
    }
    return (this.prisma as any).orgAddress.create({ data: { organizationId, type, ...fields } });
  }

  async removeAddress(id: string, organizationId: string) {
    const record = await (this.prisma as any).orgAddress.findFirst({ where: { id, organizationId } });
    if (!record) throw new NotFoundException('Address not found');
    return (this.prisma as any).orgAddress.delete({ where: { id } });
  }

  // ── Contacts ──────────────────────────────────────────────────

  async listContacts(organizationId: string) {
    return (this.prisma as any).orgContact.findMany({
      where: { organizationId },
      orderBy: { role: 'asc' },
    });
  }

  async upsertContact(organizationId: string, dto: any) {
    const d = dto ?? {};
    const role = oneOf(d.role, CONTACT_ROLES, 'Função do contacto');
    const fields = {
      name: required(plain(d.name, 'Nome'), 'Nome', 200),
      title: text(plain(d.title, 'Cargo'), 200),
      email: email(d.email, 'Email'),
      phone: text(plain(d.phone, 'Telefone'), 40),
      isPrimary: d.isPrimary === undefined || d.isPrimary === null ? false : boolStrict(d.isPrimary, 'Principal'),
    };
    const existing = await (this.prisma as any).orgContact.findFirst({
      where: { organizationId, role },
    });
    if (existing) {
      return (this.prisma as any).orgContact.update({ where: { id: existing.id }, data: fields });
    }
    return (this.prisma as any).orgContact.create({ data: { organizationId, role, ...fields } });
  }

  async removeContact(id: string, organizationId: string) {
    const record = await (this.prisma as any).orgContact.findFirst({ where: { id, organizationId } });
    if (!record) throw new NotFoundException('Contact not found');
    return (this.prisma as any).orgContact.delete({ where: { id } });
  }
}
