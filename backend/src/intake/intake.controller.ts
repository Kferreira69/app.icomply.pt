import {
  Controller, Get, Post, Patch, Delete,
  Param, Body, Query, Req, UseGuards, HttpCode, HttpStatus,
} from '@nestjs/common';
import { canManageForms, FORM_MANAGERS, IntakeService } from './intake.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

@Controller('intake')
export class IntakeController {
  constructor(private readonly service: IntakeService) {}

  // ── Authenticated endpoints ──────────────────────────────────

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...FORM_MANAGERS)
  @Post()
  create(@Req() req: any, @Body() body: { title: string; description?: string; fields: any[] }) {
    return this.service.create(req.user.organizationId, req.user.id, body);
  }

  @UseGuards(JwtAuthGuard)
  @Get()
  findAll(@Req() req: any) {
    return this.service.findAll(req.user.organizationId, canManageForms(req.user.role));
  }

  @UseGuards(JwtAuthGuard)
  @Get('summary')
  getSummary(@Req() req: any) {
    return this.service.getSummary(req.user.organizationId);
  }

  @UseGuards(JwtAuthGuard)
  @Get(':id')
  findOne(@Req() req: any, @Param('id') id: string) {
    return this.service.findOne(id, req.user.organizationId, canManageForms(req.user.role));
  }

  // The answers carry names, emails and whatever was typed: same people who manage the forms, not any session.
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...FORM_MANAGERS)
  @Get(':id/submissions')
  getSubmissions(
    @Req() req: any,
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.getSubmissions(id, req.user.organizationId, Number(page) || 1, Number(limit) || 20);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...FORM_MANAGERS)
  @Patch(':id')
  update(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.service.update(id, req.user.organizationId, body, req.user.id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...FORM_MANAGERS)
  @Post(':id/link/rotate')
  rotateLink(@Req() req: any, @Param('id') id: string) {
    return this.service.rotateLink(id, req.user.organizationId, req.user.id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...FORM_MANAGERS)
  @Patch(':id/link')
  setLink(@Req() req: any, @Param('id') id: string, @Body() body: { enabled?: boolean; expiresAt?: string | null }) {
    return this.service.setLink(id, req.user.organizationId, req.user.id, body);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Req() req: any, @Param('id') id: string) {
    return this.service.remove(id, req.user.organizationId);
  }
}
