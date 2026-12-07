import {
  Controller, Get, Patch, Delete, Body,
  Param, Query, ParseBoolPipe,
  ParseIntPipe, ParseEnumPipe, DefaultValuePipe, UseGuards,
} from '@nestjs/common';
import { NotificationCategory } from './notification-category';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { NotificationsService } from './notifications.service';
import { NotificationSettingsDto, UpdatePreferencesDto } from './dto/preferences.dto';

@ApiTags('Notifications')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Get my notifications (paginated)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'unreadOnly', required: false, type: Boolean })
  @ApiQuery({ name: 'category', required: false, enum: NotificationCategory })
  findAll(
    @CurrentUser() user: any,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
    @Query('unreadOnly', new DefaultValuePipe(false), ParseBoolPipe) unreadOnly: boolean,
    @Query('category', new ParseEnumPipe(NotificationCategory, { optional: true })) category?: NotificationCategory,
  ) {
    // a page below 1 or a limit below 1 would make the database refuse the query (500)
    return this.service.findAll(user.id, user.organizationId, Math.max(1, page), Math.min(Math.max(1, limit), 50), unreadOnly, category);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Get unread notification count' })
  async getUnreadCount(@CurrentUser() user: any) {
    const count = await this.service.getUnreadCount(user.id, user.organizationId);
    return { count };
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark notification as read' })
  markAsRead(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.markAsRead(id, user.id);
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Mark all notifications as read' })
  markAllAsRead(@CurrentUser() user: any) {
    return this.service.markAllAsRead(user.id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a notification' })
  remove(@Param('id') id: string, @CurrentUser() user: any) {
    return this.service.remove(id, user.id);
  }

  @Get('preferences')
  @ApiOperation({ summary: 'Get notification preferences for current user' })
  getPreferences(@CurrentUser() user: any) {
    return this.service.getPreferences(user.id);
  }

  @Patch('preferences')
  @ApiOperation({ summary: 'Update notification preferences' })
  updatePreferences(@CurrentUser() user: any, @Body() body: UpdatePreferencesDto) {
    return this.service.updatePreferences(user.id, body.preferences);
  }

  @Get('settings')
  @ApiOperation({ summary: 'Get my email, frequency and digest settings' })
  getSettings(@CurrentUser() user: any) {
    return this.service.getSettings(user.id);
  }

  @Patch('settings')
  @ApiOperation({ summary: 'Save my email, frequency and digest settings' })
  updateSettings(@CurrentUser() user: any, @Body() dto: NotificationSettingsDto) {
    return this.service.updateSettings(user.id, dto);
  }
}
