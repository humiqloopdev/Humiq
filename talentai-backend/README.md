# TalentAI Backend

NestJS + PostgreSQL + Auth.js backend implementing the Candidate, Employer,
Admin and Payroll flows documented in `TalentAI-Flow-Diagram.pdf`. This is a
backend-only integration layer — it does not touch or duplicate any existing
frontend code, color theme, or module/content data. It's built to be dropped
in behind the existing `talentai-tw` frontend.

## Stack

- **API**: NestJS (Express adapter)
- **Database**: PostgreSQL via Prisma ORM
- **Auth**: Auth.js (`@auth/core` + `@auth/express` + `@auth/prisma-adapter`), Credentials provider, JWT sessions
- **Validation**: class-validator DTOs on every endpoint
- **Docs**: Swagger at `/{API_PREFIX}/docs`

## Project layout

```
prisma/schema.prisma       Full data model (see below)
prisma/seed.ts              Seeds the super admin account + sane defaults
src/config/                 Env-driven configuration (prefix, CORS, AI, payroll)
src/common/                 Prisma service, RBAC guards, decorators, filters
src/auth/                   Auth.js wiring + candidate/employer signup
src/users/                  /users/me
src/candidates/             5-step onboarding, resume upload, applications
src/employers/              4-step onboarding, jobs, candidate pool, pipeline
src/jobs/                   Public job discovery/search
src/applications/           Apply, status transitions, withdraw
src/interviews/             AI interview scheduling + submission/scoring
src/ai/                     Configurable AI provider abstraction
src/payroll/                Candidate/Employer/Admin payroll flows
src/admin/                  Admin + Super Admin platform management
```

## Why Auth.js in a NestJS API

Auth.js ships an official Express adapter (`@auth/express`) that is mounted
directly as Express middleware — which NestJS's default HTTP adapter runs on
top of. `src/auth/auth.middleware.ts` mounts it at `/api/auth/*`, so
`POST /api/auth/callback/credentials` handles login/session issuance, and
`src/common/guards/auth.guard.ts` decodes that same session JWT to protect
every other route. Custom controllers only add what Auth.js's Credentials
provider doesn't cover out of the box: role-specific account creation
(`/api/auth/candidate/signup`, `/api/auth/employer/signup`).

**Version note**: `@auth/core`'s `decode()` signature has shifted across
minor versions. Before deploying, confirm the guard's call against whatever
`@auth/core` version `npm install` resolves (check
`node_modules/@auth/core/jwt.d.ts`).

## Making API endpoints easily configurable

- `API_PREFIX` / `API_VERSION` env vars re-namespace the entire API without
  touching route decorators (`src/main.ts`).
- AI provider/model/endpoint/prompt live in the `LlmSetting` table, editable
  via `/admin/llm-settings` — not hardcoded, so the AI module can be repointed
  at a different provider at runtime.
- Interview question sets/rubric (`InterviewConfig`) and matching weights
  (`ScoringModel`) are likewise DB-backed and admin-editable.
- `PlatformSetting` is a generic key/value store for any other runtime toggle
  an admin needs, without a redeploy.

## Payroll — important caveat carried over from the source repo

`TalentAI-Flow-Diagram.pdf` explicitly notes the current frontend runs payroll
screens on mock data and that `/employer/payroll/`, `/admin/payroll/run/`, and
`/admin/billing/disputes/` are unimplemented stubs pending a real payment
processor (Stripe/Razorpay). This backend implements the **full state
machine** (`PENDING → PROCESSING → PAID / FAILED`, fee withholding, invoice
numbering, dispute creation/resolution) so the API surface is final, but the
actual card-charge/bank-transfer calls are isolated in one file:
`src/payroll/payment-provider.service.ts`. Wiring in a real processor means
implementing `capture()`/`transfer()` there — no other file changes.

## Setup

```bash
cp .env.example .env        # fill in DATABASE_URL, AUTH_SECRET, etc.
npm install
npm run prisma:migrate      # creates tables
npm run prisma:seed         # seeds super admin + AI/scoring defaults
npm run start:dev
```

Generate `AUTH_SECRET` with: `openssl rand -base64 32`

Default seeded super admin: `super.admin@talentai.com` / `ChangeMe123!`
(override via `SEED_SUPER_ADMIN_EMAIL` / `SEED_SUPER_ADMIN_PASSWORD` before
seeding, and change the password immediately in a real environment).

## Auth flow quick reference

| Step (diagram)              | Endpoint                                          |
|------------------------------|----------------------------------------------------|
| Candidate/Employer sign up   | `POST /api/auth/candidate/signup` \| `/employer/signup` |
| Login (any role)             | `POST /api/auth/callback/credentials` (Auth.js)     |
| Session check                | `GET /api/auth/session` (Auth.js)                   |
| Logout                       | `POST /api/auth/signout` (Auth.js)                  |

Admin has no signup route — only the seeded account above.
