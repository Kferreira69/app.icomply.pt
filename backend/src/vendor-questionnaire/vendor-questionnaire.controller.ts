import {
  BadRequestException, Controller, Delete, Get, Patch, Post, Param, Body, Res, StreamableFile,
  UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiConsumes } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { VendorQuestionnaireService, EVIDENCE_MAX_BYTES, isAllowedEvidence } from './vendor-questionnaire.service';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { RequireModule } from '../permissions/require-module.decorator';
import { PermissionsService } from '../permissions/permissions.service';
import { RequireFeature } from '../licensing/require-feature.decorator';

const evidenceUpload = FileInterceptor('file', {
  limits: { fileSize: EVIDENCE_MAX_BYTES, files: 1, fields: 0 },
  fileFilter: (_req, file, cb) => {
    if (!isAllowedEvidence(file.originalname)) return cb(new BadRequestException('Tipo de ficheiro não permitido'), false);
    cb(null, true);
  },
});

@ApiTags('Vendor Questionnaires')
@RequireFeature('vendors')
@Controller('vendor-questionnaires')
export class VendorQuestionnaireController {
  constructor(private svc: VendorQuestionnaireService, private permissions: PermissionsService) {}

  // ── Authenticated endpoints ───────────────────────────────────

  @ApiBearerAuth('JWT')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('vendors', 1)
  @Get('features')
  @ApiOperation({ summary: 'Whether the Vendor Security add-on is active' })
  features(@CurrentUser('organizationId') orgId: string) {
    return this.svc.features(orgId);
  }

  @ApiBearerAuth('JWT')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('vendors', 1)
  @Get('templates')
  @ApiOperation({ summary: 'List questionnaire templates (standard + own)' })
  listTemplates(@CurrentUser('organizationId') orgId: string) {
    return this.svc.listTemplates(orgId);
  }

  @ApiBearerAuth('JWT')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('vendors', 2)
  @Post('templates')
  @ApiOperation({ summary: 'Create a questionnaire template' })
  createTemplate(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: any,
  ) {
    return this.svc.createTemplate(orgId, userId, dto);
  }

  @ApiBearerAuth('JWT')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('vendors', 2)
  @Patch('templates/:id')
  updateTemplate(@Param('id') id: string, @CurrentUser('organizationId') orgId: string, @Body() dto: any) {
    return this.svc.updateTemplate(id, orgId, dto);
  }

  @ApiBearerAuth('JWT')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('vendors', 2)
  @Delete('templates/:id')
  removeTemplate(@Param('id') id: string, @CurrentUser('organizationId') orgId: string) {
    return this.svc.removeTemplate(id, orgId);
  }

  @ApiBearerAuth('JWT')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('vendors', 2)
  @Post('vendors/:vendorId')
  @ApiOperation({ summary: 'Create a questionnaire for a vendor' })
  create(
    @Param('vendorId') vendorId: string,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: any,
  ) {
    return this.svc.create(vendorId, orgId, userId, dto);
  }

  @ApiBearerAuth('JWT')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('vendors', 1)
  @Get('vendors/:vendorId')
  @ApiOperation({ summary: 'List questionnaires of a vendor, with answers and score' })
  async list(
    @Param('vendorId') vendorId: string,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') userId: string,
  ) {
    const levels = await this.permissions.getUserPermissions(userId);
    return this.svc.list(vendorId, orgId, (levels.vendors ?? 0) >= 2);
  }

  @ApiBearerAuth('JWT')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('vendors', 2)
  @Post(':id/link/rotate')
  @ApiOperation({ summary: 'Give the questionnaire a new link; the previous one stops working' })
  rotateLink(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.svc.rotateLink(id, orgId, userId);
  }

  @ApiBearerAuth('JWT')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('vendors', 2)
  @Patch(':id/link')
  @ApiOperation({ summary: 'Switch the link off or on, and set or remove its end of validity' })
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
  @RequireModule('vendors', 2)
  @Post(':id/apply-score')
  @ApiOperation({ summary: 'Recalculate the score of a completed questionnaire and set it on the vendor' })
  applyScore(@Param('id') id: string, @CurrentUser('organizationId') orgId: string) {
    return this.svc.applyScore(id, orgId);
  }

  @ApiBearerAuth('JWT')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('vendors', 1)
  @Get(':id/attachments/:attachmentId')
  @ApiOperation({ summary: 'Download an evidence file attached by the vendor' })
  async download(
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @CurrentUser('organizationId') orgId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { buffer, fileName } = await this.svc.getAttachment(id, attachmentId, orgId);
    // Always a download, never rendered: the file comes from a third party.
    res.set({
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(buffer);
  }

  // ── Public endpoints (no auth required) ──────────────────────

  @Public()
  @Get('public/:token')
  @ApiOperation({ summary: 'Get public questionnaire form by token' })
  getPublicForm(@Param('token') token: string) {
    return this.svc.getPublicForm(token);
  }

  @Public()
  @Throttle({ short: { limit: 15, ttl: 60_000 } })
  @Post('public/:token/attachments')
  @UseInterceptors(evidenceUpload)
  @ApiConsumes('multipart/form-data')
  addAttachment(@Param('token') token: string, @UploadedFile() file: Express.Multer.File) {
    return this.svc.addAttachment(token, file);
  }

  @Public()
  @Throttle({ short: { limit: 30, ttl: 60_000 } })
  @Delete('public/:token/attachments/:attachmentId')
  removeAttachment(@Param('token') token: string, @Param('attachmentId') attachmentId: string) {
    return this.svc.removeAttachment(token, attachmentId);
  }

  @Public()
  @Throttle({ short: { limit: 10, ttl: 60_000 } })
  @Post('public/:token/submit')
  @ApiOperation({ summary: 'Submit questionnaire responses' })
  submit(@Param('token') token: string, @Body() dto: any) {
    return this.svc.submit(token, dto);
  }
}
