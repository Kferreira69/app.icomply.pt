import { Module } from '@nestjs/common';
import { LicensingModule } from '../licensing/licensing.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { VulnerabilitiesController } from './vulnerabilities.controller';
import { VulnerabilitiesService } from './vulnerabilities.service';
import { VulnerabilityRemindersService } from './vulnerability-reminders.service';

@Module({
  imports: [LicensingModule, PermissionsModule],
  controllers: [VulnerabilitiesController],
  providers: [VulnerabilitiesService, VulnerabilityRemindersService],
})
export class VulnerabilitiesModule {}
