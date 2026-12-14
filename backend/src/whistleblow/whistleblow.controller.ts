import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Param,
  Body,
  Query,
  UseGuards,
  Request,
  Ip,
  HttpCode,
  HttpStatus,
  Header,
  Res,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../common/decorators/public.decorator';
import { WhistleblowService } from './whistleblow.service';
import { WhistleblowChannelService } from './whistleblow-channel.service';
import { CONVERSATION_LIMITS, Upload, WhistleblowConversationService } from './whistleblow-conversation.service';
import { sendAttachment } from '../common/storage/attachment';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { RequireModule } from '../permissions/require-module.decorator';
import { RequireFeature } from '../licensing/require-feature.decorator';

// The body of a message of the conversation: text fields and the attached files, held in memory while checked.
const messageUpload = () =>
  FilesInterceptor('files', CONVERSATION_LIMITS.filesPerMessage, {
    limits: {
      fileSize: CONVERSATION_LIMITS.fileBytes,
      files: CONVERSATION_LIMITS.filesPerMessage,
      fields: 10,
      fieldSize: 40_000,
    },
  });

// ─────────────────────────────────────────────────────────────
// PUBLIC routes (no auth) — for anonymous/identified reporters
// ─────────────────────────────────────────────────────────────

@RequireFeature('whistleblow')
@Controller('whistleblow')
export class WhistleblowController {
  constructor(
    private readonly svc: WhistleblowService,
    private readonly channel: WhistleblowChannelService,
    private readonly conversation: WhistleblowConversationService,
  ) {}

  // @Public() is what lifts the global login guard. None of these routes is request-logged or audited (see the two
  // interceptors): an IP address next to the time of a report would undo the anonymity of the channel.

  // POST /whistleblow/submit/:orgSlug — public
  @Public()
  @Throttle({ short: { limit: 10, ttl: 600_000 } }) // 10 reports / 10 min per address
  @Post('submit/:orgSlug')
  @HttpCode(HttpStatus.CREATED)
  submit(@Param('orgSlug') orgSlug: string, @Body() body: any) {
    return this.svc.submitBySlug(orgSlug, body);
  }

  // POST /whistleblow/status/check { token } — public (reporter checks status; what the page uses)
  @Public()
  @Throttle({ short: { limit: 30, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Post('status/check')
  @HttpCode(HttpStatus.OK)
  checkStatusByBody(@Body() body: any) {
    return this.svc.getStatusByToken(body?.token);
  }

  // GET /whistleblow/status/:token — public, kept for pages already open and older clients
  @Public()
  @Throttle({ short: { limit: 30, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Get('status/:token')
  checkStatus(@Param('token') token: string) {
    return this.svc.getStatusByToken(token);
  }

  // The conversation, for the reporter. Under status/, like the check above: never logged, and the code travels in the
  // body.

  // POST /whistleblow/status/conversation { token }
  @Public()
  @Throttle({ short: { limit: 60, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Post('status/conversation')
  @HttpCode(HttpStatus.OK)
  reporterConversation(@Body() body: any) {
    return this.conversation.forReporter(body?.token);
  }

  // POST /whistleblow/status/messages (multipart: token, threadId | subject, body, files)
  @Public()
  @Throttle({ short: { limit: 20, ttl: 600_000 } })
  @Header('Cache-Control', 'no-store')
  @Post('status/messages')
  @UseInterceptors(messageUpload())
  reporterMessage(@Body() body: any, @UploadedFiles() files?: Upload[]) {
    return this.conversation.reporterPost(body?.token, body, files);
  }

  // POST /whistleblow/status/file { token, fileId }
  @Public()
  @Throttle({ short: { limit: 30, ttl: 60_000 } })
  @Post('status/file')
  @HttpCode(HttpStatus.OK)
  async reporterFile(@Body() body: any, @Res({ passthrough: true }) res: Response) {
    const file = await this.conversation.reporterFile(body?.token, body?.fileId);
    return sendAttachment(res, file.data, file.name);
  }

  // ─────────────────────────────────────────────────────────────
  // PROTECTED routes — management dashboard
  // ─────────────────────────────────────────────────────────────

  // GET /whistleblow/dashboard
  @Get('dashboard')
  @RequireFeature('whistleblow_reports')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 1)
  async dashboard(@Request() req: any) {
    return this.svc.getDashboard(req.user.organizationId, req.user.id);
  }

  // GET /whistleblow/reports
  @Get('reports')
  @RequireFeature('whistleblow_reports')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 1)
  async listReports(@Request() req: any, @Query() query: any) {
    return this.svc.listReports(req.user.organizationId, query, req.user.id);
  }

  // GET /whistleblow/reports/:id
  @Get('reports/:id')
  @RequireFeature('whistleblow_reports')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 1)
  async getReport(@Request() req: any, @Param('id') id: string) {
    return this.svc.getReport(req.user.organizationId, id, req.user.id);
  }

  // PATCH /whistleblow/reports/:id
  @Patch('reports/:id')
  @RequireFeature('whistleblow_reports')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 2)
  async updateReport(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: any,
  ) {
    return this.svc.updateReport(req.user.organizationId, id, body, req.user.id);
  }

  // POST /whistleblow/reports/:id/notes
  @Post('reports/:id/notes')
  @RequireFeature('whistleblow_reports')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 2)
  async addNote(
    @Request() req: any,
    @Param('id') id: string,
    @Body('note') note: string,
  ) {
    return this.svc.addNote(req.user.organizationId, id, note, req.user.id);
  }

  // ── Who handles the channel and each case ────────────────────

  // GET /whistleblow/channel
  @Get('channel')
  @RequireFeature('whistleblow_reports')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 1)
  async getChannel(@Request() req: any) {
    return this.channel.describe(req.user.organizationId, req.user);
  }

  // PUT /whistleblow/channel — administrators (checked by the service)
  @Put('channel')
  @RequireFeature('whistleblow_reports')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 1)
  async designate(@Request() req: any, @Body() body: any) {
    return this.channel.designate(req.user.organizationId, req.user, body);
  }

  // PUT /whistleblow/reports/:id/team
  @Put('reports/:id/team')
  @RequireFeature('whistleblow_reports')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 2)
  async setTeam(@Request() req: any, @Param('id') id: string, @Body() body: any) {
    return this.channel.setTeam(req.user.organizationId, id, req.user.id, body);
  }

  // POST /whistleblow/reports/:id/conflict
  @Post('reports/:id/conflict')
  @RequireFeature('whistleblow_reports')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 2)
  async declareConflict(@Request() req: any, @Param('id') id: string, @Body() body: any) {
    return this.channel.exclude(req.user.organizationId, id, req.user.id, body);
  }

  // GET /whistleblow/reports/:id/trail
  @Get('reports/:id/trail')
  @RequireFeature('whistleblow_reports')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 1)
  async trail(@Request() req: any, @Param('id') id: string) {
    return this.channel.trail(req.user.organizationId, id, req.user.id);
  }

  // ── The conversation with the reporter ───────────────────────

  // GET /whistleblow/reports/:id/messages
  @Get('reports/:id/messages')
  @RequireFeature('whistleblow_reports')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 1)
  async messages(@Request() req: any, @Param('id') id: string) {
    return this.conversation.forTeam(req.user.organizationId, id, req.user.id);
  }

  // POST /whistleblow/reports/:id/messages (multipart: threadId | subject, body, files)
  @Post('reports/:id/messages')
  @RequireFeature('whistleblow_reports')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 2)
  @UseInterceptors(messageUpload())
  async addMessage(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: any,
    @UploadedFiles() files?: Upload[],
  ) {
    return this.conversation.teamPost(req.user.organizationId, id, req.user.id, body, files);
  }

  // GET /whistleblow/reports/:id/files/:fileId
  @Get('reports/:id/files/:fileId')
  @RequireFeature('whistleblow_reports')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 1)
  async downloadFile(
    @Request() req: any,
    @Param('id') id: string,
    @Param('fileId') fileId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.conversation.teamFile(req.user.organizationId, id, req.user.id, fileId);
    return sendAttachment(res, file.data, file.name);
  }

  // GET /whistleblow/menac?year=2024
  @Get('menac')
  @RequireFeature('whistleblow_reports')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 1)
  async menacReport(@Request() req: any, @Query('year') year?: unknown) {
    return this.svc.getMenacReport(req.user.organizationId, year === undefined || year === '' ? new Date().getFullYear() : year);
  }

  // ── Code of Conduct ──────────────────────────────────────────

  // GET /whistleblow/conduct
  @Get('conduct')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 1)
  async listConduct(@Request() req: any) {
    return this.svc.listCodesOfConduct(req.user.organizationId);
  }

  // GET /whistleblow/conduct/:id
  @Get('conduct/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 1)
  async getConduct(@Request() req: any, @Param('id') id: string) {
    return this.svc.getCodeOfConduct(req.user.organizationId, id);
  }

  // POST /whistleblow/conduct
  @Post('conduct')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 2)
  async createConduct(@Request() req: any, @Body() body: any) {
    return this.svc.upsertCodeOfConduct(req.user.organizationId, body);
  }

  // PATCH /whistleblow/conduct/:id
  @Patch('conduct/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 2)
  async updateConduct(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: any,
  ) {
    return this.svc.upsertCodeOfConduct(req.user.organizationId, body, id);
  }

  // POST /whistleblow/conduct/:id/acknowledge — each person records that they read it, only for themselves: reading
  // access to the module is enough (it writes nothing else).
  @Post('conduct/:id/acknowledge')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 1)
  async acknowledgeConduct(
    @Request() req: any,
    @Param('id') id: string,
    @Ip() ip: string,
  ) {
    return this.svc.acknowledgeCodeOfConduct(req.user.organizationId, id, req.user.id, ip);
  }

  // ── Training Plans ───────────────────────────────────────────

  // GET /whistleblow/trainings
  @Get('trainings')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 1)
  async listTrainings(@Request() req: any) {
    return this.svc.listTrainings(req.user.organizationId);
  }

  // POST /whistleblow/trainings
  @Post('trainings')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 2)
  async createTraining(@Request() req: any, @Body() body: any) {
    return this.svc.createTraining(req.user.organizationId, body);
  }

  // PATCH /whistleblow/trainings/:id
  @Patch('trainings/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 2)
  async updateTraining(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: any,
  ) {
    return this.svc.updateTraining(req.user.organizationId, id, body);
  }

  // PATCH /whistleblow/trainings/:id/attendance
  @Patch('trainings/:trainingId/attendance/:userId')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('denuncias', 2)
  async markAttendance(
    @Request() req: any,
    @Param('trainingId') trainingId: string,
    @Param('userId') userId: string,
    @Body() body: { attended: boolean; score?: number; certificateUrl?: string },
  ) {
    return this.svc.markAttendance(
      req.user.organizationId,
      trainingId,
      userId,
      body.attended,
      body.score,
      body.certificateUrl,
    );
  }
}
