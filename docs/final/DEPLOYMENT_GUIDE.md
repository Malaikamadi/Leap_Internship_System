# Digital LEAP — Installation, Configuration & Deployment Guide

This runbook documents exact prerequisites, local development setup, database initialization, seed account provisioning, transactional email setup, and hosted production deployment steps derived directly from the repository configuration.

---

## 1. Prerequisites

- **Node.js & npm:** Verified on `Node v26.13.1` / `npm 12.2.3` ([netlify.toml](file:///Users/malaikamadi/Leap_Internship_System/Leap_Internship_System/netlify.toml) specifies `NODE_VERSION = "20"` for CI builds; Node 20+ LTS supported).
- **Docker:** Required to run the local Supabase PostgreSQL, Auth (GoTrue), Storage, Realtime, Edge Runtime, and Mailpit stack.
- **Supabase CLI:** Verified at `/opt/homebrew/bin/supabase`.

---

## 2. Dependency Installation & Environment Variables

1. **Install project dependencies:**
   ```bash
   npm ci
   ```
   *(Or `npm install` when updating dependencies cleanly.)*

2. **Configure local environment (`.env.local`, gitignored):**
   Copy [.env.example](file:///Users/malaikamadi/Leap_Internship_System/Leap_Internship_System/.env.example) to `.env.local`:
   ```dotenv
   VITE_SUPABASE_URL=http://127.0.0.1:54321
   VITE_SUPABASE_ANON_KEY=<LOCAL_ANON_KEY_FROM_SUPABASE_STATUS>

   # Server-side seed script only (NEVER prefix with VITE_):
   SUPABASE_SERVICE_ROLE_KEY=<LOCAL_SERVICE_ROLE_KEY_FROM_SUPABASE_STATUS>
   ```
   - **Security Rule:** Never expose `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, or `SMTP_PASS` in any `VITE_*` variable or client bundle.

---

## 3. Local Database, Edge Runtime & Mailpit Startup

1. **Start the local Supabase stack:**
   ```bash
   supabase start
   ```
   Local endpoints configured in [supabase/config.toml](file:///Users/malaikamadi/Leap_Internship_System/Leap_Internship_System/supabase/config.toml):
   - API / Edge Functions Gateway: `http://127.0.0.1:54321` (`/functions/v1/send-student-invitations`)
   - PostgreSQL Database: `127.0.0.1:54322`
   - Supabase Studio: `http://127.0.0.1:54323`
   - Local Email Inbox (Mailpit): `http://127.0.0.1:54324` (internal Docker SMTP `inbucket:1025`)

2. **Apply all forward SQL migrations (`000001` through `000016`):**
   ```bash
   supabase migration up --local
   ```
   *(To rebuild a fresh **local-only** database from scratch including `supabase/seed.sql`, run `supabase db reset`. Never run `db reset` on remote/production databases.)*

---

## 4. Demonstration Account & Class Seed Provisioning

Run the idempotent server-side seeding script ([scripts/seed-demo.mjs](file:///Users/malaikamadi/Leap_Internship_System/Leap_Internship_System/scripts/seed-demo.mjs)):
```bash
npm run seed:reset
```
What this script provisions idempotently without storing passwords in public client code:
- **Six role demonstration accounts** (Student, LEAP Coordinator, Academic Supervisor, Host Organization Representative, University Management, System Administrator) plus isolation test users, using `DEMO_SEED_PASSWORD` env override or local development default.
- **Sample Host Organizations** (`SLCB`, `Africell Sierra Leone`, `DSTI`, `Orange Sierra Leone`) and open placement opportunities.
- **Four Academic Classes** (`BSE-Y4-S8-2025`, `BIT-Y4-S8-2025`, `BBIS-Y4-S8-2025`, `BAT-Y4-S8-2025`), active class supervisor assignments, linked canonical `student_identities`, and `class_enrolments`.
- **Official Report Templates** & assignments (including **Career Fair 2026 Participation Report**).
- `--reset-primary-student` resets the primary student's submissions/placements/applications for clean repeat demonstrations while preserving peer/legacy records.

---

## 5. Application Startup & Verification Commands

- **Start local Vite development server (`http://localhost:5173`):**
  ```bash
  npm run dev
  ```
- **Run TypeScript check & production build:**
  ```bash
  npm run build
  ```
- **Run full unit + live integration test suite (`Vitest`):**
  ```bash
  npm test
  ```

---

## 6. Hosted Cloud Deployment (Supabase Cloud + Netlify / Vercel)

### 6.1 Remote Supabase Backend Setup
1. **Link your local repo to your hosted Supabase project:**
   ```bash
   supabase login
   supabase link --project-ref <YOUR_PROJECT_REF>
   ```
2. **Push reviewed migrations (`000001`–`000016`):**
   ```bash
   supabase db push
   ```
3. **Deploy the invitation Edge Function:**
   ```bash
   supabase functions deploy send-student-invitations
   ```
4. **Configure Edge Function Email Secrets (never put in `.env` or `VITE_*`):**
   - **Option A — Resend:**
     ```bash
     supabase secrets set RESEND_API_KEY=<YOUR_RESEND_KEY> INVITATION_FROM_EMAIL="Digital LEAP <noreply@yourdomain.com>" APP_SITE_URL="https://<YOUR_HOSTED_DOMAIN>"
     ```
   - **Option B — Custom SMTP:**
     ```bash
     supabase secrets set SMTP_HOST=<HOST> SMTP_PORT=587 SMTP_USER=<USER> SMTP_PASS=<PASS> INVITATION_FROM_EMAIL="noreply@yourdomain.com" APP_SITE_URL="https://<YOUR_HOSTED_DOMAIN>"
     ```
5. **Configure Supabase Auth Dashboard:**
   - Enable **Confirm email** under **Authentication → Providers → Email**.
   - Set **Site URL** to `https://<YOUR_HOSTED_DOMAIN>`.
   - Add **Redirect URLs**:
     - `https://<YOUR_HOSTED_DOMAIN>/login`
     - `https://<YOUR_HOSTED_DOMAIN>/register`
     - `https://<YOUR_HOSTED_DOMAIN>/reset-password`
     - `https://<YOUR_HOSTED_DOMAIN>/setup-password`

### 6.2 Frontend Hosting (Netlify / Vercel)
Because Vite bakes `VITE_*` variables into the bundle at **build time**:
1. In your hosting provider (**Netlify** per [netlify.toml](file:///Users/malaikamadi/Leap_Internship_System/Leap_Internship_System/netlify.toml) or **Vercel**), set:
   - `VITE_SUPABASE_URL=https://<YOUR_PROJECT_REF>.supabase.co`
   - `VITE_SUPABASE_ANON_KEY=<YOUR_CLOUD_ANON_PUBLIC_KEY>`
2. Trigger a fresh build/deploy (`npm run build`, publish `dist/`). *(Do not upload a `dist/` folder built locally while `.env.local` points to `http://127.0.0.1:54321`, or hosted browsers will fail with `Failed to fetch`.)*
