import {
  Body, Controller, Delete, Get, Param, Patch, Post, Query,
  Request, UseGuards, ParseIntPipe, DefaultValuePipe,
  UseInterceptors, UploadedFile, Res,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { sendAttachment } from '../common/storage/attachment';
import { DOC_MAX_BYTES } from '../common/storage/upload-rules';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { SupportTicketsService, isAllowedTicketFile } from './support-tickets.service';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { CreateReplyDto } from './dto/create-reply.dto';
import { UpdateTicketDto } from './dto/update-ticket.dto';
import { TicketStatus } from '../generated/prisma/client';
import { BadRequestException, ParseEnumPipe } from '@nestjs/common';

const ticketUpload = FileInterceptor('file', {
  limits: { fileSize: DOC_MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!isAllowedTicketFile(file.originalname)) return cb(new BadRequestException('Tipo de ficheiro não permitido'), false);
    cb(null, true);
  },
});

@UseGuards(JwtAuthGuard)
@Controller('support-tickets')
export class SupportTicketsController {
  constructor(private readonly service: SupportTicketsService) {}

  @Post()
  create(@Request() req: any, @Body() dto: CreateTicketDto) {
    return this.service.create(req.user.userId, req.user.organizationId, dto);
  }

  @Get('stats')
  getStats(@Request() req: any) {
    return this.service.getStats(req.user.userId);
  }

  @Get('attachments/:attachmentId/download')
  async downloadAttachment(
    @Request() req: any,
    @Param('attachmentId') attachmentId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.service.downloadAttachment(attachmentId, req.user.userId);
    return sendAttachment(res, file.buffer, file.fileName);
  }

  @Get()
  findAll(
    @Request() req: any,
    @Query('status', new ParseEnumPipe(TicketStatus, { optional: true })) status?: TicketStatus,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit?: number,
  ) {
    // bounded paging: a negative page or a huge limit must not reach the database
    return this.service.findAll(req.user.userId, req.user.role, status, Math.max(1, page ?? 1), Math.min(100, Math.max(1, limit ?? 20)));
  }

  @Get(':id')
  findOne(@Request() req: any, @Param('id') id: string) {
    return this.service.findOne(id, req.user.userId, req.user.role);
  }

  @Post(':id/replies')
  addReply(@Request() req: any, @Param('id') ticketId: string, @Body() dto: CreateReplyDto) {
    return this.service.addReply(ticketId, req.user.userId, req.user.role, dto);
  }

  @Post(':id/attachments')
  @UseInterceptors(ticketUpload)
  async uploadAttachment(
    @Request() req: any,
    @Param('id') ticketId: string,
    @UploadedFile() file: Express.Multer.File,
    @Query('replyId') replyId?: string,
  ) {
    return this.service.uploadAttachment(ticketId, req.user.organizationId, file, replyId, req.user.userId);
  }

  @Delete(':id')
  removeTestTicket(@Request() req: any, @Param('id') id: string) {
    return this.service.removeTestTicket(id, req.user.userId);
  }

  @Patch(':id')
  update(@Request() req: any, @Param('id') id: string, @Body() dto: UpdateTicketDto) {
    return this.service.update(id, req.user.userId, req.user.role, dto);
  }
}
