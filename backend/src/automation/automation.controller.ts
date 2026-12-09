import {
  Controller, Get, Post, Patch, Delete,
  Param, Body, Req, UseGuards, HttpCode, HttpStatus, Headers,
} from '@nestjs/common';
import { AutomationService } from './automation.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { RequireModule } from '../permissions/require-module.decorator';
import { RequireFeature } from '../licensing/require-feature.decorator';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequireFeature('automation')
@Controller('automation')
export class AutomationController {
  constructor(private readonly svc: AutomationService) {}

  @Post()
  @RequireModule('automation', 2)
  create(@Req() req: any, @Body() body: any) {
    return this.svc.create(req.user.organizationId, req.user.id, body);
  }

  @Get()
  @RequireModule('automation', 1)
  findAll(@Req() req: any) {
    return this.svc.findAll(req.user.organizationId);
  }

  @Get('summary')
  @RequireModule('automation', 1)
  getSummary(@Req() req: any) {
    return this.svc.getSummary(req.user.organizationId);
  }

  @Get('options')
  @RequireModule('automation', 1)
  options(@Req() req: any) {
    return this.svc.options(req.user.organizationId);
  }

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @RequireModule('automation', 2)
  preview(@Req() req: any, @Body() body: any) {
    return this.svc.preview(req.user.organizationId, req.user.id, body);
  }

  @Get(':id/logs')
  @RequireModule('automation', 1)
  getLogs(@Req() req: any, @Param('id') id: string, @Headers('accept-language') language?: string) {
    return this.svc.getLogs(id, req.user.organizationId, language);
  }

  @Patch(':id')
  @RequireModule('automation', 2)
  update(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.svc.update(id, req.user.organizationId, req.user.id, body);
  }

  @Post(':id/trigger')
  @RequireModule('automation', 2)
  triggerManual(@Req() req: any, @Param('id') id: string) {
    return this.svc.triggerManual(id, req.user.organizationId, req.user.id);
  }

  @Delete(':id')
  @RequireModule('automation', 2)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Req() req: any, @Param('id') id: string) {
    return this.svc.remove(id, req.user.organizationId);
  }
}
