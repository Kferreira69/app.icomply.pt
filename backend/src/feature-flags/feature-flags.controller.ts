import { Controller, Get, Patch, Body, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../generated/prisma/client';
import { FeatureFlagsService } from './feature-flags.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { assertPlatformAdmin } from '../common/platform-admin';

@UseGuards(JwtAuthGuard)
@Controller('feature-flags')
export class FeatureFlagsController {
  constructor(private readonly svc: FeatureFlagsService, private readonly prisma: PrismaService) {}

  /** Public-facing: returns { key -> requiredPlan } map (no superadmin check) */
  @Get('public')
  getPublic() {
    return this.svc.getPublic();
  }

  /** Superadmin: full list with all fields */
  @Get()
  @Roles(UserRole.SUPER_ADMIN)
  async listAll(@CurrentUser('id') userId: string) {
    await assertPlatformAdmin(this.prisma, userId);
    return this.svc.listAll();
  }

  /** Superadmin: update a single flag */
  @Patch(':key')
  @Roles(UserRole.SUPER_ADMIN)
  async update(
    @CurrentUser('id') userId: string,
    @Param('key') key: string,
    @Body() body: { requiredPlan?: string; isActive?: boolean; label?: string; description?: string },
  ) {
    await assertPlatformAdmin(this.prisma, userId);
    return this.svc.updateFlag(key, body);
  }

  /** Superadmin: bulk update plan assignments */
  @Patch()
  @Roles(UserRole.SUPER_ADMIN)
  async bulkUpdate(@CurrentUser('id') userId: string, @Body() body: { updates: { key: string; requiredPlan: string }[] }) {
    await assertPlatformAdmin(this.prisma, userId);
    return this.svc.bulkUpdate(body.updates);
  }
}
