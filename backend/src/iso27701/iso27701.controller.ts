import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Iso27701Service } from './iso27701.service';
import { Iso27701RegistersService } from './iso27701-registers.service';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { RequireModule } from '../permissions/require-module.decorator';
import { RequireFeature } from '../licensing/require-feature.decorator';

@ApiTags('ISO 27701')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequireFeature('iso27701')
@Controller('iso27701')
export class Iso27701Controller {
  constructor(
    private readonly service: Iso27701Service,
    private readonly registers: Iso27701RegistersService,
  ) {}

  @Get('dashboard')
  @RequireModule('iso27701', 1)
  getDashboard(@CurrentUser() user: any) {
    return this.service.getDashboard(user.organizationId);
  }

  @Patch('controls/:controlCode')
  @RequireModule('iso27701', 2)
  updateControl(
    @Param('controlCode') code: string,
    @Body() data: any,
    @CurrentUser() user: any,
  ) {
    return this.service.updateControl(user.organizationId, code, data);
  }

  @Patch('controls')
  @RequireModule('iso27701', 2)
  bulkUpdate(
    @Body() body: { updates: any[] },
    @CurrentUser() user: any,
  ) {
    return this.service.bulkUpdateStatus(user.organizationId, body.updates);
  }

  @Get('transfers')
  @RequireModule('iso27701', 1)
  listTransfers(@CurrentUser('organizationId') organizationId: string) {
    return this.registers.list('transfer', organizationId);
  }

  @Post('transfers')
  @RequireModule('iso27701', 2)
  createTransfer(@CurrentUser('organizationId') organizationId: string, @Body() body: any) {
    return this.registers.create('transfer', organizationId, body);
  }

  @Patch('transfers/:id')
  @RequireModule('iso27701', 2)
  updateTransfer(@CurrentUser('organizationId') organizationId: string, @Param('id') id: string, @Body() body: any) {
    return this.registers.update('transfer', organizationId, id, body);
  }

  @Delete('transfers/:id')
  @RequireModule('iso27701', 2)
  removeTransfer(@CurrentUser('organizationId') organizationId: string, @Param('id') id: string) {
    return this.registers.remove('transfer', organizationId, id);
  }

  @Get('sub-processors')
  @RequireModule('iso27701', 1)
  listSubProcessors(@CurrentUser('organizationId') organizationId: string) {
    return this.registers.list('subProcessor', organizationId);
  }

  @Post('sub-processors')
  @RequireModule('iso27701', 2)
  createSubProcessor(@CurrentUser('organizationId') organizationId: string, @Body() body: any) {
    return this.registers.create('subProcessor', organizationId, body);
  }

  @Patch('sub-processors/:id')
  @RequireModule('iso27701', 2)
  updateSubProcessor(@CurrentUser('organizationId') organizationId: string, @Param('id') id: string, @Body() body: any) {
    return this.registers.update('subProcessor', organizationId, id, body);
  }

  @Delete('sub-processors/:id')
  @RequireModule('iso27701', 2)
  removeSubProcessor(@CurrentUser('organizationId') organizationId: string, @Param('id') id: string) {
    return this.registers.remove('subProcessor', organizationId, id);
  }
}
