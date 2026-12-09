import {
  Controller, Get, Post, Put, Delete,
  Body, Query, Param, UseGuards, Request,
} from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TranslationsService } from './translations.service';
import { PermissionsGuard } from '../permissions/permissions.guard';
import { RequireModule } from '../permissions/require-module.decorator';

// The texts are shared by every customer: besides the module permission, each protected route
// (reading the list and the history included) requires a platform administrator.
@Controller('translations')
export class TranslationsController {
  constructor(private readonly translationsService: TranslationsService) {}

  // Public: the corrections of a language, applied by the frontend on top of its own texts
  @Public()
  @Get('overrides')
  getOverridesMap(@Query('locale') locale = 'en') {
    return this.translationsService.getOverridesMap(locale);
  }

  @Get()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('translations', 1)
  async listOverrides(@Request() req: any, @Query('locale') locale?: string) {
    await this.translationsService.assertAdmin(req.user?.id);
    return this.translationsService.listOverrides(locale);
  }

  @Get(':locale/:key/history')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('translations', 1)
  async history(@Param('locale') locale: string, @Param('key') key: string, @Request() req: any) {
    await this.translationsService.assertAdmin(req.user?.id);
    return this.translationsService.history(locale, key);
  }

  @Put(':locale/:key')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('translations', 2)
  upsertOverride(
    @Param('locale') locale: string,
    @Param('key') key: string,
    @Body() body: { value: string },
    @Request() req: any,
  ) {
    return this.translationsService.upsertOverride(locale, key, body?.value, req.user?.id);
  }

  @Delete(':locale/:key')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('translations', 2)
  deleteOverride(@Param('locale') locale: string, @Param('key') key: string, @Request() req: any) {
    return this.translationsService.deleteOverride(locale, key, req.user?.id);
  }

  // DeepL suggestion: nothing is saved, the administrator reviews it first
  @Post('translate')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('translations', 2)
  async translate(@Body() body: { text: string; targetLang: string }, @Request() req: any) {
    await this.translationsService.assertAdmin(req.user?.id);
    const translated = await this.translationsService.translateOne(body?.text, body?.targetLang);
    return { translated };
  }

  // DeepL translate multiple texts at once
  @Post('translate/batch')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireModule('translations', 2)
  async translateBatch(
    @Body() body: { texts: string[]; targetLang: string; sourceLang?: string },
    @Request() req: any,
  ) {
    await this.translationsService.assertAdmin(req.user?.id);
    const results = await this.translationsService.translate(
      body?.texts, body?.targetLang, body?.sourceLang,
    );
    return { results };
  }
}
