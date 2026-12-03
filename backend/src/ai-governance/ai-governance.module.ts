import { Module } from '@nestjs/common';
import { AiGovernanceController } from './ai-governance.controller';
import { AiGovernanceService } from './ai-governance.service';
import { AiInventoryService } from './ai-inventory.service';
import { PermissionsModule } from '../permissions/permissions.module';
import { LicensingModule } from '../licensing/licensing.module';

@Module({
  imports:     [PermissionsModule, LicensingModule],
  controllers: [AiGovernanceController],
  providers:   [AiGovernanceService, AiInventoryService],
  exports:     [AiGovernanceService],
})
export class AiGovernanceModule {}
