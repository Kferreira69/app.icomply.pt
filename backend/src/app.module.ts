import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { AuditInterceptor } from './common/interceptors/audit.interceptor';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppThrottlerGuard } from './common/guards/app-throttler.guard';
import { RedisModule, REDIS_CLIENT } from './common/redis/redis.module';
import { ThrottlerStorageRedisService } from './common/redis/throttler-storage-redis.service';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from './common/prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { UsersModule } from './users/users.module';
import { FrameworksModule } from './frameworks/frameworks.module';
import { DiagnosticsModule } from './diagnostics/diagnostics.module';
import { ProjectsModule } from './projects/projects.module';
import { TasksModule } from './tasks/tasks.module';
import { RisksModule } from './risks/risks.module';
import { EvidenceModule } from './evidence/evidence.module';
import { ApiAccessModule } from './api-access/api-access.module';
import { VulnerabilitiesModule } from './vulnerabilities/vulnerabilities.module';
import { FriaModule } from './fria/fria.module';
import { AiLabellingModule } from './ai-labelling/ai-labelling.module';
import { ControlsModule } from './controls/controls.module';
import { AuditsModule } from './audits/audits.module';
import { CapaModule } from './capa/capa.module';
import { ReportsModule } from './reports/reports.module';
import { ExcelImportModule } from './excel-import/excel-import.module';
import { AuditLogsModule } from './audit-logs/audit-logs.module';
import { StorageModule } from './common/storage/storage.module';
import { UploadScanPipe } from './common/scan/upload-scan.pipe';
import { MailModule } from './common/mail/mail.module';
import { HealthModule } from './health/health.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PoliciesModule } from './policies/policies.module';
import { GdprModule } from './gdpr/gdpr.module';
import { Nis2Module } from './nis2/nis2.module';
import { VendorsModule } from './vendors/vendors.module';
import { SoaModule } from './soa/soa.module';
import { DoraModule } from './dora/dora.module';
import { TranslationsModule } from './translations/translations.module';
import { WhistleblowModule } from './whistleblow/whistleblow.module';
import { TrustCenterModule } from './trust-center/trust-center.module';
import { AiAssistantModule } from './ai-assistant/ai-assistant.module';
import { AiBillingModule } from './ai-billing/ai-billing.module';
import { PermissionsModule } from './permissions/permissions.module';
import { OrgRolesModule } from './org-roles/org-roles.module';
import { LicensingModule } from './licensing/licensing.module';
import { LegalModule } from './legal/legal.module';
import { SignaturesModule } from './signatures/signatures.module';
import { HrComplianceModule } from './hr-compliance/hr-compliance.module';
import { AiGovernanceModule } from './ai-governance/ai-governance.module';
import { UnifiedControlsModule } from './unified-controls/unified-controls.module';
import { EsgModule } from './esg/esg.module';
import { BusinessContinuityModule } from './business-continuity/business-continuity.module';
import { ItsmModule } from './itsm/itsm.module';
import { AmlModule } from './aml/aml.module';
import { Iso27701Module } from './iso27701/iso27701.module';
import { Soc2Module } from './soc2/soc2.module';
import { CisModule } from './cis/cis.module';
import { TisaxModule } from './tisax/tisax.module';
import { AntiBriberyModule } from './anti-bribery/anti-bribery.module';
import { WorkforceModule } from './workforce/workforce.module';
import { QualityModule } from './quality/quality.module';
import { RegulatoryChangeModule } from './regulatory-change/regulatory-change.module';
import { OrgProfileModule } from './org-profile/org-profile.module';
import { VendorQuestionnaireModule } from './vendor-questionnaire/vendor-questionnaire.module';
import { WebhooksModule } from './webhooks/webhooks.module';
import { MetricsModule } from './metrics/metrics.module';
import { SsoModule } from './sso/sso.module';
import { DoraRegisterModule } from './dora-register/dora-register.module';
import { Nis2IncidentsModule } from './nis2-incidents/nis2-incidents.module';
import { AuditorPortalModule } from './auditor-portal/auditor-portal.module';
import { AuditTemplatesModule } from './audit-templates/audit-templates.module';
import { ManagementBodyModule } from './management-body/management-body.module';
import { BoardReportsModule } from './board-reports/board-reports.module';
import { RegulatoryFeedModule } from './regulatory-feed/regulatory-feed.module';
import { ClientHubModule } from './client-hub/client-hub.module';
import { RaciModule } from './raci/raci.module';
import { ApprovalsModule } from './approvals/approvals.module';
import { IntakeModule } from './intake/intake.module';
import { PublicCatalogModule } from './public-catalog/public-catalog.module';
import { ActionPlansModule } from './action-plans/action-plans.module';
import { ProgramTemplatesModule } from './program-templates/program-templates.module';
import { AutomationModule } from './automation/automation.module';
import { TimeTrackingModule } from './time-tracking/time-tracking.module';
import { EvidenceIntegrationsModule } from './evidence-integrations/evidence-integrations.module';
import { IGuardModule } from './iguard/iguard.module';
import { IntegrationHubModule } from './integration-hub/integration-hub.module';
import { CommonServicesModule } from './common/services/common-services.module';
import { SupportTicketsModule } from './support-tickets/support-tickets.module';
import { FeatureFlagsModule } from './feature-flags/feature-flags.module';
import { IdentityVerificationModule } from './identity-verification/identity-verification.module';
import { QualityDocumentsModule } from './quality-documents/quality-documents.module';
import { SearchModule } from './search/search.module';
import { EnvironmentModule } from './environment/environment.module';
import { StandardsModule } from './standards/standards.module';

@Module({
  imports: [
    // ── Config ─────────────────────────────────────────────
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
    }),

    // ── Rate limiting (global defaults) ────────────────────
    // Auth endpoints override via @Throttle() in auth.controller.ts
    // Storage is Redis-backed so limits are shared across backend instances
    // (previously in-memory per-process, which meant each container had its
    // own independent counter and the limits weren't actually enforced
    // cluster-wide).
    ThrottlerModule.forRootAsync({
      inject: [REDIS_CLIENT],
      useFactory: (redis) => ({
        throttlers: [
          { name: 'short',  ttl: 1000,    limit: 10  },  // 10 req/s  per IP
          { name: 'medium', ttl: 60000,   limit: 100 },  // 100 req/min per IP
          { name: 'long',   ttl: 3600000, limit: 1000 }, // 1000 req/h per IP
        ],
        storage: new ThrottlerStorageRedisService(redis),
      }),
    }),

    // ── Scheduler (cron jobs) ────────────────────────────────
    ScheduleModule.forRoot(),

    // ── Infrastructure ──────────────────────────────────────
    RedisModule,
    PrismaModule,
    CommonServicesModule,
    StorageModule,
    MailModule,
    AuditLogsModule,
    HealthModule,
    NotificationsModule,

    // ── Domain modules ──────────────────────────────────────
    AuthModule,
    OrganizationsModule,
    UsersModule,
    FrameworksModule,
    DiagnosticsModule,
    ProjectsModule,
    TasksModule,
    RisksModule,
    EvidenceModule,
    ApiAccessModule,
    VulnerabilitiesModule,
    FriaModule,
    AiLabellingModule,
    ControlsModule,
    AuditsModule,
    CapaModule,
    ReportsModule,
    ExcelImportModule,
    PoliciesModule,
    GdprModule,
    Nis2Module,
    VendorsModule,
    SoaModule,
    DoraModule,
    TranslationsModule,
    WhistleblowModule,
    TrustCenterModule,
    AiAssistantModule,

    AiBillingModule,
    PermissionsModule,
    OrgRolesModule,
    LicensingModule,
    LegalModule,
    SignaturesModule,
    HrComplianceModule,
    AiGovernanceModule,
    UnifiedControlsModule,
    EsgModule,
    BusinessContinuityModule,
    ItsmModule,
    AmlModule,
    Iso27701Module,
    Soc2Module,
    CisModule,
    TisaxModule,
    AntiBriberyModule,
    WorkforceModule,
    QualityModule,
    RegulatoryChangeModule,
    OrgProfileModule,
    VendorQuestionnaireModule,
    WebhooksModule,
    MetricsModule,
    SsoModule,
    DoraRegisterModule,
    Nis2IncidentsModule,
    AuditorPortalModule,
    AuditTemplatesModule,
    ManagementBodyModule,
    BoardReportsModule,
    RegulatoryFeedModule,
    ClientHubModule,
    RaciModule,
    ApprovalsModule,
    IntakeModule,
    PublicCatalogModule,
    ActionPlansModule,
    ProgramTemplatesModule,
    AutomationModule,
    TimeTrackingModule,
    EvidenceIntegrationsModule,
    IGuardModule,
    IntegrationHubModule,
    SupportTicketsModule,
    FeatureFlagsModule,
    IdentityVerificationModule,
    QualityDocumentsModule,
    SearchModule,
    EnvironmentModule,
    StandardsModule,
  ],
  providers: [
    // ── ThrottlerGuard global — enforces @Throttle() on all routes ──
    {
      provide: APP_GUARD,
      useClass: AppThrottlerGuard,
    },
    // ── Global audit interceptor — persists CRUD ops to AuditLog table ──
    {
      provide: APP_INTERCEPTOR,
      useClass: AuditInterceptor,
    },
    // ── Antivirus of every uploaded file ──
    {
      provide: APP_PIPE,
      useClass: UploadScanPipe,
    },
  ],
})
export class AppModule {}
