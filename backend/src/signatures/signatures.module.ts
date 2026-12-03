import { Module } from '@nestjs/common';
import { PermissionsModule } from '../permissions/permissions.module';
import { LicensingModule } from '../licensing/licensing.module';
import { SignaturesController } from './signatures.controller';
import { SignaturesLinkController } from './signatures-link.controller';
import { SignaturesService } from './signatures.service';

@Module({
  imports: [PermissionsModule, LicensingModule],
  controllers: [SignaturesLinkController, SignaturesController],
  providers: [SignaturesService],
})
export class SignaturesModule {}
