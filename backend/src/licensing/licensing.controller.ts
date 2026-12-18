import {
  Controller, Get, Post, Put, Patch, Param, Body, UseGuards, Request, RawBodyRequest, Req, Headers, HttpCode,
} from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { Public } from '../common/decorators/public.decorator';
import { UserRole } from '../generated/prisma/client';
import { LicensingService, MODULE_CATALOGUE, PLANS } from './licensing.service';
import { LicenceAccessService } from './licence-access.service';
import { EntitlementsService } from './entitlements.service';
import { StripePaymentsService } from './stripe/stripe-payments.service';
import { SubscriptionChangesService, type Kind } from './stripe/subscription-changes.service';
import { addonsForCustomer, eventsForCustomer, licenceForCustomer } from './client-view';

@UseGuards(JwtAuthGuard)
@Controller('licensing')
export class LicensingController {
  constructor(
    private readonly svc: LicensingService,
    private readonly payments: StripePaymentsService,
    private readonly access: LicenceAccessService,
    private readonly entitlements: EntitlementsService,
    private readonly changes: SubscriptionChangesService,
  ) {}

  // ── Catalogue ────────────────────────────────────────────────

  @Get('catalogue')
  getCatalogue() {
    return this.svc.getCatalogue();
  }

  // ── Self-service ─────────────────────────────────────────────

  @Get('my')
  async getMyLicense(@CurrentUser('organizationId') orgId: string, @CurrentUser('role') role: string) {
    return licenceForCustomer(await this.svc.getByOrg(orgId), role);
  }

  @Get('my/addons')
  async getMyAddons(@CurrentUser('organizationId') orgId: string, @CurrentUser('role') role: string) {
    return addonsForCustomer(await this.svc.listAddons(orgId), role);
  }

  @Get('my/events')
  @Roles(UserRole.ADMIN)
  async getMyEvents(@CurrentUser('organizationId') orgId: string) {
    return eventsForCustomer(await this.svc.getEvents(orgId));
  }

  @Get('my/feature-flags')
  getMyFlags(@CurrentUser('organizationId') orgId: string) {
    return this.svc.getFeatureFlags(orgId);
  }

  @Get('my/billing-preview')
  @Roles(UserRole.ADMIN)
  getMyBillingPreview(@CurrentUser('organizationId') orgId: string) {
    return this.svc.billingPreview(orgId);
  }

  /** What is paid now, when it renews and until when a cancelled item can be used. */
  @Get('my/subscription')
  @Roles(UserRole.ADMIN)
  getMySubscription(@CurrentUser('organizationId') orgId: string) {
    return this.changes.summary(orgId);
  }

  /** What this organisation may use (plan, licence modules, add-ons, grants): one answer for the menu, the screen and the API. */
  @Get('my/entitlements')
  getMyEntitlements(@CurrentUser('organizationId') orgId: string) {
    return this.entitlements.mine(orgId);
  }

  /** Backoffice: what the plan rule would have refused since the server started. */
  @Get('entitlements/would-block')
  async wouldBlock(@Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.entitlements.wouldBlock();
  }

  /** Backoffice: who keeps access by an exception created when the rule arrived. */
  @Get('entitlements/exceptions')
  async keptExceptions(@Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.entitlements.keptExceptions();
  }

  /** Backoffice: where the plan flags and the modules each plan sells disagree. */
  @Get('entitlements/reconciliation')
  async reconciliation(@Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.entitlements.reconciliation(PLANS as any, MODULE_CATALOGUE.map(m => m.key));
  }

  /** What the licence allows right now, with the dates when a payment is missing. */
  @Get('my/access')
  async getMyAccess(@CurrentUser('organizationId') orgId: string) {
    return { ...(await this.access.accessFor(orgId)), enforced: this.access.enforced() };
  }

  @Get('my/payment')
  @Roles(UserRole.ADMIN)
  getMyPaymentOptions(@CurrentUser('organizationId') orgId: string) {
    return this.payments.paymentOptions(orgId);
  }

  // ── Stripe ───────────────────────────────────────────────────
  // ADMIN+ only: paying or opening the billing portal changes the organisation's payment method.
  // The checkout takes no plan: the customer pays the licence as agreed.

  @Post('stripe/checkout')
  @Roles(UserRole.ADMIN)
  stripeCheckout(@CurrentUser('organizationId') orgId: string) {
    return this.payments.createCheckout(orgId);
  }

  /** One prepaid AI pack, paid once. The amount must be one of the packs on sale. */
  @Post('stripe/ai-pack')
  @Roles(UserRole.ADMIN)
  stripeAiPack(@CurrentUser('organizationId') orgId: string, @Body() body: { amount?: unknown }) {
    return this.payments.createAiPackCheckout(orgId, body?.amount);
  }

  @Post('stripe/portal')
  @Roles(UserRole.ADMIN)
  stripePortal(@CurrentUser('organizationId') orgId: string) {
    return this.payments.portalUrl(orgId);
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

  // ── Running subscription: buying and cancelling between renewals ──

  @Get('clients/:orgId/subscription')
  async clientSubscription(@Param('orgId') orgId: string, @Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.changes.summary(orgId);
  }

  @Get('clients/:orgId/subscription/to-charge')
  async clientToCharge(@Param('orgId') orgId: string, @Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.changes.preview(orgId);
  }

  @Post('clients/:orgId/subscription/charge')
  async clientCharge(@Param('orgId') orgId: string, @Body() body: { total: number }, @Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.changes.charge(orgId, body.total, req.user.userId);
  }

  @Post('clients/:orgId/subscription/cancel')
  async clientCancel(@Param('orgId') orgId: string, @Body() body: { kind: Kind; key?: string }, @Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.changes.cancel(orgId, body.kind, body.key, req.user.userId);
  }

  @Post('clients/:orgId/subscription/keep')
  async clientKeep(@Param('orgId') orgId: string, @Body() body: { kind: Kind; key?: string }, @Request() req: any) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.changes.keep(orgId, body.kind, body.key, req.user.userId);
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
    @Body() body: { enabled: boolean; price?: number; annualPrice?: number | null; expiresAt?: string | null },
    @Request() req: any,
  ) {
    await this.svc.assertSuperAdmin(req.user.userId);
    return this.svc.toggleAddon(orgId, addonKey, body.enabled, req.user.userId, { price: body.price, annualPrice: body.annualPrice, expiresAt: body.expiresAt });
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
  // The exact bytes Stripe signed come from main.ts (rawBody + useBodyParser)

  // @Public() is what actually bypasses the global login guard (an empty @UseGuards() does not);
  // the request is authenticated by Stripe's signature, verified over the raw body.
  @Public()
  @Post('stripe/webhook')
  @HttpCode(200)
  async stripeWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string,
  ) {
    const rawBody = (req as any).rawBody;
    return this.payments.handleWebhook(rawBody, signature);
  }
}
