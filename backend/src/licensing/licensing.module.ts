import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { LicensingController } from './licensing.controller';
import { LicensingService } from './licensing.service';
import { MailModule } from '../common/mail/mail.module';
import { LicenceAccessInterceptor } from './licence-access.interceptor';
import { LicenceAccessService } from './licence-access.service';
import { StripePaymentsService } from './stripe/stripe-payments.service';

@Module({
  imports:     [MailModule],
  controllers: [LicensingController],
  providers:   [
    LicensingService,
    StripePaymentsService,
    LicenceAccessService,
    { provide: APP_INTERCEPTOR, useClass: LicenceAccessInterceptor },
  ],
  exports:     [LicensingService],
})
export class LicensingModule {}
