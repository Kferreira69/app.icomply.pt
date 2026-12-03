import { Module } from '@nestjs/common';
import { PrismaModule } from '../common/prisma/prisma.module';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';
import { WebhookScheduleService } from './webhook-schedule.service';
import { LicensingModule } from '../licensing/licensing.module';
import { PermissionsModule } from '../permissions/permissions.module';

@Module({
  imports: [PrismaModule, LicensingModule, PermissionsModule],
  controllers: [WebhooksController],
  providers: [WebhooksService, WebhookScheduleService],
  exports: [WebhooksService],
})
export class WebhooksModule {}
