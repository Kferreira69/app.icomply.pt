import {
  Controller, Get, Post, Patch, Body, Param, Query,
  ParseIntPipe, DefaultValuePipe, UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { ProjectsService } from './projects.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole, ProjectStatus } from '../generated/prisma/client';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { PermissionsService } from '../permissions/permissions.service';
import { RequireModule } from '../permissions/require-module.decorator';
import { RequireFeature } from '../licensing/require-feature.decorator';

@ApiTags('Projects')
@ApiBearerAuth('JWT')
@UseGuards(PermissionsGuard)
@RequireFeature('projects')
@Controller('projects')
export class ProjectsController {
  constructor(
    private service: ProjectsService,
    private permissions: PermissionsService,
  ) {}

  @Post()
  @Roles(UserRole.COMPLIANCE_MANAGER)
  @ApiOperation({ summary: 'Create a compliance project' })
  create(@Body() dto: CreateProjectDto, @CurrentUser('organizationId') orgId: string) {
    return this.service.create(dto, orgId);
  }

  // The task, diagnostic and import screens of every plan pick a project from this list.
  @RequireFeature('projects', 'tasks')
  @Get()
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'status', required: false, enum: ProjectStatus })
  // No @RequireModule: forms of other modules (audits, tasks, evidence, import) choose a project from this
  // list. Without read access to Projects it gives only what that choice needs.
  async findAll(
    @CurrentUser() user: { id: string; organizationId: string },
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
    @Query('status') status?: ProjectStatus,
  ) {
    const result = await this.service.findAll(user.organizationId, page, limit, status);
    const perms = await this.permissions.getUserPermissions(user.id);
    if ((perms.projects ?? 0) >= 1) return result;
    return { ...result, data: result.data.map(({ id, name, frameworkId }) => ({ id, name, frameworkId })) };
  }

  @Get('gantt')
  @RequireModule('projects', 1)
  @ApiOperation({ summary: 'All projects with tasks for Gantt chart' })
  gantt(@CurrentUser('organizationId') orgId: string) {
    return this.service.findForGantt(orgId);
  }

  @Get(':id')
  @RequireModule('projects', 1)
  findOne(@Param('id') id: string, @CurrentUser('organizationId') orgId: string) {
    return this.service.findOne(id, orgId);
  }

  @Get(':id/stats')
  @RequireModule('projects', 1)
  getStats(@Param('id') id: string, @CurrentUser('organizationId') orgId: string) {
    return this.service.getStats(id, orgId);
  }

  @Patch(':id')
  @Roles(UserRole.COMPLIANCE_MANAGER)
  update(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @Body() dto: UpdateProjectDto,
  ) {
    return this.service.update(id, orgId, dto);
  }
}
