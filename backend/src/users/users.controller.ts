import {
  Controller, Get, Post, Patch, Delete, Body, Param, Query,
  ParseIntPipe, DefaultValuePipe, HttpCode, HttpStatus,
  UploadedFile, UseInterceptors, UseGuards, Response,
} from '@nestjs/common';
import { Response as Res } from 'express';
import { AuthService } from '../auth/auth.service';
import { setSessionCookies } from '../auth/session-cookies';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery, ApiConsumes } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UsersService, AVATAR_MAX_BYTES } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { SetOrgRoleDto } from './dto/set-org-role.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../generated/prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { RequireModule } from '../permissions/require-module.decorator';

@ApiTags('Users')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('users')
export class UsersController {
  constructor(
    private service: UsersService,
    private auth: AuthService,
  ) {}

  @Post()
  @Roles(UserRole.ADMIN)
  @RequireModule('users', 2)
  @ApiOperation({ summary: 'Invite a new user to the organization' })
  create(
    @Body() dto: CreateUserDto,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('role') role: UserRole,
    @CurrentUser('id') requesterId: string,
  ) {
    return this.service.create(dto, orgId, role, requesterId);
  }

  @Get()
  @Roles(UserRole.COMPLIANCE_MANAGER)
  @RequireModule('users', 1)
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'search', required: false })
  findAll(
    @CurrentUser('organizationId') orgId: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
    @Query('search') search?: unknown, // `?search[a]=b` arrives as an object
  ) {
    return this.service.findAll(orgId, page, limit, search);
  }

  // Before ':id', which would otherwise take "seats" for a user.
  @Get('seats')
  @Roles(UserRole.COMPLIANCE_MANAGER)
  @RequireModule('users', 1)
  @ApiOperation({ summary: 'Places of the plan: how many are taken and the limit (null = no limit)' })
  seats(@CurrentUser('organizationId') orgId: string) {
    return this.service.seats(orgId);
  }

  @Get(':id')
  @RequireModule('users', 1)
  findOne(@Param('id') id: string, @CurrentUser('organizationId') orgId: string) {
    return this.service.findOne(id, orgId);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  @RequireModule('users', 2)
  update(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') requesterId: string,
    @CurrentUser('role') requesterRole: UserRole,
    @Body() dto: UpdateUserDto,
  ) {
    return this.service.update(id, orgId, dto, requesterId, requesterRole);
  }

  @Patch(':id/org-role')
  @Roles(UserRole.ADMIN)
  @RequireModule('users', 2)
  @ApiOperation({ summary: 'Assign or remove a custom org role for a user' })
  setOrgRole(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('role') requesterRole: UserRole,
    @Body() dto: SetOrgRoleDto,
  ) {
    return this.service.setOrgRole(id, orgId, dto.orgRoleId ?? null, requesterRole);
  }

  @Patch(':id/suspend')
  @Roles(UserRole.ADMIN)
  @RequireModule('users', 2)
  suspend(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') requesterId: string,
    @CurrentUser('role') requesterRole: UserRole,
  ) {
    return this.service.suspend(id, orgId, requesterId, requesterRole);
  }

  @Patch(':id/reactivate')
  @Roles(UserRole.ADMIN)
  @RequireModule('users', 2)
  @ApiOperation({ summary: 'Reactivate a suspended user' })
  reactivate(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') requesterId: string,
    @CurrentUser('role') requesterRole: UserRole,
  ) {
    return this.service.reactivate(id, orgId, requesterId, requesterRole);
  }

  @Patch(':id/reset-2fa')
  @Roles(UserRole.ADMIN)
  @RequireModule('users', 2)
  @ApiOperation({ summary: 'Turn off 2FA of a user who lost the authenticator app' })
  reset2FA(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') requesterId: string,
    @CurrentUser('role') requesterRole: UserRole,
    @Body('currentPassword') currentPassword?: string,
  ) {
    return this.service.reset2FA(id, orgId, requesterId, requesterRole, currentPassword);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @RequireModule('users', 2)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Permanently delete a user with no activity (ADMIN/SUPER_ADMIN only)' })
  remove(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') requesterId: string,
    @CurrentUser('role') requesterRole: UserRole,
  ) {
    return this.service.remove(id, orgId, requesterId, requesterRole);
  }

  @Post(':id/set-password')
  @Roles(UserRole.ADMIN)
  @RequireModule('users', 2)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Admin sets a new password for a user' })
  async adminSetPassword(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @Body('password') password: string,
    @CurrentUser('role') requesterRole: UserRole,
    @CurrentUser('id') requesterId: string,
    @Body('currentPassword') currentPassword: string | undefined,
    @CurrentUser('rememberMe') rememberMe: boolean,
    @Response({ passthrough: true }) res: Res,
  ) {
    const updated = await this.service.adminSetPassword(id, orgId, password, requesterRole, requesterId, currentPassword);
    // Their own password: this session continues, the others have ended.
    if (id !== requesterId) return updated;
    const session = await this.auth.issueSession(requesterId, rememberMe);
    setSessionCookies(res, session, rememberMe);
    return { ...updated, ...session };
  }

  @Post(':id/password-link')
  @Roles(UserRole.ADMIN)
  @RequireModule('users', 2)
  @Throttle({ medium: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'E-mail a user a link to set a new password' })
  sendPasswordLink(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') requesterId: string,
    @CurrentUser('role') requesterRole: UserRole,
  ) {
    return this.service.sendPasswordLink(id, orgId, requesterId, requesterRole);
  }

  @Post('me/change-password')
  @Throttle({ medium: { limit: 10, ttl: 60_000 } }) // the current password is checked here: not for guessing
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Self-service password change; ends every other session' })
  async selfChangePassword(
    @CurrentUser('id') id: string,
    @Body('currentPassword') currentPassword: string,
    @Body('newPassword') newPassword: string,
    @CurrentUser('rememberMe') rememberMe: boolean,
    @Response({ passthrough: true }) res: Res,
  ) {
    const result = await this.service.selfChangePassword(id, currentPassword, newPassword);
    const session = await this.auth.issueSession(id, rememberMe);
    setSessionCookies(res, session, rememberMe);
    return { ...result, ...session };
  }

  @Post(':id/resend-invite')
  @Roles(UserRole.ADMIN)
  @RequireModule('users', 2)
  resendInvite(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('role') requesterRole: UserRole,
  ) {
    return this.service.resendInvite(id, orgId, requesterRole);
  }

  @Post('me/avatar')
  @HttpCode(HttpStatus.OK)
  // The size limit is applied while the upload is read, not after it is all in memory.
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: AVATAR_MAX_BYTES, files: 1, fields: 0 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload avatar image for the current user' })
  uploadAvatar(
    @CurrentUser('id') userId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.service.uploadAvatar(userId, file);
  }
}
