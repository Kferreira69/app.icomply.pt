import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { parseEncryptionKey, seal } from '../common/crypto/secret-box';
import { PrismaService } from '../common/prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import { UpsertIntegrationDto } from './dto/upsert-integration.dto';
import { Prisma } from '../generated/prisma/client';

/** What may be said about an integration: everything but its credentials. */
const PUBLIC_COLUMNS = {
  id: true, orgId: true, key: true, displayName: true, category: true, isConnected: true,
  settings: true, lastTestedAt: true, createdAt: true, updatedAt: true,
} as const;

@Injectable()
export class IntegrationHubService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /** Credentials as they are written: encrypted for this organisation. Nothing in the app reads them back. */
  private sealed(orgId: string, credentials: unknown): Prisma.InputJsonValue | undefined {
    if (credentials === undefined || credentials === null) return undefined;
    const key = parseEncryptionKey(this.config.get<string>('APP_ENCRYPTION_KEY'));
    if (!key) throw new ServiceUnavailableException('APP_ENCRYPTION_KEY em falta');
    return { sealed: seal(key, JSON.stringify(credentials), orgId) };
  }

  findAll(orgId: string) {
    return this.prisma.platformIntegration.findMany({
      where: { orgId },
      orderBy: [{ isConnected: 'desc' }, { displayName: 'asc' }],
      select: PUBLIC_COLUMNS,
    });
  }

  async upsert(orgId: string, dto: UpsertIntegrationDto) {
    const credentials = this.sealed(orgId, dto.credentials);
    return this.prisma.platformIntegration.upsert({
      select: PUBLIC_COLUMNS,
      where: { orgId_key: { orgId, key: dto.key } },
      create: {
        orgId,
        key:         dto.key,
        displayName: dto.displayName,
        category:    dto.category,
        isConnected: dto.isConnected,
        credentials,
        settings:    dto.settings    as any,
      },
      update: {
        displayName: dto.displayName,
        category:    dto.category,
        isConnected: dto.isConnected,
        credentials,
        settings:    dto.settings    as any,
      },
    });
  }

  async connect(orgId: string, key: string) {
    const integration = await this.prisma.platformIntegration.findUnique({
      where: { orgId_key: { orgId, key } },
    });
    if (!integration) throw new NotFoundException('Integration not found');
    return this.prisma.platformIntegration.update({
      where: { orgId_key: { orgId, key } },
      data: { isConnected: true, lastTestedAt: new Date() },
      select: PUBLIC_COLUMNS,
    });
  }

  async disconnect(orgId: string, key: string) {
    const integration = await this.prisma.platformIntegration.findUnique({
      where: { orgId_key: { orgId, key } },
    });
    if (!integration) throw new NotFoundException('Integration not found');
    return this.prisma.platformIntegration.update({
      where: { orgId_key: { orgId, key } },
      data: { isConnected: false, credentials: Prisma.DbNull },
      select: PUBLIC_COLUMNS,
    });
  }

  async remove(orgId: string, key: string) {
    return this.prisma.platformIntegration.deleteMany({
      where: { orgId, key },
    });
  }

  getTrutoKey(orgId: string) {
    const globalKey = this.config.get<string>('TRUTO_API_KEY', '');
    return { apiKey: globalKey ? '***configured***' : '', configured: !!globalKey };
  }

  async saveTrutoKey(orgId: string, apiKey: string) {
    const credentials = this.sealed(orgId, { apiKey });
    return this.prisma.platformIntegration.upsert({
      select: PUBLIC_COLUMNS,
      where: { orgId_key: { orgId, key: '__truto_config__' } },
      create: {
        orgId,
        key:         '__truto_config__',
        displayName: 'Truto API Configuration',
        category:    'config',
        credentials,
      },
      update: { credentials },
    });
  }
}
