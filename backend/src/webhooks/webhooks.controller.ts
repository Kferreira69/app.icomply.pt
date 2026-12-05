import { Controller, Get, Post, Put, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { RequireModule } from '../permissions/require-module.decorator';
import { WebhooksService } from './webhooks.service';
import { PermissionsService } from '../permissions/permissions.service';

@ApiTags('Webhooks')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('webhooks')
export class WebhooksController {
  constructor(private svc: WebhooksService, private permissions: PermissionsService) {}

  @Get('events')
  @RequireModule('settings', 1)
  @ApiOperation({ summary: 'List available webhook event types' })
  getEvents() {
    return this.svc.getEventList();
  }

  @Get('features')
  @RequireModule('settings', 1)
  @ApiOperation({ summary: 'Whether deliveries are active (API Access add-on)' })
  features(@CurrentUser('organizationId') orgId: string) {
    return this.svc.features(orgId);
  }

  @Get()
  @RequireModule('settings', 1)
  @ApiOperation({ summary: 'List webhooks for current org' })
  async list(@CurrentUser('organizationId') orgId: string, @CurrentUser('id') userId: string) {
    const levels = await this.permissions.getUserPermissions(userId);
    return this.svc.list(orgId, (levels.settings ?? 0) >= 2);
  }

  @Post()
  @RequireModule('settings', 2)
  @ApiOperation({ summary: 'Create a webhook endpoint' })
  create(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: any,
  ) {
    return this.svc.create(orgId, userId, dto);
  }

  @Put(':id')
  @RequireModule('settings', 2)
  @ApiOperation({ summary: 'Update a webhook' })
  update(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @Body() dto: any,
  ) {
    return this.svc.update(id, orgId, dto);
  }

  @Delete(':id')
  @RequireModule('settings', 2)
  @ApiOperation({ summary: 'Delete a webhook' })
  remove(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
  ) {
    return this.svc.remove(id, orgId);
  }
}
