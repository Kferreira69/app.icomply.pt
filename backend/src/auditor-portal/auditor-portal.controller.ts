import { Controller, Get, Post, Put, Patch, Delete, Body, Param, UseGuards, Res } from '@nestjs/common';
import type { Response } from 'express';
import { sendAttachment } from '../common/storage/attachment';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { AuditorPortalService } from './auditor-portal.service';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { PermissionsService } from '../permissions/permissions.service';
import { RequireModule } from '../permissions/require-module.decorator';
import { RequireFeature } from '../licensing/require-feature.decorator';

@ApiTags('Auditor Portal')
@RequireFeature('auditor_sessions')
@Controller('auditor-portal')
export class AuditorPortalController {
  constructor(private svc: AuditorPortalService, private permissions: PermissionsService) {}

  // ── Authenticated (org management) ───────────────────────────

  @ApiBearerAuth('JWT')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('audits', 1)
  @Get('sessions')
  async listSessions(@CurrentUser('organizationId') orgId: string, @CurrentUser('id') userId: string) {
    const levels = await this.permissions.getUserPermissions(userId);
    return this.svc.listSessions(orgId, (levels.audits ?? 0) >= 2);
  }

  @ApiBearerAuth('JWT')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('audits', 2)
  @Post('sessions')
  @ApiOperation({ summary: 'Create an auditor portal session and send invite email' })
  createSession(@CurrentUser('organizationId') orgId: string, @CurrentUser('id') userId: string, @Body() dto: any) {
    return this.svc.createSession(orgId, userId, dto);
  }

  @ApiBearerAuth('JWT')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('audits', 2)
  @Delete('sessions/:id')
  deactivate(@Param('id') id: string, @CurrentUser('organizationId') orgId: string, @CurrentUser('id') userId: string) {
    return this.svc.deactivateSession(id, orgId, userId);
  }

  @ApiBearerAuth('JWT')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('audits', 2)
  @Post('sessions/:id/link/rotate')
  @ApiOperation({ summary: 'Give the access a new link; the previous one stops working' })
  rotateLink(@Param('id') id: string, @CurrentUser('organizationId') orgId: string, @CurrentUser('id') userId: string) {
    return this.svc.rotateLink(id, orgId, userId);
  }

  @ApiBearerAuth('JWT')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('audits', 2)
  @Patch('sessions/:id/link')
  @ApiOperation({ summary: 'Switch the access off or on, and move its end of validity' })
  setLink(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: any,
  ) {
    return this.svc.setLink(id, orgId, userId, dto);
  }

  @ApiBearerAuth('JWT')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('audits', 2)
  @Post('sessions/:id/resend')
  @ApiOperation({ summary: 'Resend auditor invite email' })
  resendInvite(@Param('id') id: string, @CurrentUser('organizationId') orgId: string) {
    return this.svc.resendInvite(id, orgId);
  }

  @ApiBearerAuth('JWT')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('audits', 2)
  @Put('requests/:id/respond')
  respond(@Param('id') id: string, @CurrentUser('organizationId') orgId: string, @Body() body: { response: string }) {
    return this.svc.respondToRequest(id, orgId, body?.response);
  }

  // ── Public (token-based, no auth) ─────────────────────────────

  @Public()
  @Get('public/:token')
  @ApiOperation({ summary: 'Get auditor portal data by token' })
  getPortal(@Param('token') token: string) {
    return this.svc.getPortal(token);
  }

  @Public()
  @Get('public/:token/evidence/:evidenceId/download')
  @ApiOperation({ summary: 'Auditor downloads an evidence file (needs the EVIDENCE permission)' })
  async downloadEvidence(
    @Param('token') token: string,
    @Param('evidenceId') evidenceId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.svc.getEvidenceFile(token, evidenceId);
    return sendAttachment(res, file.buffer, file.fileName);
  }

  @Public()
  @Post('public/:token/request')
  @ApiOperation({ summary: 'Auditor submits a request/question' })
  createRequest(@Param('token') token: string, @Body() dto: any) {
    return this.svc.createRequest(token, dto);
  }
}
