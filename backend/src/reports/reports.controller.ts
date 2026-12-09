import { Controller, Get, Post, Put, Delete, Body, Headers, Param, Query, Res, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { Response } from 'express';
import { StreamableFile } from '@nestjs/common';
import { ReportsService } from './reports.service';
import { ComplianceMetricsService } from '../common/services/compliance-metrics.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ReportType, ReportFormat } from '../generated/prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { RequireModule } from '../permissions/require-module.decorator';
import { RequireFeature } from '../licensing/require-feature.decorator';

@ApiTags('Reports')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequireFeature('reports')
@Controller('reports')
export class ReportsController {
  constructor(
    private service: ReportsService,
    private complianceMetrics: ComplianceMetricsService,
  ) {}

  @Post('generate')
  @RequireModule('reports', 2)
  @ApiOperation({ summary: 'Generate a compliance report' })
  generate(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') userId: string,
    @Body() body: { type: ReportType; format: ReportFormat; parameters?: Record<string, any> },
    @Headers('accept-language') acceptLanguage?: string,
  ) {
    return this.service.generate(orgId, userId, body.type, body.format, body.parameters, acceptLanguage);
  }

  @Get()
  @RequireModule('reports', 1)
  findAll(@CurrentUser('organizationId') orgId: string, @CurrentUser('id') userId: string) {
    return this.service.findAll(orgId, userId);
  }

  // The compliance score on the dashboard, which every plan has.
  @RequireFeature()
  @Get('summary')
  @RequireModule('reports', 1)
  @ApiOperation({ summary: 'Get live compliance summary (no export), with the same filters as the reports' })
  getSummary(
    @CurrentUser('organizationId') orgId: string,
    @Query('projectId') projectId?: string,
    @Query('frameworkId') frameworkId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.service.getComplianceSummary(orgId, { projectId, frameworkId, from, to });
  }

  @Get('options')
  @RequireModule('reports', 1)
  @ApiOperation({ summary: 'Projects and standards to filter by, and whether email is configured' })
  getOptions(@CurrentUser('organizationId') orgId: string, @CurrentUser('id') userId: string) {
    return this.service.getOptions(orgId, userId);
  }

  @Get('kpis')
  @RequireModule('reports', 1)
  @ApiOperation({ summary: 'Get unified KPI snapshot — single source of truth for dashboard, board reports, and trust center' })
  getKpis(@CurrentUser('organizationId') orgId: string) {
    return this.complianceMetrics.getKpiSnapshot(orgId);
  }

  @Get(':id/download')
  @RequireModule('reports', 1)
  @ApiOperation({ summary: 'Download a generated report file (streamed by the backend — no storage URLs exposed)' })
  download(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') userId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return this.service.downloadReport(id, orgId, res, userId);
  }

  @Delete(':id')
  @RequireModule('reports', 2)
  @ApiOperation({ summary: 'Delete a generated report and its file' })
  remove(@Param('id') id: string, @CurrentUser('organizationId') orgId: string, @CurrentUser('id') userId: string) {
    return this.service.remove(id, orgId, userId);
  }

  @Get(':id')
  @RequireModule('reports', 1)
  findOne(@Param('id') id: string, @CurrentUser('organizationId') orgId: string, @CurrentUser('id') userId: string) {
    return this.service.findOne(id, orgId, userId);
  }

  // ── Report schedules ──────────────────────────────────────────

  @Get('schedules/list')
  @RequireModule('reports', 1)
  @ApiOperation({ summary: 'List report schedules' })
  listSchedules(@CurrentUser('organizationId') orgId: string, @CurrentUser('id') userId: string) {
    return this.service.listSchedules(orgId, userId);
  }

  @Post('schedules')
  @RequireModule('reports', 2)
  @ApiOperation({ summary: 'Create a report schedule' })
  createSchedule(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: any,
    @Headers('accept-language') acceptLanguage?: string,
  ) {
    return this.service.createSchedule(orgId, userId, dto, acceptLanguage);
  }

  @Put('schedules/:id')
  @RequireModule('reports', 2)
  @ApiOperation({ summary: 'Update a report schedule' })
  updateSchedule(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: any,
  ) {
    return this.service.updateSchedule(id, orgId, dto, userId);
  }

  @Delete('schedules/:id')
  @RequireModule('reports', 2)
  @ApiOperation({ summary: 'Delete a report schedule' })
  removeSchedule(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.service.removeSchedule(id, orgId, userId);
  }

  @Post('schedules/:id/run')
  @RequireModule('reports', 2)
  @ApiOperation({ summary: 'Run a report schedule now' })
  runSchedule(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.service.runScheduleNow(id, orgId, userId);
  }
}
