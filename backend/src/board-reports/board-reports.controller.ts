import { Controller, Get, Post, Put, Body, Param, UseGuards, Headers, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import type { Response } from 'express';
import { Lang, LANGS, requestedLanguage } from '../common/i18n/language';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { RequireModule } from '../permissions/require-module.decorator';
import { BoardReportsService } from './board-reports.service';
import { RequireFeature } from '../licensing/require-feature.decorator';

const language = (header?: string, asked?: string): Lang =>
  (LANGS as readonly string[]).includes(asked ?? '') ? (asked as Lang) : requestedLanguage(header) ?? 'pt';

@ApiTags('Board Reports')
@RequireFeature('board_reports')
@Controller('board-reports')
export class BoardReportsController {
  constructor(private svc: BoardReportsService) {}

  /** No module guard: without access to Reports a person sees only what they are asked to sign. */
  @ApiBearerAuth('JWT') @UseGuards(JwtAuthGuard)
  @Get()
  list(@CurrentUser('organizationId') o: string, @CurrentUser('id') uid: string, @CurrentUser('email') email: string) {
    return this.svc.list(o, { id: uid, email });
  }

  @ApiBearerAuth('JWT') @UseGuards(JwtAuthGuard)
  @Get(':id')
  get(
    @Param('id') id: string,
    @CurrentUser('organizationId') o: string,
    @CurrentUser('id') uid: string,
    @CurrentUser('email') email: string,
  ) { return this.svc.get(id, o, { id: uid, email }); }

  /** No module guard: a signatory can always read what they are asked to sign; the service checks everyone else. */
  @ApiBearerAuth('JWT') @UseGuards(JwtAuthGuard)
  @Get(':id/pdf')
  async pdf(
    @Param('id') id: string,
    @CurrentUser('organizationId') o: string,
    @CurrentUser('id') uid: string,
    @CurrentUser('email') email: string,
    @Res({ passthrough: true }) res: Response,
    @Query('language') asked?: string,
    @Headers('accept-language') header?: string,
  ) {
    const { filename, buffer } = await this.svc.pdf(id, o, { id: uid, email }, language(header, asked));
    const ascii = filename.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]/g, '_');
    res.set('Content-Type', 'application/pdf');
    res.set('Content-Disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`);
    res.set('Content-Length', String(buffer.length));
    return new StreamableFile(buffer);
  }

  @ApiBearerAuth('JWT') @UseGuards(JwtAuthGuard)
  @Get(':id/pack-data')
  packData(
    @Param('id') id: string,
    @CurrentUser('organizationId') o: string,
    @CurrentUser('id') uid: string,
    @CurrentUser('email') email: string,
  ) { return this.svc.generatePackData(id, o, { id: uid, email }); }

  @ApiBearerAuth('JWT') @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('reports', 2)
  @Post() create(@CurrentUser('organizationId') o: string, @CurrentUser('id') uid: string, @Body() dto: any) { return this.svc.create(o, uid, dto); }

  @ApiBearerAuth('JWT') @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('reports', 2)
  @Put(':id') update(@Param('id') id: string, @CurrentUser('organizationId') o: string, @Body() dto: any) { return this.svc.update(id, o, dto); }

  @ApiBearerAuth('JWT') @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('reports', 2)
  @Post(':id/request-signoff')
  requestSignoff(
    @Param('id') id: string,
    @CurrentUser('organizationId') o: string,
    @CurrentUser('id') uid: string,
    @Body() body: { signers: any[] },
    @Headers('accept-language') header?: string,
  ) { return this.svc.requestSignoff(id, o, uid, body?.signers as any[], language(header)); }

  @ApiBearerAuth('JWT') @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('reports', 2)
  @Post(':id/withdraw')
  withdraw(@Param('id') id: string, @CurrentUser('organizationId') o: string) { return this.svc.withdraw(id, o); }

  @ApiBearerAuth('JWT') @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('reports', 2)
  @Post(':id/resend')
  resend(
    @Param('id') id: string,
    @CurrentUser('organizationId') o: string,
    @CurrentUser('id') uid: string,
    @Headers('accept-language') header?: string,
  ) { return this.svc.resend(id, o, uid, language(header)); }

  /** Signing needs a session: a person signs only for their own email, on a report of their organisation. */
  @ApiBearerAuth('JWT') @UseGuards(JwtAuthGuard)
  @Post(':id/sign')
  sign(
    @Param('id') id: string,
    @CurrentUser('organizationId') o: string,
    @CurrentUser('email') email: string,
    @Headers('accept-language') header?: string,
  ) { return this.svc.sign(id, o, email, language(header)); }
}
