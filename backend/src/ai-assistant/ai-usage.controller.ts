import { Controller, Get, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { UserRole } from '../generated/prisma/client';
import { AiUsageService } from './ai-usage.service';

@ApiTags('AI Assistant')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard)
@Controller('ai-usage')
export class AiUsageController {
  constructor(private readonly usage: AiUsageService) {}

  // administrators only, like the page that shows it
  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'AI tokens consumed by the organisation' })
  summary(@Request() req: any) {
    return this.usage.summary(req.user.organizationId);
  }
}
