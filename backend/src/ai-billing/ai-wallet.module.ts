import { Module } from '@nestjs/common';
import { AiWalletService } from './ai-wallet.service';

@Module({
  providers: [AiWalletService],
  exports: [AiWalletService],
})
export class AiWalletModule {}
