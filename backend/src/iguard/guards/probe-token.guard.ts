import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

/**
 * Authenticates a network probe by `Authorization: Bearer <probeToken>`. It runs before the body is validated, so a
 * caller without a valid token learns nothing about the expected payload. The token is never put on the request or
 * in a message: only the probe id goes on.
 */
@Injectable()
export class ProbeTokenGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const token = /^Bearer (\S{1,128})$/.exec(request.headers['authorization'] ?? '')?.[1];

    const probe = token
      ? await this.prisma.networkProbe.findUnique({
          where: { probeToken: token },
          select: { id: true, status: true, lastScannedAt: true, organization: { select: { isActive: true } } },
        })
      : null;

    // A probe is created INACTIVE and its first report activates it; INACTIVE after having reported means switched off.
    const switchedOff = probe?.status === 'INACTIVE' && probe.lastScannedAt !== null;
    if (!probe || switchedOff || !probe.organization.isActive) {
      throw new UnauthorizedException('Invalid or inactive probe token');
    }

    request.probe = { id: probe.id };
    return true;
  }
}
