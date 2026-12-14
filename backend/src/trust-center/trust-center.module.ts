import { Module } from '@nestjs/common';
import { TrustCenterController } from './trust-center.controller';
import { TrustCenterService } from './trust-center.service';
import { LicensingModule } from '../licensing/licensing.module';

@Module({
  imports: [LicensingModule],
  controllers: [TrustCenterController],
  providers: [TrustCenterService],
  exports: [TrustCenterService],
})
export class TrustCenterModule {}
