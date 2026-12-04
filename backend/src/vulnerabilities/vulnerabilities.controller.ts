import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query,
  StreamableFile, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { RequireModule } from '../permissions/require-module.decorator';
import { IMPORT_MAX_BYTES } from './scanner-import';
import { vulnerabilityReportPdf } from './vulnerability-report';
import { ListQuery, VulnerabilitiesService } from './vulnerabilities.service';

const csvUpload = FileInterceptor('file', {
  limits: { fileSize: IMPORT_MAX_BYTES, files: 1, fields: 3, fieldSize: 20_000 },
  fileFilter: (_req, file, cb) => {
    if (!/\.(csv|txt|tsv)$/i.test(file.originalname)) return cb(new BadRequestException('Escolha um ficheiro CSV'), false);
    cb(null, true);
  },
});

// the module of IT operations: technicians write, auditors read, viewers have no access
@ApiTags('Vulnerabilities')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('vulnerabilities')
export class VulnerabilitiesController {
  constructor(private readonly service: VulnerabilitiesService) {}

  // fixed routes first: they must win over :id

  @Get('features')
  @RequireModule('itsm', 1)
  @ApiOperation({ summary: 'Add-on state and correction deadlines per severity' })
  features(@CurrentUser('organizationId') orgId: string) {
    return this.service.features(orgId);
  }

  @Get('summary')
  @RequireModule('itsm', 1)
  summary(@CurrentUser('organizationId') orgId: string) {
    return this.service.summary(orgId);
  }

  @Get('options')
  @RequireModule('itsm', 1)
  @ApiOperation({ summary: 'People, risks, evidence and known assets for the forms' })
  options(@CurrentUser() user: any) {
    return this.service.options(user);
  }

  @Get('export.csv')
  @RequireModule('itsm', 1)
  @ApiOperation({ summary: 'The whole register as CSV' })
  async exportCsv(@CurrentUser() user: any) {
    const csv = await this.service.exportCsv(user);
    return new StreamableFile(Buffer.from(csv, 'utf8'), {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="vulnerabilidades-${new Date().toISOString().slice(0, 10)}.csv"`,
    });
  }

  @Get('report.pdf')
  @RequireModule('itsm', 1)
  @ApiOperation({ summary: 'Treatment report for the auditor' })
  async report(@CurrentUser() user: any) {
    const pdf = await vulnerabilityReportPdf(await this.service.reportData(user));
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: `attachment; filename="relatorio-vulnerabilidades-${new Date().toISOString().slice(0, 10)}.pdf"`,
    });
  }

  @Put('policy')
  @RequireModule('itsm', 2)
  @ApiOperation({ summary: 'Set the correction deadlines (days) per severity' })
  setPolicy(@Body() dto: any, @CurrentUser() user: any) {
    return this.service.setPolicy(dto, user);
  }

  @Post('import/preview')
  @HttpCode(HttpStatus.OK)
  @RequireModule('itsm', 2)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(csvUpload)
  @ApiOperation({ summary: 'What an import would do: columns, mapping, counts; writes nothing' })
  preview(@UploadedFile() file: Express.Multer.File, @Body() dto: any, @CurrentUser() user: any) {
    return this.service.previewImport(file, dto, user);
  }

  @Post('import')
  @RequireModule('itsm', 2)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(csvUpload)
  @ApiOperation({ summary: 'Import the CSV of a scanning tool' })
  runImport(@UploadedFile() file: Express.Multer.File, @Body() dto: any, @CurrentUser() user: any) {
    return this.service.runImport(file, dto, user);
  }

  @Delete('imports/:importId')
  @RequireModule('itsm', 2)
  @ApiOperation({ summary: 'Take back an import: removes only the records nobody touched' })
  undoImport(@Param('importId') importId: string, @CurrentUser() user: any) {
    return this.service.undoImport(importId, user);
  }

  @Get()
  @RequireModule('itsm', 1)
  list(@Query() query: ListQuery, @CurrentUser('organizationId') orgId: string) {
    return this.service.list(orgId, query);
  }

  @Post()
  @RequireModule('itsm', 2)
  create(@Body() dto: any, @CurrentUser() user: any) {
    return this.service.create(dto, user);
  }

  @Get(':id')
  @RequireModule('itsm', 1)
  findOne(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.findOne(id, user);
  }

  @Patch(':id')
  @RequireModule('itsm', 2)
  update(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: any) {
    return this.service.update(id, dto, user);
  }

  @Delete(':id')
  @RequireModule('itsm', 2)
  remove(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.remove(id, user);
  }

  @Post(':id/notes')
  @RequireModule('itsm', 2)
  note(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: any) {
    return this.service.addNote(id, dto, user);
  }

  @Post(':id/evidences')
  @RequireModule('itsm', 2)
  linkEvidence(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: any) {
    return this.service.linkEvidence(id, dto, user);
  }

  @Delete(':id/evidences/:evidenceId')
  @RequireModule('itsm', 2)
  unlinkEvidence(@Param('id') id: string, @Param('evidenceId') evidenceId: string, @CurrentUser() user: any) {
    return this.service.unlinkEvidence(id, evidenceId, user);
  }
}
