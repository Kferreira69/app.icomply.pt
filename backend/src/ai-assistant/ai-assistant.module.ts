import { Module } from '@nestjs/common';
import { AiAssistantController } from './ai-assistant.controller';
import { AiAssistantService } from './ai-assistant.service';
import { AiCredentialsService } from './ai-credentials.service';

@Module({
  controllers: [AiAssistantController],
  providers: [AiAssistantService, AiCredentialsService],
})
export class AiAssistantModule {}
