import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../common/decorators/public.decorator';
import { SignaturesService } from './signatures.service';
import { LinkAttachmentDto, LinkDto, LinkSignDto } from './dto/signatures.dto';
import { sendFile, sendPdf } from './signature-files';

/**
 * Signing by personal link, without account. Everything is a POST with the token in the body, so that it is not
 * written in access or audit logs. The limit is per address: a whole office can sit behind one.
 */
@Public()
@Throttle({ short: { limit: 60, ttl: 60_000 } })
@Controller('signatures/link')
export class SignaturesLinkController {
  constructor(private readonly svc: SignaturesService) {}

  @Post('view')
  @HttpCode(200)
  view(@Body() dto: LinkDto) {
    return this.svc.linkDocument(dto.token);
  }

  @Post('sign')
  @HttpCode(200)
  sign(@Body() dto: LinkSignDto, @Req() req: any) {
    return this.svc.signLink(dto, { ip: req.ip, userAgent: req.headers['user-agent'] });
  }

  @Post('attachment')
  @HttpCode(200)
  async attachment(@Body() dto: LinkAttachmentDto, @Res() res: any) {
    sendFile(res, await this.svc.linkAttachment(dto.token, dto.attachmentId));
  }

  @Post('receipt')
  @HttpCode(200)
  async receipt(@Body() dto: LinkDto, @Res() res: any) {
    sendPdf(res, await this.svc.linkReceipt(dto.token));
  }
}
