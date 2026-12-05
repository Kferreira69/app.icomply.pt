import { Controller, Get, Post, Param, Body, Ip, HttpCode, HttpStatus } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../common/decorators/public.decorator';
import { IntakeService } from './intake.service';

/** The shared link of a form: the token is the only credential, so @Public() lifts the global login guard. */
@Public()
@Controller('public/intake')
export class IntakePublicController {
  constructor(private readonly service: IntakeService) {}

  @Throttle({ short: { limit: 60, ttl: 60_000 } })
  @Get(':token')
  getForm(@Param('token') token: string) {
    return this.service.getPublicForm(token);
  }

  // Per address, and a whole office can sit behind one.
  @Throttle({ short: { limit: 30, ttl: 600_000 } })
  @Post(':token/submit')
  @HttpCode(HttpStatus.CREATED)
  submit(
    @Param('token') token: string,
    @Body() body: { answers: Record<string, any>; submitterName?: string; submitterEmail?: string },
    @Ip() ip: string, // behind the proxy ('trust proxy'); the raw X-Forwarded-For can be typed by the caller
  ) {
    return this.service.submitPublic(token, { ...body, ipAddress: ip });
  }
}
