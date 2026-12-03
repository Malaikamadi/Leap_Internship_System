# Digital LEAP — System Architecture

**System:** Digital LEAP Internship Management System  
**Institution:** Limkokwing University of Creative Technology — Sierra Leone Campus  
**Architectural Pattern:** React SPA Frontend + Supabase BaaS (PostgreSQL + RLS + Supabase Auth + Storage + Realtime + Deno Edge Functions)

---

## 1. End-to-End Architecture Diagram

```mermaid
flowchart TB
    subgraph Client["Client Layer (React 18 + TypeScript + Vite SPA)"]
        PublicUI["Public Landing (Sierra Leone Map), Login, Register, Reset & Setup Password"]
        RolePortals["6 Role-Guarded Portals (Student, Coordinator, Supervisor, Host, Management, Admin)"]
        Utils["Client Utilities: read-excel-file / write-excel-file (.xlsx/.csv), jsPDF (A4 Career Fair & Official PDFs), Recharts"]
    end

    subgraph SupabaseEdge["Supabase Gateway & Edge Layer"]
        Kong["Kong API Gateway (:54321 local / HTTPS Cloud)"]
        EdgeFn["Deno Edge Function: send-student-invitations (JWT Auth + Branded HTML Dispatch)"]
    end

    subgraph CoreServices["Supabase Backend Services"]
        Auth["Supabase Auth / GoTrue (Sessions, Email Confirmation, Password Recovery, Email Update)"]
        PostgREST["PostgREST Data & RPC API (public schema + SECURITY DEFINER RPCs)"]
        Storage["Supabase Storage (3 Private Buckets: report-templates, report-attachments, student-documents)"]
        Realtime["Supabase Realtime (notifications table postgres_changes stream)"]
        PG[("PostgreSQL 17 (public + private schemas, 43 tables, RLS, Triggers, pgcrypto)")]
    end

    subgraph EmailInfra["Transactional Email Infrastructure"]
        Mailpit["Local Development: Mailpit SMTP (inbucket:1025 / UI :54324)"]
        ProdEmail["Production Transactional Provider: Resend API (RESEND_API_KEY) or Custom SMTP (SMTP_HOST)"]
    end

    PublicUI --> Kong
    RolePortals --> Kong
    Kong --> Auth
    Kong --> PostgREST
    Kong --> Storage
    Kong --> Realtime
    Kong --> EdgeFn
    EdgeFn -->|service_role RPCs| PostgREST
    EdgeFn -->|Local Dev| Mailpit
    EdgeFn -->|Production Secrets| ProdEmail
    Auth -->|on_auth_user_* triggers| PG
    Auth -->|Confirmation & Recovery Emails| Mailpit
    Auth -->|Configured SMTP| ProdEmail
    PostgREST --> PG
    Storage --> PG
    Realtime --> PG
```

---

## 2. Technology Stack (Observed in Repository)

| Layer | Technology / Library | Version (`package.json` / Runtime) | Responsibility |
| --- | --- | --- | --- |
| Frontend Framework | React + React DOM | `18.3.1` | Single-page application UI across 6 stakeholder portals |
| Language & Compiler | TypeScript | `5.6.3` | Strict static typing across UI, RPC payloads, and services |
| Bundler & Dev Server | Vite (`@vitejs/plugin-react`) | `5.4.21` (`vite ^5.4.11`) | Fast HMR dev server (`:5173`) and production static bundle (`dist/`) |
| Routing | `react-router-dom` | `6.28.0` | Public auth routes + `/app/*` `RoleGuard` protected workspace routes |
| Server State Cache | `@tanstack/react-query` | `5.62.0` | Query client wrapper |
| Styling & Icons | Tailwind CSS (`3.4.16`) + `lucide-react` (`0.468.0`) | `3.4.16` / `0.468.0` | Institutional Navy (`#002B49`) & Teal design system |
| Data Visualization | Recharts | `2.15.0` | Executive dashboards, cohort breakdowns, and completion metrics |
| Spreadsheet I/O | `read-excel-file` + `write-excel-file` | `9.3.20` / `4.1.1` | Client-side `.xlsx` & `.csv` parsing, validation preview, and template generation |
| PDF Generation | `jspdf` + `jspdf-autotable` | `2.5.2` / `3.8.4` | A4 official report PDF export (`Career Fair 2026`, `Internship`, `Visitation`) |
| Validation | Zod | `3.24.1` | Structured form/schema validation |
| Backend SDK | `@supabase/supabase-js` | `2.47.10` | Auth sessions, PostgREST queries, RPC invocations, Storage signed URLs, Edge Functions, Realtime |
| Database | PostgreSQL (via Supabase CLI) | PostgreSQL `17` | Relational storage, `private` secrets schema, triggers, `SECURITY DEFINER` state machines, RLS |
| Server-Side Compute | Supabase Edge Runtime (Deno 2) | Deno `2` | `send-student-invitations` email dispatch function |
| Testing | Vitest (`2.1.9`) + React Testing Library (`16.1.0`) + jsdom (`25.0.1`) | `2.1.9` | Unit component tests (`App.test.tsx`) and live Supabase + Mailpit E2E tests (`e2e-workflow.test.ts`) |

---

## 3. Component Responsibilities

### 3.1 Frontend (`src/`)
- **`src/lib/supabase.ts`**: Initializes single browser Supabase client from `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (only public keys; never holds `service_role`). Defaults to local `http://127.0.0.1:54321` only when env vars are unset.
- **`src/contexts/AuthContext.tsx`**: Subscribes to `supabase.auth.onAuthStateChange`, loads multi-role memberships (`user_roles`) and profile state (`profiles`), selects active role, enforces `is_active` account status, handles `PASSWORD_RECOVERY` navigation guard (`isPasswordRecovery`), and tracks audit sign-ins via `record_sign_in`.
- **`src/routes/RoleGuard.tsx` & `src/routes/AppRoutes.tsx`**: Protects `/app/*` routes client-side based on active authenticated role while PostgreSQL RLS enforces true authorization server-side.
- **`src/components/landing/SierraLeoneInternshipMap.tsx` & `src/data/sierraLeoneDistricts.ts`**: Offline interactive 16-district Sierra Leone SVG map anchored at Limkokwing University (Freetown hub).
- **Spreadsheet & PDF Engines (`src/lib/classListImport.ts`, `src/lib/reportPdf.ts`)**: Generates `.csv`/`.xlsx` class templates requiring `Student ID`, `Full Name`, and `Personal Email`; exports validation error CSVs; produces A4 printable PDFs for official university templates.

### 3.2 Backend & PostgreSQL (`supabase/migrations/`)
- **Transactional State Machines:** Critical workflow mutations (`supervisor_import_class_list`, `coordinator_decide_application`, `coordinator_create_placement`, `host_respond_placement`, `supervisor_review_report`, `staff_finalize_assessment`, `student_submit_report_submission`) run exclusively inside `SECURITY DEFINER` RPCs with row-level `FOR UPDATE` locks and role verification.
- **`private` Schema Isolation:** Stores hashed credentials (`staff_invitations`, `student_activation_tokens`), brute-force telemetry (`student_activation_attempts`), and legacy migration sources (`university_student_registry`, `student_identity_verifications`) outside PostgREST API schemas.
- **Database Triggers:** Handle auth account activation (`handle_new_auth_user`, `handle_auth_user_email_confirmed`), email-change synchronization (`handle_auth_user_email_updated`), accepted report immutability (`protect_accepted_*`), student academic field locking (`lock_authoritative_student_columns`), and `updated_at` timestamps.

### 3.3 Edge Function & Email Infrastructure (`supabase/functions/send-student-invitations/`)
- **Authorization:** Validates caller JWT (`auth.getUser`) and verifies Coordinator or assigned Class Supervisor rights via PostgreSQL `internal_prepare_student_invitation_emails`.
- **Provider Abstraction:** Dispatches HTML + plaintext registration invitations via **Resend HTTPS API** (`RESEND_API_KEY`), **Custom SMTP (`STARTTLS`/`SMTPS`)** (`SMTP_HOST`), or **Local Mailpit** (`inbucket:1025`). Refuses to fake `"SENT"` in unconfigured production environments, recording `"FAILED"` with exact provider error diagnostics.

### 3.4 Deployment Architecture
- **Frontend Static Hosting:** Configured for Netlify ([netlify.toml](file:///Users/malaikamadi/Leap_Internship_System/Leap_Internship_System/netlify.toml): Node 20, `npm run build`, publish `dist/`, SPA catch-all rewrite `/* -> /index.html 200`), compatible with Vercel or static CDN hosting when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are supplied at build time.
- **Backend Platform:** Managed Supabase project hosting PostgreSQL, GoTrue Auth, Storage, Realtime, and Deno Edge Functions (`send-student-invitations`).
