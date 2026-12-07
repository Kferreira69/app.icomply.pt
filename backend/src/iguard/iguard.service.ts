import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../common/prisma/prisma.service';
import { RegisterDeviceDto } from './dto/register-device.dto';
import { DeviceReportDto } from './dto/device-report.dto';
import { DiscoveredDeviceDto } from './dto/probe-report.dto';
import { DeviceAgent, DeviceReport, NetworkProbe, DiscoveredDevice } from '../generated/prisma/client';

@Injectable()
export class IGuardService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Admin methods (JWT-auth, scoped to org) ─────────────────

  async listDevices(
    orgId: string,
  ): Promise<(Omit<DeviceAgent, 'deviceToken'> & { user: { firstName: string; lastName: string; email: string } })[]> {
    const devices = await this.prisma.deviceAgent.findMany({
      where: { organizationId: orgId },
      orderBy: { lastSeenAt: 'desc' },
      // only what identifies the person: the user record also holds credentials
      include: { user: { select: { firstName: true, lastName: true, email: true } } },
    });
    return devices.map(({ deviceToken: _token, ...rest }) => rest);
  }

  async getDevice(
    id: string,
    orgId: string,
  ): Promise<Omit<DeviceAgent, 'deviceToken'> & { reports: DeviceReport[] }> {
    const device = await this.prisma.deviceAgent.findFirst({
      where: { id, organizationId: orgId },
      include: {
        reports: {
          orderBy: { reportedAt: 'desc' },
          take: 50,
        },
      },
    });

    if (!device) {
      throw new NotFoundException('Device not found');
    }

    const { deviceToken: _token, ...rest } = device;
    return rest as Omit<DeviceAgent, 'deviceToken'> & { reports: DeviceReport[] };
  }

  async revokeDevice(id: string, orgId: string): Promise<void> {
    const device = await this.prisma.deviceAgent.findFirst({
      where: { id, organizationId: orgId },
    });

    if (!device) {
      throw new NotFoundException('Device not found');
    }

    await this.prisma.deviceAgent.update({
      where: { id },
      data: { status: 'REVOKED' },
    });
  }

  async getOrgStats(orgId: string): Promise<{
    total: number;
    active: number;
    compliant: number;
    nonCompliant: number;
    avgScore: number;
    scoreDistribution: { critical: number; medium: number; compliant: number };
    checkStats: {
      diskEncryption: number;
      screenLock: number;
      antivirusEnabled: number;
      osUpToDate: number;
    };
  }> {
    const devices = await this.prisma.deviceAgent.findMany({
      where: { organizationId: orgId, status: { not: 'REVOKED' } },
      select: {
        status: true,
        complianceScore: true,
        diskEncryption: true,
        screenLock: true,
        antivirusEnabled: true,
        osUpToDate: true,
      },
    });

    const total = devices.length;
    const active = devices.filter((d) => d.status === 'ACTIVE').length;
    const withScore = devices.filter((d) => d.complianceScore !== null);
    const compliant = withScore.filter((d) => (d.complianceScore ?? 0) >= 80).length;
    const nonCompliant = withScore.filter((d) => (d.complianceScore ?? 0) < 80).length;
    const avgScore =
      withScore.length > 0
        ? Math.round(
            withScore.reduce((sum, d) => sum + (d.complianceScore ?? 0), 0) / withScore.length,
          )
        : 0;

    const reported = devices.filter((d) => d.status === 'ACTIVE');
    const pct = (field: keyof typeof reported[0]): number => {
      if (reported.length === 0) return 0;
      const passing = reported.filter((d) => d[field] === true).length;
      return Math.round((passing / reported.length) * 100);
    };

    return {
      total,
      active,
      compliant,
      nonCompliant,
      avgScore,
      // revoked devices are out of the query; a device that never reported has no score to place
      scoreDistribution: {
        critical: withScore.filter((d) => (d.complianceScore ?? 0) < 50).length,
        medium: nonCompliant - withScore.filter((d) => (d.complianceScore ?? 0) < 50).length,
        compliant,
      },
      checkStats: {
        diskEncryption: pct('diskEncryption'),
        screenLock: pct('screenLock'),
        antivirusEnabled: pct('antivirusEnabled'),
        osUpToDate: pct('osUpToDate'),
      },
    };
  }

  // ─── Employee methods (JWT-auth) ─────────────────────────────

  async registerDevice(
    orgId: string,
    userId: string,
    dto: RegisterDeviceDto,
  ): Promise<{ deviceToken: string; deviceId: string }> {
    const device = await this.prisma.deviceAgent.create({
      data: {
        organizationId: orgId,
        userId,
        // The only credential of a public route: random, not the cuid default of the schema
        deviceToken: randomBytes(32).toString('hex'),
        deviceName: dto.deviceName,
        hostname: dto.hostname,
        os: dto.os,
        osVersion: dto.osVersion,
        arch: dto.arch,
        agentVersion: dto.agentVersion,
        deviceType: (dto.deviceType as any) ?? 'ENDPOINT',
        status: 'PENDING',
      },
    });

    return { deviceToken: device.deviceToken, deviceId: device.id };
  }

  async getMyDevice(
    userId: string,
    orgId: string,
  ): Promise<Omit<DeviceAgent, 'deviceToken'> | null> {
    const device = await this.prisma.deviceAgent.findFirst({
      where: { userId, organizationId: orgId, status: { not: 'REVOKED' } },
      orderBy: { registeredAt: 'desc' },
    });

    if (!device) return null;

    const { deviceToken: _token, ...rest } = device;
    return rest;
  }

  // ─── Agent method (device-token auth) ────────────────────────

  /** `device` comes from DeviceTokenGuard, which authenticated it. */
  async submitReport(
    device: Pick<DeviceAgent, 'id' | 'deviceType' | 'agentVersion' | 'osVersion'>,
    dto: DeviceReportDto,
  ): Promise<{ ok: boolean }> {
    // Prisma refuses a plain null on a Json column
    const openPorts = dto.openPorts ?? undefined;
    const isServer = device.deviceType === 'SERVER';
    let score = 0;

    if (isServer) {
      // Server scoring: 4 checks × 25 pts each (max 100)
      if (dto.sshRootLoginDisabled) score += 25;
      if (dto.firewallActive) score += 25;
      if (dto.osUpToDate) score += 25;
      if ((dto.pendingPatches ?? 0) === 0) score += 25;
    } else {
      // Endpoint scoring: 5 checks × 20 pts each (max 100)
      if (dto.diskEncryption) score += 20;
      if (dto.screenLock) score += 20;
      if (dto.antivirusEnabled) score += 20;
      if (dto.osUpToDate) score += 20;
      if (dto.passwordManager === true) score += 20;
    }

    // Create report record
    await this.prisma.deviceReport.create({
      data: {
        deviceId: device.id,
        agentVersion: dto.agentVersion,
        osVersion: dto.osVersion,
        diskEncryption: dto.diskEncryption ?? false,
        screenLock: dto.screenLock ?? false,
        antivirusEnabled: dto.antivirusEnabled ?? false,
        osUpToDate: dto.osUpToDate ?? false,
        passwordManager: dto.passwordManager,
        screenLockTimeout: dto.screenLockTimeout,
        sshRootLoginDisabled: dto.sshRootLoginDisabled,
        firewallActive: dto.firewallActive,
        pendingPatches: dto.pendingPatches,
        openPorts,
        complianceScore: score,
        rawData: dto.rawData ?? undefined,
      },
    });

    // Update agent with latest state
    await this.prisma.deviceAgent.update({
      where: { id: device.id },
      data: {
        status: 'ACTIVE',
        lastSeenAt: new Date(),
        agentVersion: dto.agentVersion ?? device.agentVersion,
        osVersion: dto.osVersion ?? device.osVersion,
        diskEncryption: dto.diskEncryption,
        screenLock: dto.screenLock,
        antivirusEnabled: dto.antivirusEnabled,
        osUpToDate: dto.osUpToDate,
        passwordManager: dto.passwordManager,
        screenLockTimeout: dto.screenLockTimeout,
        sshRootLoginDisabled: dto.sshRootLoginDisabled,
        firewallActive: dto.firewallActive,
        pendingPatches: dto.pendingPatches,
        openPorts,
        complianceScore: score,
      },
    });

    return { ok: true };
  }

  // ─── Network Probe methods ────────────────────────────────────

  /** The token signs the reports of a probe: sent only to who can manage iGuard (`withToken`). */
  async listProbes(
    orgId: string,
    withToken: boolean,
  ): Promise<(Omit<NetworkProbe, 'probeToken'> & { probeToken?: string; _count: { discoveredDevices: number } })[]> {
    const probes = await this.prisma.networkProbe.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { discoveredDevices: true } } },
    });
    return withToken ? probes : probes.map(({ probeToken: _token, ...rest }) => rest);
  }

  async createProbe(orgId: string, name: string, subnetCIDR: string): Promise<NetworkProbe> {
    return this.prisma.networkProbe.create({
      // The token is the only credential of a public route: random, not the cuid default of the schema
      data: { organizationId: orgId, name, subnetCIDR, probeToken: randomBytes(32).toString('hex') },
    });
  }

  async getProbeDevices(probeId: string, orgId: string): Promise<DiscoveredDevice[]> {
    const probe = await this.prisma.networkProbe.findFirst({
      where: { id: probeId, organizationId: orgId },
    });
    if (!probe) throw new NotFoundException('Probe not found');

    return this.prisma.discoveredDevice.findMany({
      where: { probeId },
      orderBy: { lastSeenAt: 'desc' },
    });
  }

  async deleteProbe(probeId: string, orgId: string): Promise<void> {
    const probe = await this.prisma.networkProbe.findFirst({
      where: { id: probeId, organizationId: orgId },
    });
    if (!probe) throw new NotFoundException('Probe not found');
    await this.prisma.networkProbe.delete({ where: { id: probeId } });
  }

  /** `probeId` comes from ProbeTokenGuard, which authenticated the probe. */
  async submitProbeReport(
    probeId: string,
    devices: DiscoveredDeviceDto[],
  ): Promise<{ ok: boolean; upserted: number }> {
    let upserted = 0;
    for (const d of devices) {
      // Prisma refuses a plain null on a Json column
      const openPorts = d.openPorts ?? undefined;
      await this.prisma.discoveredDevice.upsert({
        where: { probeId_ipAddress: { probeId, ipAddress: d.ipAddress } },
        create: {
          probeId,
          ipAddress: d.ipAddress,
          hostname: d.hostname,
          macAddress: d.macAddress,
          vendor: d.vendor,
          deviceCategory: d.deviceCategory,
          os: d.os,
          firmwareVersion: d.firmwareVersion,
          openPorts,
          lastSeenAt: new Date(),
          firstSeenAt: new Date(),
        },
        update: {
          hostname: d.hostname,
          macAddress: d.macAddress,
          vendor: d.vendor,
          deviceCategory: d.deviceCategory,
          os: d.os,
          firmwareVersion: d.firmwareVersion,
          openPorts,
          lastSeenAt: new Date(),
        },
      });
      upserted++;
    }

    await this.prisma.networkProbe.update({
      where: { id: probeId },
      data: { lastScannedAt: new Date(), status: 'ACTIVE' },
    });

    return { ok: true, upserted };
  }
}
