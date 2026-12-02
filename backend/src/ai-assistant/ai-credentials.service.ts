import {
  BadGatewayException, BadRequestException, Injectable, Logger, ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../common/prisma/prisma.service';
import { open, parseEncryptionKey, seal } from '../common/crypto/secret-box';
import type { AiProviderId, SaveAiKeyDto } from './dto/ai-key.dto';
import { syncAiCopilotPrice } from '../licensing/ai-copilot-price';

export interface OwnAiCredential { provider: AiProviderId; apiKey: string; model: string | null }

const PROVIDER_NAME: Record<AiProviderId, string> = { ANTHROPIC: 'Anthropic', OPENAI: 'OpenAI' };

/**
 * Each organisation's own AI API key: its usage is billed to the customer's account at the provider.
 * The key is stored encrypted, never returned by the API (only its last 4 characters) and never logged.
 */
@Injectable()
export class AiCredentialsService {
  private readonly logger = new Logger(AiCredentialsService.name);

  constructor(private prisma: PrismaService, private config: ConfigService) {}

  private encryptionKey() { return parseEncryptionKey(this.config.get<string>('APP_ENCRYPTION_KEY')); }

  /** What the settings screen shows. */
  async status(organizationId: string) {
    const row = await (this.prisma as any).orgAiCredential.findUnique({ where: { organizationId } });
    const platformAvailable = !!(this.config.get('ANTHROPIC_API_KEY') || this.config.get('OPENAI_API_KEY'));
    return {
      source: row ? 'OWN' : platformAvailable ? 'PLATFORM' : 'NONE',
      provider: (row?.provider as AiProviderId | undefined) ?? null,
      last4: (row?.keyLast4 as string | undefined) ?? null,
      model: (row?.model as string | undefined) ?? null,
      updatedAt: row?.updatedAt ?? null,
      canStore: !!this.encryptionKey(), // false until the server has APP_ENCRYPTION_KEY
      platformAvailable,
    };
  }

  /** Asks the provider whether the key works (listing models is free), then stores it encrypted. */
  async save(organizationId: string, userId: string, dto: SaveAiKeyDto) {
    const key = this.encryptionKey();
    if (!key) throw new ServiceUnavailableException('Este servidor ainda não está preparado para guardar chaves. Contacte o suporte.');
    await this.verify(dto.provider, dto.apiKey);
    const data = {
      provider: dto.provider,
      apiKeyEnc: seal(key, dto.apiKey, organizationId),
      keyLast4: dto.apiKey.slice(-4),
      model: dto.model || null,
      updatedById: userId,
    };
    await (this.prisma as any).orgAiCredential.upsert({
      where: { organizationId }, create: { organizationId, ...data }, update: data,
    });
    this.logger.log(`own AI key saved for organisation ${organizationId} (${dto.provider})`);
    await this.syncPrice(organizationId, true);
    return this.status(organizationId);
  }

  async remove(organizationId: string) {
    await (this.prisma as any).orgAiCredential.deleteMany({ where: { organizationId } });
    await this.syncPrice(organizationId, false);
    return this.status(organizationId);
  }

  /**
   * The organisation's key ready to use, or null if it has none. If it has one that cannot be read, this fails:
   * falling back to the platform's key would send the data and the cost somewhere the customer did not choose.
   */
  async resolve(organizationId: string): Promise<OwnAiCredential | null> {
    const row = await (this.prisma as any).orgAiCredential.findUnique({ where: { organizationId } });
    if (!row) return null;
    const key = this.encryptionKey();
    try {
      if (!key) throw new Error('APP_ENCRYPTION_KEY em falta');
      return { provider: row.provider, apiKey: open(key, row.apiKeyEnc, organizationId), model: row.model ?? null };
    } catch (err) {
      this.logger.error(`own AI key of organisation ${organizationId} cannot be read: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Não foi possível ler a chave de IA da organização. O administrador deve voltar a introduzi-la.');
    }
  }

  /** The key is already saved or removed: a billing hiccup must not undo that, but it must be seen. */
  private async syncPrice(organizationId: string, hasOwnKey: boolean) {
    try {
      await syncAiCopilotPrice(this.prisma as any, organizationId, hasOwnKey);
    } catch (err) {
      this.logger.error(`AI Copilot price of organisation ${organizationId} not updated: ${(err as Error).message}`);
    }
  }

  private async verify(provider: AiProviderId, apiKey: string) {
    const request = provider === 'ANTHROPIC'
      ? { url: 'https://api.anthropic.com/v1/models', headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' } }
      : { url: 'https://api.openai.com/v1/models', headers: { authorization: `Bearer ${apiKey}` } };
    let status: number;
    try {
      status = (await fetch(request.url, { headers: request.headers as Record<string, string>, signal: AbortSignal.timeout(15000) })).status;
    } catch {
      throw new BadGatewayException(`Não foi possível contactar a ${PROVIDER_NAME[provider]}. Tente outra vez.`);
    }
    if (status === 401 || status === 403) throw new BadRequestException(`A ${PROVIDER_NAME[provider]} recusou esta chave.`);
    if (status >= 400) throw new BadGatewayException(`A ${PROVIDER_NAME[provider]} não validou a chave (erro ${status}).`);
  }
}
