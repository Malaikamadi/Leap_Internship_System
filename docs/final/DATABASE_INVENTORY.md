# Digital LEAP — Database Inventory

**Database Engine:** PostgreSQL 17 (Supabase Local & Managed PostgreSQL)  
**Target Environment Inspected:** Local Supabase Stack (`127.0.0.1:54322`, migrations `000001` through `000016`)  
**Scope:** Custom application schemas (`public`, `private`), auth triggers (`auth.users`), and Supabase Storage (`storage.buckets`, `storage.objects`).

---

## 1. Schema & Relation Summary

| Metric | Verified Count | Notes |
| --- | ---: | --- |
| Application Base Tables (`public` + `private`) | **43** | `38` in `public`, `5` in `private` (zero exposed `private` tables via PostgREST) |
| Database Views (`public`) | **1** | `public.applications` compatibility view over `public.internship_applications` |
| Row-Level Security (RLS) Coverage | **43 / 43 (100%)** | RLS enabled on every `public` and `private` base table |
| RLS Policies (`public` + `storage`) | **55** | `42` on `public` tables; `13` on `storage.objects` (`private` has default-deny 0 client policies) |
| Custom PostgreSQL `ENUM` Types | **9** | Defined in `public` |
| Indexes (`public` + `private`) | **121** | Primary keys, unique indexes, partial unique constraints, lookup indexes |
| Database Constraints (`public` + `private`) | **276** | `43` PK (`p`), `84` FK (`f`), `36` UNIQUE (`u`), `113` CHECK (`c`) |
| Triggers (`auth`, `public`, `private`) | **25** | `3` on `auth.users`, `21` on `public`, `1` on `private` (plus `11` built-in `storage` triggers) |
| Database Functions (`public` + `private`) | **114** | `40` internal helpers/triggers in `private`, `74` RPCs/triggers in `public` |
| Private Storage Buckets (`storage.buckets`) | **3** | `report-attachments`, `report-templates`, `student-documents` (all `public = false`) |

---

## 2. Complete Table & View Inventory (Active vs. Legacy Classification)

### 2.1 Active Tables — Identity, RBAC & Configuration (`public`)

| Table | Approx. Rows | Active / Legacy | Description |
| --- | ---: | --- | --- |
| `public.profiles` | 56 | **Active** | Authenticated user profile 1:1 with `auth.users(id)`, storing email, full name, phone, and active flag (`is_active`). |
| `public.roles` | 6 | **Active** | Master RBAC role lookup (`student`, `coordinator`, `supervisor`, `host`, `management`, `admin`). |
| `public.permissions` | 20 | **Active** | Granular capability catalog grouped by module (`applications`, `placements`, `classes`, `reports`, etc.). |
| `public.user_roles` | 57 | **Active** | Many-to-many user-to-role assignments supporting multi-role staff accounts. |
| `public.role_permissions` | 31 | **Active** | Many-to-many role-to-permission RBAC matrix. |
| `public.system_settings` | 10 | **Active** | Dynamic policy thresholds (`eligibility_min_gpa`, `eligibility_min_credits`, `eligibility_min_year`, `assessment_weights`, `student_invitation_expiry_hours`, completion rules). |
| `public.notifications` | 1,142 | **Active** | In-app notifications pushed by server-side workflows with Supabase Realtime subscriptions. |
| `public.audit_logs` | 789 | **Active** | Append-only governance and security event ledger (`bigint` identity PK, JSONB details). |

### 2.2 Active Tables — Stakeholders (`public`)

| Table | Approx. Rows | Active / Legacy | Description |
| --- | ---: | --- | --- |
| `public.student_profiles` | 37 | **Active** | Authoritative student internship profile linked 1:1 to `profiles` and `student_identities`, holding standing, skills, address, career interests, and private CV metadata. |
| `public.academic_supervisors` | 2 | **Active** | Faculty/department metadata and supervision capacity limit (`max_students`, default `8`) for academic staff. |
| `public.host_organizations` | 4 | **Active** | Verified external partner organizations hosting student interns. |
| `public.host_representatives` | 2 | **Active** | Maps host representative accounts 1:1 to a `host_organizations` entity. |

### 2.3 Active Tables — Academic Class Management & Student Activation (`public` & `private`)

| Table | Approx. Rows | Active / Legacy | Description |
| --- | ---: | --- | --- |
| `public.academic_classes` | 15 | **Active** | Coordinator-managed official class cohorts (code, name, faculty, department, programme, level, semester, academic year, group, internship eligibility). |
| `public.class_supervisor_assignments` | 14 | **Active** | Assigns academic supervisors to manage specific classes (strictly separate from placement mentorship `supervisor_assignments`). |
| `public.student_identities` | 58 | **Active** | Canonical student identity keyed by `student_number`, reusable across academic years and classes, tracking activation lifecycle (`NOT_ACTIVATED`, `INVITATION_ISSUED`, `PENDING_EMAIL_VERIFICATION`, `VERIFIED`, `SUSPENDED`). |
| `public.class_enrolments` | 42 | **Active** | Associates a `student_identities` record with an `academic_classes` cohort (`ENROLLED`, `COMPLETED`, `WITHDRAWN`, `DEFERRED`) and cohort eligibility. |
| `public.class_list_imports` | 13 | **Active** | Batch audit log for `.csv`, `.xlsx`, and `MANUAL` class list uploads (`total_rows`, `imported_count`, `skipped_count`, `error_count`, JSON summary). |
| `public.class_list_import_errors` | 10 | **Active** | Row-level validation failures linked to `class_list_imports` for CSV error export. |
| `public.student_invitation_deliveries` | 13 | **Active** | Tracks invitation dispatch channel (`EMAIL`, `MANUAL_CODE`), provider status (`PENDING`, `SENT`, `DELIVERED`, `FAILED`, `BOUNCED`), attempt counts, provider message IDs, and errors without exposing secrets. |
| `private.staff_invitations` | 12 | **Active** | Hashed one-time staff setup tokens for administrator-provisioned staff accounts (`/setup-password`). |
| `private.student_activation_tokens` | 31 | **Active** | SHA-256 hashed single-use registration codes/tokens bound to `student_identity_id` and `target_email` with configurable expiry, revocation, and consumption tracking. |
| `private.student_activation_attempts` | 78 | **Active** | Persistent rate-limiting and pre-check attempt audit log blocking brute-force activation (`>= 5` failures per 15 minutes). |

### 2.4 Active Tables — Applications, Placements, Visitation & Reporting (`public`)

| Table | Approx. Rows | Active / Legacy | Description |
| --- | ---: | --- | --- |
| `public.internship_applications` | 13 | **Active** | Student internship applications tracking lifecycle (`DRAFT` to `APPROVED`/`REJECTED`) and free-text preferred host organization requests. |
| `public.applications` *(VIEW)* | — | **Active (Compat View)** | Read-only compatibility view projecting `public.internship_applications`. |
| `public.application_reviews` | 40 | **Active** | Historical transition log of coordinator application reviews and decisions. |
| `public.placement_opportunities` | 4 | **Active** | Coordinator-managed internship slots hosted by partner organizations with capacity bounds (`1`–`100`). |
| `public.placements` | 2 | **Active** | Official internship placement records with partial unique index enforcing at most one live placement per student. |
| `public.supervisor_assignments` | 2 | **Active** | Placement-level academic supervisor allocation history (`is_current` partial unique index for 1 active supervisor per placement). |
| `public.placement_concerns` | 0 | **Active** | Workplace issues raised by host representatives or staff and resolved by coordinators. |
| `public.progress_reports` | 1 | **Active** | Periodic student internship logbook/progress reports (`hours_worked`, activities, outcomes) locked once `ACCEPTED`. |
| `public.report_revisions` | 0 | **Active** | Immutable JSONB version snapshots captured for `progress_reports`. |
| `public.report_feedback` | 0 | **Active** | Supervisor acceptance or correction-request review comments on `progress_reports`. |
| `public.report_templates` | 13 | **Active** | Centralized template catalog across `CAREER_FAIR`, `STUDENT_INTERNSHIP`, `ACADEMIC_SUPERVISOR`, `INTERNSHIP_VISITATION`, `HOST_EVALUATION`, and `CUSTOM`. |
| `public.report_template_versions` | 22 | **Active** | Immutable versioned report schemas, historical deadlines, declarations, and official PDF references. |
| `public.report_assignments` | 4 | **Active** | Targeted report assignments issued to students or academic supervisors per template version. |
| `public.report_submissions` | 1 | **Active** | Structured JSONB report submissions supporting Student Career Fair/Internship reports and Academic Supervisor / **Internship Visitation** reports (`declaration_accepted`, `electronic_signature`). |
| `public.report_submission_revisions` | 1 | **Active** | Immutable historical snapshots of submitted official report versions. |
| `public.report_submission_reviews` | 2 | **Active** | Coordinator review transitions and comments on official `report_submissions`. |
| `public.report_attachments` | 0 | **Active** | Metadata index linking private `report-attachments` files either to `progress_reports` or `report_submissions` (XOR check). |
| `public.host_evaluations` | 1 | **Active** | Host organization 6-criterion evaluation (`1`–`5` scale), auto-computed `overall_rating`, and employment recommendation. |
| `public.assessments` | 1 | **Active** | Weighted institutional assessment (`supervisor_score`, `report_score`, `host_score`, `final_score`) with finalization sign-off. |
| `public.completion_records` | 2 | **Active** | Final placement completion summary (`accepted_reports`, `total_hours`, `host_evaluation_received`, `final_score`, requirements snapshot). |

> **Visitation Module Implementation Note:** Dedicated **Internship Visitation Reports** are implemented natively inside `public.report_templates` (`category = 'INTERNSHIP_VISITATION'`, `audience = 'SUPERVISOR'`), `public.report_template_versions`, `public.report_submissions`, and `public.report_attachments`, authored in `/app/supervisor/reports` and reviewed in `/app/coordinator/reports`. There is no separate `internship_visitations` table.

### 2.5 Legacy Tables Retained for Historical Continuity (`private`)

| Table | Approx. Rows | Status | Role in Current System |
| --- | ---: | --- | --- |
| `private.university_student_registry` | 24 | **Legacy (Migrated / Superseded)** | Pre-redesign Registrar table reconciled into `public.student_identities` by migration `000011`. No longer exposed in UI (`AdminUsersPage` tab removed); legacy `student_profiles.registry_id` FK and `admin_*_registry` RPCs remain only for migration lineage and backward compatibility. |
| `private.student_identity_verifications` | 40 | **Legacy (Superseded)** | Pre-redesign email/ID precheck ledger superseded by `private.student_activation_attempts` and `private.student_activation_tokens`. |

---

## 3. PostgreSQL `ENUM` Types

| Enum Name | Defined Labels |
| --- | --- |
| `public.app_role` | `student`, `coordinator`, `supervisor`, `host`, `management`, `admin` |
| `public.application_status` | `DRAFT`, `SUBMITTED`, `UNDER_REVIEW`, `CORRECTION_REQUIRED`, `APPROVED`, `REJECTED` |
| `public.placement_status` | `PENDING`, `AWAITING_CONFIRMATION`, `CONFIRMED`, `ACTIVE`, `COMPLETED`, `CANCELLED` |
| `public.report_status` | `DRAFT`, `SUBMITTED`, `UNDER_REVIEW`, `CORRECTION_REQUIRED`, `ACCEPTED` |
| `public.assessment_status` | `DRAFT`, `FINALIZED` |
| `public.completion_status` | `IN_PROGRESS`, `COMPLETED`, `NOT_COMPLETED` |
| `public.template_status` | `DRAFT`, `PUBLISHED`, `ARCHIVED` |
| `public.report_audience` | `STUDENT`, `SUPERVISOR`, `COORDINATOR` |
| `public.report_category` | `CAREER_FAIR`, `STUDENT_INTERNSHIP`, `ACADEMIC_SUPERVISOR`, `INTERNSHIP_VISITATION`, `HOST_EVALUATION`, `CUSTOM` |

---

## 4. Storage Buckets (`storage.buckets`)

| Bucket ID | Public | Max Size | Allowed MIME Types |
| --- | --- | ---: | --- |
| `report-attachments` | `false` | 10 MB | `application/pdf`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`, `image/png`, `image/jpeg` |
| `report-templates` | `false` | 15 MB | `application/pdf` |
| `student-documents` | `false` | 10 MB | `application/pdf`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document` |

---

## 5. Views, Triggers & Functions Inventory

### 5.1 Database Views

- `public.applications`: Projects all columns of `public.internship_applications`.

### 5.2 Database Triggers

| Schema.Table | Trigger Name | Timing / Event | Function Executed | Purpose |
| --- | --- | --- | --- | --- |
| `auth.users` | `on_auth_user_created` | AFTER INSERT | `public.handle_new_auth_user()` | Validates activation code & class-list email binding for student self-signups; reserves unconfirmed accounts (`PENDING_EMAIL_VERIFICATION`) or activates confirmed accounts; creates staff `profiles`. |
| `auth.users` | `on_auth_user_email_confirmed` | AFTER UPDATE OF `email_confirmed_at` | `public.handle_auth_user_email_confirmed()` | Activates student role, `student_profiles`, and consumes activation token once personal email verification finishes. |
| `auth.users` | `on_auth_user_email_updated` | AFTER UPDATE OF `email` | `public.handle_auth_user_email_updated()` | Synchronizes confirmed email changes across `profiles.email` and `student_identities.personal_email`. |
| `public.student_profiles` | `student_profiles_lock_registry_columns` | BEFORE INSERT OR UPDATE | `private.lock_authoritative_student_columns()` | Normalizes `student_number` on insert; prevents non-staff users from altering verified academic/identity columns. |
| `public.student_identities` | `student_identities_normalize` | BEFORE INSERT OR UPDATE | `private.normalize_student_identity_row()` | Normalizes uppercase `student_number`, trims `full_name`, lowercases `personal_email`, updates `updated_at`. |
| `private.university_student_registry` | `university_student_registry_normalize` | BEFORE INSERT OR UPDATE | `private.normalize_student_registry_row()` | Legacy normalization trigger. |
| `public.progress_reports` | `progress_reports_lock_accepted` | BEFORE UPDATE OR DELETE | `public.protect_accepted_reports()` | Prevents modifying or deleting `ACCEPTED` progress reports. |
| `public.report_submissions` | `report_submissions_lock_accepted` | BEFORE UPDATE OR DELETE | `public.protect_accepted_report_submissions()` | Prevents modifying or deleting `ACCEPTED` official report submissions. |
| `public.host_organizations`, `public.placement_opportunities` | `*_audit` | AFTER INSERT/UPDATE/DELETE | `private.audit_row_change()` | Automatically writes structural catalog changes to `public.audit_logs`. |
| Multiple mutable `public` tables *(15 tables)* | `*_updated_at` | BEFORE UPDATE | `public.set_updated_at()` | Automatically refreshes `updated_at = now()` (`academic_classes`, `academic_supervisors`, `assessments`, `class_enrolments`, `completion_records`, `host_organizations`, `internship_applications`, `placement_opportunities`, `placements`, `profiles`, `progress_reports`, `report_submissions`, `report_templates`, `student_invitation_deliveries`, `student_profiles`). |

### 5.3 Function Summary (`public` & `private`)

- **`public` RPCs (`74` functions total, `SECURITY DEFINER` unless trigger helper):**
  - **Authentication & Self-Service (`8`):** `verify_student_activation_candidate`, `handle_new_auth_user`, `handle_auth_user_email_confirmed`, `handle_auth_user_email_updated`, `complete_staff_password_setup`, `record_sign_in`, `current_user_has_role`, `mark_all_notifications_read`.
  - **Class Management & Automated Invitations (`15`):** `coordinator_upsert_academic_class`, `coordinator_assign_class_supervisor`, `coordinator_revoke_class_supervisor`, `coordinator_resolve_student_identity`, `coordinator_set_enrolment_eligibility`, `coordinator_set_student_activation_status`, `supervisor_import_class_list`, `supervisor_add_class_student`, `supervisor_update_student_email`, `supervisor_issue_student_activation`, `supervisor_revoke_student_activation`, `supervisor_request_identity_correction`, `supervisor_get_student_invitation_history`, `get_class_roster_and_metrics`, `get_my_student_academic_context`.
  - **Service-Role Edge Function Helpers (`2`, revoked from `anon`/`authenticated`):** `internal_prepare_student_invitation_emails`, `internal_record_invitation_delivery_result`.
  - **Student Profile & Workflows (`6`):** `update_my_profile` *(2 overloads)*, `update_my_student_cv`, `student_save_application`, `student_submit_application`, `get_application_eligibility`.
  - **Coordinator Placements & Operations (`7`):** `coordinator_start_review`, `coordinator_decide_application`, `coordinator_create_placement`, `coordinator_assign_supervisor`, `coordinator_activate_placement`, `coordinator_cancel_placement`, `coordinator_resolve_concern`, `get_coordinator_summary`.
  - **Progress Reports, Host & Assessment/Completion (`10`):** `student_save_report`, `student_submit_report`, `supervisor_start_report_review`, `supervisor_review_report`, `host_respond_placement`, `host_report_concern`, `host_submit_evaluation`, `staff_record_assessment`, `staff_finalize_assessment`, `get_completion_status`, `get_management_statistics`.
  - **Official Report Templates & Visitation (`10`):** `coordinator_upsert_report_template`, `coordinator_archive_report_template`, `coordinator_assign_report_template`, `student_save_report_submission`, `student_submit_report_submission`, `supervisor_save_report_submission`, `supervisor_submit_report_submission`, `reviewer_start_report_submission_review`, `reviewer_decide_report_submission`, `register_report_attachment`, `delete_report_attachment`, `get_reporting_dashboard_metrics`.
  - **Admin (`7`):** `admin_provision_staff_account`, `admin_set_user_active`, `admin_grant_role`, `admin_revoke_role`, `admin_update_setting`.
  - **Legacy Compatibility (`6`):** `verify_student_registration_candidate`, `check_student_id_available`, `refresh_student_verification_expiry`, `admin_list_student_registry`, `admin_upsert_student_registry_batch`, `admin_correct_registry_student_email`.
- **`private` Internal Helpers (`40` functions):** RLS predicates (`is_active_user`, `has_role`, `is_staff`, `current_student_id`, `current_supervisor_id`, `current_host_org_id`, `is_class_supervisor`, `can_access_student_identity`, `is_placement_supervisor`, `is_placement_host`, `is_placement_student`, `supervises_student`, `hosts_student`, `can_view_profile`), domain evaluators (`evaluate_eligibility`, `completion_check`, `refresh_completion`, `compute_final_score`, `validate_submission_payload`, `build_student_author_snapshot`, `build_supervisor_author_snapshot`), audit/notification writers (`log_audit`, `notify`, `notify_role`, `notify_org`), and activation internals (`normalize_activation_secret`, `finalize_student_identity_activation`).
