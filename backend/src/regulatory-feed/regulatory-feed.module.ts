import { Module } from '@nestjs/common';
import { PrismaModule } from '../common/prisma/prisma.module';
import { LicensingModule } from '../licensing/licensing.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { RegulatoryChangeModule } from '../regulatory-change/regulatory-change.module';
import { TasksModule } from '../tasks/tasks.module';
import { RegulatoryFeedController } from './regulatory-feed.controller';
import { RegulatoryFeedService } from './regulatory-feed.service';
import { RegulatoryMonitorService } from './regulatory-monitor.service';

@Module({
  imports: [PrismaModule, LicensingModule, PermissionsModule, RegulatoryChangeModule, TasksModule],
  controllers: [RegulatoryFeedController],
  providers: [RegulatoryFeedService, RegulatoryMonitorService],
  exports: [RegulatoryFeedService],
})
export class RegulatoryFeedModule {}
