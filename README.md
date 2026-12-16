# iComply MVP — Compliance Operating System

> **Owner:** Contemporary Constellation  
> **Version:** 1.1.0  
> **Stack:** Next.js 16 + NestJS 11 + Prisma 7 + PostgreSQL + MinIO  
> **Architecture:** Modular Monolith · API-First · Multi-Tenant

---

## Overview

iComply is a European SaaS Compliance Operating System that helps organizations manage ISO (9001, 14001, 27001, 27701, 45001, 22301, 37001, 42001), GDPR, NIS2, DORA, RGPC and other compliance frameworks — replacing manual, Excel-based processes with an auditable, collaborative platform.

---

## Core Modules

| Module | Status |
|--------|--------|
| Auth (JWT + RBAC, 2FA, SSO) | ✅ |
| Multi-Tenant Organizations | ✅ |
| Dashboard (KPIs + Compliance Score) | ✅ |
| Diagnostic Engine | ✅ |
| Projects & Tasks | ✅ |
| Risk Register | ✅ |
| Evidence Management | ✅ |
| Audits & Findings | ✅ |
| CAPA | ✅ |
| Policies (versions, approval, file attachments) | ✅ |
| Signed policy acceptance (frozen copy, account or personal-link signature, receipt PDF, ISO 42001 control coverage; `backend/src/signatures`) — add-on `signed_evidence` | ✅ |
| Document Control — controlled documents per ISO standard | ✅ |
| Global Search (accent/typo tolerant, ranked: exact / partial / related) | ✅ |
| Reports (PDF/Excel/JSON, PT/EN/ES/FR): compliance, risks, tasks, evidence, standards/SoA, vendors, policies, GDPR, incidents, audits; filters, schedules, history (`backend/src/reports`) | ✅ |
| Advanced Reporting add-on: executive dashboard, consolidated audits, custom reports, trend, attachments (`backend/src/reports/advanced`) | ✅ |
| Board Pack with own PDF, signature requests and in-app approval (`backend/src/board-reports`) | ✅ |
| Excel Import | ✅ |
| Audit Log | ✅ |
| Two-column menu, one area per governance (the only menu) | ✅ |
| Automation engine: scheduled rules with activation, per-run and per-day caps and history (`backend/src/automation`; `AUTOMATION_*` variables) | ✅ |
| Account recovery codes, session revocation on credential change and plan user limits (`backend/src/licensing/user-limit.ts`) | ✅ |
| Side assistant (page context, shortcuts) | ✅ |
| Customer's own AI API key (Anthropic / OpenAI), encrypted at rest (`APP_ENCRYPTION_KEY`) | ✅ |
| API keys (scopes, expiry, rate limit, usage log), integration API (`/integration`) and signed webhooks with retries — add-on `api_access` | ✅ |
| Vulnerability register (CVSS, deadlines per severity, daily alerts, scanner CSV import, treatment history, PDF report) — add-on `vulnerability_tracking` | ✅ |
| Fundamental rights impact assessment (AI Act art. 27: guided questionnaire, kept approved versions, authority notification record, review alerts, PDF) — add-on `fria_engine` | ✅ |
| Labelling of AI content (AI Act art. 50: guided classification, labelling policy, versioned approval, publication, checks and failures, Excel matrix, PDF, label tools) — add-on `ai_labelling` | ✅ |
| Regulatory monitoring (official sources read daily, topic filter, per-organisation read state, email alerts, publication to change or task) — add-on `regulatory_monitoring` | ✅ |
| Calendar versioning and release notes (`frontend/src/lib/releases.ts`, `backend/src/version.ts`) | ✅ |

## Governance Domains

| Domain | Standard / scope | Module key |
|--------|------------------|------------|
| Security & Governance | ISO 27001 (SoA), NIS2, DORA, SOC 2, CIS v8, TISAX, **ISO 20000-1** (checklist) | `soa`, `nis2`, `dora`, `soc2`, `cis`, `tisax`, `itsm` |
| Privacy | GDPR (ROPA, DPIA; screening questionnaire, risk matrix, DPO opinion and signable document with the `dpia_wizard` add-on; DSAR with public request form; owner, deadline reminders, extension, response with proof and audit file with the `dsar_workflows` add-on), ISO 27701, **ISO 27018** (checklist) | `gdpr`, `iso27701` |
| AI Governance | EU AI Act, ISO 42001, **NIST AI RMF**, **ISO 23894** (checklists); editing, retirement, guided AI Act screening, ISO 42001 links and Excel/PDF export of the inventory with the `ai_inventory` add-on | `aiGovernance` |
| Ethics & Speak-up | Whistleblowing channel, AML/KYC, ISO 37001 anti-bribery | `denuncias`, `aml`, `antiBribery` |
| Workforce | HR compliance, ISO 45001 | `hrCompliance`, `workforce` |
| Third parties | Vendor risk (TPRM): security questionnaires with per-question scoring (own templates, evidence upload and periodic reassessment with the `vendor_security` add-on); **ISO 27036** (checklist) | `vendors` |
| ESG & Sustainability | CSRD / ESRS / GRI reporting metrics **+ ISO 14001 environmental management system** (requirements checklist, environmental aspects & impacts, objectives & targets, legal requirements) — ISO 14001 is part of this domain, not a domain of its own | `esg`, `environment` |
| Resilience | ISO 22301 (BCP / DR) | `bcp` |
| Quality | ISO 9001, **ISO 22000**, **ISO 13485** (checklists), CAPA, non-conformances | `quality` |
| Regulatory change | Regulatory horizon, calendar | `regulatoryChange` |

**Generic standards engine** (`backend/src/standards/`): ISO 22000, ISO 13485, ISO 20000-1, ISO 27018, ISO 27036, NIST AI RMF and ISO 23894 share one table (`StandardRequirement`) and one set of endpoints (`/standards`, `/standards/:key`); the requirement lists are data in `backend/src/standards/data/` and are copied to each organisation on its first visit. Adding a standard = a data file + an entry in `standards.registry.ts` + its key in `quality-documents/document-standards.ts` (no migration, controller or page). Environmental objectives (ISO 14001) can be linked to ESG metrics so the value is measured once.

**Identity verification (KYC/KYB/sanctions)** is vendor-independent (`backend/src/identity-verification/`, see `PROVIDERS.md`): manual mode (a person decides) works as soon as the add-on is active; automated mode (Sumsub, Trulioo, …) is used only when a provider is configured on the platform AND the customer's admin accepted the commercial terms (set-up fee + pay-as-you-go per feature) proposed by the operator. Operational safety nets: a lost provider webhook cannot strand a check (`POST /:id/refresh` and a 20-minute reconciliation of PENDING checks), a webhook or refresh never overrides a person's decision, a per-organisation **monthly spending cap** in the accepted terms turns new checks manual instead of billing past it, paid routes are throttled, the verification link can be emailed to the person (3 sends per check), and the operator has a usage/set-up-fee report with CSV plus a free "test connection" per provider. AML screenings created from the AML page follow the verification they came from. Providers (Didit, OpenSanctions, Stripe Identity, Sumsub, Trulioo) are interchangeable **per feature** and switched by the operator in the backoffice with no deploy (see `PROVIDERS.md`). Webhooks (Stripe, KYC providers) are `@Public()` and authenticated by their own signature. Website leads are erased on request and automatically after 24 months without a customer/user relationship; the automated test accounts can be switched off/on with `scripts/test-accounts.mjs`.

**Website ↔ app:** `GET /api/v1/public/catalog` publishes what the product offers (single source: `backend/src/public-catalog/catalog.data.ts` — update it with every module/domain/standard); `POST /api/v1/public/leads` receives demo requests, contacts and feature requests from the website into the backoffice (*Leads do site*). See `docs/website/INTEGRATION.md`.

Controlled documents (manuals, procedures, forms, records) of **any** ISO standard live in one module (*Gestão Documental*, `/quality/documents`): each document belongs to a standard, is filed under a clause (4–10), has real file versions and an approval workflow with segregation of duties, and is visible only to roles with access to that standard's module. A document can also be **shared with other standards** (`alsoStandards`): one file, one version history and one approval, listed under every standard it serves; reading needs access to any of them, changing it needs write access to the primary one. Each standard's module page links to its documents (`DocumentsShortcut`).

> **Keeping this list current:** every new module or governance domain must be added here, to the in-app Help (`frontend/src/lib/content/help-kb.ts`, `frontend/src/components/help/helpContent.ts`), the Changelog page, the API docs page, the global-search page index (`frontend/src/lib/search/pages.ts`) and the website content (`docs/website/`).

---

## Quality checks

Every push runs `.github/workflows/ci.yml`: backend `prisma validate`, `tsc --noEmit`, ESLint 9 (flat config, errors fail) and the unit tests; frontend `tsc --noEmit` and ESLint 9. Locally: `npm run lint` and `npx jest` in `backend/`, `npm run lint` in `frontend/` (on a Windows/OneDrive folder the frontend ESLint can fail to load `minimatch`; run it from a copy outside OneDrive or rely on CI).

**After every deploy** run `TEST_ACCOUNT_PASSWORD=... node scripts/e2e-smoke.mjs <dev|staging|prod>` (health, login, multipart uploads, support ticket, search; it cleans up after itself). `scripts/test-accounts.mjs` switches the automated-test accounts on/off and `scripts/didit-smoke.mjs` checks a Didit sandbox account.

## Texts and languages (PT, EN, ES, FR)

- **Source:** Git. Screens read `frontend/messages/<locale>.json`; long contents (help, documentation) are modules per language; release notes are in `backend/src/release-notes`, server error messages in `backend/src/common/i18n/errors`.
- **Check:** `npm run check:i18n` (in `frontend/`) compares the keys of the four languages and lists text left in the code. The backend tests fail when a new release or a new error message has no translation.
- **Corrections without a release:** `/settings/translations`, for the platform administrators only, since a correction applies to every customer. It is stored in the database, applied on top of the files within about a minute, kept in the audit log, and ignored if it does not keep the variables of the text it replaces.
- **Back to Git:** `npm run i18n:pull -- https://api.icomply.pt/api/v1` shows the corrections against the files; add `--write` to apply them, then review and commit.

## Tech Stack

### Backend
- **Runtime:** Node.js 20 LTS
- **Framework:** NestJS 11 (TypeScript)
- **ORM:** Prisma 7
- **Database:** PostgreSQL 16
- **Auth:** JWT (Passport.js)
- **Storage:** S3-compatible (MinIO locally, AWS S3 in production)
- **Validation:** class-validator + class-transformer
- **API Docs:** Swagger (OpenAPI 3.0)

### Frontend
- **Framework:** Next.js 16 (App Router, React 19)
- **UI:** shadcn/ui + Tailwind CSS
- **State:** Zustand + React Query (TanStack Query)
- **Forms:** React Hook Form + Zod
- **Charts:** Recharts
- **Tables:** TanStack Table

---

## Getting Started

### Prerequisites
- Node.js 20+
- Docker & Docker Compose
- pnpm (recommended) or npm

### 1. Clone & setup env
```bash
git clone https://github.com/contemporary-constellation/icomply-mvp.git
cd icomply-mvp
cp .env.example .env
# Edit .env with your values
```

### 2. Start infrastructure
```bash
docker-compose up postgres minio redis -d
```

### 3. Backend
```bash
cd backend
npm install
npx prisma migrate dev --name init
npx prisma db seed   # demo accounts: password from SEED_PASSWORD, or a random one printed once
npm run start:dev
# API: http://localhost:3001
# Swagger: http://localhost:3001/api/docs (on in development; in production only with ENABLE_SWAGGER=true)
```

### 4. Frontend
```bash
cd frontend
npm install
npm run dev
# App: http://localhost:3000
```

---

## Project Structure

```
icomply-mvp/
├── backend/                  # NestJS API
│   ├── src/
│   │   ├── auth/             # JWT, guards, RBAC
│   │   ├── organizations/    # Multi-tenant orgs
│   │   ├── users/            # User management
│   │   ├── frameworks/       # Compliance frameworks
│   │   ├── diagnostics/      # Diagnostic engine
│   │   ├── projects/         # Compliance projects
│   │   ├── tasks/            # Task management
│   │   ├── risks/            # Risk register
│   │   ├── evidence/         # Evidence management
│   │   ├── controls/         # Controls library
│   │   ├── audits/           # Audit management
│   │   ├── capa/             # Corrective actions
│   │   ├── policies/         # Policies + file attachments (versions, approval)
│   │   ├── quality-documents/ # Document control per ISO standard
│   │   ├── environment/      # ISO 14001 environmental management (ESG domain)
│   │   ├── standards/        # Generic checklist engine (ISO 22000, 13485, 20000-1, 27018, 27036, NIST AI RMF, ISO 23894)
│   │   ├── public-catalog/   # Public product catalog + website leads
│   │   ├── search/           # Global search (ranked, accent/typo tolerant)
│   │   ├── reports/          # Reporting & export
│   │   ├── excel-import/     # Excel import engine
│   │   └── common/           # Shared utilities
│   └── prisma/               # DB schema + migrations + seed
├── frontend/                 # Next.js App
│   └── src/
│       ├── app/              # App Router pages
│       ├── components/       # UI components
│       ├── hooks/            # React hooks
│       ├── lib/              # API client, utils
│       └── types/            # TypeScript types
├── docker-compose.yml
└── .env.example
```

---

## RBAC Roles

| Role | Description |
|------|-------------|
| `SUPER_ADMIN` | Platform admin (Contemporary Constellation) |
| `ADMIN` | Organization administrator |
| `COMPLIANCE_MANAGER` | Full access within organization |
| `CONSULTANT` | Can manage assigned projects |
| `VIEWER` | Read-only access |
| `SUPPORT` | Support-desk agent (platform operator only): sees and answers support tickets, **no access to any platform module** |

**Support desk:** (production sends to `support@icomply.pt` by default; tickets opened by the automated-test accounts never send emails) a new ticket and every customer reply send an email (summary + deep link `/admin/support?ticket=<id>`) to `SUPPORT_NOTIFY_EMAIL` (comma separated; e.g. the shared mailbox), otherwise to the active `SUPPORT` users, otherwise to the platform's super-admins. The author is emailed when support replies (internal notes never) and when the ticket is resolved. Staff = `SUPPORT` or `SUPER_ADMIN` **of the platform organisation only**; only a super-admin can create `SUPPORT` users.

Access is per module (`MODULE_MATRIX` in `backend/src/permissions/permissions.service.ts`) and can be overridden per user or with custom organisation roles.

---

## Roadmap

| Phase | Focus | Target |
|-------|-------|--------|
| **Phase 1 — MVP** | Core modules + governance domains (current, v1.1) | Q3 2026 |
| **Phase 2 — Scale** | AI recommendations, integrations (M365, ERP) | Q1 2027 |
| **Phase 3 — Enterprise** | SOC2, mobile, marketplace | Q3 2027 |

---

## License & Ownership

All code, architecture, data models, and documentation are the exclusive intellectual property of **Contemporary Constellation**.  
No third-party vendor or contractor may claim ownership of any deliverables.
