import { Module } from '@nestjs/common';
import { AutomationService } from './automation.service';
import { AutomationController } from './automation.controller';
import { AutomationEngine } from './automation.engine';
import { AutomationActions } from './automation.actions';
import { PrismaModule } from '../common/prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TasksModule } from '../tasks/tasks.module';
import { ApprovalsModule } from '../approvals/approvals.module';
import { LicenceAccessService } from '../licensing/licence-access.service';
import { LicensingModule } from '../licensing/licensing.module';

// Tasks, approvals and notifications are created through their own modules, so the same rules apply to them.
@Module({
  imports: [PrismaModule, NotificationsModule, TasksModule, ApprovalsModule, LicensingModule],
  controllers: [AutomationController],
  providers: [AutomationService, AutomationEngine, AutomationActions, LicenceAccessService],
  exports: [AutomationService],
})
export class AutomationModule {}
