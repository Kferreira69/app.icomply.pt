import { Module } from '@nestjs/common';
import { VendorsService } from './vendors.service';
import { VendorsController } from './vendors.controller';
import { VendorReviewsService } from './vendor-reviews.service';
import { MailModule } from '../common/mail/mail.module';
import { LicensingModule } from '../licensing/licensing.module';

@Module({
  imports: [MailModule, LicensingModule],
  controllers: [VendorsController],
  providers: [VendorsService, VendorReviewsService],
  exports: [VendorsService],
})
export class VendorsModule {}
