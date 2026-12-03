import { ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../common/prisma/prisma.service';
import { LicenceAccess, licenceAccess, requestAllowed } from './collection';

const PLATFORM_ORG = 'contemporary constellation';
const CACHE_MS = 30_000;

/**
 * Applies what the licence allows. Off unless LICENCE_ENFORCEMENT=1, so that the operator can first check which
 * customers are suspended or cancelled in each environment. The platform's own organisation and demonstration
 * organisations are never restricted.
 */
@Injectable()
export class LicenceAccessService {
  private cache = new Map<string, { access: LicenceAccess & { status: string | null }; until: number }>();

  constructor(private prisma: PrismaService, private config: ConfigService) {}

  enforced() {
    return this.config.get<string>('LICENCE_ENFORCEMENT') === '1';
  }

  invalidate(organizationId: string) {
    this.cache.delete(organizationId);
  }

  async accessFor(organizationId: string): Promise<LicenceAccess & { status: string | null }> {
    const hit = this.cache.get(organizationId);
    if (hit && hit.until > Date.now()) return hit.access;

    const org = await (this.prisma as any).organization.findUnique({
      where: { id: organizationId },
      select: { name: true, isDemoMode: true, license: { select: { status: true, pastDueSince: true } } },
    });
    const exempt = !org || org.isDemoMode || org.name.toLowerCase().includes(PLATFORM_ORG);
    const access = {
      ...(exempt ? { level: 'FULL' as const, reason: null } : licenceAccess(org.license)),
      status: org?.license?.status ?? null,
    };
    this.cache.set(organizationId, { access, until: Date.now() + CACHE_MS });
    return access;
  }

  async assertAllowed(organizationId: string, method: string, url: string) {
    if (!this.enforced()) return;
    const { level } = await this.accessFor(organizationId);
    if (requestAllowed(level, method, url)) return;
    throw new ForbiddenException(
      level === 'READ_ONLY'
        ? 'A licença está em modo de só leitura por falta de pagamento. Regularize em Definições → Faturação.'
        : 'O acesso está suspenso. Veja Definições → Faturação ou contacte o suporte.',
    );
  }
}
