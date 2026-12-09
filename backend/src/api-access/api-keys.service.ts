import {
  BadRequestException, ForbiddenException, HttpException, HttpStatus, Inject, Injectable,
  NotFoundException, UnauthorizedException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma/prisma.service';
import { REDIS_CLIENT } from '../common/redis/redis.module';
import { date, intBetween, required, textList } from '../common/utils/input';
import { LicensingService } from '../licensing/licensing.service';
import { API_ACCESS_ADDON_KEY } from '../webhooks/webhooks.service';
import {
  API_SCOPES, DEFAULT_RATE_PER_MINUTE, KEY_START, MAX_ACTIVE_KEYS, MAX_RATE_PER_MINUTE,
  REQUEST_LOG_DAYS, hashKey, newKey,
} from './api-access.rules';

const NO_ADDON = 'Disponível com o add-on API Access.';
// The roles that can create keys (the controller asks for an administrator).
const KEY_WRITER_ROLES = ['ADMIN', 'SUPER_ADMIN'];

// The digest never leaves the server.
const PUBLIC_FIELDS = {
  id: true, name: true, prefix: true, scopes: true, ratePerMinute: true, expiresAt: true,
  revokedAt: true, lastUsedAt: true, requestCount: true, createdAt: true, createdById: true,
} as const;

@Injectable()
export class ApiKeysService {
  constructor(
    private prisma: PrismaService,
    private licensing: LicensingService,
    @Inject(REDIS_CLIENT) private redis: any,
  ) {}

  private hasAddon(organizationId: string) {
    return this.licensing.hasActiveAddon(organizationId, API_ACCESS_ADDON_KEY);
  }

  async features(organizationId: string) {
    return { addon: await this.hasAddon(organizationId), scopes: API_SCOPES };
  }

  list(organizationId: string) {
    return (this.prisma as any).apiKey.findMany({
      where: { organizationId },
      select: PUBLIC_FIELDS,
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(organizationId: string, userId: string, dto: any) {
    if (!(await this.hasAddon(organizationId))) throw new ForbiddenException(NO_ADDON);

    const name = required(dto?.name, 'Nome', 100);
    const scopes = [...new Set(textList(dto?.scopes, 'Permissões', API_SCOPES.length, 40))];
    const unknown = scopes.filter((s) => !(API_SCOPES as readonly string[]).includes(s));
    if (!scopes.length || unknown.length) throw new BadRequestException('Escolha pelo menos uma permissão válida');
    const expiresAt = date(dto?.expiresAt, 'Data de validade');
    if (expiresAt && expiresAt.getTime() <= Date.now()) throw new BadRequestException('A data de validade tem de ser futura');
    const ratePerMinute = dto?.ratePerMinute === undefined || dto.ratePerMinute === ''
      ? DEFAULT_RATE_PER_MINUTE
      : intBetween(dto.ratePerMinute, 1, MAX_RATE_PER_MINUTE, 'Pedidos por minuto');

    const active = await (this.prisma as any).apiKey.count({ where: { organizationId, revokedAt: null } });
    if (active >= MAX_ACTIVE_KEYS) throw new BadRequestException(`No máximo ${MAX_ACTIVE_KEYS} chaves ativas; revogue uma`);

    const key = newKey();
    const created = await (this.prisma as any).apiKey.create({
      data: {
        organizationId, name, scopes, expiresAt, ratePerMinute, createdById: userId,
        prefix: key.slice(0, 12), keyHash: hashKey(key),
      },
      select: PUBLIC_FIELDS,
    });
    // The only time the key itself is returned.
    return { ...created, key };
  }

  /** Revoking stays available without the add-on. The record is kept. */
  async revoke(organizationId: string, id: string, userId: string) {
    const found = await (this.prisma as any).apiKey.findFirst({ where: { id, organizationId } });
    if (!found) throw new NotFoundException('Chave não encontrada');
    if (found.revokedAt) return { id, revokedAt: found.revokedAt };
    return (this.prisma as any).apiKey.update({
      where: { id },
      data: { revokedAt: new Date(), revokedById: userId },
      select: PUBLIC_FIELDS,
    });
  }

  async requests(organizationId: string, id: string) {
    const found = await (this.prisma as any).apiKey.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!found) throw new NotFoundException('Chave não encontrada');
    return (this.prisma as any).apiKeyRequest.findMany({
      where: { apiKeyId: id },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { id: true, method: true, path: true, status: true, createdAt: true },
    });
  }

  // ── Use of a key ──────────────────────────────────────────────

  async identify(raw: string | undefined) {
    const refused = new UnauthorizedException('Chave de API inválida, revogada ou expirada');
    if (!raw || !raw.startsWith(KEY_START) || raw.length > 100) throw refused;
    const key = await (this.prisma as any).apiKey.findUnique({ where: { keyHash: hashKey(raw) } });
    if (!key || key.revokedAt || (key.expiresAt && key.expiresAt.getTime() <= Date.now())) throw refused;
    return key;
  }

  async assertUsable(key: { id: string; organizationId: string; ratePerMinute: number }) {
    const minute = Math.floor(Date.now() / 60_000);
    const counter = `apikey:${key.id}:${minute}`;
    const used = await this.redis.incr(counter);
    if (used === 1) await this.redis.pexpire(counter, 120_000);
    if (used > key.ratePerMinute) {
      throw new HttpException(`Limite de ${key.ratePerMinute} pedidos por minuto atingido`, HttpStatus.TOO_MANY_REQUESTS);
    }
    if (!(await this.hasAddon(key.organizationId))) throw new ForbiddenException(NO_ADDON);
  }

  /**
   * Writing is done in the name of whoever created the key, who has to still be an active user and still able to
   * create keys (an administrator): a key does not keep writing for someone who has since lost that role.
   */
  async assertAuthor(key: { organizationId: string; createdById: string }) {
    const author = await this.prisma.user.findFirst({
      where: { id: key.createdById, organizationId: key.organizationId, status: 'ACTIVE' as any, role: { in: KEY_WRITER_ROLES as any } },
      select: { id: true },
    });
    if (!author) throw new ForbiddenException('Quem criou esta chave já não está ativo ou já não é administrador: crie uma chave nova para escrever');
  }

  async record(apiKeyId: string, method: string, path: string, status: number) {
    await (this.prisma as any).apiKeyRequest.create({ data: { apiKeyId, method, path: path.slice(0, 200), status } });
    await (this.prisma as any).apiKey.update({
      where: { id: apiKeyId },
      data: { lastUsedAt: new Date(), requestCount: { increment: 1 } },
    });
  }

  @Cron('45 3 * * *')
  prune() {
    return (this.prisma as any).apiKeyRequest.deleteMany({
      where: { createdAt: { lt: new Date(Date.now() - REQUEST_LOG_DAYS * 24 * 60 * 60 * 1000) } },
    });
  }
}
