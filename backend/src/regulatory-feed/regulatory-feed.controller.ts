import { Body, Controller, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { RequireModule } from '../permissions/require-module.decorator';
import { RegulatoryFeedService } from './regulatory-feed.service';
import { RequireFeature } from '../licensing/require-feature.decorator';

@ApiTags('Regulatory Feed')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequireFeature('regulatory_change')
@Controller('regulatory-feed')
export class RegulatoryFeedController {
  constructor(private readonly service: RegulatoryFeedService) {}

  @Get()
  @RequireModule('regulatoryChange', 1)
  list(@CurrentUser('organizationId') orgId: string) {
    return this.service.list(orgId);
  }

  @Get('features')
  @RequireModule('regulatoryChange', 1)
  @ApiOperation({ summary: 'Add-on state, what is followed and the state of each source' })
  features(@CurrentUser('organizationId') orgId: string) {
    return this.service.features(orgId);
  }

  @Get('unread-count')
  @RequireModule('regulatoryChange', 1)
  unreadCount(@CurrentUser('organizationId') orgId: string) {
    return this.service.unreadCount(orgId);
  }

  @Put('watch')
  @RequireModule('regulatoryChange', 2)
  @ApiOperation({ summary: 'Topics, sources and daily alerts (add-on)' })
  saveWatch(@Body() dto: any, @CurrentUser() user: any) {
    return this.service.saveWatch(user, dto);
  }

  @Post('refresh')
  @RequireModule('regulatoryChange', 2)
  @ApiOperation({ summary: 'Read the sources now (add-on)' })
  refresh(@CurrentUser('organizationId') orgId: string) {
    return this.service.refresh(orgId);
  }

  @Get('task-options')
  @RequireModule('tasks', 2)
  taskOptions(@CurrentUser('organizationId') orgId: string) {
    return this.service.taskOptions(orgId);
  }

  @Put('read-all')
  @RequireModule('regulatoryChange', 1)
  markAllRead(@CurrentUser() user: any) {
    return this.service.markAllRead(user);
  }

  @Put(':id/read')
  @RequireModule('regulatoryChange', 1)
  markRead(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.markRead(user, id);
  }

  @Put(':id/archive')
  @RequireModule('regulatoryChange', 1)
  @ApiOperation({ summary: 'Set a publication aside, or bring it back' })
  setArchived(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: any) {
    return this.service.setArchived(user, id, dto);
  }

  @Post(':id/change')
  @RequireModule('regulatoryChange', 2)
  @ApiOperation({ summary: 'Put a publication in the register of changes (add-on)' })
  registerChange(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.registerChange(user, id);
  }

  @Post(':id/task')
  @RequireModule('tasks', 2)
  @ApiOperation({ summary: 'Create a task from a publication (add-on)' })
  createTask(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: any) {
    return this.service.createTask(user, id, dto);
  }
}
