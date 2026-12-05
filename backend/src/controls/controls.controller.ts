import { Controller, Get, Patch, Param, Query, Body } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { ControlsService } from './controls.service';
import { ControlStatus, UserRole } from '../generated/prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Controls')
@ApiBearerAuth('JWT')
@Controller('controls')
export class ControlsController {
  constructor(private service: ControlsService) {}

  @Get()
  @ApiOperation({ summary: 'List controls (optionally filtered by framework)' })
  findAll(
    @CurrentUser('organizationId') organizationId: string,
    @Query('frameworkId') frameworkId?: string,
    @Query('status') status?: ControlStatus,
  ) {
    return this.service.findAll(organizationId, frameworkId, status);
  }

  @Get(':id')
  findOne(@CurrentUser('organizationId') organizationId: string, @Param('id') id: string) {
    return this.service.findOne(organizationId, id);
  }

  // Reading the control catalogue is fine for any authenticated user; the status
  // belongs to the shared record and is only changed from the platform backoffice.
  @Patch(':id/status')
  @Roles(UserRole.SUPER_ADMIN)
  updateStatus(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body('status') status: ControlStatus,
  ) {
    return this.service.updateStatus(userId, id, status);
  }
}
