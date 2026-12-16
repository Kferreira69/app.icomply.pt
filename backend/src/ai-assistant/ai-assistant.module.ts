import { Module } from '@nestjs/common';
import { AiAssistantController } from './ai-assistant.controller';
import { AiAssistantService } from './ai-assistant.service';
import { AiCredentialsService } from './ai-credentials.service';
import { AiUsageController } from './ai-usage.controller';
import { AiUsageService } from './ai-usage.service';
import { AiWalletModule } from '../ai-billing/ai-wallet.module';

@Module({
  imports: [AiWalletModule],
  controllers: [AiAssistantController, AiUsageController],
  providers: [AiAssistantService, AiCredentialsService, AiUsageService],
})
export class AiAssistantModule {}
