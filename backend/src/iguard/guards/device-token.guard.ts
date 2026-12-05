import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

/**
 * Authenticates a device agent by `Authorization: Bearer <deviceToken>`, with no user session.
 * Runs before the body is validated, so a caller without a valid token learns nothing about it.
 */
@Injectable()
export class DeviceTokenGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const token = /^Bearer (\S{1,128})$/.exec(request.headers['authorization'] ?? '')?.[1];

    if (!token) {
      throw new UnauthorizedException('Device token missing');
    }

    const device = await this.prisma.deviceAgent.findUnique({
      where: { deviceToken: token },
      select: {
        id: true,
        status: true,
        deviceType: true,
        agentVersion: true,
        osVersion: true,
        organization: { select: { isActive: true } },
      },
    });

    if (!device || !device.organization.isActive) {
      throw new UnauthorizedException('Invalid device token');
    }

    if (device.status === 'REVOKED') {
      throw new UnauthorizedException('Device has been revoked');
    }

    // Attach device to request for use in controller
    const { id, deviceType, agentVersion, osVersion } = device;
    request.device = { id, deviceType, agentVersion, osVersion };
    return true;
  }
}
