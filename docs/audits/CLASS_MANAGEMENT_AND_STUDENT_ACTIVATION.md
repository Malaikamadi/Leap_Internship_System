# Digital LEAP — Academic Class Management, Supervisor-Verified Class Lists & Personal-Email Student Account Activation

**Institution:** Limkokwing University of Creative Technology — Sierra Leone Campus  
**Module Scope:** Coordinator Academic Class Management, Assigned Supervisor Class List Imports (`.xlsx` / `.csv`), Hybrid Student Account Activation (Option A Invite Links & Option B One-Time Codes), Personal Email Support, Password Recovery Fix, and Non-Destructive Legacy Student Migration.

---

## 1. Executive Summary & Architectural Shift

In response to lecturer feedback, Digital LEAP replaces the standalone centralized University Student Registry with an academic **Class Management & Supervisor-Verified Student Activation** architecture:

- **Personal Email Support:** Students register, activate, sign in, change email, and recover passwords using any valid personal email address (e.g., Gmail, Outlook, Yahoo, iCloud), while existing university-email student accounts continue working seamlessly without forced recreation.
- **LEAP Coordinator Class Governance:** Coordinators define academic cohorts (`academic_classes`) with structured metadata (`class_code`, `class_name`, `faculty`, `department`, `programme`, `academic_level`, `semester`, `academic_year`, `class_group`, `internship_eligible`) and assign Academic Supervisors per class (`class_supervisor_assignments`).
- **Strict Domain Separation:** Assigning a supervisor to teach/manage a **Class** (`class_supervisor_assignments`) does **not** automatically allocate internship placement mentorship (`supervisor_assignments`).
- **Canonical Student Identity Reuse:** `student_identities` maintains one canonical identity per `student_number`, linked to `student_profiles.student_identity_id`, enabling reuse across semesters and academic years via `class_enrolments` without duplicating student profiles or splitting internship/report history.
- **Dual-Mode Cryptographic Student Activation:**
  - **Option A — Invitation Link:** Issued when a verified student email exists on the class list (`/register?invite=<raw_secret>`).
  - **Option B — One-Time Activation Code:** Issued when a student's email is initially blank (`LEAP-XXXX-YYYY`) so the supervisor distributes the code in person/via channel and the student binds their preferred personal email on `/register`.
  - Both modes store **SHA-256 hashes only** in `private.student_activation_tokens`, enforce expiry, single-use consumption, atomic `FOR UPDATE` locking, and rate limiting (`>= 5` failures in 15 minutes via `private.student_activation_attempts`).
- **Fixed Password Recovery (`/reset-password`):** Resolves the previous `LoginPage.tsx` bug where password reset links redirected authenticated recovery sessions straight to the dashboard before users could set a new password.

---

## 2. Functional Requirements & Business Rules

1. **Academic Class Uniqueness & Control (`public.academic_classes`):**
   - Each class enforces unique `class_code` and unique active combination of `(programme, academic_level, semester, academic_year, class_group)`.
   - Only Coordinators can create, edit, or archive classes and assign/revoke `class_supervisor_assignments`.
2. **Supervisor Class Scoping:**
   - Academic Supervisors see only classes actively assigned to them in `/app/supervisor/classes`.
   - Unauthorized supervisors cannot view, import into, add students to, or issue activation credentials for unassigned classes (enforced via PostgreSQL RLS and `private.is_class_supervisor()`).
3. **Class List Upload & Manual Entry (`src/lib/classListImport.ts`, `supervisor_import_class_list`):**
   - Accepts Microsoft Excel (`.xlsx` via `read-excel-file/browser`) and RFC-4180 CSV (`.csv`).
   - Required columns: `Student ID`, `Full Name`; optional column: `Personal Email`.
   - Validates format client-side (interactive preview table) and server-side transactionally, logging row-level errors (`class_list_imports`, `class_list_import_errors`) downloadable as CSV.
   - Prevents duplicate enrolments within the same class while linking existing `student_identities` cleanly across classes/semesters.
4. **Student Activation & Anti-Spoofing (`verify_student_activation_candidate`, `handle_new_auth_user`, `activate_student_identity_account`):**
   - Student self-registration strictly requires a matching `Student ID` + valid active `activation_secret` (URL `?invite=` token or manual `LEAP-XXXX-YYYY` code) + personal email.
   - `handle_new_auth_user` ignores client-submitted `role`, `faculty`, `programme`, `gpa`, or `credits_completed` metadata, assigning `role = 'student'` and populating academic details strictly from verified server records.
   - If `email_confirmed_at IS NULL`, accounts enter `PENDING_EMAIL_VERIFICATION` (`profiles.is_active = false`, zero roles, zero `student_profiles`) until email confirmation triggers `handle_auth_user_email_confirmed`.
5. **Class-Based Internship Eligibility (`private.evaluate_eligibility`):**
   - Supports newly activated class-list students whose authoritative `gpa` (`NULL`) and `credits_completed` (`0`) are inherited from class-cohort verification (`class_enrolments.internship_eligible = true` AND `academic_classes.internship_eligible = true`), while preserving full GPA/credit checks for records containing numeric transcripts.
6. **Student Self-Service Profile (`/app/profile`):**
   - Read-only academic fields: Student ID, Full Name, Faculty, Department, Programme, Level, Semester, Academic Year, Class Assignment, Activation Status.
   - Editable personal fields: Phone Number, Residential Address, Career Interests, Technical Skills, Emergency Contact, Private CV upload/download (`student-documents` bucket), Account Personal Email update (synced to `profiles.email` and `student_identities.personal_email` via `on_auth_user_email_updated`), and Password update.

---

## 3. System Architecture & Diagrams

### 3.1 Context Diagram

```mermaid
flowchart LR
    Coord[LEAP Coordinator] -->|Creates Classes & Assigns Class Supervisors| LEAP[Digital LEAP System]
    Sup[Academic Supervisor] -->|Uploads Excel/CSV Class Lists & Issues Invites/Codes| LEAP
    Student[Student - Personal Email] -->|Activates Account, Verifies Email, Updates Profile & Applies| LEAP
    Admin[System Administrator] -->|Manages Accounts, Roles & Audit Logs| LEAP
    LEAP -->|Verification, Recovery & Email Change Links| Auth[Supabase Auth + SMTP]
    LEAP -->|RLS-Enforced Persistence| PG[(PostgreSQL + Private Schema)]
    LEAP -->|Private Student CV Storage| Storage[(Supabase Storage: student-documents)]
```

### 3.2 Level 0 Data Flow Diagram (Class Verification & Activation)

```mermaid
flowchart TD
    Coord([LEAP Coordinator]) -->|Class Metadata & Supervisor Assignment| P1[1.0 Manage Academic Classes]
    P1 --> D1[(academic_classes & class_supervisor_assignments)]
    Sup([Academic Supervisor]) -->|Excel/CSV File or Manual Student Entry| P2[2.0 Validate & Import Class List]
    D1 --> P2
    P2 --> D2[(student_identities, class_enrolments, class_list_imports)]
    Sup -->|Issue Invite Link / Code Request| P3[3.0 Issue Single-Use Activation Secret]
    D2 --> P3
    P3 -->|SHA-256 Hash| D3[(private.student_activation_tokens)]
    P3 -->|One-Time Secret Displayed Once| Sup
    Student([Student]) -->|Student ID + Personal Email + Secret + Password| P4[4.0 Verify & Activate Student Account]
    D3 --> P4
    P4 --> D4[(auth.users, profiles, user_roles, student_profiles)]
```

### 3.3 Updated Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    academic_classes ||--o{ class_supervisor_assignments : has
    academic_supervisors ||--o{ class_supervisor_assignments : assigned_to
    academic_classes ||--o{ class_enrolments : contains
    student_identities ||--o{ class_enrolments : enrolled_in
    academic_classes ||--o{ class_list_imports : receives
    class_list_imports ||--o{ class_list_import_errors : logs
    student_identities ||--o{ student_activation_tokens : holds_hashed
    student_identities ||--o| student_profiles : linked_via_student_identity_id
    profiles ||--o| student_profiles : owns
    student_profiles ||--o{ internship_applications : submits
    internship_applications ||--o| placements : yields
    academic_supervisors ||--o{ supervisor_assignments : mentors_placement
    placements ||--o{ supervisor_assignments : has_mentorship

    academic_classes {
        uuid id PK
        text class_code UK
        text class_name
        text faculty
        text department
        text programme
        smallint academic_level
        smallint semester
        text academic_year
        text class_group
        boolean internship_eligible
        text status
    }
    student_identities {
        uuid id PK
        text student_number UK
        text full_name
        text personal_email UK
        text activation_status
        uuid auth_user_id UK
        uuid legacy_registry_id UK
        boolean identity_correction_requested
    }
    class_enrolments {
        uuid id PK
        uuid class_id FK
        uuid student_identity_id FK
        text enrolment_status
        boolean internship_eligible
    }
```

### 3.4 Student Account Activation Activity Flowchart

```mermaid
flowchart TD
    Start([Supervisor Enters/Uploads Class List]) --> HasEmail{Personal Email Present?}
    HasEmail -- Yes --> OptA[Issue Option A: Invitation Link /register?invite=...]
    HasEmail -- No --> OptB[Issue Option B: One-Time Code LEAP-XXXX-YYYY]
    OptA --> HashStore[Store SHA-256 Hash in private.student_activation_tokens]
    OptB --> HashStore
    HashStore --> StudentForm[Student Opens /register & Enters Student ID + Personal Email + Secret + Password]
    StudentForm --> RateCheck{>= 5 Failures in 15m?}
    RateCheck -- Yes --> Blocked([Generic Rate-Limit Rejection])
    RateCheck -- No --> MatchCheck{Valid Unconsumed Hash + Eligible Identity?}
    MatchCheck -- No --> LogFail[Log Attempt & Return Generic Error]
    MatchCheck -- Yes --> EmailConf{Email Confirmed Immediately?}
    EmailConf -- No --> Pending[profiles.is_active=false, PENDING_EMAIL_VERIFICATION]
    Pending --> ConfirmClick[Student Clicks Email Link -> Trigger Fires]
    ConfirmClick --> Activate
    EmailConf -- Yes --> Activate[Consume Token, Grant 'student' Role, Create/Link student_profiles, Set VERIFIED]
```

---

## 4. Security Design Summary

1. **Zero Plaintext Secret Storage:** Raw activation tokens and codes are returned **once** to the issuing supervisor and immediately converted via `extensions.digest(secret::bytea, 'sha256')` before persisting into `private.student_activation_tokens`.
2. **Non-Exposed `private` Schema:** Client roles (`anon`, `authenticated`) have zero direct table access to `private.student_activation_tokens` and `private.student_activation_attempts`.
3. **Anti-Enumeration & Brute-Force Protection:** `verify_student_activation_candidate` returns the identical generic error string whether the Student ID is missing, the email mismatches, or the activation credential is expired/invalid, and enforces a 5-failure/15-minute cooldown lock.
4. **Concurrency & Replay Defense:** `handle_new_auth_user` and `activate_student_identity_account` acquire `SELECT ... FOR UPDATE` row locks on both `student_identities` and `student_activation_tokens`, marking tokens `consumed_at = now()` inside the registration transaction.
5. **Immutable Academic & Identity Fields:** `private.lock_authoritative_student_columns()` blocks student-side updates to `student_number`, `faculty`, `programme`, `year_of_study`, `semester`, `gpa`, `credits_completed`, `student_identity_id`, `registry_id`, and `registry_verified_at`.
6. **Private CV Bucket RLS:** `student-documents` restricts `INSERT`/`DELETE` to authenticated students inside `${auth.uid()}/...` and restricts `SELECT` to file owner or authorized staff via `createSignedUrl`.

---

## 5. Migrations & Legacy Reconciliation

| Migration File | Purpose |
| --- | --- |
| `supabase/migrations/20261117000010_class_management_and_activation.sql` | Core tables (`academic_classes`, `class_supervisor_assignments`, `student_identities`, `class_list_imports`, `class_list_import_errors`, `class_enrolments`), private hashed token/rate-limit tables, `student-documents` storage policies, email sync trigger, and security-definer RPCs. |
| `supabase/migrations/20261117000011_migrate_legacy_registry.sql` | Non-destructive reconciliation of legacy `private.university_student_registry` and existing `public.student_profiles` rows into `public.student_identities`, preserving all existing student accounts, applications, placements, reports, and assessments. |
| `supabase/migrations/20261117000012_drop_legacy_registry_notnull.sql` | Drops legacy `NOT NULL` constraints on `student_profiles.registry_id` and `registry_verified_at` so newly activated class-list students do not require legacy registry rows. |
| `supabase/migrations/20261117000013_class_based_eligibility.sql` | Updates `private.evaluate_eligibility` to honor verified active `class_enrolments.internship_eligible` cohorts alongside transcript checks. |
| `supabase/migrations/20261117000014_fix_class_rls_function_grants.sql` | Grants `EXECUTE` on `private.is_class_supervisor(uuid)` and `private.can_access_student_identity(uuid)` (and RLS predicate helpers) to `authenticated` so RLS policies evaluate without `permission denied`. |
| `supabase/migrations/20261117000015_automated_student_invitations.sql` | Enforces mandatory `Personal Email` on new class list imports, adds `public.student_invitation_deliveries`, sets configurable 48-hour default `student_invitation_expiry_hours`, adds `supervisor_update_student_email`, `supervisor_get_student_invitation_history`, separated roster metrics/email status, and service-role invitation queue RPCs. |
| `supabase/migrations/20261117000016_fix_verify_activation_attempts.sql` | Aligns `verify_student_activation_candidate` attempt logging with `private.student_activation_attempts` (`attempt_status`, `created_at`). |

**Verified Local Migration Reconciliation Counts:**
- All 24 legacy registry records migrated to `public.student_identities` (19 `VERIFIED`, 5 `SUSPENDED`).
- All 19 existing `student_profiles` rows linked to `student_identity_id`.
- Existing applications (`8`), placements (`2`), and official reports (`1`) preserved intact, plus demo seed cohort classes (`BSE-Y4-S8-2025`, `BIT-Y4-S8-2025`, `BBIS-Y4-S8-2025`, `BAT-Y4-S8-2025`) provisioned cleanly in `scripts/seed-demo.mjs`.

---

## 6. Files Added & Modified

- **Migrations:**
  - `supabase/migrations/20261117000010_class_management_and_activation.sql`
  - `supabase/migrations/20261117000011_migrate_legacy_registry.sql`
  - `supabase/migrations/20261117000012_drop_legacy_registry_notnull.sql`
  - `supabase/migrations/20261117000013_class_based_eligibility.sql`
  - `supabase/migrations/20261117000014_fix_class_rls_function_grants.sql`
  - `supabase/migrations/20261117000015_automated_student_invitations.sql`
  - `supabase/migrations/20261117000016_fix_verify_activation_attempts.sql`
- **Edge Function:**
  - `supabase/functions/send-student-invitations/index.ts` (Server-side JWT-authenticated batch/single invitation dispatcher with branded HTML + plaintext email rendering, Resend/SMTP/Mailpit support, delivery tracking, and rate limiting)
- **Frontend & Utilities:**
  - `src/types/database.ts` (Class management, enrolment, import, and academic context types)
  - `src/lib/classListImport.ts` (CSV & Excel `.xlsx` template export, parsing, validation, and error CSV export)
  - `src/pages/coordinator/CoordinatorClassesPage.tsx` (Coordinator class CRUD, supervisor allocation, identity corrections, eligibility, legacy mapping)
  - `src/pages/supervisor/SupervisorClassesPage.tsx` (Supervisor class roster metrics, Excel/CSV import preview, Option A invite links, Option B one-time codes)
  - `src/pages/auth/RegisterPage.tsx` (Personal email activation with `?invite=` link or manual `LEAP-XXXX-YYYY` code)
  - `src/pages/auth/ResetPasswordPage.tsx` & `src/pages/auth/LoginPage.tsx` & `src/contexts/AuthContext.tsx` (Password recovery state handling & `/reset-password` route)
  - `src/pages/common/ProfilePage.tsx` (Read-only class/academic context, residential address, career interests, CV upload/download, email change)
  - `src/pages/admin/AdminUsersPage.tsx` & `src/pages/dashboard/AdminDashboard.tsx` (Standalone Student Registry navigation & workflows removed)
  - `src/pages/LandingPage.tsx` & `src/components/reports/CareerFairReportForm.tsx` (Updated terminology from Registry to Verified Class Lists)
  - `src/pages/dashboard/CoordinatorDashboard.tsx`, `src/pages/dashboard/SupervisorDashboard.tsx`, `src/routes/AppRoutes.tsx`, `src/components/layout/Sidebar.tsx`, `src/components/layout/Navbar.tsx`, `src/components/ui/StatusBadge.tsx`
- **Seeding, Tests & Documentation:**
  - `scripts/seed-demo.mjs`
  - `src/test/App.test.tsx`, `src/test/e2e-workflow.test.ts`
  - `README.md`
  - `docs/audits/CLASS_MANAGEMENT_AND_STUDENT_ACTIVATION.md`

---

## 7. Executed Verification Results

- **Production TypeScript & Bundle Build (`npm run build`):** Passed (`tsc && vite build`, `0` errors).
- **Automated Test Suite (`npm test` via `vitest run` against live local Supabase/PostgreSQL):**
  - `src/test/App.test.tsx`: **8 / 8 passed** (Public landing page, shared login without leaked demo credentials, personal-email `/register` & `?invite=` flows, `/reset-password`, CSV class-list parsing/validation, status badges, Career Fair 2026 structure & A4 PDF generation).
  - `src/test/e2e-workflow.test.ts`: **6 / 6 passed** covering Coordinator class creation & duplicate rejection, strict separation of class vs. placement supervision, supervisor Excel/CSV cohort import & canonical identity reuse across academic years, Option A invite link & Option B activation code with personal Gmail/Outlook accounts, anti-enumeration + rate-limiting, concurrent signup lock, pending email verification -> confirmation activation, email change sync, password recovery, locked academic profile + CV metadata update, Scenario 9 legacy account preservation, full 12-step placement/completion workflow, staff provisioning, cross-role RLS, and Official Report Templates.

---

## 8. Demonstration Runbook

1. Run `npm run seed:reset` to guarantee clean demo accounts (`student@limkokwing.edu.sl`, `coordinator@limkokwing.edu.sl`, `supervisor@limkokwing.edu.sl`, `host@slcb.sl`, `management@limkokwing.edu.sl`, `admin@limkokwing.edu.sl`) and seeded classes (`BSE-Y4-S8-2025`, `BIT-Y4-S8-2025`, `BBIS-Y4-S8-2025`, `BAT-Y4-S8-2025`).
2. Sign in as **Coordinator** (`coordinator@limkokwing.edu.sl`) -> open **Academic Classes** (`/app/coordinator/classes`) -> create a class and assign **Ing. Sheku Dinneh Kamara** (`supervisor@limkokwing.edu.sl`).
3. Sign in as **Academic Supervisor** (`supervisor@limkokwing.edu.sl`) -> open **My Classes & Lists** (`/app/supervisor/classes`) -> download/upload Excel `.xlsx` or CSV class list (one row with `@gmail.com`, one row with blank email) -> issue Option A invitation link & Option B activation code (`LEAP-XXXX-YYYY`).
4. Open `/register` -> activate student account using personal `@gmail.com` or `@outlook.com` + Student ID + invitation/code -> verify personal email in Mailpit (`http://127.0.0.1:54324`) if email confirmation is enabled -> sign in and inspect locked academic record & CV upload in `/app/profile`.
5. Test **Forgot Password?** on `/login` -> follow recovery email link -> set new password cleanly at `/reset-password` -> sign in with updated credentials.

---

## 9. Production Email Provider Configuration & Known Operational Notes

- **Remaining Hosted Deployment Configuration Required:**
  - Push migrations `000014`–`000016` to your remote Supabase database (`supabase db push`).
  - Deploy Edge Function `send-student-invitations` (`supabase functions deploy send-student-invitations`).
  - Set server-side Edge Function secrets (`supabase secrets set RESEND_API_KEY=...` or `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `INVITATION_FROM_EMAIL`) and enable **Confirm email** under Supabase Auth settings.
  - Ensure `APP_SITE_URL` (or frontend `window.location.origin`) and Supabase Auth `Redirect URLs` include your hosted domain's `/login`, `/register`, and `/reset-password`.
- **Browser Screenshot Note:** Automated E2E verification (`npm test`: `14/14` passing) directly verified the running Edge Function, Mailpit SMTP email delivery & HTML payload inspection, Supabase Auth email verification links via Mailpit `/api/v1/messages`, PostgreSQL RLS, and React component rendering. Interactive Chrome screenshots could not be captured because Chrome remote debugging (`chrome://inspect/#remote-debugging`) is not enabled on this host.
