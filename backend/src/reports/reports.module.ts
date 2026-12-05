import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { LicensingModule } from '../licensing/licensing.module';
import { ReportsService } from './reports.service';
import { ReportsController } from './reports.controller';
import { AdvancedReportingService } from './advanced/advanced.service';
import { AdvancedReportingController } from './advanced/advanced.controller';

@Module({
  imports: [ScheduleModule, LicensingModule],
  providers: [ReportsService, AdvancedReportingService],
  // advanced first: its fixed routes must not be read as /reports/:id
  controllers: [AdvancedReportingController, ReportsController],
  exports: [ReportsService],
})
export class ReportsModule {}
