import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { LicensingController } from './licensing.controller';
import { LicensingService } from './licensing.service';
import { MailModule } from '../common/mail/mail.module';
import { LicenceAccessInterceptor } from './licence-access.interceptor';
import { LicenceAccessService } from './licence-access.service';
import { EntitlementsService } from './entitlements.service';
import { FeatureAccessInterceptor } from './feature-access.interceptor';
import { StripePaymentsService } from './stripe/stripe-payments.service';
import { AiWalletModule } from '../ai-billing/ai-wallet.module';
import { AddonSubscriptionService } from './stripe/addon-subscription.service';
import { SubscriptionChangesService } from './stripe/subscription-changes.service';

@Module({
  imports:     [MailModule, AiWalletModule],
  controllers: [LicensingController],
  providers:   [
    LicensingService,
    StripePaymentsService,
    AddonSubscriptionService,
    SubscriptionChangesService,
    LicenceAccessService,
    EntitlementsService,
    { provide: APP_INTERCEPTOR, useClass: LicenceAccessInterceptor },
    { provide: APP_INTERCEPTOR, useClass: FeatureAccessInterceptor },
  ],
  exports:     [LicensingService, EntitlementsService],
})
export class LicensingModule {}
