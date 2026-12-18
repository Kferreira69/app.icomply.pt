import { Module } from '@nestjs/common';
import { LicensingModule } from '../licensing/licensing.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { AiLabellingController } from './ai-labelling.controller';
import { AiLabellingService } from './ai-labelling.service';
import { AiLabellingRemindersService } from './ai-labelling-reminders.service';

@Module({
  imports: [LicensingModule, PermissionsModule],
  controllers: [AiLabellingController],
  providers: [AiLabellingService, AiLabellingRemindersService],
})
export class AiLabellingModule {}
