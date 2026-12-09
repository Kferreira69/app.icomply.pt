import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { boolStrict, oneOf, required, text } from '../common/utils/input';

export const SSO_PROVIDERS = ['AZURE_AD', 'GOOGLE_WORKSPACE', 'OKTA', 'SAML', 'OIDC'] as const;

@Injectable()
export class SsoService {
  constructor(private prisma: PrismaService) {}

  async getConfig(organizationId: string) {
    const config = await (this.prisma as any).ssoConfig.findUnique({
      where: { organizationId },
    });
    if (!config) return { isActive: false, provider: null };
    return this.masked(config);
  }

  // Never return clientId/secret in full — return masked version (the same for what a save answers).
  private masked(config: any) {
    return { ...config, clientId: config.clientId ? `${config.clientId.slice(0, 4)}****` : null };
  }

  // The domain is what the identity provider is matched on: a bare host name, in lower case.
  private domain(v: unknown) {
    const domain = text(v, 253)?.toLowerCase().replace(/\.$/, '') ?? null;
    if (domain && !/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) {
      throw new BadRequestException('Domínio inválido (use por exemplo empresa.pt, sem http:// nem caminho)');
    }
    return domain;
  }

  // Only these fields can be written from the request body; organizationId, id and anything else are ignored.
  private configChanges(dto: any) {
    const data: any = {};
    if (dto?.provider !== undefined) data.provider = oneOf(dto.provider, SSO_PROVIDERS, 'Fornecedor SSO');
    if (dto?.clientId !== undefined) data.clientId = text(dto.clientId, 300);
    if (dto?.tenantId !== undefined) data.tenantId = text(dto.tenantId, 300);
    if (dto?.domain !== undefined) data.domain = this.domain(dto.domain);
    if (dto?.isActive !== undefined) data.isActive = boolStrict(dto.isActive, 'isActive');
    if (dto?.metadata !== undefined) data.metadata = this.metadata(dto.metadata);
    return data;
  }

  // The page sends the IdP metadata URL/XML as a string; objects are accepted too. Size-capped.
  private metadata(v: unknown) {
    if (v === null || v === '') return Prisma.DbNull;
    // Federation metadata XML from identity providers is often large.
    const size = typeof v === 'string' ? v.length : JSON.stringify(v).length;
    if (size > 500_000) throw new BadRequestException('Metadata demasiado grande');
    if (typeof v === 'string') return v;
    if (typeof v === 'object' && !Array.isArray(v)) {
      return v as Prisma.InputJsonValue;
    }
    throw new BadRequestException('Metadata inválido');
  }

  async upsertConfig(organizationId: string, dto: any) {
    const changes = this.configChanges(dto);
    const existing = await (this.prisma as any).ssoConfig.findUnique({ where: { organizationId } });
    if (!existing) required(dto?.provider, 'Fornecedor SSO', 50);
    const { metadata, ...rest } = changes;
    const saved = await (this.prisma as any).ssoConfig.upsert({
      where:  { organizationId },
      create: { ...rest, ...(metadata === Prisma.DbNull ? {} : metadata !== undefined ? { metadata } : {}), organizationId },
      update: changes,
    });
    return this.masked(saved);
  }

  async testConnection(organizationId: string): Promise<{ success: boolean; message: string }> {
    const config = await (this.prisma as any).ssoConfig.findUnique({ where: { organizationId } });
    if (!config || !config.isActive) return { success: false, message: 'SSO not configured' };

    // Minimal connectivity test — just validates config presence
    // Real OAuth2/SAML test would require calling the IdP discovery endpoint
    const hasRequiredFields = config.provider && (config.clientId || config.tenantId || config.domain);
    return {
      success: !!hasRequiredFields,
      message: hasRequiredFields ? 'SSO configuration looks valid' : 'Missing required SSO fields',
    };
  }

  async disable(organizationId: string) {
    const config = await (this.prisma as any).ssoConfig.findUnique({ where: { organizationId } });
    if (!config) throw new NotFoundException('SSO config not found');
    return (this.prisma as any).ssoConfig.update({
      where: { organizationId },
      data: { isActive: false },
    });
  }
}
