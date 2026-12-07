import { Module } from '@nestjs/common';
import { WhistleblowController } from './whistleblow.controller';
import { WhistleblowService } from './whistleblow.service';
import { WhistleblowChannelService } from './whistleblow-channel.service';
import { WhistleblowAlertsService } from './whistleblow-alerts.service';

@Module({
  controllers: [WhistleblowController],
  providers: [WhistleblowService, WhistleblowChannelService, WhistleblowAlertsService],
  exports: [WhistleblowService],
})
export class WhistleblowModule {}
