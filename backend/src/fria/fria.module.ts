import { Module } from '@nestjs/common';
import { LicensingModule } from '../licensing/licensing.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { FriaController } from './fria.controller';
import { FriaService } from './fria.service';
import { FriaRemindersService } from './fria-reminders.service';

@Module({
  imports: [LicensingModule, PermissionsModule],
  controllers: [FriaController],
  providers: [FriaService, FriaRemindersService],
})
export class FriaModule {}
