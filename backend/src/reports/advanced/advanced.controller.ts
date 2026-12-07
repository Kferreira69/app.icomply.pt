import { Body, Controller, Delete, Get, Headers, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { requestedLanguage } from '../../common/i18n/language';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../permissions/permissions.guard';
import { RequireModule } from '../../permissions/require-module.decorator';
import { translator } from '../report-i18n';
import { ReportsService } from '../reports.service';
import { AdvancedReportingService } from './advanced.service';
import { RequireFeature } from '../../licensing/require-feature.decorator';

@ApiTags('Reports — Advanced')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequireFeature('reports')
@Controller('reports/advanced')
export class AdvancedReportingController {
  constructor(
    private advanced: AdvancedReportingService,
    private reports: ReportsService,
  ) {}

  private tr(acceptLanguage?: string) {
    return translator(requestedLanguage(acceptLanguage) ?? 'pt');
  }

  @Get('features')
  @RequireModule('reports', 1)
  features(@CurrentUser('organizationId') orgId: string) {
    return this.advanced.features(orgId);
  }

  @Get('overview')
  @RequireModule('reports', 1)
  @ApiOperation({ summary: 'Indicators today, compared with a past period, and their evolution' })
  overview(
    @CurrentUser('organizationId') orgId: string,
    @Query('compare') compare?: string,
    @Headers('accept-language') acceptLanguage?: string,
  ) {
    return this.advanced.overview(orgId, compare, this.tr(acceptLanguage));
  }

  @Get('definitions')
  @RequireModule('reports', 1)
  list(@CurrentUser('organizationId') orgId: string) {
    return this.advanced.list(orgId);
  }

  @Post('definitions')
  @RequireModule('reports', 2)
  @ApiOperation({ summary: 'Save a custom report' })
  create(@CurrentUser('organizationId') orgId: string, @CurrentUser('id') userId: string, @Body() body: any) {
    return this.advanced.create(orgId, userId, body);
  }

  @Patch('definitions/:id')
  @RequireModule('reports', 2)
  update(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') userId: string,
    @Body() body: any,
  ) {
    return this.advanced.update(orgId, userId, id, body);
  }

  @Delete('definitions/:id')
  @RequireModule('reports', 2)
  remove(@Param('id') id: string, @CurrentUser('organizationId') orgId: string, @CurrentUser('id') userId: string) {
    return this.advanced.remove(orgId, id, userId);
  }

  @Post('preview')
  @RequireModule('reports', 1)
  @ApiOperation({ summary: 'The contents of a custom report, without generating a file' })
  async preview(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') userId: string,
    @Body() body: any,
    @Headers('accept-language') acceptLanguage?: string,
  ) {
    await this.advanced.assertAddon(orgId);
    const config = await this.advanced.cleanConfig(orgId, body?.config);
    await this.advanced.assertSections(userId, config);
    return this.advanced.build(orgId, config, this.tr(acceptLanguage));
  }

  @Post('definitions/:id/generate')
  @RequireModule('reports', 2)
  @ApiOperation({ summary: 'Generate the file of a saved custom report' })
  generate(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') userId: string,
    @Body() body: any,
    @Headers('accept-language') acceptLanguage?: string,
  ) {
    return this.reports.generateCustom(orgId, userId, id, body?.format, body?.language, acceptLanguage);
  }
}
