import { Module } from '@nestjs/common';
import { PrismaModule } from '../common/prisma/prisma.module';
import { LicensingModule } from '../licensing/licensing.module';
import { RisksModule } from '../risks/risks.module';
import { TasksModule } from '../tasks/tasks.module';
import { ItsmModule } from '../itsm/itsm.module';
import { ApiKeysController } from './api-keys.controller';
import { ApiKeysService } from './api-keys.service';
import { ApiKeyGuard } from './api-key.guard';
import { IntegrationController } from './integration.controller';
import { IntegrationService } from './integration.service';

@Module({
  imports: [PrismaModule, LicensingModule, RisksModule, TasksModule, ItsmModule],
  controllers: [ApiKeysController, IntegrationController],
  providers: [ApiKeysService, ApiKeyGuard, IntegrationService],
})
export class ApiAccessModule {}
