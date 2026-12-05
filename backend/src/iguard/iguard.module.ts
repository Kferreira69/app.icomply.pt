import { Module } from '@nestjs/common';
import { IGuardController } from './iguard.controller';
import { IGuardService } from './iguard.service';
import { DeviceTokenGuard } from './guards/device-token.guard';
import { ProbeTokenGuard } from './guards/probe-token.guard';
import { AgentReportInterceptor } from './agent-report.interceptor';

@Module({
  controllers: [IGuardController],
  providers: [IGuardService, DeviceTokenGuard, ProbeTokenGuard, AgentReportInterceptor],
  exports: [IGuardService],
})
export class IGuardModule {}
