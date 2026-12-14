import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Res, StreamableFile,
  UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { RequireModule } from '../permissions/require-module.decorator';
import { DsarWorkflowService, DSAR_FILE_MAX_BYTES, isAllowedDsarFile } from './dsar-workflow.service';
import { RequireFeature } from '../licensing/require-feature.decorator';

const dsarUpload = FileInterceptor('file', {
  limits: { fileSize: DSAR_FILE_MAX_BYTES, files: 1, fields: 0 },
  fileFilter: (_req, file, cb) => {
    if (!isAllowedDsarFile(file.originalname)) return cb(new BadRequestException('Tipo de ficheiro não permitido'), false);
    cb(null, true);
  },
});

@ApiTags('GDPR')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequireFeature('dsar_requests')
@Controller('gdpr/dsar')
export class DsarController {
  constructor(private readonly workflow: DsarWorkflowService) {}

  @Get('features')
  @RequireModule('gdpr', 1)
  @ApiOperation({ summary: 'DSAR add-on state, public form address and whether email can be sent' })
  features(@CurrentUser('organizationId') orgId: string) {
    return this.workflow.features(orgId);
  }

  @Get('handlers')
  @RequireModule('gdpr', 2)
  handlers(@CurrentUser('organizationId') orgId: string) {
    return this.workflow.handlers(orgId);
  }

  @Get('verifications')
  @RequireModule('gdpr', 2)
  @ApiOperation({ summary: 'Approved identity checks that can be linked to a request' })
  verifications(@CurrentUser('organizationId') orgId: string) {
    return this.workflow.verifications(orgId);
  }

  @Get(':id/file')
  @RequireModule('gdpr', 1)
  @ApiOperation({ summary: 'Request with history, messages and files' })
  file(@Param('id') id: string, @CurrentUser('organizationId') orgId: string) {
    return this.workflow.file(id, orgId);
  }

  @Post(':id/identity')
  @HttpCode(HttpStatus.OK)
  @RequireModule('gdpr', 2)
  identity(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: any) {
    return this.workflow.verifyIdentity(id, dto, user);
  }

  @Post(':id/extend')
  @HttpCode(HttpStatus.OK)
  @RequireModule('gdpr', 2)
  @ApiOperation({ summary: 'Extend the deadline: months, reason, informedAt or sendEmail' })
  extend(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: any) {
    return this.workflow.extend(id, dto, user);
  }

  @Post(':id/response')
  @RequireModule('gdpr', 2)
  @ApiOperation({ summary: 'Send the response to the data subject, or record one sent by other means' })
  respond(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: any) {
    return this.workflow.respond(id, dto, user);
  }

  @Post(':id/attachments')
  @RequireModule('gdpr', 2)
  @UseInterceptors(dsarUpload)
  @ApiConsumes('multipart/form-data')
  addAttachment(@Param('id') id: string, @UploadedFile() file: Express.Multer.File, @CurrentUser() user: any) {
    return this.workflow.addAttachment(id, file, user);
  }

  @Get(':id/attachments/:attachmentId')
  @RequireModule('gdpr', 1)
  async download(
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @CurrentUser('organizationId') orgId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { buffer, fileName } = await this.workflow.getAttachment(id, attachmentId, orgId);
    res.set({
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(buffer);
  }

  @Delete(':id/attachments/:attachmentId')
  @RequireModule('gdpr', 2)
  removeAttachment(@Param('id') id: string, @Param('attachmentId') attachmentId: string, @CurrentUser() user: any) {
    return this.workflow.removeAttachment(id, attachmentId, user);
  }
}
