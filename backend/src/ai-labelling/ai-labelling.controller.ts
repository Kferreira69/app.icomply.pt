import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { RequireModule } from '../permissions/require-module.decorator';
import { RequireFeature } from '../licensing/require-feature.decorator';
import { AiLabellingService } from './ai-labelling.service';
import { contentPdf, policyPdf } from './ai-labelling.report';
import { contentRef } from './ai-labelling.rules';

const stamp = () => new Date().toISOString().slice(0, 10).replace(/-/g, '');
const attachment = (type: string, filename: string) => ({ type, disposition: `attachment; filename="${filename}"` });

@ApiTags('AI Labelling')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequireFeature('ai_labelling')
@Controller('ai-labelling')
export class AiLabellingController {
  constructor(private readonly service: AiLabellingService) {}

  // fixed routes first: they must win over :id

  @Get('features')
  @RequireModule('aiGovernance', 1)
  @ApiOperation({ summary: 'Add-on state and the date from which art. 50 applies' })
  features(@CurrentUser('organizationId') orgId: string) {
    return this.service.features(orgId);
  }

  @Get('options')
  @RequireModule('aiGovernance', 1)
  @ApiOperation({ summary: 'People and AI systems for the forms' })
  options(@CurrentUser('organizationId') orgId: string) {
    return this.service.options(orgId);
  }

  @Get('systems')
  @RequireModule('aiGovernance', 1)
  @ApiOperation({ summary: 'AI systems of the inventory with other duties of art. 50' })
  systems(@CurrentUser('organizationId') orgId: string) {
    return this.service.systemNotices(orgId);
  }

  @Post('assess')
  @RequireModule('aiGovernance', 1)
  @ApiOperation({ summary: 'What the answers lead to under art. 50; records nothing' })
  assess(@Body() dto: any) {
    return this.service.preview(dto);
  }

  @Get('policy')
  @RequireModule('aiGovernance', 1)
  policy(@CurrentUser('organizationId') orgId: string) {
    return this.service.policyView(orgId);
  }

  @Put('policy')
  @RequireModule('aiGovernance', 2)
  savePolicy(@Body() dto: any, @CurrentUser() user: any) {
    return this.service.savePolicy(dto, user);
  }

  @Get('policy.pdf')
  @RequireModule('aiGovernance', 1)
  @ApiOperation({ summary: 'The labelling policy as a PDF' })
  async policyFile(@CurrentUser('organizationId') orgId: string) {
    const data = await this.service.policyDocument(orgId);
    return new StreamableFile(await policyPdf(data), attachment('application/pdf', `${stamp()}_politica_rotulagem_ia.pdf`));
  }

  @Get('export.xlsx')
  @RequireModule('aiGovernance', 1)
  @ApiOperation({ summary: 'Control matrix and checks as an Excel file (add-on)' })
  async export(@CurrentUser('organizationId') orgId: string) {
    return new StreamableFile(
      await this.service.exportWorkbook(orgId),
      attachment('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `${stamp()}_rotulagem_ia.xlsx`),
    );
  }

  @Get()
  @RequireModule('aiGovernance', 1)
  list(@CurrentUser('organizationId') orgId: string) {
    return this.service.list(orgId);
  }

  @Post()
  @RequireModule('aiGovernance', 2)
  create(@Body() dto: any, @CurrentUser() user: any) {
    return this.service.create(dto, user);
  }

  @Get(':id')
  @RequireModule('aiGovernance', 1)
  findOne(@Param('id') id: string, @CurrentUser('organizationId') orgId: string) {
    return this.service.findOne(id, orgId);
  }

  @Patch(':id')
  @RequireModule('aiGovernance', 2)
  update(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: any) {
    return this.service.update(id, dto, user);
  }

  @Delete(':id')
  @RequireModule('aiGovernance', 2)
  @ApiOperation({ summary: 'Only a record that was never approved' })
  remove(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.remove(id, user);
  }

  @Post(':id/approve')
  @RequireModule('aiGovernance', 2)
  @ApiOperation({ summary: 'Approve the current version and keep a copy of it' })
  approve(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: any) {
    return this.service.approve(id, dto, user);
  }

  @Post(':id/publish')
  @RequireModule('aiGovernance', 2)
  @ApiOperation({ summary: 'Record where and when the approved version went out' })
  publish(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: any) {
    return this.service.publish(id, dto, user);
  }

  @Post(':id/withdraw')
  @RequireModule('aiGovernance', 2)
  withdraw(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.withdraw(id, user);
  }

  @Post(':id/revise')
  @RequireModule('aiGovernance', 2)
  @ApiOperation({ summary: 'Open a new version of an approved record' })
  revise(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.revise(id, user);
  }

  @Post(':id/checks')
  @RequireModule('aiGovernance', 2)
  @ApiOperation({ summary: 'Record a check or a reported failure' })
  addCheck(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: any) {
    return this.service.addCheck(id, dto, user);
  }

  @Patch(':id/checks/:checkId')
  @RequireModule('aiGovernance', 2)
  updateCheck(@Param('id') id: string, @Param('checkId') checkId: string, @Body() dto: any, @CurrentUser() user: any) {
    return this.service.updateCheck(id, checkId, dto, user);
  }

  @Get(':id/report.pdf')
  @RequireModule('aiGovernance', 1)
  @ApiOperation({ summary: 'The record as a PDF: an approved version, or the draft' })
  async report(@Param('id') id: string, @Query('version') version: string | undefined, @CurrentUser('organizationId') orgId: string) {
    const data = await this.service.document(id, version, orgId);
    const name = `${contentRef(Number(data.snapshot.ref.slice(4)))}-v${data.snapshot.version}${data.approved ? '' : '-rascunho'}.pdf`;
    return new StreamableFile(await contentPdf(data), attachment('application/pdf', name));
  }
}
