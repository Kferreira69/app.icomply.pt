import {
  Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, Res, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  AcceptDpaDto, ObjectNoticeDto, PublishDpaDto, PublishNoticeDto, RecordSignedDpaDto,
} from './dto/legal.dto';
import { Actor, LegalService } from './legal.service';

const actorOf = (user: any): Actor => ({ userId: user.userId ?? user.id, organizationId: user.organizationId, role: user.role });

@UseGuards(JwtAuthGuard)
@Controller('legal')
export class LegalController {
  constructor(private readonly legal: LegalService) {}

  @Get('status')
  status(@CurrentUser() user: any) {
    return this.legal.status(actorOf(user));
  }

  @Get('dpa/pdf')
  async dpaPdf(@Res() res: any) {
    const { fileName, pdf } = await this.legal.currentDpaPdf();
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
    });
    res.send(pdf);
  }

  @Post('dpa/accept')
  accept(@CurrentUser() user: any, @Body() dto: AcceptDpaDto, @Req() req: any) {
    return this.legal.acceptDpa(actorOf(user), dto, { ip: req.ip, userAgent: req.headers['user-agent'] });
  }

  @Get('notices')
  notices(@CurrentUser() user: any) {
    return this.legal.myNotices(actorOf(user));
  }

  @Post('notices/:id/read')
  read(@CurrentUser() user: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.legal.markRead(actorOf(user), id);
  }

  @Post('notices/:id/object')
  object(@CurrentUser() user: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ObjectNoticeDto) {
    return this.legal.objectTo(actorOf(user), id, dto.reason);
  }

  // ── Backoffice (the service checks it is the platform's super-admin) ──

  @Get('admin/overview')
  overview(@CurrentUser() user: any) {
    return this.legal.overview(actorOf(user).userId);
  }

  @Post('admin/dpa')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 } }))
  publishDpa(@CurrentUser() user: any, @Body() dto: PublishDpaDto, @UploadedFile() file: any) {
    return this.legal.publishDpa(actorOf(user).userId, dto, file);
  }

  @Post('admin/dpa/signed')
  signed(@CurrentUser() user: any, @Body() dto: RecordSignedDpaDto) {
    return this.legal.recordSignedDpa(actorOf(user).userId, dto);
  }

  @Post('admin/notices')
  publishNotice(@CurrentUser() user: any, @Body() dto: PublishNoticeDto) {
    return this.legal.publishNotice(actorOf(user).userId, dto);
  }
}
