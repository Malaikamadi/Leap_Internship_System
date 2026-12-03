# Digital LEAP — Implemented System Features (All 6 Roles & Public Routes)

All routes, page components, and capabilities below were verified directly from [AppRoutes.tsx](file:///Users/malaikamadi/Leap_Internship_System/Leap_Internship_System/src/routes/AppRoutes.tsx), [Sidebar.tsx](file:///Users/malaikamadi/Leap_Internship_System/Leap_Internship_System/src/components/layout/Sidebar.tsx), and corresponding page implementations.

---

## 1. Public & Authentication Routes

| Route | Component | Access | Implemented Functionality |
| --- | --- | --- | --- |
| `/` | `LandingPage` | Public | Institutional hero with interactive 16-district **Sierra Leone Internship Network** SVG map anchored at Freetown hub (`SierraLeoneInternshipMap`), 4-stage LEAP pipeline inspector, stakeholder role overview, and navigation to `/login` and `/register`. |
| `/login` | `LoginPage` | Public | Unified Email + Password login across all 6 roles; Forgot Password recovery flow redirecting recovery links strictly to `/reset-password`. Zero demo credentials shown. |
| `/register` | `RegisterPage` | Public | Verified student account activation requiring **Student ID**, **Personal Email Address** (any valid provider matching approved class-list email), **Registration Code** (`LEAP-XXXX-YYYY` or legacy `?invite=`), **Password**, **Confirm Password**, and terms acceptance. Supports `?student_id=&email=` prefill and resend confirmation email. |
| `/reset-password` | `ResetPasswordPage` | Public (Recovery Session) | Completes Supabase `PASSWORD_RECOVERY` updates (`supabase.auth.updateUser({ password })`) and signs out cleanly before login. |
| `/setup-password` | `SetupPasswordPage` | Public (Invite Token) | Consumes one-time SHA-256 hashed staff invitation tokens (`/setup-password?token=...`) via `complete_staff_password_setup` RPC. |

---

## 2. Shared Authenticated Routes (`/app/*`)

| Route | Component | Access | Implemented Functionality |
| --- | --- | --- | --- |
| `/app/profile` | `ProfilePage` | All Active Roles | For students: displays read-only class-verified academic standing via `get_my_student_academic_context` (Student ID, Class Code/Name, Faculty, Department, Programme, Level, Semester, Year, GPA/Credits, Activation Status); updates phone, residential address, career interests, skills, emergency contact (`update_my_profile`), private CV upload/signed download (`student-documents` + `update_my_student_cv`), personal email update (`supabase.auth.updateUser`), and password update. |
| `/app/notifications` | `NotificationsPage` | All Active Roles | Lists persistent database notifications with mark-all-read (`mark_all_notifications_read`) paired with live Realtime badge updates in `Navbar`. |
| `/app/reports` | `ReportsHubPage` | All Active Roles | Centralized Reports & Templates Hub routing each role to Career Fair 2026, Student Internship, Progress Logbooks, Academic Supervisor, **Internship Visitation**, and Host Evaluation workflows. |

---

## 3. Stakeholder Role Capabilities

### 3.1 Student (`student`)

| Route | Page Component | Key Workflows & RPCs |
| --- | --- | --- |
| `/app/student` | `StudentDashboard` | Dynamic Journey Timeline & Next Action prompt showing class verification state, application progress, active placement, progress report hours/counts, official report deadlines, and completion progress. |
| `/app/student/application` | `StudentApplicationPage` | Create/edit `DRAFT` and submit (`SUBMITTED`) internship applications (`student_save_application`, `student_submit_application`) with free-text **Preferred Host Organization** + reason and automated rule check display (`get_application_eligibility`). |
| `/app/student/placement` | `StudentPlacementPage` | View confirmed host organization placement, dates, location, workplace mentor details, and assigned academic supervisor. |
| `/app/student/reports` | `StudentReportsPage` | Dual workspace covering **Weekly/Monthly Progress Logbooks** (`student_save_report`, `student_submit_report`, attachments, feedback history) AND **Official Reports** including structured **Career Fair 2026 Participation Report** (`CareerFairReportForm`, 6 numbered sections, 5-row Organisations table, 3-item Action Plan, declaration & e-signature, blank & completed A4 PDF export) and **Student Internship Report**. |
| `/app/student/completion` | `StudentCompletionPage` | Inspect verified hours, accepted report counts, completion checklist (`get_completion_status`), and finalized assessment scores (`FINALIZED` only). |

### 3.2 LEAP Coordinator (`coordinator`)

| Route | Page Component | Key Workflows & RPCs |
| --- | --- | --- |
| `/app/coordinator` | `CoordinatorDashboard` | Operations pipeline KPIs (applications, review queue, active placements, official reports summary) and quick priority task navigation. |
| `/app/coordinator/classes` | `CoordinatorClassesPage` | Create, edit, and archive academic classes (`coordinator_upsert_academic_class`); assign/revoke class supervisors (`coordinator_assign_class_supervisor`, `coordinator_revoke_class_supervisor`); view per-class activation & email delivery metrics (`get_class_roster_and_metrics`), toggle enrolment eligibility (`coordinator_set_enrolment_eligibility`), suspend/restore accounts (`coordinator_set_student_activation_status`), resolve supervisor-flagged identity discrepancies (`coordinator_resolve_student_identity`), map unmapped legacy students, and download import error CSVs. *(Also accessible read/governance-wise by `admin`)* |
| `/app/coordinator/applications` | `CoordinatorApplicationsPage` | Review queue transitions (`coordinator_start_review`, `coordinator_decide_application`: Approve, Request Corrections, or Reject with audit reasons and eligibility checks). |
| `/app/coordinator/opportunities` | `CoordinatorOpportunitiesPage` | Manage verified `host_organizations` and capacity-tracked `placement_opportunities`. |
| `/app/coordinator/placements` | `CoordinatorPlacementsPage` | Assign approved students to real host opportunities (`coordinator_create_placement`), allocate placement supervisors (`coordinator_assign_supervisor`), activate/cancel placements (`coordinator_activate_placement`, `coordinator_cancel_placement`). |
| `/app/coordinator/monitoring` | `CoordinatorMonitoringPage` | Track live internship progress across cohorts, monitor required reports, and resolve `placement_concerns` (`coordinator_resolve_concern`). |
| `/app/coordinator/templates` | `CoordinatorTemplatesPage` | Publish and version official report templates (`coordinator_upsert_report_template`, `coordinator_archive_report_template`) and assign deadlines to students/supervisors (`coordinator_assign_report_template`). *(Shared with `admin`)* |
| `/app/coordinator/reports` | `CoordinatorReportsReviewPage` | Review submitted official reports (`CAREER_FAIR`, `STUDENT_INTERNSHIP`, `ACADEMIC_SUPERVISOR`, **`INTERNSHIP_VISITATION`**), accept or return for correction (`reviewer_start_report_submission_review`, `reviewer_decide_report_submission`), inspect revision snapshots and PDFs. *(Shared with `admin`)* |

### 3.3 Academic Supervisor (`supervisor`)

| Route | Page Component | Key Workflows & RPCs |
| --- | --- | --- |
| `/app/supervisor` | `SupervisorDashboard` | Supervision allocation capacity bar, pending report review queue, assigned mentee roster, and feedback activity. |
| `/app/supervisor/classes` | `SupervisorClassesPage` | Class-scoped roster workspace: download `.csv`/`.xlsx` templates (mandatory `Student ID`, `Full Name`, `Personal Email`); preview & import class lists (`supervisor_import_class_list`) with automated server-side email dispatch (`send-student-invitations`); add individual students (`supervisor_add_class_student`); bulk **Send Pending**, **Retry Failed**, and **Resend Expired** invitations; filter by activation, email delivery, and internship states; compact **3-dot Actions menu** (`Send/Resend invitation`, `Generate/Reissue registration code` in centered one-time confirmation dialog, `Revoke invitation`, `Update personal email` pre-activation, `View invitation history`, `Request correction`). |
| `/app/supervisor/students` | `SupervisorStudentsPage` | View placement mentees assigned via `supervisor_assignments`, inspect placements, host info, and hours logged. |
| `/app/supervisor/reports` | `SupervisorReportsPage` | 3-tab workspace: review & accept/return student **Progress Logbooks** (`supervisor_start_report_review`, `supervisor_review_report`), inspect student official reports, and author/submit **Academic Supervisor Reports** & **Internship Visitation Reports** (`supervisor_save_report_submission`, `supervisor_submit_report_submission`, private evidence upload, A4 PDF export). |
| `/app/supervisor/assessments` | `SupervisorAssessmentsPage` | Record supervisor & report scores alongside host evaluation inputs (`staff_record_assessment`) and finalize composite grades (`staff_finalize_assessment`), triggering `completion_records` calculation. |

### 3.4 Host Organization (`host`), University Management (`management`) & System Administrator (`admin`)

| Role | Route | Page Component | Implemented Functionality |
| --- | --- | --- | --- |
| Host | `/app/host` | `HostDashboard` | Summary of interns assigned to the representative's organization, pending confirmations, and evaluation status. |
| Host | `/app/host/interns` | `HostInternsPage` | Confirm or decline nominated placements (`host_respond_placement`) with audit notes. |
| Host | `/app/host/evaluations` | `HostEvaluationsPage` | Submit structured 6-criterion workplace evaluations (`host_submit_evaluation`) and escalate placement concerns (`host_report_concern`). |
| Management | `/app/management` | `ManagementDashboard` | Executive institutional analytics (`get_management_statistics`), faculty participation bars, placement/completion rates, and official report completion summary. |
| Management | `/app/management/reports` | `ManagementReportsPage` | Aggregated multi-faculty breakdowns and institutional CSV exports. |
| Admin | `/app/admin` | `AdminDashboard` | System governance telemetry (accounts, academic classes & student identity counts, role distribution, recent audit events). |
| Admin | `/app/admin/users` | `AdminUsersPage` | User activation/deactivation (`admin_set_user_active`), multi-role grants/revokes (`admin_grant_role`, `admin_revoke_role`), and staff onboarding (`admin_provision_staff_account` issuing single-use setup links). *(Standalone Student Registry UI removed per redesign.)* |
| Admin | `/app/admin/settings` | `AdminSettingsPage` | Configure JSONB `system_settings` thresholds (`admin_update_setting`), including `student_invitation_expiry_hours` (`48`). |
| Admin | `/app/admin/audit` | `AdminAuditPage` | Inspect immutable `public.audit_logs` ledger filterable by action and entity. |

---

## 4. UI Screenshots Status Notice

- **Screenshots:** Live interactive screenshots were **not** generated in this pass because Google Chrome remote debugging (`chrome://inspect/#remote-debugging`) is disabled on the host (`DevToolsActivePort` missing). Route behavior and HTML/form rendering were verified via Vitest (`App.test.tsx`) and live TypeScript compilation (`npm run build`).
