# Digital LEAP — Complete Data Dictionary

Extracted directly from live PostgreSQL 17 catalog (`information_schema.columns`, `pg_constraint`, `pg_indexes`). All **43 base tables** and **1 view** across `public` and `private` schemas are listed verbatim.

---

## `public.academic_classes` (Active)

Coordinator-managed academic cohorts organizing students across levels and years.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `class_code` | `text` | NO | — |
| 3 | `class_name` | `text` | NO | — |
| 4 | `faculty` | `text` | NO | — |
| 5 | `department` | `text` | YES | — |
| 6 | `programme` | `text` | NO | — |
| 7 | `academic_level` | `smallint` | NO | — |
| 8 | `semester` | `smallint` | NO | — |
| 9 | `academic_year` | `text` | NO | — |
| 10 | `class_group` | `text` | NO | `'DEFAULT'::text` |
| 11 | `status` | `text` | NO | `'ACTIVE'::text` |
| 12 | `internship_eligible` | `boolean` | NO | `true` |
| 13 | `created_by` | `uuid` | YES | — |
| 14 | `archived_at` | `timestamp with time zone` | YES | — |
| 15 | `created_at` | `timestamp with time zone` | NO | `now()` |
| 16 | `updated_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `academic_classes_academic_level_check` (CHECK): `CHECK (academic_level >= 1 AND academic_level <= 6)`
- `academic_classes_academic_year_check` (CHECK): `CHECK (academic_year ~ '^[0-9]{4}/[0-9]{4}$'::text)`
- `academic_classes_class_code_check` (CHECK): `CHECK (class_code = upper(TRIM(BOTH FROM class_code)) AND char_length(class_code) >= 3 AND char_length(class_code) <= 60)`
- `academic_classes_class_group_check` (CHECK): `CHECK (char_length(TRIM(BOTH FROM class_group)) >= 1 AND char_length(TRIM(BOTH FROM class_group)) <= 30)`
- `academic_classes_class_name_check` (CHECK): `CHECK (char_length(TRIM(BOTH FROM class_name)) >= 3 AND char_length(TRIM(BOTH FROM class_name)) <= 160)`
- `academic_classes_department_check` (CHECK): `CHECK (department IS NULL OR char_length(TRIM(BOTH FROM department)) <= 160)`
- `academic_classes_faculty_check` (CHECK): `CHECK (char_length(TRIM(BOTH FROM faculty)) >= 2 AND char_length(TRIM(BOTH FROM faculty)) <= 160)`
- `academic_classes_programme_check` (CHECK): `CHECK (char_length(TRIM(BOTH FROM programme)) >= 2 AND char_length(TRIM(BOTH FROM programme)) <= 180)`
- `academic_classes_semester_check` (CHECK): `CHECK (semester >= 1 AND semester <= 12)`
- `academic_classes_status_check` (CHECK): `CHECK (status = ANY (ARRAY['ACTIVE'::text, 'ARCHIVED'::text]))`
- `academic_classes_created_by_fkey` (FOREIGN KEY): `FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `academic_classes_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `academic_classes_class_code_key` (UNIQUE): `UNIQUE (class_code)`

**Indexes:**
- `academic_classes_class_code_key`: `CREATE UNIQUE INDEX academic_classes_class_code_key ON public.academic_classes USING btree (class_code)`
- `academic_classes_cohort_unique_idx`: `CREATE UNIQUE INDEX academic_classes_cohort_unique_idx ON public.academic_classes USING btree (lower(TRIM(BOTH FROM programme)), academic_level, semester, academic_year, upper(TRIM(BOTH FROM class_group)))`
- `academic_classes_pkey`: `CREATE UNIQUE INDEX academic_classes_pkey ON public.academic_classes USING btree (id)`
- `academic_classes_status_year_idx`: `CREATE INDEX academic_classes_status_year_idx ON public.academic_classes USING btree (status, academic_year, faculty)`

---

## `public.academic_supervisors` (Active)

Academic supervisor faculty metadata and placement load capacity.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `user_id` | `uuid` | NO | — |
| 3 | `staff_number` | `text` | NO | — |
| 4 | `title` | `text` | YES | — |
| 5 | `faculty` | `text` | NO | — |
| 6 | `department` | `text` | NO | — |
| 7 | `max_students` | `integer` | NO | `8` |
| 8 | `created_at` | `timestamp with time zone` | NO | `now()` |
| 9 | `updated_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `academic_supervisors_max_students_check` (CHECK): `CHECK (max_students >= 1 AND max_students <= 50)`
- `academic_supervisors_user_id_fkey` (FOREIGN KEY): `FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `academic_supervisors_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `academic_supervisors_staff_number_key` (UNIQUE): `UNIQUE (staff_number)`
- `academic_supervisors_user_id_key` (UNIQUE): `UNIQUE (user_id)`

**Indexes:**
- `academic_supervisors_pkey`: `CREATE UNIQUE INDEX academic_supervisors_pkey ON public.academic_supervisors USING btree (id)`
- `academic_supervisors_staff_number_key`: `CREATE UNIQUE INDEX academic_supervisors_staff_number_key ON public.academic_supervisors USING btree (staff_number)`
- `academic_supervisors_user_id_key`: `CREATE UNIQUE INDEX academic_supervisors_user_id_key ON public.academic_supervisors USING btree (user_id)`

---

## `public.application_reviews` (Active)

Audit log of application status transitions by coordinator and student.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `application_id` | `uuid` | NO | — |
| 3 | `actor_id` | `uuid` | YES | — |
| 4 | `from_status` | `application_status` | YES | — |
| 5 | `to_status` | `application_status` | NO | — |
| 6 | `comment` | `text` | YES | — |
| 7 | `created_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `application_reviews_actor_id_fkey` (FOREIGN KEY): `FOREIGN KEY (actor_id) REFERENCES profiles(id) ON DELETE SET NULL`
- `application_reviews_application_id_fkey` (FOREIGN KEY): `FOREIGN KEY (application_id) REFERENCES internship_applications(id) ON DELETE CASCADE`
- `application_reviews_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`

**Indexes:**
- `application_reviews_app_idx`: `CREATE INDEX application_reviews_app_idx ON public.application_reviews USING btree (application_id, created_at)`
- `application_reviews_pkey`: `CREATE UNIQUE INDEX application_reviews_pkey ON public.application_reviews USING btree (id)`

---

## `public.applications` (Compatibility View)

Compatibility read-only VIEW over public.internship_applications.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | YES | — |
| 2 | `student_id` | `uuid` | YES | — |
| 3 | `academic_year` | `text` | YES | — |
| 4 | `preferred_industry` | `text` | YES | — |
| 5 | `preferred_organization_id` | `uuid` | YES | — |
| 6 | `motivation` | `text` | YES | — |
| 7 | `relevant_skills` | `text` | YES | — |
| 8 | `preferred_start_date` | `date` | YES | — |
| 9 | `preferred_end_date` | `date` | YES | — |
| 10 | `status` | `application_status` | YES | — |
| 11 | `submitted_at` | `timestamp with time zone` | YES | — |
| 12 | `decided_at` | `timestamp with time zone` | YES | — |
| 13 | `decided_by` | `uuid` | YES | — |
| 14 | `created_at` | `timestamp with time zone` | YES | — |
| 15 | `updated_at` | `timestamp with time zone` | YES | — |
| 16 | `preferred_host_organization` | `character varying(200)` | YES | — |
| 17 | `preference_reason` | `text` | YES | — |

---

## `public.assessments` (Active)

Final weighted internship assessment scores and finalization sign-off.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `placement_id` | `uuid` | NO | — |
| 3 | `recorded_by` | `uuid` | YES | — |
| 4 | `supervisor_score` | `numeric(5,2)` | NO | — |
| 5 | `report_score` | `numeric(5,2)` | NO | — |
| 6 | `host_score` | `numeric(5,2)` | YES | — |
| 7 | `final_score` | `numeric(5,2)` | YES | — |
| 8 | `comments` | `text` | YES | — |
| 9 | `status` | `assessment_status` | NO | `'DRAFT'::assessment_status` |
| 10 | `finalized_by` | `uuid` | YES | — |
| 11 | `finalized_at` | `timestamp with time zone` | YES | — |
| 12 | `created_at` | `timestamp with time zone` | NO | `now()` |
| 13 | `updated_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `assessments_comments_check` (CHECK): `CHECK (comments IS NULL OR char_length(comments) <= 3000)`
- `assessments_final_score_check` (CHECK): `CHECK (final_score >= 0::numeric AND final_score <= 100::numeric)`
- `assessments_host_score_check` (CHECK): `CHECK (host_score >= 0::numeric AND host_score <= 100::numeric)`
- `assessments_report_score_check` (CHECK): `CHECK (report_score >= 0::numeric AND report_score <= 100::numeric)`
- `assessments_supervisor_score_check` (CHECK): `CHECK (supervisor_score >= 0::numeric AND supervisor_score <= 100::numeric)`
- `assessments_finalized_by_fkey` (FOREIGN KEY): `FOREIGN KEY (finalized_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `assessments_placement_id_fkey` (FOREIGN KEY): `FOREIGN KEY (placement_id) REFERENCES placements(id) ON DELETE CASCADE`
- `assessments_recorded_by_fkey` (FOREIGN KEY): `FOREIGN KEY (recorded_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `assessments_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `assessments_placement_id_key` (UNIQUE): `UNIQUE (placement_id)`

**Indexes:**
- `assessments_pkey`: `CREATE UNIQUE INDEX assessments_pkey ON public.assessments USING btree (id)`
- `assessments_placement_id_key`: `CREATE UNIQUE INDEX assessments_placement_id_key ON public.assessments USING btree (placement_id)`

---

## `public.audit_logs` (Active)

Immutable administrative and security event log.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `bigint` | NO | — |
| 2 | `actor_id` | `uuid` | YES | — |
| 3 | `action` | `text` | NO | — |
| 4 | `entity_type` | `text` | NO | — |
| 5 | `entity_id` | `text` | YES | — |
| 6 | `details` | `jsonb` | NO | `'{}'::jsonb` |
| 7 | `created_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `audit_logs_actor_id_fkey` (FOREIGN KEY): `FOREIGN KEY (actor_id) REFERENCES profiles(id) ON DELETE SET NULL`
- `audit_logs_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`

**Indexes:**
- `audit_logs_action_idx`: `CREATE INDEX audit_logs_action_idx ON public.audit_logs USING btree (action)`
- `audit_logs_created_idx`: `CREATE INDEX audit_logs_created_idx ON public.audit_logs USING btree (created_at DESC)`
- `audit_logs_pkey`: `CREATE UNIQUE INDEX audit_logs_pkey ON public.audit_logs USING btree (id)`

---

## `public.class_enrolments` (Active)

Student cohort enrolments linking student_identities to academic_classes.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `class_id` | `uuid` | NO | — |
| 3 | `student_identity_id` | `uuid` | NO | — |
| 4 | `enrolment_status` | `text` | NO | `'ENROLLED'::text` |
| 5 | `internship_eligible` | `boolean` | NO | `true` |
| 6 | `import_id` | `uuid` | YES | — |
| 7 | `enrolled_by` | `uuid` | YES | — |
| 8 | `enrolled_at` | `timestamp with time zone` | NO | `now()` |
| 9 | `updated_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `class_enrolments_enrolment_status_check` (CHECK): `CHECK (enrolment_status = ANY (ARRAY['ENROLLED'::text, 'COMPLETED'::text, 'WITHDRAWN'::text, 'DEFERRED'::text]))`
- `class_enrolments_class_id_fkey` (FOREIGN KEY): `FOREIGN KEY (class_id) REFERENCES academic_classes(id) ON DELETE CASCADE`
- `class_enrolments_enrolled_by_fkey` (FOREIGN KEY): `FOREIGN KEY (enrolled_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `class_enrolments_import_id_fkey` (FOREIGN KEY): `FOREIGN KEY (import_id) REFERENCES class_list_imports(id) ON DELETE SET NULL`
- `class_enrolments_student_identity_id_fkey` (FOREIGN KEY): `FOREIGN KEY (student_identity_id) REFERENCES student_identities(id) ON DELETE CASCADE`
- `class_enrolments_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `class_enrolments_class_id_student_identity_id_key` (UNIQUE): `UNIQUE (class_id, student_identity_id)`

**Indexes:**
- `class_enrolments_class_id_student_identity_id_key`: `CREATE UNIQUE INDEX class_enrolments_class_id_student_identity_id_key ON public.class_enrolments USING btree (class_id, student_identity_id)`
- `class_enrolments_class_idx`: `CREATE INDEX class_enrolments_class_idx ON public.class_enrolments USING btree (class_id, enrolment_status)`
- `class_enrolments_identity_idx`: `CREATE INDEX class_enrolments_identity_idx ON public.class_enrolments USING btree (student_identity_id, enrolled_at DESC)`
- `class_enrolments_pkey`: `CREATE UNIQUE INDEX class_enrolments_pkey ON public.class_enrolments USING btree (id)`

---

## `public.class_list_import_errors` (Active)

Row-level spreadsheet validation errors per import batch.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `import_id` | `uuid` | NO | — |
| 3 | `row_number` | `integer` | NO | — |
| 4 | `student_number_raw` | `text` | YES | — |
| 5 | `full_name_raw` | `text` | YES | — |
| 6 | `email_raw` | `text` | YES | — |
| 7 | `error_code` | `text` | NO | — |
| 8 | `error_message` | `text` | NO | — |
| 9 | `created_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `class_list_import_errors_import_id_fkey` (FOREIGN KEY): `FOREIGN KEY (import_id) REFERENCES class_list_imports(id) ON DELETE CASCADE`
- `class_list_import_errors_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`

**Indexes:**
- `class_list_import_errors_imp_idx`: `CREATE INDEX class_list_import_errors_imp_idx ON public.class_list_import_errors USING btree (import_id, row_number)`
- `class_list_import_errors_pkey`: `CREATE UNIQUE INDEX class_list_import_errors_pkey ON public.class_list_import_errors USING btree (id)`

---

## `public.class_list_imports` (Active)

Audit metadata for CSV, XLSX, and manual class list import batches.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `class_id` | `uuid` | NO | — |
| 3 | `uploaded_by` | `uuid` | YES | — |
| 4 | `file_name` | `text` | NO | — |
| 5 | `file_type` | `text` | NO | — |
| 6 | `total_rows` | `integer` | NO | `0` |
| 7 | `imported_count` | `integer` | NO | `0` |
| 8 | `skipped_count` | `integer` | NO | `0` |
| 9 | `error_count` | `integer` | NO | `0` |
| 10 | `status` | `text` | NO | `'COMPLETED'::text` |
| 11 | `summary` | `jsonb` | NO | `'{}'::jsonb` |
| 12 | `created_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `class_list_imports_error_count_check` (CHECK): `CHECK (error_count >= 0)`
- `class_list_imports_file_name_check` (CHECK): `CHECK (char_length(file_name) >= 1 AND char_length(file_name) <= 255)`
- `class_list_imports_file_type_check` (CHECK): `CHECK (file_type = ANY (ARRAY['CSV'::text, 'XLSX'::text, 'MANUAL'::text]))`
- `class_list_imports_imported_count_check` (CHECK): `CHECK (imported_count >= 0)`
- `class_list_imports_skipped_count_check` (CHECK): `CHECK (skipped_count >= 0)`
- `class_list_imports_status_check` (CHECK): `CHECK (status = ANY (ARRAY['COMPLETED'::text, 'PARTIAL'::text, 'FAILED'::text]))`
- `class_list_imports_total_rows_check` (CHECK): `CHECK (total_rows >= 0)`
- `class_list_imports_class_id_fkey` (FOREIGN KEY): `FOREIGN KEY (class_id) REFERENCES academic_classes(id) ON DELETE CASCADE`
- `class_list_imports_uploaded_by_fkey` (FOREIGN KEY): `FOREIGN KEY (uploaded_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `class_list_imports_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`

**Indexes:**
- `class_list_imports_class_idx`: `CREATE INDEX class_list_imports_class_idx ON public.class_list_imports USING btree (class_id, created_at DESC)`
- `class_list_imports_pkey`: `CREATE UNIQUE INDEX class_list_imports_pkey ON public.class_list_imports USING btree (id)`

---

## `public.class_supervisor_assignments` (Active)

Class-level supervisor assignments (strictly distinct from internship supervision).

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `class_id` | `uuid` | NO | — |
| 3 | `supervisor_id` | `uuid` | NO | — |
| 4 | `is_active` | `boolean` | NO | `true` |
| 5 | `assigned_by` | `uuid` | YES | — |
| 6 | `assigned_at` | `timestamp with time zone` | NO | `now()` |
| 7 | `revoked_at` | `timestamp with time zone` | YES | — |

**Constraints:**
- `class_supervisor_assignments_assigned_by_fkey` (FOREIGN KEY): `FOREIGN KEY (assigned_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `class_supervisor_assignments_class_id_fkey` (FOREIGN KEY): `FOREIGN KEY (class_id) REFERENCES academic_classes(id) ON DELETE CASCADE`
- `class_supervisor_assignments_supervisor_id_fkey` (FOREIGN KEY): `FOREIGN KEY (supervisor_id) REFERENCES academic_supervisors(id) ON DELETE CASCADE`
- `class_supervisor_assignments_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`

**Indexes:**
- `class_supervisor_active_unique_idx`: `CREATE UNIQUE INDEX class_supervisor_active_unique_idx ON public.class_supervisor_assignments USING btree (class_id, supervisor_id) WHERE is_active`
- `class_supervisor_assignments_pkey`: `CREATE UNIQUE INDEX class_supervisor_assignments_pkey ON public.class_supervisor_assignments USING btree (id)`
- `class_supervisor_sup_idx`: `CREATE INDEX class_supervisor_sup_idx ON public.class_supervisor_assignments USING btree (supervisor_id, is_active)`

---

## `public.completion_records` (Active)

Final placement completion status and cached hours/report/evaluation summary.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `placement_id` | `uuid` | NO | — |
| 3 | `student_id` | `uuid` | NO | — |
| 4 | `status` | `completion_status` | NO | `'IN_PROGRESS'::completion_status` |
| 5 | `accepted_reports` | `integer` | NO | `0` |
| 6 | `total_hours` | `integer` | NO | `0` |
| 7 | `host_evaluation_received` | `boolean` | NO | `false` |
| 8 | `final_score` | `numeric(5,2)` | YES | — |
| 9 | `requirements_snapshot` | `jsonb` | YES | — |
| 10 | `decided_by` | `uuid` | YES | — |
| 11 | `decided_at` | `timestamp with time zone` | YES | — |
| 12 | `created_at` | `timestamp with time zone` | NO | `now()` |
| 13 | `updated_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `completion_records_decided_by_fkey` (FOREIGN KEY): `FOREIGN KEY (decided_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `completion_records_placement_id_fkey` (FOREIGN KEY): `FOREIGN KEY (placement_id) REFERENCES placements(id) ON DELETE CASCADE`
- `completion_records_student_id_fkey` (FOREIGN KEY): `FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE`
- `completion_records_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `completion_records_placement_id_key` (UNIQUE): `UNIQUE (placement_id)`

**Indexes:**
- `completion_records_pkey`: `CREATE UNIQUE INDEX completion_records_pkey ON public.completion_records USING btree (id)`
- `completion_records_placement_id_key`: `CREATE UNIQUE INDEX completion_records_placement_id_key ON public.completion_records USING btree (placement_id)`
- `completion_records_student_idx`: `CREATE INDEX completion_records_student_idx ON public.completion_records USING btree (student_id)`

---

## `public.host_evaluations` (Active)

Structured 6-criterion workplace evaluations submitted by host organizations.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `placement_id` | `uuid` | NO | — |
| 3 | `submitted_by` | `uuid` | YES | — |
| 4 | `punctuality` | `smallint` | NO | — |
| 5 | `professionalism` | `smallint` | NO | — |
| 6 | `technical_skills` | `smallint` | NO | — |
| 7 | `communication` | `smallint` | NO | — |
| 8 | `teamwork` | `smallint` | NO | — |
| 9 | `initiative` | `smallint` | NO | — |
| 10 | `overall_rating` | `numeric(3,2)` | YES | — |
| 11 | `strengths` | `text` | YES | — |
| 12 | `improvements` | `text` | YES | — |
| 13 | `recommend_for_employment` | `boolean` | NO | `false` |
| 14 | `submitted_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `host_evaluations_communication_check` (CHECK): `CHECK (communication >= 1 AND communication <= 5)`
- `host_evaluations_improvements_check` (CHECK): `CHECK (improvements IS NULL OR char_length(improvements) <= 3000)`
- `host_evaluations_initiative_check` (CHECK): `CHECK (initiative >= 1 AND initiative <= 5)`
- `host_evaluations_professionalism_check` (CHECK): `CHECK (professionalism >= 1 AND professionalism <= 5)`
- `host_evaluations_punctuality_check` (CHECK): `CHECK (punctuality >= 1 AND punctuality <= 5)`
- `host_evaluations_strengths_check` (CHECK): `CHECK (strengths IS NULL OR char_length(strengths) <= 3000)`
- `host_evaluations_teamwork_check` (CHECK): `CHECK (teamwork >= 1 AND teamwork <= 5)`
- `host_evaluations_technical_skills_check` (CHECK): `CHECK (technical_skills >= 1 AND technical_skills <= 5)`
- `host_evaluations_placement_id_fkey` (FOREIGN KEY): `FOREIGN KEY (placement_id) REFERENCES placements(id) ON DELETE CASCADE`
- `host_evaluations_submitted_by_fkey` (FOREIGN KEY): `FOREIGN KEY (submitted_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `host_evaluations_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `host_evaluations_placement_id_key` (UNIQUE): `UNIQUE (placement_id)`

**Indexes:**
- `host_evaluations_pkey`: `CREATE UNIQUE INDEX host_evaluations_pkey ON public.host_evaluations USING btree (id)`
- `host_evaluations_placement_id_key`: `CREATE UNIQUE INDEX host_evaluations_placement_id_key ON public.host_evaluations USING btree (placement_id)`

---

## `public.host_organizations` (Active)

Approved industry host organizations participating in LEAP.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `name` | `text` | NO | — |
| 3 | `industry` | `text` | NO | — |
| 4 | `address` | `text` | YES | — |
| 5 | `city` | `text` | NO | `'Freetown'::text` |
| 6 | `contact_email` | `text` | YES | — |
| 7 | `contact_phone` | `text` | YES | — |
| 8 | `is_active` | `boolean` | NO | `true` |
| 9 | `created_at` | `timestamp with time zone` | NO | `now()` |
| 10 | `updated_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `host_organizations_contact_email_check` (CHECK): `CHECK (contact_email IS NULL OR contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'::text)`
- `host_organizations_name_check` (CHECK): `CHECK (char_length(name) >= 2 AND char_length(name) <= 150)`
- `host_organizations_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `host_organizations_name_key` (UNIQUE): `UNIQUE (name)`

**Indexes:**
- `host_organizations_name_key`: `CREATE UNIQUE INDEX host_organizations_name_key ON public.host_organizations USING btree (name)`
- `host_organizations_pkey`: `CREATE UNIQUE INDEX host_organizations_pkey ON public.host_organizations USING btree (id)`

---

## `public.host_representatives` (Active)

Links host representative user accounts to a host organization.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `user_id` | `uuid` | NO | — |
| 3 | `organization_id` | `uuid` | NO | — |
| 4 | `job_title` | `text` | YES | — |
| 5 | `created_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `host_representatives_organization_id_fkey` (FOREIGN KEY): `FOREIGN KEY (organization_id) REFERENCES host_organizations(id) ON DELETE RESTRICT`
- `host_representatives_user_id_fkey` (FOREIGN KEY): `FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `host_representatives_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `host_representatives_user_id_key` (UNIQUE): `UNIQUE (user_id)`

**Indexes:**
- `host_representatives_org_idx`: `CREATE INDEX host_representatives_org_idx ON public.host_representatives USING btree (organization_id)`
- `host_representatives_pkey`: `CREATE UNIQUE INDEX host_representatives_pkey ON public.host_representatives USING btree (id)`
- `host_representatives_user_id_key`: `CREATE UNIQUE INDEX host_representatives_user_id_key ON public.host_representatives USING btree (user_id)`

---

## `public.internship_applications` (Active)

Student internship applications and free-text preferred host requests.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `student_id` | `uuid` | NO | — |
| 3 | `academic_year` | `text` | NO | — |
| 4 | `preferred_industry` | `text` | YES | — |
| 5 | `preferred_organization_id` | `uuid` | YES | — |
| 6 | `motivation` | `text` | YES | — |
| 7 | `relevant_skills` | `text` | YES | — |
| 8 | `preferred_start_date` | `date` | YES | — |
| 9 | `preferred_end_date` | `date` | YES | — |
| 10 | `status` | `application_status` | NO | `'DRAFT'::application_status` |
| 11 | `submitted_at` | `timestamp with time zone` | YES | — |
| 12 | `decided_at` | `timestamp with time zone` | YES | — |
| 13 | `decided_by` | `uuid` | YES | — |
| 14 | `created_at` | `timestamp with time zone` | NO | `now()` |
| 15 | `updated_at` | `timestamp with time zone` | NO | `now()` |
| 16 | `preferred_host_organization` | `character varying(200)` | YES | — |
| 17 | `preference_reason` | `text` | YES | — |

**Constraints:**
- `internship_applications_academic_year_check` (CHECK): `CHECK (academic_year ~ '^[0-9]{4}/[0-9]{4}$'::text)`
- `internship_applications_check` (CHECK): `CHECK (preferred_start_date IS NULL OR preferred_end_date IS NULL OR preferred_end_date > preferred_start_date)`
- `internship_applications_motivation_check` (CHECK): `CHECK (motivation IS NULL OR char_length(motivation) <= 4000)`
- `internship_applications_preference_reason_check` (CHECK): `CHECK (preference_reason IS NULL OR char_length(preference_reason) <= 3000)`
- `internship_applications_relevant_skills_check` (CHECK): `CHECK (relevant_skills IS NULL OR char_length(relevant_skills) <= 2000)`
- `internship_applications_decided_by_fkey` (FOREIGN KEY): `FOREIGN KEY (decided_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `internship_applications_preferred_organization_id_fkey` (FOREIGN KEY): `FOREIGN KEY (preferred_organization_id) REFERENCES host_organizations(id) ON DELETE SET NULL`
- `internship_applications_student_id_fkey` (FOREIGN KEY): `FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE`
- `internship_applications_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`

**Indexes:**
- `internship_applications_one_open_per_year`: `CREATE UNIQUE INDEX internship_applications_one_open_per_year ON public.internship_applications USING btree (student_id, academic_year) WHERE (status <> 'REJECTED'::application_status)`
- `internship_applications_pkey`: `CREATE UNIQUE INDEX internship_applications_pkey ON public.internship_applications USING btree (id)`
- `internship_applications_status_idx`: `CREATE INDEX internship_applications_status_idx ON public.internship_applications USING btree (status)`

---

## `public.notifications` (Active)

Targeted in-app notifications for stakeholder workflow updates.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `user_id` | `uuid` | NO | — |
| 3 | `category` | `text` | NO | — |
| 4 | `title` | `text` | NO | — |
| 5 | `body` | `text` | NO | — |
| 6 | `link` | `text` | YES | — |
| 7 | `is_read` | `boolean` | NO | `false` |
| 8 | `created_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `notifications_user_id_fkey` (FOREIGN KEY): `FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `notifications_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`

**Indexes:**
- `notifications_pkey`: `CREATE UNIQUE INDEX notifications_pkey ON public.notifications USING btree (id)`
- `notifications_user_idx`: `CREATE INDEX notifications_user_idx ON public.notifications USING btree (user_id, is_read, created_at DESC)`

---

## `public.permissions` (Active)

Fine-grained capability codes grouped by module.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `code` | `text` | NO | — |
| 2 | `module` | `text` | NO | — |
| 3 | `description` | `text` | NO | — |

**Constraints:**
- `permissions_pkey` (PRIMARY KEY): `PRIMARY KEY (code)`

**Indexes:**
- `permissions_pkey`: `CREATE UNIQUE INDEX permissions_pkey ON public.permissions USING btree (code)`

---

## `public.placement_concerns` (Active)

Workplace issues raised on active placements and coordinator resolutions.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `placement_id` | `uuid` | NO | — |
| 3 | `raised_by` | `uuid` | YES | — |
| 4 | `message` | `text` | NO | — |
| 5 | `status` | `text` | NO | `'OPEN'::text` |
| 6 | `resolution_note` | `text` | YES | — |
| 7 | `resolved_by` | `uuid` | YES | — |
| 8 | `resolved_at` | `timestamp with time zone` | YES | — |
| 9 | `created_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `placement_concerns_message_check` (CHECK): `CHECK (char_length(message) >= 10 AND char_length(message) <= 2000)`
- `placement_concerns_status_check` (CHECK): `CHECK (status = ANY (ARRAY['OPEN'::text, 'RESOLVED'::text]))`
- `placement_concerns_placement_id_fkey` (FOREIGN KEY): `FOREIGN KEY (placement_id) REFERENCES placements(id) ON DELETE CASCADE`
- `placement_concerns_raised_by_fkey` (FOREIGN KEY): `FOREIGN KEY (raised_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `placement_concerns_resolved_by_fkey` (FOREIGN KEY): `FOREIGN KEY (resolved_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `placement_concerns_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`

**Indexes:**
- `placement_concerns_pkey`: `CREATE UNIQUE INDEX placement_concerns_pkey ON public.placement_concerns USING btree (id)`
- `placement_concerns_placement_idx`: `CREATE INDEX placement_concerns_placement_idx ON public.placement_concerns USING btree (placement_id)`

---

## `public.placement_opportunities` (Active)

Coordinator-managed internship placement openings with capacity limits.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `organization_id` | `uuid` | NO | — |
| 3 | `title` | `text` | NO | — |
| 4 | `department` | `text` | YES | — |
| 5 | `description` | `text` | NO | — |
| 6 | `requirements` | `text` | YES | — |
| 7 | `location` | `text` | YES | — |
| 8 | `capacity` | `integer` | NO | — |
| 9 | `start_date` | `date` | YES | — |
| 10 | `end_date` | `date` | YES | — |
| 11 | `status` | `text` | NO | `'OPEN'::text` |
| 12 | `created_by` | `uuid` | YES | — |
| 13 | `created_at` | `timestamp with time zone` | NO | `now()` |
| 14 | `updated_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `placement_opportunities_capacity_check` (CHECK): `CHECK (capacity >= 1 AND capacity <= 100)`
- `placement_opportunities_check` (CHECK): `CHECK (start_date IS NULL OR end_date IS NULL OR end_date > start_date)`
- `placement_opportunities_description_check` (CHECK): `CHECK (char_length(description) >= 10)`
- `placement_opportunities_status_check` (CHECK): `CHECK (status = ANY (ARRAY['OPEN'::text, 'CLOSED'::text]))`
- `placement_opportunities_title_check` (CHECK): `CHECK (char_length(title) >= 3 AND char_length(title) <= 150)`
- `placement_opportunities_created_by_fkey` (FOREIGN KEY): `FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `placement_opportunities_organization_id_fkey` (FOREIGN KEY): `FOREIGN KEY (organization_id) REFERENCES host_organizations(id) ON DELETE RESTRICT`
- `placement_opportunities_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`

**Indexes:**
- `placement_opportunities_org_idx`: `CREATE INDEX placement_opportunities_org_idx ON public.placement_opportunities USING btree (organization_id)`
- `placement_opportunities_pkey`: `CREATE UNIQUE INDEX placement_opportunities_pkey ON public.placement_opportunities USING btree (id)`

---

## `public.placements` (Active)

Confirmed internship placements linking approved applications, students, and hosts.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `application_id` | `uuid` | NO | — |
| 3 | `student_id` | `uuid` | NO | — |
| 4 | `opportunity_id` | `uuid` | NO | — |
| 5 | `organization_id` | `uuid` | NO | — |
| 6 | `status` | `placement_status` | NO | `'PENDING'::placement_status` |
| 7 | `start_date` | `date` | NO | — |
| 8 | `end_date` | `date` | NO | — |
| 9 | `host_response_note` | `text` | YES | — |
| 10 | `host_responded_at` | `timestamp with time zone` | YES | — |
| 11 | `host_responded_by` | `uuid` | YES | — |
| 12 | `cancellation_reason` | `text` | YES | — |
| 13 | `created_by` | `uuid` | YES | — |
| 14 | `created_at` | `timestamp with time zone` | NO | `now()` |
| 15 | `updated_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `placements_check` (CHECK): `CHECK (end_date > start_date)`
- `placements_application_id_fkey` (FOREIGN KEY): `FOREIGN KEY (application_id) REFERENCES internship_applications(id) ON DELETE RESTRICT`
- `placements_created_by_fkey` (FOREIGN KEY): `FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `placements_host_responded_by_fkey` (FOREIGN KEY): `FOREIGN KEY (host_responded_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `placements_opportunity_id_fkey` (FOREIGN KEY): `FOREIGN KEY (opportunity_id) REFERENCES placement_opportunities(id) ON DELETE RESTRICT`
- `placements_organization_id_fkey` (FOREIGN KEY): `FOREIGN KEY (organization_id) REFERENCES host_organizations(id) ON DELETE RESTRICT`
- `placements_student_id_fkey` (FOREIGN KEY): `FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE RESTRICT`
- `placements_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`

**Indexes:**
- `placements_one_live_per_student`: `CREATE UNIQUE INDEX placements_one_live_per_student ON public.placements USING btree (student_id) WHERE (status = ANY (ARRAY['PENDING'::placement_status, 'AWAITING_CONFIRMATION'::placement_status, 'CONFIRMED'::placement_status, 'ACTIVE'::placement_status]))`
- `placements_opportunity_idx`: `CREATE INDEX placements_opportunity_idx ON public.placements USING btree (opportunity_id)`
- `placements_org_idx`: `CREATE INDEX placements_org_idx ON public.placements USING btree (organization_id)`
- `placements_pkey`: `CREATE UNIQUE INDEX placements_pkey ON public.placements USING btree (id)`
- `placements_status_idx`: `CREATE INDEX placements_status_idx ON public.placements USING btree (status)`

---

## `public.profiles` (Active)

Base authenticated user profile synchronized 1:1 with auth.users.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | — |
| 2 | `email` | `text` | NO | — |
| 3 | `full_name` | `text` | NO | — |
| 4 | `phone` | `text` | YES | — |
| 5 | `is_active` | `boolean` | NO | `true` |
| 6 | `created_at` | `timestamp with time zone` | NO | `now()` |
| 7 | `updated_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `profiles_full_name_check` (CHECK): `CHECK (char_length(full_name) >= 2 AND char_length(full_name) <= 120)`
- `profiles_phone_check` (CHECK): `CHECK (phone IS NULL OR char_length(phone) >= 6 AND char_length(phone) <= 30)`
- `profiles_id_fkey` (FOREIGN KEY): `FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE`
- `profiles_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `profiles_email_key` (UNIQUE): `UNIQUE (email)`

**Indexes:**
- `profiles_email_key`: `CREATE UNIQUE INDEX profiles_email_key ON public.profiles USING btree (email)`
- `profiles_pkey`: `CREATE UNIQUE INDEX profiles_pkey ON public.profiles USING btree (id)`

---

## `public.progress_reports` (Active)

Student periodic internship logbook and hours reports.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `placement_id` | `uuid` | NO | — |
| 3 | `student_id` | `uuid` | NO | — |
| 4 | `report_number` | `integer` | NO | — |
| 5 | `period_start` | `date` | NO | — |
| 6 | `period_end` | `date` | NO | — |
| 7 | `hours_worked` | `integer` | NO | — |
| 8 | `activities` | `text` | NO | — |
| 9 | `learning_outcomes` | `text` | NO | — |
| 10 | `challenges` | `text` | YES | — |
| 11 | `next_steps` | `text` | YES | — |
| 12 | `status` | `report_status` | NO | `'DRAFT'::report_status` |
| 13 | `version` | `integer` | NO | `0` |
| 14 | `submitted_at` | `timestamp with time zone` | YES | — |
| 15 | `reviewed_at` | `timestamp with time zone` | YES | — |
| 16 | `created_at` | `timestamp with time zone` | NO | `now()` |
| 17 | `updated_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `progress_reports_activities_check` (CHECK): `CHECK (char_length(activities) <= 5000)`
- `progress_reports_challenges_check` (CHECK): `CHECK (challenges IS NULL OR char_length(challenges) <= 3000)`
- `progress_reports_check` (CHECK): `CHECK (period_end >= period_start)`
- `progress_reports_hours_worked_check` (CHECK): `CHECK (hours_worked >= 0 AND hours_worked <= 200)`
- `progress_reports_learning_outcomes_check` (CHECK): `CHECK (char_length(learning_outcomes) <= 5000)`
- `progress_reports_next_steps_check` (CHECK): `CHECK (next_steps IS NULL OR char_length(next_steps) <= 3000)`
- `progress_reports_report_number_check` (CHECK): `CHECK (report_number > 0)`
- `progress_reports_placement_id_fkey` (FOREIGN KEY): `FOREIGN KEY (placement_id) REFERENCES placements(id) ON DELETE CASCADE`
- `progress_reports_student_id_fkey` (FOREIGN KEY): `FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE`
- `progress_reports_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `progress_reports_placement_id_report_number_key` (UNIQUE): `UNIQUE (placement_id, report_number)`

**Indexes:**
- `progress_reports_pkey`: `CREATE UNIQUE INDEX progress_reports_pkey ON public.progress_reports USING btree (id)`
- `progress_reports_placement_id_report_number_key`: `CREATE UNIQUE INDEX progress_reports_placement_id_report_number_key ON public.progress_reports USING btree (placement_id, report_number)`
- `progress_reports_status_idx`: `CREATE INDEX progress_reports_status_idx ON public.progress_reports USING btree (status)`
- `progress_reports_student_idx`: `CREATE INDEX progress_reports_student_idx ON public.progress_reports USING btree (student_id)`

---

## `public.report_assignments` (Active)

Targeted official report assignments for students or academic supervisors.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `template_version_id` | `uuid` | NO | — |
| 3 | `academic_year` | `text` | NO | — |
| 4 | `target_role` | `app_role` | NO | — |
| 5 | `student_id` | `uuid` | YES | — |
| 6 | `supervisor_id` | `uuid` | YES | — |
| 7 | `placement_id` | `uuid` | YES | — |
| 8 | `is_required` | `boolean` | NO | `true` |
| 9 | `due_at` | `timestamp with time zone` | YES | — |
| 10 | `assigned_by` | `uuid` | YES | — |
| 11 | `assigned_at` | `timestamp with time zone` | NO | `now()` |
| 12 | `status` | `text` | NO | `'ACTIVE'::text` |

**Constraints:**
- `report_assignments_academic_year_check` (CHECK): `CHECK (academic_year ~ '^[0-9]{4}/[0-9]{4}$'::text)`
- `report_assignments_check` (CHECK): `CHECK (target_role = 'student'::app_role AND student_id IS NOT NULL OR target_role = 'supervisor'::app_role AND supervisor_id IS NOT NULL)`
- `report_assignments_status_check` (CHECK): `CHECK (status = ANY (ARRAY['ACTIVE'::text, 'CANCELLED'::text]))`
- `report_assignments_target_role_check` (CHECK): `CHECK (target_role = ANY (ARRAY['student'::app_role, 'supervisor'::app_role]))`
- `report_assignments_assigned_by_fkey` (FOREIGN KEY): `FOREIGN KEY (assigned_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `report_assignments_placement_id_fkey` (FOREIGN KEY): `FOREIGN KEY (placement_id) REFERENCES placements(id) ON DELETE CASCADE`
- `report_assignments_student_id_fkey` (FOREIGN KEY): `FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE`
- `report_assignments_supervisor_id_fkey` (FOREIGN KEY): `FOREIGN KEY (supervisor_id) REFERENCES academic_supervisors(id) ON DELETE CASCADE`
- `report_assignments_template_version_id_fkey` (FOREIGN KEY): `FOREIGN KEY (template_version_id) REFERENCES report_template_versions(id) ON DELETE RESTRICT`
- `report_assignments_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`

**Indexes:**
- `report_assignments_pkey`: `CREATE UNIQUE INDEX report_assignments_pkey ON public.report_assignments USING btree (id)`
- `report_assignments_student_idx`: `CREATE INDEX report_assignments_student_idx ON public.report_assignments USING btree (student_id) WHERE (status = 'ACTIVE'::text)`
- `report_assignments_supervisor_idx`: `CREATE INDEX report_assignments_supervisor_idx ON public.report_assignments USING btree (supervisor_id) WHERE (status = 'ACTIVE'::text)`
- `report_assignments_unique_student_no_pl`: `CREATE UNIQUE INDEX report_assignments_unique_student_no_pl ON public.report_assignments USING btree (template_version_id, student_id) WHERE ((status = 'ACTIVE'::text) AND (target_role = 'student'::app_role) AND (placement_id IS NULL))`
- `report_assignments_unique_student_pl`: `CREATE UNIQUE INDEX report_assignments_unique_student_pl ON public.report_assignments USING btree (template_version_id, student_id, placement_id) WHERE ((status = 'ACTIVE'::text) AND (target_role = 'student'::app_role) AND (placement_id IS NOT NULL))`
- `report_assignments_unique_supervisor`: `CREATE UNIQUE INDEX report_assignments_unique_supervisor ON public.report_assignments USING btree (template_version_id, supervisor_id, COALESCE(placement_id, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE ((status = 'ACTIVE'::text) AND (target_role = 'supervisor'::app_role))`

---

## `public.report_attachments` (Active)

Metadata referencing private storage objects attached to progress or official reports.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `submission_id` | `uuid` | YES | — |
| 3 | `progress_report_id` | `uuid` | YES | — |
| 4 | `uploaded_by` | `uuid` | NO | — |
| 5 | `bucket_id` | `text` | NO | — |
| 6 | `storage_path` | `text` | NO | — |
| 7 | `file_name` | `text` | NO | — |
| 8 | `mime_type` | `text` | NO | — |
| 9 | `size_bytes` | `bigint` | NO | — |
| 10 | `created_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `report_attachments_check` (CHECK): `CHECK (((submission_id IS NOT NULL)::integer + (progress_report_id IS NOT NULL)::integer) = 1)`
- `report_attachments_file_name_check` (CHECK): `CHECK (char_length(file_name) >= 1 AND char_length(file_name) <= 255)`
- `report_attachments_size_bytes_check` (CHECK): `CHECK (size_bytes > 0 AND size_bytes <= 10485760)`
- `report_attachments_progress_report_id_fkey` (FOREIGN KEY): `FOREIGN KEY (progress_report_id) REFERENCES progress_reports(id) ON DELETE CASCADE`
- `report_attachments_submission_id_fkey` (FOREIGN KEY): `FOREIGN KEY (submission_id) REFERENCES report_submissions(id) ON DELETE CASCADE`
- `report_attachments_uploaded_by_fkey` (FOREIGN KEY): `FOREIGN KEY (uploaded_by) REFERENCES profiles(id) ON DELETE RESTRICT`
- `report_attachments_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `report_attachments_storage_path_key` (UNIQUE): `UNIQUE (storage_path)`

**Indexes:**
- `report_attachments_pkey`: `CREATE UNIQUE INDEX report_attachments_pkey ON public.report_attachments USING btree (id)`
- `report_attachments_prog_idx`: `CREATE INDEX report_attachments_prog_idx ON public.report_attachments USING btree (progress_report_id)`
- `report_attachments_storage_path_key`: `CREATE UNIQUE INDEX report_attachments_storage_path_key ON public.report_attachments USING btree (storage_path)`
- `report_attachments_sub_idx`: `CREATE INDEX report_attachments_sub_idx ON public.report_attachments USING btree (submission_id)`

---

## `public.report_feedback` (Active)

Supervisor review decisions and comments on progress reports.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `report_id` | `uuid` | NO | — |
| 3 | `reviewer_id` | `uuid` | YES | — |
| 4 | `decision` | `report_status` | NO | — |
| 5 | `comments` | `text` | NO | — |
| 6 | `created_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `report_feedback_comments_check` (CHECK): `CHECK (char_length(comments) >= 5 AND char_length(comments) <= 3000)`
- `report_feedback_decision_check` (CHECK): `CHECK (decision = ANY (ARRAY['ACCEPTED'::report_status, 'CORRECTION_REQUIRED'::report_status]))`
- `report_feedback_report_id_fkey` (FOREIGN KEY): `FOREIGN KEY (report_id) REFERENCES progress_reports(id) ON DELETE CASCADE`
- `report_feedback_reviewer_id_fkey` (FOREIGN KEY): `FOREIGN KEY (reviewer_id) REFERENCES profiles(id) ON DELETE SET NULL`
- `report_feedback_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`

**Indexes:**
- `report_feedback_pkey`: `CREATE UNIQUE INDEX report_feedback_pkey ON public.report_feedback USING btree (id)`
- `report_feedback_report_idx`: `CREATE INDEX report_feedback_report_idx ON public.report_feedback USING btree (report_id, created_at)`

---

## `public.report_revisions` (Active)

Historical JSONB snapshots of progress reports.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `report_id` | `uuid` | NO | — |
| 3 | `version` | `integer` | NO | — |
| 4 | `snapshot` | `jsonb` | NO | — |
| 5 | `created_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `report_revisions_report_id_fkey` (FOREIGN KEY): `FOREIGN KEY (report_id) REFERENCES progress_reports(id) ON DELETE CASCADE`
- `report_revisions_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `report_revisions_report_id_version_key` (UNIQUE): `UNIQUE (report_id, version)`

**Indexes:**
- `report_revisions_pkey`: `CREATE UNIQUE INDEX report_revisions_pkey ON public.report_revisions USING btree (id)`
- `report_revisions_report_id_version_key`: `CREATE UNIQUE INDEX report_revisions_report_id_version_key ON public.report_revisions USING btree (report_id, version)`

---

## `public.report_submission_reviews` (Active)

Coordinator review transitions on official report submissions.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `submission_id` | `uuid` | NO | — |
| 3 | `reviewer_id` | `uuid` | YES | — |
| 4 | `from_status` | `report_status` | YES | — |
| 5 | `to_status` | `report_status` | NO | — |
| 6 | `comments` | `text` | YES | — |
| 7 | `created_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `report_submission_reviews_reviewer_id_fkey` (FOREIGN KEY): `FOREIGN KEY (reviewer_id) REFERENCES profiles(id) ON DELETE SET NULL`
- `report_submission_reviews_submission_id_fkey` (FOREIGN KEY): `FOREIGN KEY (submission_id) REFERENCES report_submissions(id) ON DELETE CASCADE`
- `report_submission_reviews_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`

**Indexes:**
- `report_submission_reviews_pkey`: `CREATE UNIQUE INDEX report_submission_reviews_pkey ON public.report_submission_reviews USING btree (id)`
- `report_submission_reviews_sub_idx`: `CREATE INDEX report_submission_reviews_sub_idx ON public.report_submission_reviews USING btree (submission_id, created_at DESC)`

---

## `public.report_submission_revisions` (Active)

Immutable version snapshots for official report submissions.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `submission_id` | `uuid` | NO | — |
| 3 | `version` | `integer` | NO | — |
| 4 | `form_data` | `jsonb` | NO | — |
| 5 | `author_snapshot` | `jsonb` | NO | — |
| 6 | `declaration_accepted` | `boolean` | NO | — |
| 7 | `electronic_signature` | `text` | YES | — |
| 8 | `declared_at` | `timestamp with time zone` | YES | — |
| 9 | `created_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `report_submission_revisions_version_check` (CHECK): `CHECK (version > 0)`
- `report_submission_revisions_submission_id_fkey` (FOREIGN KEY): `FOREIGN KEY (submission_id) REFERENCES report_submissions(id) ON DELETE CASCADE`
- `report_submission_revisions_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `report_submission_revisions_submission_id_version_key` (UNIQUE): `UNIQUE (submission_id, version)`

**Indexes:**
- `report_submission_revisions_pkey`: `CREATE UNIQUE INDEX report_submission_revisions_pkey ON public.report_submission_revisions USING btree (id)`
- `report_submission_revisions_submission_id_version_key`: `CREATE UNIQUE INDEX report_submission_revisions_submission_id_version_key ON public.report_submission_revisions USING btree (submission_id, version)`

---

## `public.report_submissions` (Active)

Official report submissions including Career Fair 2026 and Internship Visitation reports.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `template_version_id` | `uuid` | NO | — |
| 3 | `assignment_id` | `uuid` | YES | — |
| 4 | `author_user_id` | `uuid` | NO | — |
| 5 | `student_id` | `uuid` | YES | — |
| 6 | `supervisor_id` | `uuid` | YES | — |
| 7 | `placement_id` | `uuid` | YES | — |
| 8 | `academic_year` | `text` | NO | — |
| 9 | `author_snapshot` | `jsonb` | NO | `'{}'::jsonb` |
| 10 | `form_data` | `jsonb` | NO | `'{}'::jsonb` |
| 11 | `status` | `report_status` | NO | `'DRAFT'::report_status` |
| 12 | `version` | `integer` | NO | `0` |
| 13 | `declaration_accepted` | `boolean` | NO | `false` |
| 14 | `declaration_text_snapshot` | `text` | YES | — |
| 15 | `electronic_signature` | `text` | YES | — |
| 16 | `declared_at` | `timestamp with time zone` | YES | — |
| 17 | `declared_by_user_id` | `uuid` | YES | — |
| 18 | `submitted_at` | `timestamp with time zone` | YES | — |
| 19 | `reviewed_at` | `timestamp with time zone` | YES | — |
| 20 | `created_at` | `timestamp with time zone` | NO | `now()` |
| 21 | `updated_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `report_submissions_academic_year_check` (CHECK): `CHECK (academic_year ~ '^[0-9]{4}/[0-9]{4}$'::text)`
- `report_submissions_electronic_signature_check` (CHECK): `CHECK (electronic_signature IS NULL OR char_length(electronic_signature) <= 150)`
- `report_submissions_assignment_id_fkey` (FOREIGN KEY): `FOREIGN KEY (assignment_id) REFERENCES report_assignments(id) ON DELETE SET NULL`
- `report_submissions_author_user_id_fkey` (FOREIGN KEY): `FOREIGN KEY (author_user_id) REFERENCES profiles(id) ON DELETE RESTRICT`
- `report_submissions_declared_by_user_id_fkey` (FOREIGN KEY): `FOREIGN KEY (declared_by_user_id) REFERENCES profiles(id) ON DELETE SET NULL`
- `report_submissions_placement_id_fkey` (FOREIGN KEY): `FOREIGN KEY (placement_id) REFERENCES placements(id) ON DELETE SET NULL`
- `report_submissions_student_id_fkey` (FOREIGN KEY): `FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE RESTRICT`
- `report_submissions_supervisor_id_fkey` (FOREIGN KEY): `FOREIGN KEY (supervisor_id) REFERENCES academic_supervisors(id) ON DELETE RESTRICT`
- `report_submissions_template_version_id_fkey` (FOREIGN KEY): `FOREIGN KEY (template_version_id) REFERENCES report_template_versions(id) ON DELETE RESTRICT`
- `report_submissions_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`

**Indexes:**
- `report_submissions_author_idx`: `CREATE INDEX report_submissions_author_idx ON public.report_submissions USING btree (author_user_id, status)`
- `report_submissions_one_per_assignment`: `CREATE UNIQUE INDEX report_submissions_one_per_assignment ON public.report_submissions USING btree (assignment_id, author_user_id) WHERE (assignment_id IS NOT NULL)`
- `report_submissions_one_per_version_author_no_pl`: `CREATE UNIQUE INDEX report_submissions_one_per_version_author_no_pl ON public.report_submissions USING btree (template_version_id, author_user_id) WHERE (placement_id IS NULL)`
- `report_submissions_one_per_version_author_pl`: `CREATE UNIQUE INDEX report_submissions_one_per_version_author_pl ON public.report_submissions USING btree (template_version_id, author_user_id, placement_id) WHERE (placement_id IS NOT NULL)`
- `report_submissions_pkey`: `CREATE UNIQUE INDEX report_submissions_pkey ON public.report_submissions USING btree (id)`
- `report_submissions_placement_idx`: `CREATE INDEX report_submissions_placement_idx ON public.report_submissions USING btree (placement_id)`
- `report_submissions_student_idx`: `CREATE INDEX report_submissions_student_idx ON public.report_submissions USING btree (student_id)`

---

## `public.report_template_versions` (Active)

Immutable versioned template schemas, instructions, deadlines, and declaration clauses.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `template_id` | `uuid` | NO | — |
| 3 | `version_number` | `integer` | NO | — |
| 4 | `academic_year` | `text` | NO | — |
| 5 | `reporting_period` | `text` | YES | — |
| 6 | `event_name` | `text` | YES | — |
| 7 | `event_theme` | `text` | YES | — |
| 8 | `instructions` | `text` | YES | — |
| 9 | `default_due_at` | `timestamp with time zone` | YES | — |
| 10 | `is_historical_deadline` | `boolean` | NO | `false` |
| 11 | `requires_declaration` | `boolean` | NO | `true` |
| 12 | `declaration_text` | `text` | YES | — |
| 13 | `schema_definition` | `jsonb` | NO | `'{}'::jsonb` |
| 14 | `official_pdf_bucket` | `text` | YES | — |
| 15 | `official_pdf_path` | `text` | YES | — |
| 16 | `official_pdf_filename` | `text` | YES | — |
| 17 | `published_at` | `timestamp with time zone` | YES | — |
| 18 | `published_by` | `uuid` | YES | — |
| 19 | `created_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `report_template_versions_academic_year_check` (CHECK): `CHECK (academic_year ~ '^[0-9]{4}/[0-9]{4}$'::text)`
- `report_template_versions_declaration_text_check` (CHECK): `CHECK (declaration_text IS NULL OR char_length(declaration_text) <= 2000)`
- `report_template_versions_event_name_check` (CHECK): `CHECK (event_name IS NULL OR char_length(event_name) <= 180)`
- `report_template_versions_event_theme_check` (CHECK): `CHECK (event_theme IS NULL OR char_length(event_theme) <= 250)`
- `report_template_versions_instructions_check` (CHECK): `CHECK (instructions IS NULL OR char_length(instructions) <= 4000)`
- `report_template_versions_reporting_period_check` (CHECK): `CHECK (reporting_period IS NULL OR char_length(reporting_period) <= 120)`
- `report_template_versions_version_number_check` (CHECK): `CHECK (version_number > 0)`
- `report_template_versions_published_by_fkey` (FOREIGN KEY): `FOREIGN KEY (published_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `report_template_versions_template_id_fkey` (FOREIGN KEY): `FOREIGN KEY (template_id) REFERENCES report_templates(id) ON DELETE CASCADE`
- `report_template_versions_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `report_template_versions_template_id_version_number_key` (UNIQUE): `UNIQUE (template_id, version_number)`

**Indexes:**
- `report_template_versions_pkey`: `CREATE UNIQUE INDEX report_template_versions_pkey ON public.report_template_versions USING btree (id)`
- `report_template_versions_template_id_version_number_key`: `CREATE UNIQUE INDEX report_template_versions_template_id_version_number_key ON public.report_template_versions USING btree (template_id, version_number)`
- `report_template_versions_tpl_idx`: `CREATE INDEX report_template_versions_tpl_idx ON public.report_template_versions USING btree (template_id, version_number DESC)`

---

## `public.report_templates` (Active)

Centralized report template registry (Career Fair, Student Internship, Supervisor, Visitation, Host Evaluation).

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `code` | `text` | NO | — |
| 3 | `category` | `report_category` | NO | — |
| 4 | `audience` | `report_audience` | NO | — |
| 5 | `title` | `text` | NO | — |
| 6 | `description` | `text` | YES | — |
| 7 | `is_provisional` | `boolean` | NO | `false` |
| 8 | `status` | `template_status` | NO | `'DRAFT'::template_status` |
| 9 | `current_version_id` | `uuid` | YES | — |
| 10 | `created_by` | `uuid` | YES | — |
| 11 | `archived_at` | `timestamp with time zone` | YES | — |
| 12 | `created_at` | `timestamp with time zone` | NO | `now()` |
| 13 | `updated_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `report_templates_code_check` (CHECK): `CHECK (code ~ '^[a-z0-9][a-z0-9-]{2,79}$'::text)`
- `report_templates_description_check` (CHECK): `CHECK (description IS NULL OR char_length(description) <= 2000)`
- `report_templates_title_check` (CHECK): `CHECK (char_length(TRIM(BOTH FROM title)) >= 3 AND char_length(TRIM(BOTH FROM title)) <= 180)`
- `report_templates_created_by_fkey` (FOREIGN KEY): `FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `report_templates_current_version_fk` (FOREIGN KEY): `FOREIGN KEY (current_version_id) REFERENCES report_template_versions(id) ON DELETE SET NULL`
- `report_templates_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `report_templates_code_key` (UNIQUE): `UNIQUE (code)`

**Indexes:**
- `report_templates_code_key`: `CREATE UNIQUE INDEX report_templates_code_key ON public.report_templates USING btree (code)`
- `report_templates_pkey`: `CREATE UNIQUE INDEX report_templates_pkey ON public.report_templates USING btree (id)`

---

## `public.role_permissions` (Active)

Many-to-many RBAC permission mappings per role.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `role` | `app_role` | NO | — |
| 2 | `permission` | `text` | NO | — |

**Constraints:**
- `role_permissions_permission_fkey` (FOREIGN KEY): `FOREIGN KEY (permission) REFERENCES permissions(code) ON DELETE CASCADE`
- `role_permissions_role_fkey` (FOREIGN KEY): `FOREIGN KEY (role) REFERENCES roles(code) ON DELETE CASCADE`
- `role_permissions_pkey` (PRIMARY KEY): `PRIMARY KEY (role, permission)`

**Indexes:**
- `role_permissions_pkey`: `CREATE UNIQUE INDEX role_permissions_pkey ON public.role_permissions USING btree (role, permission)`

---

## `public.roles` (Active)

Lookup catalog of the six RBAC system roles.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `code` | `app_role` | NO | — |
| 2 | `name` | `text` | NO | — |
| 3 | `description` | `text` | NO | — |

**Constraints:**
- `roles_pkey` (PRIMARY KEY): `PRIMARY KEY (code)`

**Indexes:**
- `roles_pkey`: `CREATE UNIQUE INDEX roles_pkey ON public.roles USING btree (code)`

---

## `public.student_identities` (Active)

Canonical student identity keyed by student_number across semesters and years.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `student_number` | `text` | NO | — |
| 3 | `full_name` | `text` | NO | — |
| 4 | `personal_email` | `text` | YES | — |
| 5 | `activation_status` | `text` | NO | `'NOT_ACTIVATED'::text` |
| 6 | `auth_user_id` | `uuid` | YES | — |
| 7 | `activated_at` | `timestamp with time zone` | YES | — |
| 8 | `suspended_at` | `timestamp with time zone` | YES | — |
| 9 | `legacy_registry_id` | `uuid` | YES | — |
| 10 | `identity_correction_requested` | `boolean` | NO | `false` |
| 11 | `identity_correction_notes` | `text` | YES | — |
| 12 | `created_by` | `uuid` | YES | — |
| 13 | `created_at` | `timestamp with time zone` | NO | `now()` |
| 14 | `updated_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `student_identities_activation_status_check` (CHECK): `CHECK (activation_status = ANY (ARRAY['NOT_ACTIVATED'::text, 'INVITATION_ISSUED'::text, 'PENDING_EMAIL_VERIFICATION'::text, 'VERIFIED'::text, 'SUSPENDED'::text]))`
- `student_identities_full_name_check` (CHECK): `CHECK (char_length(TRIM(BOTH FROM full_name)) >= 2 AND char_length(TRIM(BOTH FROM full_name)) <= 120)`
- `student_identities_identity_correction_notes_check` (CHECK): `CHECK (identity_correction_notes IS NULL OR char_length(identity_correction_notes) <= 1000)`
- `student_identities_personal_email_check` (CHECK): `CHECK (personal_email IS NULL OR personal_email = lower(TRIM(BOTH FROM personal_email)) AND personal_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'::text)`
- `student_identities_student_number_check` (CHECK): `CHECK (student_number = upper(TRIM(BOTH FROM student_number)) AND student_number ~ '^[A-Z0-9][A-Z0-9-]{2,39}$'::text)`
- `student_identities_auth_user_id_fkey` (FOREIGN KEY): `FOREIGN KEY (auth_user_id) REFERENCES profiles(id) ON DELETE SET NULL`
- `student_identities_created_by_fkey` (FOREIGN KEY): `FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `student_identities_legacy_registry_id_fkey` (FOREIGN KEY): `FOREIGN KEY (legacy_registry_id) REFERENCES private.university_student_registry(id) ON DELETE SET NULL`
- `student_identities_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `student_identities_auth_user_id_key` (UNIQUE): `UNIQUE (auth_user_id)`
- `student_identities_legacy_registry_id_key` (UNIQUE): `UNIQUE (legacy_registry_id)`
- `student_identities_student_number_key` (UNIQUE): `UNIQUE (student_number)`

**Indexes:**
- `student_identities_auth_user_id_key`: `CREATE UNIQUE INDEX student_identities_auth_user_id_key ON public.student_identities USING btree (auth_user_id)`
- `student_identities_email_unique_idx`: `CREATE UNIQUE INDEX student_identities_email_unique_idx ON public.student_identities USING btree (lower(personal_email)) WHERE (personal_email IS NOT NULL)`
- `student_identities_legacy_registry_id_key`: `CREATE UNIQUE INDEX student_identities_legacy_registry_id_key ON public.student_identities USING btree (legacy_registry_id)`
- `student_identities_pkey`: `CREATE UNIQUE INDEX student_identities_pkey ON public.student_identities USING btree (id)`
- `student_identities_student_number_key`: `CREATE UNIQUE INDEX student_identities_student_number_key ON public.student_identities USING btree (student_number)`

---

## `public.student_invitation_deliveries` (Active)

Tracks invitation email and manual code dispatch attempts and provider statuses.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `token_id` | `uuid` | NO | — |
| 3 | `student_identity_id` | `uuid` | NO | — |
| 4 | `class_id` | `uuid` | NO | — |
| 5 | `recipient_email` | `text` | YES | — |
| 6 | `channel` | `text` | NO | `'EMAIL'::text` |
| 7 | `delivery_status` | `text` | NO | `'PENDING'::text` |
| 8 | `provider` | `text` | YES | — |
| 9 | `provider_message_id` | `text` | YES | — |
| 10 | `error_message` | `text` | YES | — |
| 11 | `attempt_count` | `integer` | NO | `0` |
| 12 | `sent_at` | `timestamp with time zone` | YES | — |
| 13 | `delivered_at` | `timestamp with time zone` | YES | — |
| 14 | `last_attempt_at` | `timestamp with time zone` | YES | — |
| 15 | `expires_at` | `timestamp with time zone` | NO | — |
| 16 | `created_by` | `uuid` | YES | — |
| 17 | `created_at` | `timestamp with time zone` | NO | `now()` |
| 18 | `updated_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `student_invitation_deliveries_attempt_count_check` (CHECK): `CHECK (attempt_count >= 0)`
- `student_invitation_deliveries_channel_check` (CHECK): `CHECK (channel = ANY (ARRAY['EMAIL'::text, 'MANUAL_CODE'::text]))`
- `student_invitation_deliveries_delivery_status_check` (CHECK): `CHECK (delivery_status = ANY (ARRAY['PENDING'::text, 'SENT'::text, 'DELIVERED'::text, 'FAILED'::text, 'BOUNCED'::text]))`
- `student_invitation_deliveries_class_id_fkey` (FOREIGN KEY): `FOREIGN KEY (class_id) REFERENCES academic_classes(id) ON DELETE CASCADE`
- `student_invitation_deliveries_created_by_fkey` (FOREIGN KEY): `FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `student_invitation_deliveries_student_identity_id_fkey` (FOREIGN KEY): `FOREIGN KEY (student_identity_id) REFERENCES student_identities(id) ON DELETE CASCADE`
- `student_invitation_deliveries_token_id_fkey` (FOREIGN KEY): `FOREIGN KEY (token_id) REFERENCES private.student_activation_tokens(id) ON DELETE CASCADE`
- `student_invitation_deliveries_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`

**Indexes:**
- `sid_deliv_class_status_idx`: `CREATE INDEX sid_deliv_class_status_idx ON public.student_invitation_deliveries USING btree (class_id, channel, delivery_status, created_at DESC)`
- `sid_deliv_identity_idx`: `CREATE INDEX sid_deliv_identity_idx ON public.student_invitation_deliveries USING btree (student_identity_id, created_at DESC)`
- `sid_deliv_token_idx`: `CREATE INDEX sid_deliv_token_idx ON public.student_invitation_deliveries USING btree (token_id)`
- `student_invitation_deliveries_pkey`: `CREATE UNIQUE INDEX student_invitation_deliveries_pkey ON public.student_invitation_deliveries USING btree (id)`

---

## `public.student_profiles` (Active)

Authoritative student academic standing, personal dossier, and CV path.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `user_id` | `uuid` | NO | — |
| 3 | `student_number` | `text` | NO | — |
| 4 | `faculty` | `text` | NO | — |
| 5 | `programme` | `text` | NO | — |
| 6 | `year_of_study` | `smallint` | NO | — |
| 7 | `gpa` | `numeric(3,2)` | YES | — |
| 8 | `credits_completed` | `integer` | NO | `0` |
| 9 | `skills` | `text` | YES | — |
| 10 | `emergency_contact` | `text` | YES | — |
| 11 | `created_at` | `timestamp with time zone` | NO | `now()` |
| 12 | `updated_at` | `timestamp with time zone` | NO | `now()` |
| 13 | `semester` | `smallint` | NO | `8` |
| 14 | `registry_id` | `uuid` | YES | — |
| 15 | `registry_verified_at` | `timestamp with time zone` | YES | — |
| 16 | `student_identity_id` | `uuid` | YES | — |
| 17 | `residential_address` | `text` | YES | — |
| 18 | `career_interests` | `text` | YES | — |
| 19 | `cv_storage_path` | `text` | YES | — |
| 20 | `cv_file_name` | `text` | YES | — |

**Constraints:**
- `student_profiles_career_interests_check` (CHECK): `CHECK (career_interests IS NULL OR char_length(career_interests) <= 500)`
- `student_profiles_credits_completed_check` (CHECK): `CHECK (credits_completed >= 0)`
- `student_profiles_emergency_contact_check` (CHECK): `CHECK (emergency_contact IS NULL OR char_length(emergency_contact) <= 200)`
- `student_profiles_gpa_check` (CHECK): `CHECK (gpa >= 0::numeric AND gpa <= 4::numeric)`
- `student_profiles_residential_address_check` (CHECK): `CHECK (residential_address IS NULL OR char_length(residential_address) <= 300)`
- `student_profiles_semester_check` (CHECK): `CHECK (semester >= 1 AND semester <= 12)`
- `student_profiles_skills_check` (CHECK): `CHECK (skills IS NULL OR char_length(skills) <= 1000)`
- `student_profiles_year_of_study_check` (CHECK): `CHECK (year_of_study >= 1 AND year_of_study <= 6)`
- `student_profiles_registry_id_fkey` (FOREIGN KEY): `FOREIGN KEY (registry_id) REFERENCES private.university_student_registry(id) ON DELETE RESTRICT`
- `student_profiles_student_identity_id_fkey` (FOREIGN KEY): `FOREIGN KEY (student_identity_id) REFERENCES student_identities(id) ON DELETE RESTRICT`
- `student_profiles_user_id_fkey` (FOREIGN KEY): `FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `student_profiles_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `student_profiles_registry_id_key` (UNIQUE): `UNIQUE (registry_id)`
- `student_profiles_student_identity_id_key` (UNIQUE): `UNIQUE (student_identity_id)`
- `student_profiles_student_number_key` (UNIQUE): `UNIQUE (student_number)`
- `student_profiles_user_id_key` (UNIQUE): `UNIQUE (user_id)`

**Indexes:**
- `student_profiles_pkey`: `CREATE UNIQUE INDEX student_profiles_pkey ON public.student_profiles USING btree (id)`
- `student_profiles_registry_id_key`: `CREATE UNIQUE INDEX student_profiles_registry_id_key ON public.student_profiles USING btree (registry_id)`
- `student_profiles_student_identity_id_key`: `CREATE UNIQUE INDEX student_profiles_student_identity_id_key ON public.student_profiles USING btree (student_identity_id)`
- `student_profiles_student_number_key`: `CREATE UNIQUE INDEX student_profiles_student_number_key ON public.student_profiles USING btree (student_number)`
- `student_profiles_user_id_key`: `CREATE UNIQUE INDEX student_profiles_user_id_key ON public.student_profiles USING btree (user_id)`

---

## `public.supervisor_assignments` (Active)

Placement mentorship history assigning academic supervisors to student placements.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `placement_id` | `uuid` | NO | — |
| 3 | `supervisor_id` | `uuid` | NO | — |
| 4 | `assigned_by` | `uuid` | YES | — |
| 5 | `assigned_at` | `timestamp with time zone` | NO | `now()` |
| 6 | `is_current` | `boolean` | NO | `true` |
| 7 | `ended_at` | `timestamp with time zone` | YES | — |

**Constraints:**
- `supervisor_assignments_assigned_by_fkey` (FOREIGN KEY): `FOREIGN KEY (assigned_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `supervisor_assignments_placement_id_fkey` (FOREIGN KEY): `FOREIGN KEY (placement_id) REFERENCES placements(id) ON DELETE CASCADE`
- `supervisor_assignments_supervisor_id_fkey` (FOREIGN KEY): `FOREIGN KEY (supervisor_id) REFERENCES academic_supervisors(id) ON DELETE RESTRICT`
- `supervisor_assignments_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`

**Indexes:**
- `supervisor_assignments_one_current`: `CREATE UNIQUE INDEX supervisor_assignments_one_current ON public.supervisor_assignments USING btree (placement_id) WHERE is_current`
- `supervisor_assignments_pkey`: `CREATE UNIQUE INDEX supervisor_assignments_pkey ON public.supervisor_assignments USING btree (id)`
- `supervisor_assignments_supervisor_idx`: `CREATE INDEX supervisor_assignments_supervisor_idx ON public.supervisor_assignments USING btree (supervisor_id) WHERE is_current`

---

## `public.system_settings` (Active)

Configurable academic eligibility, completion, grading weight, and invitation expiry policies.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `key` | `text` | NO | — |
| 2 | `value` | `jsonb` | NO | — |
| 3 | `description` | `text` | NO | — |
| 4 | `policy_confirmed` | `boolean` | NO | `false` |
| 5 | `updated_by` | `uuid` | YES | — |
| 6 | `updated_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `system_settings_updated_by_fkey` (FOREIGN KEY): `FOREIGN KEY (updated_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `system_settings_pkey` (PRIMARY KEY): `PRIMARY KEY (key)`

**Indexes:**
- `system_settings_pkey`: `CREATE UNIQUE INDEX system_settings_pkey ON public.system_settings USING btree (key)`

---

## `public.user_roles` (Active)

Many-to-many role memberships assigned per user.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `user_id` | `uuid` | NO | — |
| 2 | `role` | `app_role` | NO | — |
| 3 | `granted_by` | `uuid` | YES | — |
| 4 | `granted_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `user_roles_granted_by_fkey` (FOREIGN KEY): `FOREIGN KEY (granted_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `user_roles_role_fkey` (FOREIGN KEY): `FOREIGN KEY (role) REFERENCES roles(code)`
- `user_roles_user_id_fkey` (FOREIGN KEY): `FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `user_roles_pkey` (PRIMARY KEY): `PRIMARY KEY (user_id, role)`

**Indexes:**
- `user_roles_pkey`: `CREATE UNIQUE INDEX user_roles_pkey ON public.user_roles USING btree (user_id, role)`
- `user_roles_role_idx`: `CREATE INDEX user_roles_role_idx ON public.user_roles USING btree (role)`

---

## `private.staff_invitations` (Active)

Hashed one-time password setup tokens for administrator-provisioned staff accounts.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `user_id` | `uuid` | NO | — |
| 3 | `email` | `text` | NO | — |
| 4 | `role` | `app_role` | NO | — |
| 5 | `token_hash` | `text` | NO | — |
| 6 | `expires_at` | `timestamp with time zone` | NO | `(now() + '7 days'::interval)` |
| 7 | `accepted_at` | `timestamp with time zone` | YES | — |
| 8 | `created_by` | `uuid` | YES | — |
| 9 | `created_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `staff_invitations_created_by_fkey` (FOREIGN KEY): `FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `staff_invitations_user_id_fkey` (FOREIGN KEY): `FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE`
- `staff_invitations_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `staff_invitations_token_hash_key` (UNIQUE): `UNIQUE (token_hash)`

**Indexes:**
- `staff_invitations_pkey`: `CREATE UNIQUE INDEX staff_invitations_pkey ON private.staff_invitations USING btree (id)`
- `staff_invitations_token_hash_key`: `CREATE UNIQUE INDEX staff_invitations_token_hash_key ON private.staff_invitations USING btree (token_hash)`

---

## `private.student_activation_attempts` (Active)

Brute-force rate-limiting and precheck audit ledger for student activation.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `student_identity_id` | `uuid` | YES | — |
| 3 | `student_number_input` | `text` | NO | — |
| 4 | `email_input` | `text` | NO | — |
| 5 | `attempt_status` | `text` | NO | — |
| 6 | `created_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `student_activation_attempts_attempt_status_check` (CHECK): `CHECK (attempt_status = ANY (ARRAY['PRECHECK_PASSED'::text, 'VERIFIED'::text, 'REJECTED_NOT_FOUND'::text, 'REJECTED_INVALID_TOKEN'::text, 'REJECTED_EXPIRED_TOKEN'::text, 'REJECTED_EMAIL_MISMATCH'::text, 'REJECTED_EMAIL_IN_USE'::text, 'REJECTED_INELIGIBLE'::text, 'REJECTED_ALREADY_CLAIMED'::text, 'REJECTED_RATE_LIMITED'::text]))`
- `student_activation_attempts_student_identity_id_fkey` (FOREIGN KEY): `FOREIGN KEY (student_identity_id) REFERENCES student_identities(id) ON DELETE SET NULL`
- `student_activation_attempts_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`

**Indexes:**
- `student_activation_attempts_lookup_idx`: `CREATE INDEX student_activation_attempts_lookup_idx ON private.student_activation_attempts USING btree (upper(student_number_input), lower(email_input), created_at DESC)`
- `student_activation_attempts_pkey`: `CREATE UNIQUE INDEX student_activation_attempts_pkey ON private.student_activation_attempts USING btree (id)`

---

## `private.student_activation_tokens` (Active)

Hashed single-use registration codes/tokens bound to student identity and approved email.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `student_identity_id` | `uuid` | NO | — |
| 3 | `class_id` | `uuid` | YES | — |
| 4 | `token_type` | `text` | NO | — |
| 5 | `token_hash` | `text` | NO | — |
| 6 | `target_email` | `text` | YES | — |
| 7 | `issued_by` | `uuid` | YES | — |
| 8 | `expires_at` | `timestamp with time zone` | NO | — |
| 9 | `revoked_at` | `timestamp with time zone` | YES | — |
| 10 | `revoked_reason` | `text` | YES | — |
| 11 | `consumed_at` | `timestamp with time zone` | YES | — |
| 12 | `consumed_by_user_id` | `uuid` | YES | — |
| 13 | `created_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `student_activation_tokens_token_type_check` (CHECK): `CHECK (token_type = ANY (ARRAY['INVITATION_LINK'::text, 'ACTIVATION_CODE'::text]))`
- `student_activation_tokens_class_id_fkey` (FOREIGN KEY): `FOREIGN KEY (class_id) REFERENCES academic_classes(id) ON DELETE SET NULL`
- `student_activation_tokens_consumed_by_user_id_fkey` (FOREIGN KEY): `FOREIGN KEY (consumed_by_user_id) REFERENCES auth.users(id) ON DELETE SET NULL`
- `student_activation_tokens_issued_by_fkey` (FOREIGN KEY): `FOREIGN KEY (issued_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `student_activation_tokens_student_identity_id_fkey` (FOREIGN KEY): `FOREIGN KEY (student_identity_id) REFERENCES student_identities(id) ON DELETE CASCADE`
- `student_activation_tokens_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `student_activation_tokens_token_hash_key` (UNIQUE): `UNIQUE (token_hash)`

**Indexes:**
- `student_activation_tokens_identity_idx`: `CREATE INDEX student_activation_tokens_identity_idx ON private.student_activation_tokens USING btree (student_identity_id, created_at DESC)`
- `student_activation_tokens_pkey`: `CREATE UNIQUE INDEX student_activation_tokens_pkey ON private.student_activation_tokens USING btree (id)`
- `student_activation_tokens_token_hash_key`: `CREATE UNIQUE INDEX student_activation_tokens_token_hash_key ON private.student_activation_tokens USING btree (token_hash)`

---

## `private.student_identity_verifications` (Legacy (Superseded))

Legacy pre-redesign identity verification log superseded by student_activation_attempts.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `registry_id` | `uuid` | YES | — |
| 3 | `auth_user_id` | `uuid` | YES | — |
| 4 | `student_number_input` | `text` | NO | — |
| 5 | `email_input` | `text` | NO | — |
| 6 | `status` | `text` | NO | — |
| 7 | `expires_at` | `timestamp with time zone` | NO | `(now() + '24:00:00'::interval)` |
| 8 | `verified_at` | `timestamp with time zone` | YES | — |
| 9 | `created_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `student_identity_verifications_status_check` (CHECK): `CHECK (status = ANY (ARRAY['PRECHECK_PASSED'::text, 'PENDING_EMAIL_CONFIRMATION'::text, 'VERIFIED'::text, 'REJECTED_NOT_FOUND'::text, 'REJECTED_EMAIL_MISMATCH'::text, 'REJECTED_INELIGIBLE_STATUS'::text, 'REJECTED_ALREADY_CLAIMED'::text, 'REJECTED_RATE_LIMITED'::text, 'EXPIRED'::text]))`
- `student_identity_verifications_auth_user_id_fkey` (FOREIGN KEY): `FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE CASCADE`
- `student_identity_verifications_registry_id_fkey` (FOREIGN KEY): `FOREIGN KEY (registry_id) REFERENCES private.university_student_registry(id) ON DELETE SET NULL`
- `student_identity_verifications_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`

**Indexes:**
- `student_identity_verifications_lookup_idx`: `CREATE INDEX student_identity_verifications_lookup_idx ON private.student_identity_verifications USING btree (upper(student_number_input), lower(email_input), created_at DESC)`
- `student_identity_verifications_pkey`: `CREATE UNIQUE INDEX student_identity_verifications_pkey ON private.student_identity_verifications USING btree (id)`

---

## `private.university_student_registry` (Legacy (Superseded))

Legacy pre-redesign student registry retained solely for migration lineage.

| # | Column | Data Type | Nullable | Default |
| ---: | --- | --- | :---: | --- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` |
| 2 | `student_number` | `text` | NO | — |
| 3 | `institutional_email` | `text` | NO | — |
| 4 | `full_name` | `text` | NO | — |
| 5 | `faculty` | `text` | NO | — |
| 6 | `programme` | `text` | NO | — |
| 7 | `year_of_study` | `smallint` | NO | — |
| 8 | `semester` | `smallint` | NO | `8` |
| 9 | `gpa` | `numeric(3,2)` | NO | — |
| 10 | `credits_completed` | `integer` | NO | `0` |
| 11 | `enrollment_status` | `text` | NO | `'ENROLLED'::text` |
| 12 | `academic_year` | `text` | NO | `'2025/2026'::text` |
| 13 | `claimed_by_user_id` | `uuid` | YES | — |
| 14 | `claimed_at` | `timestamp with time zone` | YES | — |
| 15 | `imported_by` | `uuid` | YES | — |
| 16 | `last_email_corrected_by` | `uuid` | YES | — |
| 17 | `last_email_correction_reason` | `text` | YES | — |
| 18 | `created_at` | `timestamp with time zone` | NO | `now()` |
| 19 | `updated_at` | `timestamp with time zone` | NO | `now()` |

**Constraints:**
- `university_student_registry_check` (CHECK): `CHECK (claimed_by_user_id IS NULL AND claimed_at IS NULL OR claimed_by_user_id IS NOT NULL AND claimed_at IS NOT NULL)`
- `university_student_registry_credits_completed_check` (CHECK): `CHECK (credits_completed >= 0)`
- `university_student_registry_enrollment_status_check` (CHECK): `CHECK (enrollment_status = ANY (ARRAY['ENROLLED'::text, 'ON_LEAVE'::text, 'SUSPENDED'::text, 'GRADUATED'::text, 'WITHDRAWN'::text]))`
- `university_student_registry_full_name_check` (CHECK): `CHECK (char_length(TRIM(BOTH FROM full_name)) >= 2 AND char_length(TRIM(BOTH FROM full_name)) <= 120)`
- `university_student_registry_gpa_check` (CHECK): `CHECK (gpa >= 0.00 AND gpa <= 4.00)`
- `university_student_registry_institutional_email_check` (CHECK): `CHECK (institutional_email = lower(TRIM(BOTH FROM institutional_email)) AND institutional_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'::text)`
- `university_student_registry_semester_check` (CHECK): `CHECK (semester >= 1 AND semester <= 12)`
- `university_student_registry_student_number_check` (CHECK): `CHECK (student_number = upper(TRIM(BOTH FROM student_number)) AND student_number ~ '^[A-Z0-9][A-Z0-9-]{2,39}$'::text)`
- `university_student_registry_year_of_study_check` (CHECK): `CHECK (year_of_study >= 1 AND year_of_study <= 6)`
- `university_student_registry_claimed_by_user_id_fkey` (FOREIGN KEY): `FOREIGN KEY (claimed_by_user_id) REFERENCES profiles(id) ON DELETE SET NULL`
- `university_student_registry_imported_by_fkey` (FOREIGN KEY): `FOREIGN KEY (imported_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `university_student_registry_last_email_corrected_by_fkey` (FOREIGN KEY): `FOREIGN KEY (last_email_corrected_by) REFERENCES profiles(id) ON DELETE SET NULL`
- `university_student_registry_pkey` (PRIMARY KEY): `PRIMARY KEY (id)`
- `university_student_registry_claimed_by_user_id_key` (UNIQUE): `UNIQUE (claimed_by_user_id)`
- `university_student_registry_institutional_email_key` (UNIQUE): `UNIQUE (institutional_email)`
- `university_student_registry_student_number_key` (UNIQUE): `UNIQUE (student_number)`

**Indexes:**
- `university_student_registry_claimed_by_user_id_key`: `CREATE UNIQUE INDEX university_student_registry_claimed_by_user_id_key ON private.university_student_registry USING btree (claimed_by_user_id)`
- `university_student_registry_institutional_email_key`: `CREATE UNIQUE INDEX university_student_registry_institutional_email_key ON private.university_student_registry USING btree (institutional_email)`
- `university_student_registry_pkey`: `CREATE UNIQUE INDEX university_student_registry_pkey ON private.university_student_registry USING btree (id)`
- `university_student_registry_student_number_key`: `CREATE UNIQUE INDEX university_student_registry_student_number_key ON private.university_student_registry USING btree (student_number)`

---
