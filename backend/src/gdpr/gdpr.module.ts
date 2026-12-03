import { Module } from '@nestjs/common';
import { GdprService } from './gdpr.service';
import { GdprController } from './gdpr.controller';
import { PermissionsModule } from '../permissions/permissions.module';
import { LicensingModule } from '../licensing/licensing.module';
import { DsarController } from './dsar.controller';
import { DsarWorkflowService } from './dsar-workflow.service';
import { DsarRemindersService } from './dsar-reminders.service';

@Module({
  imports: [PermissionsModule, LicensingModule],
  // DsarController first: its fixed routes (dsar/features…) must win over dsar/:id
  controllers: [DsarController, GdprController],
  providers: [GdprService, DsarWorkflowService, DsarRemindersService],
  exports: [GdprService],
})
export class GdprModule {}
