# Digital LEAP — Database Relationships, ERD & Normalization

This document defines the entity-relationship architecture, foreign key cardinalities, deletion rules, and relational normalization analysis verified directly against the live PostgreSQL 17 schema.

---

## 1. Entity Relationship Diagram (Core, Class Management, Reporting & Evaluation)

```mermaid
erDiagram
    auth_users ||--|| profiles : "1:1 identity"
    profiles ||--o{ user_roles : "has roles"
    roles ||--o{ user_roles : "assigned to"
    roles ||--o{ role_permissions : "grants"
    permissions ||--o{ role_permissions : "bound via"

    profiles ||--o| student_profiles : "0..1 student record"
    profiles ||--o| academic_supervisors : "0..1 supervisor record"
    profiles ||--o| host_representatives : "0..1 host rep"
    host_organizations ||--o{ host_representatives : "employs"

    academic_classes ||--o{ class_supervisor_assignments : "assigned class supervisors"
    academic_supervisors ||--o{ class_supervisor_assignments : "manages class"
    academic_classes ||--o{ class_enrolments : "enrols cohort"
    student_identities ||--o{ class_enrolments : "enrolled across terms"
    student_identities ||--o| student_profiles : "links 1:0..1 canonical identity"
    academic_classes ||--o{ class_list_imports : "receives uploads"
    class_list_imports ||--o{ class_list_import_errors : "logs invalid rows"
    student_identities ||--o{ student_activation_tokens : "hashed single-use codes"
    student_activation_tokens ||--o{ student_invitation_deliveries : "tracks email/manual dispatch"
    student_identities ||--o{ student_activation_attempts : "logs rate-limited checks"

    student_profiles ||--o{ internship_applications : "submits"
    host_organizations ||--o{ internship_applications : "optional preferred org"
    internship_applications ||--o{ application_reviews : "reviewed in"

    host_organizations ||--o{ placement_opportunities : "offers"
    internship_applications ||--o| placements : "yields 0..1 placement"
    placement_opportunities ||--o{ placements : "allocates slot"
    student_profiles ||--o{ placements : "max 1 active placement"

    placements ||--o{ supervisor_assignments : "mentorship history"
    academic_supervisors ||--o{ supervisor_assignments : "mentors placement"
    placements ||--o{ placement_concerns : "escalates"

    placements ||--o{ progress_reports : "tracks period reports"
    progress_reports ||--o{ report_feedback : "receives feedback"
    progress_reports ||--o{ report_revisions : "snapshots"
    progress_reports ||--o{ report_attachments : "attaches files"

    report_templates ||--o{ report_template_versions : "versions"
    report_template_versions ||--o{ report_assignments : "assigns"
    report_template_versions ||--o{ report_submissions : "instantiates"
    report_assignments ||--o{ report_submissions : "fulfilled by"
    report_submissions ||--o{ report_submission_revisions : "version snapshots"
    report_submissions ||--o{ report_submission_reviews : "review history"
    report_submissions ||--o{ report_attachments : "attaches evidence"

    placements ||--o| host_evaluations : "0..1 workplace rating"
    placements ||--o| assessments : "0..1 composite grade"
    placements ||--o| completion_records : "0..1 completion outcome"
```

---

## 2. Foreign Key & Cardinality Matrix (`ON DELETE` Behavior)

### 2.1 Identity, RBAC & Stakeholder Relationships

| Parent Entity | Child Entity | FK Column(s) | Cardinality | On Delete | Purpose |
| --- | --- | --- | --- | --- | --- |
| `auth.users` | `public.profiles` | `id` | `1 : 0..1` | `CASCADE` | Synced base user profile. |
| `public.profiles` | `public.user_roles` | `user_id` | `1 : N` | `CASCADE` | Multi-role user access. |
| `public.roles` | `public.user_roles` | `role` | `1 : N` | `NO ACTION` | Referential RBAC lookup. |
| `public.roles` | `public.role_permissions` | `role` | `1 : N` | `CASCADE` | Role permissions map. |
| `public.permissions` | `public.role_permissions` | `permission` | `1 : N` | `CASCADE` | Permission capabilities map. |
| `public.profiles` | `private.staff_invitations` | `user_id` | `1 : N` | `CASCADE` | Staff onboarding tokens. |
| `public.profiles` | `public.academic_supervisors` | `user_id` | `1 : 0..1` | `CASCADE` | Supervisor staff profile. |
| `public.profiles` | `public.host_representatives` | `user_id` | `1 : 0..1` | `CASCADE` | Host contact profile. |
| `public.host_organizations` | `public.host_representatives` | `organization_id` | `1 : N` | `RESTRICT` | Protects org with active reps. |
| `public.profiles` | `public.student_profiles` | `user_id` | `1 : 0..1` | `CASCADE` | Authenticated student record. |

### 2.2 Class Management & Activation Relationships

| Parent Entity | Child Entity | FK Column(s) | Cardinality | On Delete | Purpose |
| --- | --- | --- | --- | --- | --- |
| `public.academic_classes` | `public.class_supervisor_assignments` | `class_id` | `1 : N` | `CASCADE` | Partial unique index ensures <=1 active class supervisor per assignment tuple (`is_active`). |
| `public.academic_supervisors` | `public.class_supervisor_assignments` | `supervisor_id` | `1 : N` | `CASCADE` | Class supervision (separate from `supervisor_assignments`). |
| `public.academic_classes` | `public.class_enrolments` | `class_id` | `1 : N` | `CASCADE` | Student cohort membership. |
| `public.student_identities` | `public.class_enrolments` | `student_identity_id` | `1 : N` | `CASCADE` | Enables cross-year/semester student reuse without duplicate profiles. |
| `public.class_list_imports` | `public.class_enrolments` | `import_id` | `1 : N` | `SET NULL` | Provenance of enrolment batch. |
| `public.academic_classes` | `public.class_list_imports` | `class_id` | `1 : N` | `CASCADE` | Spreadsheet import history per class. |
| `public.class_list_imports` | `public.class_list_import_errors` | `import_id` | `1 : N` | `CASCADE` | Row-level validation errors per import batch. |
| `public.student_identities` | `public.student_profiles` | `student_identity_id` | `1 : 0..1` | `RESTRICT` | Canonical link preventing duplicate student accounts (`UNIQUE`). |
| `public.profiles` | `public.student_identities` | `auth_user_id` | `0..1 : 0..1` | `SET NULL` | Claimed auth user identity (`UNIQUE`). |
| `private.university_student_registry` | `public.student_identities` | `legacy_registry_id` | `0..1 : 0..1` | `SET NULL` | Preserves lineage for migrated students. |
| `public.student_identities` | `private.student_activation_tokens` | `student_identity_id` | `1 : N` | `CASCADE` | Hashed single-use activation tokens/codes. |
| `public.academic_classes` | `private.student_activation_tokens` | `class_id` | `0..1 : N` | `SET NULL` | Issuing class cohort reference. |
| `private.student_activation_tokens` | `public.student_invitation_deliveries` | `token_id` | `1 : N` | `CASCADE` | Email / manual delivery log per issued token. |
| `public.student_identities` | `public.student_invitation_deliveries` | `student_identity_id` | `1 : N` | `CASCADE` | Per-student invitation history. |
| `public.academic_classes` | `public.student_invitation_deliveries` | `class_id` | `1 : N` | `CASCADE` | Per-class delivery metrics filtering. |

### 2.3 Applications, Placements, Visitation, Reporting & Evaluation Relationships

| Parent Entity | Child Entity | FK Column(s) | Cardinality | On Delete | Purpose |
| --- | --- | --- | --- | --- | --- |
| `public.student_profiles` | `public.internship_applications` | `student_id` | `1 : N` | `CASCADE` | Partial unique index limits 1 non-rejected app per academic year. |
| `public.internship_applications` | `public.application_reviews` | `application_id` | `1 : N` | `CASCADE` | Application decision audit trail. |
| `public.host_organizations` | `public.placement_opportunities` | `organization_id` | `1 : N` | `RESTRICT` | Host slot definitions. |
| `public.internship_applications` | `public.placements` | `application_id` | `1 : 0..1` | `RESTRICT` | Approved application to placement link. |
| `public.placement_opportunities` | `public.placements` | `opportunity_id` | `1 : N` | `RESTRICT` | Tracks opportunity capacity allocation. |
| `public.placements` | `public.supervisor_assignments` | `placement_id` | `1 : N` | `CASCADE` | Partial unique index ensures 1 current supervisor (`WHERE is_current`). |
| `public.placements` | `public.placement_concerns` | `placement_id` | `1 : N` | `CASCADE` | Host/staff escalated concerns. |
| `public.placements` | `public.progress_reports` | `placement_id` | `1 : N` | `CASCADE` | Composite `UNIQUE (placement_id, report_number)`. |
| `public.progress_reports` | `public.report_feedback` | `report_id` | `1 : N` | `CASCADE` | Supervisor logbook review decisions. |
| `public.progress_reports` | `public.report_revisions` | `report_id` | `1 : N` | `CASCADE` | Immutable draft/submission snapshots. |
| `public.report_templates` | `public.report_template_versions` | `template_id` | `1 : N` | `CASCADE` | Template version history (`current_version_id` back-ref `SET NULL`). |
| `public.report_template_versions` | `public.report_assignments` | `template_version_id` | `1 : N` | `RESTRICT` | Preserves assigned template version integrity. |
| `public.report_template_versions` | `public.report_submissions` | `template_version_id` | `1 : N` | `RESTRICT` | Binds submitted Career Fair, Internship, Supervisor, and Visitation reports to exact version used. |
| `public.report_submissions` | `public.report_submission_revisions` | `submission_id` | `1 : N` | `CASCADE` | Versioned snapshots of official submissions. |
| `public.report_submissions` | `public.report_submission_reviews` | `submission_id` | `1 : N` | `CASCADE` | Coordinator review trail for official reports. |
| `public.report_submissions` / `public.progress_reports` | `public.report_attachments` | `submission_id` / `progress_report_id` | `1 : N` *(XOR)* | `CASCADE` | Polymorphic XOR check (`exactly 1 non-null parent FK`). |
| `public.placements` | `public.host_evaluations` | `placement_id` | `1 : 0..1` | `CASCADE` | Unique host evaluation per placement. |
| `public.placements` | `public.assessments` | `placement_id` | `1 : 0..1` | `CASCADE` | Unique weighted assessment per placement. |
| `public.placements` | `public.completion_records` | `placement_id` | `1 : 0..1` | `CASCADE` | Unique completion summary per placement. |

---

## 3. Database Normalization Analysis

The Digital LEAP PostgreSQL schema adheres cleanly to **Third Normal Form (3NF)** and **Boyce-Codd Normal Form (BCNF)** across transactional tables, with carefully bounded, explicit architectural exceptions for audit immutability and JSONB form extensibility:

1. **1NF (Atomic Columns & Repeating Group Elimination):**
   - Multi-role access is normalized via `user_roles` and `role_permissions` rather than array columns.
   - Multi-semester student cohort membership is normalized into `class_enrolments` referencing canonical `student_identities`, avoiding duplicated `student_profiles`.
   - Batch import validation errors are normalized into `class_list_import_errors` rather than delimited text strings.
2. **2NF (Full Functional Dependency on Composite Keys):**
   - Junction tables (`user_roles`, `role_permissions`, `class_enrolments`, `class_supervisor_assignments`) store only attributes dependent on the entire composite key or surrogate PK (`assigned_at`, `enrolment_status`, `internship_eligible`, `granted_at`).
3. **3NF & BCNF (Elimination of Transitive Dependencies):**
   - Class metadata (`faculty`, `department`, `programme`, `academic_level`, `semester`, `academic_year`) lives on `academic_classes`, while student personal identity (`student_number`, `full_name`, `personal_email`) lives on `student_identities`, preventing update anomalies across multiple semesters.
   - Organization attributes live in `host_organizations`, separate from `host_representatives` and `placement_opportunities`.
4. **Intentional Controlled Denormalizations & JSONB Usage (Documented Rationale):**
   - **`student_profiles` academic columns (`faculty`, `programme`, `year_of_study`, `semester`)**: Synchronized automatically on activation and active cohort progression (`supervisor_import_class_list`) so existing internship eligibility, coordinator review queues, and institutional analytics perform zero multi-hop class joins while enforcing lock triggers (`private.lock_authoritative_student_columns()`).
   - **`report_submissions.author_snapshot`, `declaration_text_snapshot`, and `form_data` (`jsonb`)**: Intentionally captures historical snapshots at submission time so template edits (`report_template_versions`) or student progression never alter archived Career Fair 2026 or Visitation official records.
   - **`completion_records` summary counters (`accepted_reports`, `total_hours`, `host_evaluation_received`, `final_score`)**: Maintained transactionally by `private.refresh_completion()` triggers/RPCs to accelerate management dashboards and sign-off audits.
   - **`placements.organization_id` alongside `opportunity_id`**: Materialized on creation for direct RLS filtering (`current_host_org_id()`) on `placements`.
