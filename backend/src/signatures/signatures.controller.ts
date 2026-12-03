import {
  Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, Res, UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { RequireModule } from '../permissions/require-module.decorator';
import { SignaturesService } from './signatures.service';
import { CreateSignatureRequestDto, PeopleDto, SignDto } from './dto/signatures.dto';
import { sendFile, sendPdf } from './signature-files';

const uid = (user: any): string => user.userId ?? user.id;

/**
 * Managing requests needs write access to Policies (it shows names, emails and addresses of colleagues).
 * Signing what was asked of me (`mine`) needs only a session, whatever the role.
 */
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('signatures')
export class SignaturesController {
  constructor(private readonly svc: SignaturesService) {}

  @Get('features')
  features(@CurrentUser() user: any) {
    return this.svc.features(user.organizationId);
  }

  @Get('options')
  @RequireModule('policies', 2)
  options(@CurrentUser() user: any) {
    return this.svc.options(user.organizationId);
  }

  @Get('coverage')
  @RequireModule('aiGovernance', 1)
  coverage(@CurrentUser() user: any) {
    return this.svc.coverage(user.organizationId);
  }

  // ── Mine (before the routes with :id) ────────────────────────

  @Get('mine')
  mine(@CurrentUser() user: any) {
    return this.svc.mine(user.organizationId, uid(user));
  }

  @Get('mine/:recipientId')
  myDocument(@CurrentUser() user: any, @Param('recipientId', ParseUUIDPipe) recipientId: string) {
    return this.svc.myDocument(user.organizationId, uid(user), recipientId);
  }

  @Post('mine/:recipientId/sign')
  @HttpCode(200)
  sign(
    @CurrentUser() user: any,
    @Param('recipientId', ParseUUIDPipe) recipientId: string,
    @Body() dto: SignDto,
    @Req() req: any,
  ) {
    return this.svc.signMine(user.organizationId, uid(user), recipientId, dto, { ip: req.ip, userAgent: req.headers['user-agent'] });
  }

  @Get('mine/:recipientId/attachments/:attachmentId')
  async myAttachment(
    @CurrentUser() user: any,
    @Param('recipientId', ParseUUIDPipe) recipientId: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Res() res: any,
  ) {
    sendFile(res, await this.svc.myAttachment(user.organizationId, uid(user), recipientId, attachmentId));
  }

  @Get('mine/:recipientId/receipt')
  async myReceipt(@CurrentUser() user: any, @Param('recipientId', ParseUUIDPipe) recipientId: string, @Res() res: any) {
    sendPdf(res, await this.svc.myReceipt(user.organizationId, uid(user), recipientId));
  }

  // ── Requests ─────────────────────────────────────────────────

  @Get()
  @RequireModule('policies', 2)
  list(@CurrentUser() user: any) {
    return this.svc.list(user.organizationId);
  }

  @Post()
  @RequireModule('policies', 2)
  create(@CurrentUser() user: any, @Body() dto: CreateSignatureRequestDto) {
    return this.svc.create(user.organizationId, uid(user), dto);
  }

  @Get(':id')
  @RequireModule('policies', 2)
  detail(@CurrentUser() user: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.detail(user.organizationId, id);
  }

  @Post(':id/recipients')
  @RequireModule('policies', 2)
  addPeople(@CurrentUser() user: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PeopleDto) {
    return this.svc.addPeople(user.organizationId, id, dto);
  }

  @Post(':id/remind')
  @HttpCode(200)
  @RequireModule('policies', 2)
  remindAll(@CurrentUser() user: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.remind(user.organizationId, id);
  }

  @Post(':id/recipients/:recipientId/remind')
  @HttpCode(200)
  @RequireModule('policies', 2)
  remindOne(
    @CurrentUser() user: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('recipientId', ParseUUIDPipe) recipientId: string,
  ) {
    return this.svc.remind(user.organizationId, id, recipientId);
  }

  @Delete(':id/recipients/:recipientId')
  @RequireModule('policies', 2)
  revoke(
    @CurrentUser() user: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('recipientId', ParseUUIDPipe) recipientId: string,
  ) {
    return this.svc.revoke(user.organizationId, id, recipientId);
  }

  @Post(':id/close')
  @HttpCode(200)
  @RequireModule('policies', 2)
  close(@CurrentUser() user: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.finish(user.organizationId, id, 'CLOSED');
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @RequireModule('policies', 2)
  cancel(@CurrentUser() user: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.finish(user.organizationId, id, 'CANCELLED');
  }

  @Get(':id/attachments/:attachmentId')
  @RequireModule('policies', 2)
  async attachment(
    @CurrentUser() user: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Res() res: any,
  ) {
    sendFile(res, await this.svc.attachmentFile(user.organizationId, id, attachmentId));
  }

  @Get(':id/records/:recordId/receipt')
  @RequireModule('policies', 2)
  async receipt(
    @CurrentUser() user: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('recordId', ParseUUIDPipe) recordId: string,
    @Res() res: any,
  ) {
    sendPdf(res, await this.svc.receipt(user.organizationId, id, recordId));
  }
}
