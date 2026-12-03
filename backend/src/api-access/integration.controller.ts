import { Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { RisksService } from '../risks/risks.service';
import { CreateRiskDto } from '../risks/dto/create-risk.dto';
import { TasksService } from '../tasks/tasks.service';
import { CreateTaskDto } from '../tasks/dto/create-task.dto';
import { ItsmService } from '../itsm/itsm.service';
import { ApiKeyGuard } from './api-key.guard';
import { RequireScope } from './api-access.rules';
import { FIELDS, IntegrationService, only, PageQuery } from './integration.service';

@ApiTags('Integration API')
@ApiSecurity('api-key')
@Public() // no user session: ApiKeyGuard authenticates every route
@UseGuards(ApiKeyGuard)
@Controller('integration')
export class IntegrationController {
  constructor(
    private integration: IntegrationService,
    private risksService: RisksService,
    private tasksService: TasksService,
    private itsm: ItsmService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Which organisation and permissions this key has' })
  async whoAmI(@Req() req: any) {
    const { name, scopes, ratePerMinute, expiresAt, organizationId } = req.apiKey;
    return { key: { name, scopes, ratePerMinute, expiresAt }, organization: await this.integration.organisation(organizationId) };
  }

  @Get('risks')
  @RequireScope('risks:read')
  risks(@Req() req: any, @Query() query: PageQuery) {
    return this.integration.risks(req.apiKey.organizationId, query);
  }

  @Post('risks')
  @RequireScope('risks:write')
  async createRisk(@Req() req: any, @Body() dto: CreateRiskDto) {
    const created = await this.risksService.create(dto, req.apiKey.organizationId, req.apiKey.createdById);
    return only(created, FIELDS.risk);
  }

  @Get('projects')
  @RequireScope('tasks:read')
  projects(@Req() req: any, @Query() query: PageQuery) {
    return this.integration.projects(req.apiKey.organizationId, query);
  }

  @Get('tasks')
  @RequireScope('tasks:read')
  tasks(@Req() req: any, @Query() query: PageQuery) {
    return this.integration.tasks(req.apiKey.organizationId, query);
  }

  @Post('tasks')
  @RequireScope('tasks:write')
  async createTask(@Req() req: any, @Body() dto: CreateTaskDto) {
    const created = await this.tasksService.create(dto, req.apiKey.createdById, req.apiKey.organizationId);
    return only(created, FIELDS.task);
  }

  @Get('evidences')
  @RequireScope('evidence:read')
  evidences(@Req() req: any, @Query() query: PageQuery) {
    return this.integration.evidences(req.apiKey.organizationId, query);
  }

  @Get('incidents')
  @RequireScope('incidents:read')
  incidents(@Req() req: any, @Query() query: PageQuery) {
    return this.integration.incidents(req.apiKey.organizationId, query);
  }

  @Post('incidents')
  @RequireScope('incidents:write')
  async createIncident(@Req() req: any, @Body() dto: any) {
    const created = await this.itsm.createIncident(req.apiKey.organizationId, dto, req.apiKey.createdById);
    return only(created, FIELDS.incident);
  }
}
