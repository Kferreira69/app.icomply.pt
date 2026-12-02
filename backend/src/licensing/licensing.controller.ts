import {
  Controller, Get, Post, Put, Patch, Param, Body, UseGuards, Request, RawBodyRequest, Req, Headers,
} from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Public } from '../common/decorators/public.decorator';
import { UserRole } from '../generated/prisma/client';
import { LicensingService } from './licensing.service';

@UseGuards(JwtAuthGuard)
@Controller('licensing')
export class LicensingController {
  constructor(private readonly svc: LicensingService) {}

  // ── Catalogue ────────────────────────────────────────────────

  @Get('catalogue')
  getCatalogue() {
    return this.svc.getCatalogue();
  }

  // ── Self-service ─────────────────────────────────────────────

  @Get('my')
  getMyLicense(@CurrentUser('organizationId') orgId: string) {
    return this.svc.getByOrg(orgId);
  }

  @Get('my/addons')
  getMyAddons(@CurrentUser('organizationId') orgId: string) {
    return this.svc.listAddons(orgId);
  }

  @Get('my/events')
  getMyEvents(@CurrentUser('organizationId') orgId: string) {
    return this.svc.getEvents(orgId);
  }

  @Get('my/feature-flags')
  getMyFlags(@CurrentUser('organizationId') orgId: string) {
    return this.svc.getFeatureFlags(orgId);
  }

  @Get('my/billing-preview')
  getMyBillingPreview(@CurrentUser('organizationId') orgId: string) {
    return this.svc.billingPreview(orgId);
  }

  // ── Stripe self-service ───────────────────────────────────────
  // ADMIN+ only: initiating checkout or opening the billing portal changes
  // the organization's subscription/payment method, not a read-only action.

  @Post('stripe/checkout')
  @Roles(UserRole.ADMIN)
  stripeCheckout(
    @CurrentUser('organizationId') orgId: string,
    @Body() body: { plan: string; billingCycle: string },
  ) {
    return this.svc.createStripeCheckoutSession(orgId, body.plan, body.billingCycle);
  }

  @Post('stripe/portal')
  @Roles(UserRole.ADMIN)
  stripePortal(@CurrentUser('organizationId') orgId: string) {
    return this.svc.getStripePortalUrl(orgId);
  }

  // ── Backoffice ────────────────────────────────────────────────

  @Get('stats')
  async getStats(@Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.getStats();
  }

  @Get('catalogue/addons')
  async listAddonCatalogue(@Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.listAddonCatalogue();
  }

  @Put('catalogue/addons/:key')
  async updateAddonCatalogueItem(
    @Param('key') key: string,
    @Body() dto: { costPrice?: number; marginMultiplier?: number; monthlyPrice?: number; annualPrice?: number; label?: string; active?: boolean },
    @Request() req: any,
  ) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.updateAddonCatalogueItem(key, dto);
  }

  @Get('clients')
  async listAll(@Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.listAll();
  }

  @Post('clients')
  async createClient(@Body() dto: any, @Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.createClient(dto, req.user.userId);
  }

  @Get('clients/:orgId')
  async getByOrg(@Param('orgId') orgId: string, @Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.getByOrg(orgId);
  }

  @Get('clients/:orgId/users')
  async listOrgUsers(@Param('orgId') orgId: string, @Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.listOrgUsers(orgId);
  }

  @Post('clients/:orgId/users')
  async inviteUser(@Param('orgId') orgId: string, @Body() dto: any, @Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.inviteUserToOrg(orgId, dto);
  }

  @Put('clients/:orgId')
  async upsert(@Param('orgId') orgId: string, @Body() dto: any, @Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.upsert(orgId, dto, req.user.userId);
  }

  @Get('clients/:orgId/billing-data')
  async billingData(@Param('orgId') orgId: string, @Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.getBillingData(orgId);
  }

  @Get('clients/:orgId/billing-preview')
  async billingPreview(@Param('orgId') orgId: string, @Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.billingPreview(orgId);
  }

  @Get('moloni/articles')
  async moloniArticles(@Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.moloniArticles();
  }

  @Post('moloni/articles')
  async createMoloniArticles(@Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.createMoloniArticles();
  }

  /** Corre agora a faturação do que já venceu (o mesmo que a tarefa diária quando BILLING_AUTO=1). */
  @Post('billing/run')
  async runBilling(@Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.runDueBilling();
  }

  @Post('clients/:orgId/invoices')
  async createInvoice(@Param('orgId') orgId: string, @Body() dto: any, @Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.createInvoice(orgId, dto);
  }

  /** Reemite no Moloni uma fatura que falhou (idempotente: se já tem documento, não repete). */
  @Post('invoices/:invoiceId/moloni')
  async emitMoloni(@Param('invoiceId') id: string, @Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.emitMoloni(id);
  }

  @Put('invoices/:invoiceId/paid')
  async markPaid(@Param('invoiceId') id: string, @Body() dto: any, @Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.markPaid(id, dto);
  }

  /** Anula uma fatura por fechar (testes, enganos). Não apaga o rascunho no Moloni. */
  @Put('invoices/:invoiceId/cancel')
  async cancelInvoice(@Param('invoiceId') id: string, @Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.cancelInvoice(id, req.user.userId);
  }

  @Patch('clients/:orgId/addons/:addonKey')
  async toggleAddon(
    @Param('orgId') orgId: string,
    @Param('addonKey') addonKey: string,
    @Body() body: { enabled: boolean; price?: number; annualPrice?: number | null },
    @Request() req: any,
  ) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.toggleAddon(orgId, addonKey, body.enabled, req.user.userId, { price: body.price, annualPrice: body.annualPrice });
  }

  @Patch('clients/:orgId/feature-flags/:key')
  async setFlag(
    @Param('orgId') orgId: string,
    @Param('key') key: string,
    @Body() body: { enabled: boolean; expiresAt?: string },
    @Request() req: any,
  ) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.setFeatureFlag(orgId, key, body.enabled, body.expiresAt ? new Date(body.expiresAt) : undefined);
  }

  // ── Stripe webhook (no auth guard needed) ─────────────────────
  // Note: webhook endpoint bypasses JwtAuthGuard — handled in main.ts raw body

  // @Public() is what actually bypasses the global login guard (an empty @UseGuards() does not);
  // the request is authenticated by Stripe's signature, verified over the raw body.
  @Public()
  @Post('stripe/webhook')
  async stripeWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string,
  ) {
    const rawBody = (req as any).rawBody;
    return this.svc.handleStripeWebhook(rawBody, signature);
  }
}
