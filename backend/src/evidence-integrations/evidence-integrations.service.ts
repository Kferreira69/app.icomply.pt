import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { open, parseEncryptionKey, seal } from '../common/crypto/secret-box';
import { PrismaService } from '../common/prisma/prisma.service';
import { isUniqueClash } from '../common/utils/reference';
import { EvidenceProvider, SyncStatus, EvidenceStatus } from '../generated/prisma/client';
import { eventKey } from './event-key';
import { CreateIntegrationDto } from './dto/create-integration.dto';
import { UpdateIntegrationDto } from './dto/update-integration.dto';
import { fetchGitHubAuditLog, EvidenceItem } from './providers/github.provider';
import { fetchAwsCloudTrailEvents } from './providers/aws-cloudtrail.provider';
import { fetchAzureAdAuditLogs } from './providers/azure-ad.provider';
import { GcpAuditProvider } from './providers/gcp-audit.provider';

// What is sent instead of a stored secret. Receiving it back means "keep what is stored".
export const SECRET_MASK = '•'.repeat(8);

// Only these configuration keys are shown; every other one is treated as a secret.
const VISIBLE_CONFIG_KEYS = ['org', 'limit', 'region', 'trailArn', 'tenantId', 'clientId', 'projectId', 'url', 'accessKeyId'];

// Marks a stored value as encrypted. Values saved before encryption have no mark and are read as they are.
const SEALED = 'enc:';

function masked<T extends { config?: unknown }>(integration: T): T {
  const config = integration?.config;
  if (!config || typeof config !== 'object') return integration;
  const entries = Object.entries(config).map(([key, value]) =>
    [key, VISIBLE_CONFIG_KEYS.includes(key) || value === '' || value === null ? value : SECRET_MASK]);
  return { ...integration, config: Object.fromEntries(entries) };
}

function withStoredSecrets(incoming: Record<string, any>, stored: Record<string, any>) {
  const entries = Object.entries(incoming).flatMap(([key, value]) => {
    if (value !== SECRET_MASK) return [[key, value]];
    return stored[key] === undefined ? [] : [[key, stored[key]]];
  });
  return Object.fromEntries(entries);
}

@Injectable()
export class EvidenceIntegrationsService {
  private readonly gcpProvider = new GcpAuditProvider();

  constructor(private readonly prisma: PrismaService, private readonly env: ConfigService) {}

  // ── Secrets at rest ─────────────────────────────────────────────

  private encryptionKey(): Buffer {
    const key = parseEncryptionKey(this.env.get<string>('APP_ENCRYPTION_KEY'));
    if (!key) throw new ServiceUnavailableException('APP_ENCRYPTION_KEY em falta');
    return key;
  }

  /** The configuration as it is written: every secret value encrypted for this organisation. */
  private protect(config: Record<string, any>, organizationId: string): Record<string, any> {
    return Object.fromEntries(Object.entries(config).map(([name, value]) => {
      if (VISIBLE_CONFIG_KEYS.includes(name) || value === '' || value === null || value === undefined) return [name, value];
      return [name, SEALED + seal(this.encryptionKey(), JSON.stringify(value), organizationId)];
    }));
  }

  /** The configuration as the providers need it. */
  private reveal(config: Record<string, any>, organizationId: string): Record<string, any> {
    return Object.fromEntries(Object.entries(config).map(([name, value]) => {
      if (VISIBLE_CONFIG_KEYS.includes(name) || typeof value !== 'string' || !value.startsWith(SEALED)) return [name, value];
      return [name, JSON.parse(open(this.encryptionKey(), value.slice(SEALED.length), organizationId))];
    }));
  }

  // ── CRUD ────────────────────────────────────────────────────────

  async create(organizationId: string, dto: CreateIntegrationDto) {
    return masked(await this.prisma.evidenceIntegration.create({
      data: {
        organizationId,
        name: dto.name,
        provider: dto.provider,
        config: this.protect(withStoredSecrets(dto.config, {}), organizationId),
        description: dto.description,
        isActive: dto.isActive ?? true,
      },
    }));
  }

  async findAll(organizationId: string) {
    const integrations = await this.prisma.evidenceIntegration.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      include: {
        syncLogs: {
          orderBy: { startedAt: 'desc' },
          take: 1,
        },
      },
    });
    return integrations.map(masked);
  }

  async findOne(id: string, organizationId: string) {
    return masked(await this.owned(id, organizationId));
  }

  /** The record as stored, secrets included: for use inside this service only. */
  private async owned(id: string, organizationId: string) {
    const integration = await this.prisma.evidenceIntegration.findFirst({
      where: { id, organizationId },
      include: {
        syncLogs: {
          orderBy: { startedAt: 'desc' },
          take: 5,
        },
      },
    });
    if (!integration) throw new NotFoundException('Integration not found');
    return integration;
  }

  async update(id: string, organizationId: string, dto: UpdateIntegrationDto) {
    const current = await this.owned(id, organizationId);
    // A stored secret is only carried over while the provider stays the same.
    const stored = dto.provider === undefined || dto.provider === current.provider
      ? ((current.config ?? {}) as Record<string, any>)
      : {};
    // Saving encrypts every secret, including one that was still stored in plain text.
    const config = dto.config === undefined
      ? undefined
      : this.protect(withStoredSecrets(dto.config, this.reveal(stored, organizationId)), organizationId);
    return masked(await this.prisma.evidenceIntegration.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.provider !== undefined && { provider: dto.provider }),
        ...(config !== undefined && { config }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
    }));
  }

  async remove(id: string, organizationId: string) {
    await this.owned(id, organizationId);
    return masked(await this.prisma.evidenceIntegration.delete({ where: { id } }));
  }

  async toggleActive(id: string, organizationId: string) {
    const integration = await this.owned(id, organizationId);
    return masked(await this.prisma.evidenceIntegration.update({
      where: { id },
      data: { isActive: !integration.isActive },
    }));
  }

  // ── Sync ────────────────────────────────────────────────────────

  async runSync(id: string, organizationId: string) {
    const integration = await this.owned(id, organizationId);

    // Create sync log with RUNNING status
    const syncLog = await this.prisma.integrationSyncLog.create({
      data: {
        integrationId: id,
        status: SyncStatus.RUNNING,
      },
    });

    let evidenceItems: EvidenceItem[] = [];
    let error: string | undefined;

    try {
      evidenceItems = await this.fetchFromProvider(
        integration.provider,
        this.reveal((integration.config ?? {}) as Record<string, any>, organizationId),
      );
    } catch (err: any) {
      error = err?.message ?? 'Unknown error during provider fetch';
    }

    let evidencesAdded = 0;
    let alreadyCollected = 0;

    if (!error) {
      try {
        const keys = evidenceItems.map((item) =>
          eventKey(organizationId, integration.provider, item.metadata, item.collectedAt.toISOString()));
        const known = await this.collectedKeys(organizationId, integration.provider, keys);

        for (const [index, item] of evidenceItems.entries()) {
          const dedupKey = keys[index];
          if (known.has(dedupKey)) {
            alreadyCollected++;
            continue;
          }
          // Use a system placeholder userId — the org's first admin user or a sentinel
          // We store evidence with uploadedById required, so we find or create a system user reference
          const orgUser = await this.prisma.user.findFirst({
            where: { organizationId, status: 'ACTIVE' },
            select: { id: true },
            orderBy: { createdAt: 'asc' },
          });

          if (!orgUser) continue;

          const evidence = {
            data: {
              dedupKey,
              title: item.title.slice(0, 255),
              description: item.description,
              fileName: `auto-collected-${Date.now()}.json`,
              fileSize: Buffer.byteLength(JSON.stringify(item.metadata ?? {})),
              mimeType: 'application/json',
              s3Key: `auto/${organizationId}/${id}/${Date.now()}.json`,
              status: EvidenceStatus.PENDING,
              uploadedById: orgUser.id,
              tags: ['auto-collected', integration.provider.toLowerCase()],
              metadata: {
                source: item.source,
                collectedAt: item.collectedAt.toISOString(),
                integrationId: id,
                provider: integration.provider,
                ...item.metadata,
              },
            },
          };
          try {
            await this.prisma.evidence.create(evidence);
            evidencesAdded++;
          } catch (err) {
            if (!isUniqueClash(err)) throw err;
            alreadyCollected++; // another collection running at the same time stored it
          }
          known.add(dedupKey);
        }
      } catch (err: any) {
        error = err?.message ?? 'Error persisting evidence items';
      }
    }

    const status: SyncStatus = error
      ? SyncStatus.FAILED
      : evidencesAdded + alreadyCollected < evidenceItems.length
        ? SyncStatus.PARTIAL
        : SyncStatus.SUCCESS;

    // Update sync log
    const updatedLog = await this.prisma.integrationSyncLog.update({
      where: { id: syncLog.id },
      data: {
        status,
        evidencesFound: evidenceItems.length,
        evidencesAdded,
        error: error ?? null,
        completedAt: new Date(),
      },
    });

    // Update lastSyncAt on integration
    await this.prisma.evidenceIntegration.update({
      where: { id },
      data: { lastSyncAt: new Date() },
    });

    return updatedLog;
  }

  /** Which of these events the organisation already has. */
  private async collectedKeys(organizationId: string, provider: EvidenceProvider, keys: string[]): Promise<Set<string>> {
    if (!keys.length) return new Set();
    const kept = await this.prisma.evidence.findMany({
      where: { dedupKey: { in: keys } },
      select: { dedupKey: true },
    });
    // Evidence collected before the key existed is recognised by the details stored with it.
    const unkeyed = await this.prisma.evidence.findMany({
      where: {
        dedupKey: null,
        uploadedBy: { organizationId },
        tags: { hasEvery: ['auto-collected', provider.toLowerCase()] },
      },
      select: { metadata: true },
      orderBy: { createdAt: 'desc' },
      take: 5000,
    });
    return new Set([
      ...kept.map((e) => e.dedupKey),
      ...unkeyed.map((e: any) => eventKey(organizationId, provider, e.metadata, e.metadata?.collectedAt)),
    ]);
  }

  async runAllActive(organizationId: string) {
    const integrations = await this.prisma.evidenceIntegration.findMany({
      where: { organizationId, isActive: true },
    });

    const results = await Promise.allSettled(
      integrations.map((integration) => this.runSync(integration.id, organizationId)),
    );

    return results.map((result, index) => ({
      integrationId: integrations[index].id,
      integrationName: integrations[index].name,
      result: result.status === 'fulfilled' ? result.value : { error: String((result as PromiseRejectedResult).reason) },
    }));
  }

  getSyncLogs(integrationId: string, organizationId: string) {
    // Verify ownership first
    return this.prisma.evidenceIntegration
      .findFirst({ where: { id: integrationId, organizationId } })
      .then((integration) => {
        if (!integration) throw new NotFoundException('Integration not found');
        return this.prisma.integrationSyncLog.findMany({
          where: { integrationId },
          orderBy: { startedAt: 'desc' },
          take: 20,
        });
      });
  }

  // ── Provider dispatch ───────────────────────────────────────────

  private async fetchFromProvider(
    provider: EvidenceProvider,
    config: Record<string, any>,
  ): Promise<EvidenceItem[]> {
    switch (provider) {
      case EvidenceProvider.GITHUB:
        return fetchGitHubAuditLog(config as any);

      case EvidenceProvider.AWS_CLOUDTRAIL:
        return fetchAwsCloudTrailEvents(config as any);

      case EvidenceProvider.AZURE_AD:
        return fetchAzureAdAuditLogs(config as any);

      case EvidenceProvider.GCP_AUDIT:
        return this.gcpProvider.collect(config as any);

      case EvidenceProvider.MANUAL_API:
        // Manual API — returns empty, evidence added manually
        return [];

      default:
        return [];
    }
  }
}
