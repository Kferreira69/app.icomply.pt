import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '../generated/prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ApiKeysService } from './api-keys.service';

@ApiTags('API Keys')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Roles(UserRole.ADMIN)
@Controller('api-keys')
export class ApiKeysController {
  constructor(private keys: ApiKeysService) {}

  @Get('features')
  @ApiOperation({ summary: 'Whether the API Access add-on is active, and the permissions that exist' })
  features(@CurrentUser('organizationId') orgId: string) {
    return this.keys.features(orgId);
  }

  @Get()
  list(@CurrentUser('organizationId') orgId: string) {
    return this.keys.list(orgId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a key; its value is returned only here' })
  create(@CurrentUser('organizationId') orgId: string, @CurrentUser('id') userId: string, @Body() dto: any) {
    return this.keys.create(orgId, userId, dto);
  }

  @Get(':id/requests')
  requests(@CurrentUser('organizationId') orgId: string, @Param('id') id: string) {
    return this.keys.requests(orgId, id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Revoke a key (the record is kept)' })
  revoke(@CurrentUser('organizationId') orgId: string, @CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.keys.revoke(orgId, id, userId);
  }
}
