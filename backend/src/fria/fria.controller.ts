import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { RequireModule } from '../permissions/require-module.decorator';
import { friaPdf } from './fria-report';
import { FriaService } from './fria.service';
import { RequireFeature } from '../licensing/require-feature.decorator';

@ApiTags('FRIA')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequireFeature('fria')
@Controller('fria')
export class FriaController {
  constructor(private readonly service: FriaService) {}

  // fixed routes first: they must win over :id

  @Get('features')
  @RequireModule('aiGovernance', 1)
  @ApiOperation({ summary: 'Add-on state and the date from which art. 27 applies' })
  features(@CurrentUser('organizationId') orgId: string) {
    return this.service.features(orgId);
  }

  @Get('options')
  @RequireModule('aiGovernance', 1)
  @ApiOperation({ summary: 'People, AI systems and DPIAs for the forms' })
  options(@CurrentUser() user: any) {
    return this.service.options(user);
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
  findOne(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.findOne(id, user);
  }

  @Patch(':id')
  @RequireModule('aiGovernance', 2)
  update(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: any) {
    return this.service.update(id, dto, user);
  }

  @Delete(':id')
  @RequireModule('aiGovernance', 2)
  @ApiOperation({ summary: 'Only an assessment that was never approved' })
  remove(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.remove(id, user);
  }

  @Post(':id/approve')
  @RequireModule('aiGovernance', 2)
  @ApiOperation({ summary: 'Approve the current version and keep a copy of it' })
  approve(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.approve(id, user);
  }

  @Post(':id/revise')
  @RequireModule('aiGovernance', 2)
  @ApiOperation({ summary: 'Open a new version of an approved assessment' })
  revise(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: any) {
    return this.service.revise(id, dto, user);
  }

  @Put(':id/notification')
  @RequireModule('aiGovernance', 2)
  @ApiOperation({ summary: 'Record the notification to the market surveillance authority' })
  notification(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: any) {
    return this.service.setNotification(id, dto, user);
  }

  @Get(':id/report.pdf')
  @RequireModule('aiGovernance', 1)
  @ApiOperation({ summary: 'The assessment as a PDF: an approved version, or the draft' })
  async report(@Param('id') id: string, @Query('version') version: string | undefined, @CurrentUser() user: any) {
    const data = await this.service.document(id, version, user);
    return new StreamableFile(await friaPdf(data), {
      type: 'application/pdf',
      disposition: `attachment; filename="${data.snapshot.ref}-v${data.snapshot.version}${data.approved ? '' : '-rascunho'}.pdf"`,
    });
  }
}
