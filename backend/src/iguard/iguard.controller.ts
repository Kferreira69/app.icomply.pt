import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Req,
  UseGuards,
  UseInterceptors,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IGuardService } from './iguard.service';
import { RegisterDeviceDto } from './dto/register-device.dto';
import { DeviceReportDto } from './dto/device-report.dto';
import { ProbeReportDto } from './dto/probe-report.dto';
import { CreateProbeDto } from './dto/create-probe.dto';
import { ProbeTokenGuard } from './guards/probe-token.guard';
import { AgentReportInterceptor } from './agent-report.interceptor';
import { Public } from '../common/decorators/public.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { DeviceTokenGuard } from './guards/device-token.guard';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { PermissionsService } from '../permissions/permissions.service';
import { RequireModule } from '../permissions/require-module.decorator';
import { RequireFeature } from '../licensing/require-feature.decorator';

@ApiTags('iGuard')
@RequireFeature('iguard')
@Controller('iguard')
export class IGuardController {
  constructor(
    private readonly service: IGuardService,
    private readonly permissions: PermissionsService,
  ) {}

  // ─── Stats ───────────────────────────────────────────────────

  @Get('stats')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('iguard', 1)
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Get device compliance stats for the organisation' })
  getStats(@CurrentUser('organizationId') orgId: string) {
    return this.service.getOrgStats(orgId);
  }

  // ─── Device list ─────────────────────────────────────────────

  @Get('devices')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('iguard', 1)
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'List all devices in the organisation' })
  listDevices(@CurrentUser('organizationId') orgId: string) {
    return this.service.listDevices(orgId);
  }

  // ─── My device (employee) ────────────────────────────────────

  @Get('devices/mine')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('iguard', 1)
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: "Get the current user's registered device" })
  getMyDevice(
    @CurrentUser('id') userId: string,
    @CurrentUser('organizationId') orgId: string,
  ) {
    return this.service.getMyDevice(userId, orgId);
  }

  // ─── Register device (employee) ──────────────────────────────

  @Post('devices/register')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('iguard', 2)
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Register a new device and receive a device token' })
  @ApiResponse({
    status: 201,
    description: 'Returns deviceToken (shown only once) and deviceId',
  })
  registerDevice(
    @Body() dto: RegisterDeviceDto,
    @CurrentUser('id') userId: string,
    @CurrentUser('organizationId') orgId: string,
  ) {
    return this.service.registerDevice(orgId, userId, dto);
  }

  // ─── Revoke device (admin) ───────────────────────────────────

  @Delete('devices/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('iguard', 2)
  @ApiBearerAuth('JWT')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a device' })
  revokeDevice(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
  ) {
    return this.service.revokeDevice(id, orgId);
  }

  // ─── Device detail (admin) ───────────────────────────────────

  @Get('devices/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('iguard', 1)
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Get device detail with last 50 reports' })
  getDevice(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
  ) {
    return this.service.getDevice(id, orgId);
  }

  // ─── Submit report (agent — device token auth) ───────────────

  @Post('report')
  @Public() // no user session: DeviceTokenGuard authenticates the device
  @UseGuards(DeviceTokenGuard)
  @UseInterceptors(AgentReportInterceptor)
  // Per address, counted before the token is checked; the devices of an office report from the same one
  @Throttle({
    short: { limit: 5, ttl: 1_000 },
    medium: { limit: 60, ttl: 60_000 },
    long: { limit: 600, ttl: 3_600_000 },
  })
  @ApiOperation({
    summary: 'Submit a compliance report (agent-auth via device token)',
    description:
      'Authenticate with `Authorization: Bearer <deviceToken>`. No user JWT required.',
  })
  @ApiResponse({ status: 201, description: '{ ok: true }' })
  submitReport(@Body() dto: DeviceReportDto, @Req() req: any) {
    return this.service.submitReport(req.device, dto);
  }

  // ─── Network Probes (admin) ──────────────────────────────────

  @Get('probes')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('iguard', 1)
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'List network probes for the organisation (the token only with write access)' })
  async listProbes(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('id') userId: string,
  ) {
    const levels = await this.permissions.getUserPermissions(userId);
    return this.service.listProbes(orgId, (levels.iguard ?? 0) >= 2);
  }

  @Post('probes')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('iguard', 2)
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Create a new network probe' })
  createProbe(
    @CurrentUser('organizationId') orgId: string,
    @Body() body: CreateProbeDto,
  ) {
    return this.service.createProbe(orgId, body.name, body.subnetCIDR);
  }

  @Delete('probes/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('iguard', 2)
  @ApiBearerAuth('JWT')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a network probe' })
  deleteProbe(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
  ) {
    return this.service.deleteProbe(id, orgId);
  }

  @Get('probes/:id/devices')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('iguard', 1)
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'List discovered devices for a probe' })
  getProbeDevices(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
  ) {
    return this.service.getProbeDevices(id, orgId);
  }

  // ─── Probe report (agent — probe token auth) ─────────────────

  @Post('probe-report')
  @Public() // no user session: ProbeTokenGuard authenticates the probe
  @UseGuards(ProbeTokenGuard)
  // Per address, counted before the token is checked
  @Throttle({
    short: { limit: 2, ttl: 1_000 },
    medium: { limit: 10, ttl: 60_000 },
    long: { limit: 120, ttl: 3_600_000 },
  })
  @ApiOperation({
    summary: 'Submit discovered devices from a network probe (probe token auth)',
    description: 'Authenticate with `Authorization: Bearer <probeToken>`. No user JWT required.',
  })
  @ApiResponse({ status: 201, description: '{ ok: true, upserted: number }' })
  submitProbeReport(@Body() dto: ProbeReportDto, @Req() req: any) {
    return this.service.submitProbeReport(req.probe.id, dto.devices);
  }
}
