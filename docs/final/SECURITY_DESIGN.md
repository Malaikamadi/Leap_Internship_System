# Digital LEAP — Security Design & Verification Audit

This document details all implemented security controls verified in PostgreSQL (`000001`–`000016`), Supabase Auth configuration, Edge Functions, Storage policies, and the React client, alongside explicitly identified unverified or incomplete operational controls.

---

## 1. Authentication & Account Lifecycle Security

1. **Unified Login Without Public Demo Leaks:** All six stakeholder roles authenticate via `/login` (`supabase.auth.signInWithPassword`). Zero credentials or one-click role-impersonation buttons exist on `/` or `/login` (verified by unit tests in [App.test.tsx](file:///Users/malaikamadi/Leap_Internship_System/Leap_Internship_System/src/test/App.test.tsx)).
2. **Staff Provisioning Separation:** Staff accounts (`coordinator`, `supervisor`, `host`, `management`, `admin`) cannot self-register. Only System Administrators call `admin_provision_staff_account`, which inserts into `auth.users`, stores a SHA-256 hashed single-use token in `private.staff_invitations` (never plaintext), and returns a `/setup-password?token=...` link consumed atomically via `complete_staff_password_setup`.
3. **Active Account Enforcement:** `profiles.is_active` is checked in `AuthContext.tsx` (blocking sign-in of deactivated users) AND enforced server-side across RLS policies via `private.is_active_user()`.
4. **Password Recovery Protection (`/reset-password`):** `AuthContext.tsx` intercepts Supabase `PASSWORD_RECOVERY` events (`isPasswordRecovery = true`), preventing `LoginPage.tsx` from prematurely redirecting recovery sessions to a dashboard before `ResetPasswordPage.tsx` executes `supabase.auth.updateUser({ password })` and signs out cleanly.

---

## 2. Authorization & Role-Based Access Control (RBAC)

- **Server-Side RBAC Model:** `roles` (6 roles), `permissions` (20 permissions), `user_roles` (user memberships), and `role_permissions` (31 mappings).
- **Anti-Privilege Escalation:**
  - `user_roles` has `SELECT`-only RLS (self or `admin`), zero `INSERT`/`UPDATE`/`DELETE` client grants (`revoke all ... from public, anon, authenticated`). Only `admin_grant_role` and `admin_revoke_role` modify role memberships.
  - During student self-registration (`handle_new_auth_user`), client `user_metadata` fields (`role`, `faculty`, `programme`, `gpa`, `credits_completed`) are ignored; PostgreSQL strictly assigns `role = 'student'` and populates academic fields from `academic_classes` / `student_identities`.
- **PostgreSQL Row-Level Security (RLS):**
  - Enabled on **43 / 43 (`100%`)** application tables (`public` + `private`).
  - Default-deny pattern: direct table `INSERT`/`UPDATE`/`DELETE` are revoked on workflow tables in favor of `SECURITY DEFINER` RPCs (`set search_path = ''`), while `SELECT` policies isolate records per role (`current_student_id()`, `is_class_supervisor()`, `is_placement_supervisor()`, `current_host_org_id()`, `is_staff()`).
  - Migration `000014` explicitly revoked `is_class_supervisor(uuid)` / `can_access_student_identity(uuid)` from `public, anon` and granted `EXECUTE` strictly to `authenticated, service_role`.

---

## 3. Student Identity, Personal Email Verification & Registration Codes

1. **Class-List Binding (`student_identities` & `class_enrolments`):**
   - Students can register **only** if pre-enrolled (`ENROLLED`) in an `ACTIVE` class by an authorized supervisor/coordinator with a matching **Student ID**, **approved Personal Email**, and **single-use Registration Code**.
   - Re-uploading class lists cannot overwrite verified student accounts or silently steal an email owned by another `student_identities` or `profiles` record.
   - Supervisors can update a student's personal email (`supervisor_update_student_email`) **only before verification** (`NOT_ACTIVATED` / `INVITATION_ISSUED`), which immediately invalidates any prior unconsumed code.
2. **Cryptographic Registration Codes (`private.student_activation_tokens`):**
   - Generated using `extensions.gen_random_bytes(8)` (`LEAP-XXXX-YYYY`) or `gen_random_bytes(24)` inside PostgreSQL `SECURITY DEFINER` functions with `set search_path = ''`.
   - Stored exclusively as **SHA-256 hashes** (`extensions.digest(..., 'sha256')`) in `private.student_activation_tokens` (hidden from PostgREST).
   - Configurable time-limit via `system_settings.student_invitation_expiry_hours` (default **48 hours**).
   - **Single-use & Race-Safe:** `handle_new_auth_user` and `finalize_student_identity_activation` acquire `FOR UPDATE` row locks on both `student_identities` and `student_activation_tokens`, setting `consumed_at = now()` atomically inside the transaction.
   - **Reissue / Revocation Invalidation:** Issuing a new code, sending a fresh invitation email, updating pre-activation email, or calling `supervisor_revoke_student_activation` immediately sets `revoked_at = now()` on all previous unconsumed tokens.
3. **Anti-Enumeration & Brute-Force Protection:**
   - `verify_student_activation_candidate` returns an identical generic rejection message regardless of whether the Student ID is missing, the email mismatches, or the code is invalid/expired.
   - Failed attempts are persisted in `private.student_activation_attempts`; `>= 5` `REJECTED_%` attempts within 15 minutes lock further checks for that Student ID/email (`REJECTED_RATE_LIMITED`).
4. **Personal Email Ownership Verification:**
   - With `enable_confirmations = true`, `supabase.auth.signUp()` creates an inactive auth reservation (`profiles.is_active = false`, zero `user_roles`, zero `student_profiles`, `activation_status = 'PENDING_EMAIL_VERIFICATION'`) and sends an Auth confirmation link.
   - Protected student functionality activates **only** after clicking the confirmation link (`handle_auth_user_email_confirmed` trigger).
   - Post-activation email changes on `/app/profile` (`supabase.auth.updateUser({ email })`) require double confirmation (`double_confirm_changes = true`) and sync via `handle_auth_user_email_updated`.

---

## 4. Academic Data Integrity, Secure File Access & Audit Logging

- **Locked Authoritative Columns:** `private.lock_authoritative_student_columns()` blocks student `UPDATE` attempts against `student_number`, `faculty`, `programme`, `year_of_study`, `semester`, `gpa`, `credits_completed`, `student_identity_id`, `registry_id`, and `registry_verified_at`.
- **Accepted Report Immutability:** `protect_accepted_reports()` and `protect_accepted_report_submissions()` block `UPDATE` and `DELETE` once a report reaches `ACCEPTED`.
- **Private File Storage (`storage.buckets` + `storage.objects`):**
  - All 3 buckets (`report-attachments`, `report-templates`, `student-documents`) have `public = false` and enforce MIME/size limits (`10 MB`–`15 MB`).
  - Access uses short-lived signed URLs (`createSignedUrl(..., 60)`), with `student-documents` restricting uploads/deletes strictly to `${auth.uid()}/...` for active students and downloads to owner or active `is_staff()`.
- **Audit Trail (`public.audit_logs`):** Captures role grants, deactivations, setting changes, class creation/imports, invitation issuance/emails/failures, student activations, email changes, application/placement transitions, report decisions, evaluations, and completion sign-off. Only `admin` can `SELECT` `audit_logs`.
- **Secret Isolation:** `.gitignore` ignores `*.local`, `.env`, and `.env.production`; `SUPABASE_SERVICE_ROLE_KEY` and transactional email credentials (`RESEND_API_KEY`, `SMTP_PASS`) reside strictly server-side inside `scripts/seed-demo.mjs` and Deno Edge Function env secrets—never in `VITE_*` variables.

---

## 5. Security Controls Explicitly Noted as Incomplete or Unverified

1. **Hosted Remote Production Deployment Verification:** All automated security/RLS verification ran against the local Supabase stack (`127.0.0.1`). Migrations `000014`–`000016` and Edge Function `send-student-invitations` deployment/secrets must still be verified against the remote production Supabase project once credentials are pushed.
2. **Delivery Provider Webhooks (`DELIVERED` / `BOUNCED`):** `student_invitation_deliveries` supports `DELIVERED` and `BOUNCED` enum values cleanly, and marks `SENT` upon SMTP/Resend acceptance, but an inbound webhook listener for asynchronous bounce/delivery callbacks from Resend or SMTP providers is not yet implemented (`SENT` -> `DELIVERED` / `BOUNCED` webhook endpoint).
3. **CAPTCHA on Public Auth Forms:** `[auth.captcha]` in `supabase/config.toml` is disabled; brute-force protection currently relies on GoTrue rate limits and `private.student_activation_attempts` (`5` failures / 15m).
4. **Live Hosted Email Stress/DMARC Verification:** Email deliverability (SPF/DKIM/DMARC reputation for `@limkokwing.edu.sl` or custom domain) cannot be verified offline with Mailpit and requires configuring a verified sending domain in Resend or institutional SMTP in production.
5. **Unconfirmed Academic Policy Defaults:** `system_settings` marks 9 university grading/eligibility keys (`eligibility_min_gpa`, `assessment_weights`, etc.) as `policy_confirmed = false` pending formal Registrar sign-off (`student_invitation_expiry_hours` is `policy_confirmed = true`).
