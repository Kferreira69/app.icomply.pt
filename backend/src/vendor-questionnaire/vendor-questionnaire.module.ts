import { Module } from '@nestjs/common';
import { PrismaModule } from '../common/prisma/prisma.module';
import { MailModule } from '../common/mail/mail.module';
import { LicensingModule } from '../licensing/licensing.module';
import { VendorQuestionnaireController } from './vendor-questionnaire.controller';
import { VendorQuestionnaireService } from './vendor-questionnaire.service';

@Module({
  imports: [PrismaModule, MailModule, LicensingModule],
  controllers: [VendorQuestionnaireController],
  providers: [VendorQuestionnaireService],
  exports: [VendorQuestionnaireService],
})
export class VendorQuestionnaireModule {}
