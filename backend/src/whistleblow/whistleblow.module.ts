import { Module } from '@nestjs/common';
import { WhistleblowController } from './whistleblow.controller';
import { WhistleblowService } from './whistleblow.service';
import { WhistleblowChannelService } from './whistleblow-channel.service';
import { WhistleblowAlertsService } from './whistleblow-alerts.service';
import { WhistleblowConversationService } from './whistleblow-conversation.service';
import { WhistleblowRemindersService } from './whistleblow-reminders.service';
import { WhistleblowSealingService } from './whistleblow-sealing.service';

@Module({
  controllers: [WhistleblowController],
  providers: [
    WhistleblowService,
    WhistleblowChannelService,
    WhistleblowAlertsService,
    WhistleblowConversationService,
    WhistleblowRemindersService,
    WhistleblowSealingService,
  ],
  exports: [WhistleblowService],
})
export class WhistleblowModule {}
