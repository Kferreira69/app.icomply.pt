import { Module } from '@nestjs/common';
import { LicensingModule } from '../licensing/licensing.module';
import { AiBillingController } from './ai-billing.controller';
import { AiWalletModule } from './ai-wallet.module';

@Module({
  imports: [LicensingModule, AiWalletModule],
  controllers: [AiBillingController],
})
export class AiBillingModule {}
