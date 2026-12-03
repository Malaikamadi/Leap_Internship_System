-- =============================================================================
-- Migration 7: Official Report Templates, Versioning, Assignments, Submissions,
-- Electronic Declarations, Revisions, Reviews, Attachments & Reporting Metrics
-- Forward-only migration; preserves all existing tables and data.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Enumerated Types
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'report_category' and typnamespace = 'public'::regnamespace) then
    create type public.report_category as enum (
      'CAREER_FAIR',
      'STUDENT_INTERNSHIP',
      'ACADEMIC_SUPERVISOR',
      'INTERNSHIP_VISITATION',
      'HOST_EVALUATION',
      'CUSTOM'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'template_status' and typnamespace = 'public'::regnamespace) then
    create type public.template_status as enum ('DRAFT', 'PUBLISHED', 'ARCHIVED');
  end if;

  if not exists (select 1 from pg_type where typname = 'report_audience' and typnamespace = 'public'::regnamespace) then
    create type public.report_audience as enum ('STUDENT', 'SUPERVISOR', 'COORDINATOR');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------
create table if not exists public.report_templates (
  id                 uuid primary key default gen_random_uuid(),
  code               text not null unique check (code ~ '^[a-z0-9][a-z0-9-]{2,79}$'),
  category           public.report_category not null,
  audience           public.report_audience not null,
  title              text not null check (char_length(trim(title)) between 3 and 180),
  description        text check (description is null or char_length(description) <= 2000),
  is_provisional     boolean not null default false,
  status             public.template_status not null default 'DRAFT',
  current_version_id uuid,
  created_by         uuid references public.profiles (id) on delete set null,
  archived_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

drop trigger if exists report_templates_updated_at on public.report_templates;
create trigger report_templates_updated_at
  before update on public.report_templates
  for each row execute function public.set_updated_at();

create table if not exists public.report_template_versions (
  id                     uuid primary key default gen_random_uuid(),
  template_id            uuid not null references public.report_templates (id) on delete cascade,
  version_number         integer not null check (version_number > 0),
  academic_year          text not null check (academic_year ~ '^[0-9]{4}/[0-9]{4}$'),
  reporting_period       text check (reporting_period is null or char_length(reporting_period) <= 120),
  event_name             text check (event_name is null or char_length(event_name) <= 180),
  event_theme            text check (event_theme is null or char_length(event_theme) <= 250),
  instructions           text check (instructions is null or char_length(instructions) <= 4000),
  default_due_at         timestamptz,
  is_historical_deadline boolean not null default false,
  requires_declaration   boolean not null default true,
  declaration_text       text check (declaration_text is null or char_length(declaration_text) <= 2000),
  schema_definition      jsonb not null default '{}'::jsonb,
  official_pdf_bucket    text,
  official_pdf_path      text,
  official_pdf_filename  text,
  published_at           timestamptz,
  published_by           uuid references public.profiles (id) on delete set null,
  created_at             timestamptz not null default now(),
  unique (template_id, version_number)
);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'report_templates_current_version_fk'
  ) then
    alter table public.report_templates
      add constraint report_templates_current_version_fk
      foreign key (current_version_id) references public.report_template_versions (id) on delete set null;
  end if;
end $$;

create index if not exists report_template_versions_tpl_idx
  on public.report_template_versions (template_id, version_number desc);

create table if not exists public.report_assignments (
  id                  uuid primary key default gen_random_uuid(),
  template_version_id uuid not null references public.report_template_versions (id) on delete restrict,
  academic_year       text not null check (academic_year ~ '^[0-9]{4}/[0-9]{4}$'),
  target_role         public.app_role not null check (target_role in ('student', 'supervisor')),
  student_id          uuid references public.student_profiles (id) on delete cascade,
  supervisor_id       uuid references public.academic_supervisors (id) on delete cascade,
  placement_id        uuid references public.placements (id) on delete cascade,
  is_required         boolean not null default true,
  due_at              timestamptz,
  assigned_by         uuid references public.profiles (id) on delete set null,
  assigned_at         timestamptz not null default now(),
  status              text not null default 'ACTIVE' check (status in ('ACTIVE', 'CANCELLED')),
  check (
    (target_role = 'student' and student_id is not null)
    or (target_role = 'supervisor' and supervisor_id is not null)
  )
);

create unique index if not exists report_assignments_unique_student_no_pl
  on public.report_assignments (template_version_id, student_id)
  where status = 'ACTIVE' and target_role = 'student' and placement_id is null;

create unique index if not exists report_assignments_unique_student_pl
  on public.report_assignments (template_version_id, student_id, placement_id)
  where status = 'ACTIVE' and target_role = 'student' and placement_id is not null;

create unique index if not exists report_assignments_unique_supervisor
  on public.report_assignments (
    template_version_id,
    supervisor_id,
    coalesce(placement_id, '00000000-0000-0000-0000-000000000000'::uuid)
  )
  where status = 'ACTIVE' and target_role = 'supervisor';

create index if not exists report_assignments_student_idx on public.report_assignments (student_id) where status = 'ACTIVE';
create index if not exists report_assignments_supervisor_idx on public.report_assignments (supervisor_id) where status = 'ACTIVE';

create table if not exists public.report_submissions (
  id                        uuid primary key default gen_random_uuid(),
  template_version_id       uuid not null references public.report_template_versions (id) on delete restrict,
  assignment_id             uuid references public.report_assignments (id) on delete set null,
  author_user_id            uuid not null references public.profiles (id) on delete restrict,
  student_id                uuid references public.student_profiles (id) on delete restrict,
  supervisor_id             uuid references public.academic_supervisors (id) on delete restrict,
  placement_id              uuid references public.placements (id) on delete set null,
  academic_year             text not null check (academic_year ~ '^[0-9]{4}/[0-9]{4}$'),
  author_snapshot           jsonb not null default '{}'::jsonb,
  form_data                 jsonb not null default '{}'::jsonb,
  status                    public.report_status not null default 'DRAFT',
  version                   integer not null default 0,
  declaration_accepted      boolean not null default false,
  declaration_text_snapshot text,
  electronic_signature      text check (electronic_signature is null or char_length(electronic_signature) <= 150),
  declared_at               timestamptz,
  declared_by_user_id       uuid references public.profiles (id) on delete set null,
  submitted_at              timestamptz,
  reviewed_at               timestamptz,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);

create unique index if not exists report_submissions_one_per_assignment
  on public.report_submissions (assignment_id, author_user_id)
  where assignment_id is not null;

create unique index if not exists report_submissions_one_per_version_author_no_pl
  on public.report_submissions (template_version_id, author_user_id)
  where placement_id is null;

create unique index if not exists report_submissions_one_per_version_author_pl
  on public.report_submissions (template_version_id, author_user_id, placement_id)
  where placement_id is not null;

create index if not exists report_submissions_author_idx on public.report_submissions (author_user_id, status);
create index if not exists report_submissions_student_idx on public.report_submissions (student_id);
create index if not exists report_submissions_placement_idx on public.report_submissions (placement_id);

drop trigger if exists report_submissions_updated_at on public.report_submissions;
create trigger report_submissions_updated_at
  before update on public.report_submissions
  for each row execute function public.set_updated_at();

create or replace function public.protect_accepted_report_submissions()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'ACCEPTED' and auth.uid() is not null then
    raise exception 'Accepted official reports are permanently locked and cannot be modified or deleted'
      using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists report_submissions_lock_accepted on public.report_submissions;
create trigger report_submissions_lock_accepted
  before update or delete on public.report_submissions
  for each row execute function public.protect_accepted_report_submissions();

create table if not exists public.report_submission_revisions (
  id                   uuid primary key default gen_random_uuid(),
  submission_id        uuid not null references public.report_submissions (id) on delete cascade,
  version              integer not null check (version > 0),
  form_data            jsonb not null,
  author_snapshot      jsonb not null,
  declaration_accepted boolean not null,
  electronic_signature text,
  declared_at          timestamptz,
  created_at           timestamptz not null default now(),
  unique (submission_id, version)
);

create table if not exists public.report_submission_reviews (
  id            uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.report_submissions (id) on delete cascade,
  reviewer_id   uuid references public.profiles (id) on delete set null,
  from_status   public.report_status,
  to_status     public.report_status not null,
  comments      text,
  created_at    timestamptz not null default now()
);
create index if not exists report_submission_reviews_sub_idx
  on public.report_submission_reviews (submission_id, created_at desc);

create table if not exists public.report_attachments (
  id                 uuid primary key default gen_random_uuid(),
  submission_id      uuid references public.report_submissions (id) on delete cascade,
  progress_report_id uuid references public.progress_reports (id) on delete cascade,
  uploaded_by        uuid not null references public.profiles (id) on delete restrict,
  bucket_id          text not null,
  storage_path       text not null unique,
  file_name          text not null check (char_length(file_name) between 1 and 255),
  mime_type          text not null,
  size_bytes         bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at         timestamptz not null default now(),
  check ((submission_id is not null)::int + (progress_report_id is not null)::int = 1)
);
create index if not exists report_attachments_sub_idx on public.report_attachments (submission_id);
create index if not exists report_attachments_prog_idx on public.report_attachments (progress_report_id);

-- ---------------------------------------------------------------------------
-- 3. Row Level Security & Table Grants (Default-Deny)
-- ---------------------------------------------------------------------------
alter table public.report_templates            enable row level security;
alter table public.report_template_versions    enable row level security;
alter table public.report_assignments          enable row level security;
alter table public.report_submissions          enable row level security;
alter table public.report_submission_revisions enable row level security;
alter table public.report_submission_reviews   enable row level security;
alter table public.report_attachments          enable row level security;

revoke all on table
  public.report_templates,
  public.report_template_versions,
  public.report_assignments,
  public.report_submissions,
  public.report_submission_revisions,
  public.report_submission_reviews,
  public.report_attachments
from public, anon, authenticated;

grant select on table
  public.report_templates,
  public.report_template_versions,
  public.report_assignments,
  public.report_submissions,
  public.report_submission_revisions,
  public.report_submission_reviews,
  public.report_attachments
to authenticated;

-- Template visibility: active users see PUBLISHED/ARCHIVED templates relevant to them; coordinators/admins see all
drop policy if exists report_templates_select on public.report_templates;
create policy report_templates_select on public.report_templates
  for select to authenticated
  using (
    (select private.has_role('coordinator'))
    or (select private.has_role('admin'))
    or (
      (select private.is_active_user())
      and status in ('PUBLISHED', 'ARCHIVED')
    )
  );

drop policy if exists report_template_versions_select on public.report_template_versions;
create policy report_template_versions_select on public.report_template_versions
  for select to authenticated
  using (
    template_id in (select t.id from public.report_templates t)
    and (
      (select private.has_role('coordinator'))
      or (select private.has_role('admin'))
      or published_at is not null
    )
  );

drop policy if exists report_assignments_select on public.report_assignments;
create policy report_assignments_select on public.report_assignments
  for select to authenticated
  using (
    (select private.has_role('coordinator'))
    or student_id = (select private.current_student_id())
    or supervisor_id = (select private.current_supervisor_id())
    or (placement_id is not null and private.is_placement_supervisor(placement_id))
  );

drop policy if exists report_submissions_select on public.report_submissions;
create policy report_submissions_select on public.report_submissions
  for select to authenticated
  using (
    author_user_id = (select auth.uid())
    or (select private.has_role('coordinator'))
    or (
      status <> 'DRAFT'
      and placement_id is not null
      and private.is_placement_supervisor(placement_id)
    )
    or (
      status <> 'DRAFT'
      and student_id is not null
      and private.supervises_student(student_id)
    )
  );

drop policy if exists report_submission_revisions_select on public.report_submission_revisions;
create policy report_submission_revisions_select on public.report_submission_revisions
  for select to authenticated
  using (submission_id in (select s.id from public.report_submissions s));

drop policy if exists report_submission_reviews_select on public.report_submission_reviews;
create policy report_submission_reviews_select on public.report_submission_reviews
  for select to authenticated
  using (submission_id in (select s.id from public.report_submissions s));

drop policy if exists report_attachments_select on public.report_attachments;
create policy report_attachments_select on public.report_attachments
  for select to authenticated
  using (
    (submission_id is not null and submission_id in (select s.id from public.report_submissions s))
    or (progress_report_id is not null and progress_report_id in (select r.id from public.progress_reports r))
  );

-- ---------------------------------------------------------------------------
-- 4. Private Helper Functions (Snapshots & Validation)
-- ---------------------------------------------------------------------------
create or replace function private.build_student_author_snapshot(p_student_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'student_profile_id', sp.id,
    'student_name', p.full_name,
    'student_number', sp.student_number,
    'email', p.email,
    'faculty', sp.faculty,
    'programme', sp.programme,
    'department_programme', sp.programme,
    'year_of_study', sp.year_of_study,
    'semester', sp.semester,
    'level_year', 'Year ' || sp.year_of_study || ' (Semester ' || sp.semester || ')',
    'registry_verified_at', sp.registry_verified_at
  )
  from public.student_profiles sp
  join public.profiles p on p.id = sp.user_id
  where sp.id = p_student_id;
$$;

create or replace function private.build_supervisor_author_snapshot(p_supervisor_id uuid, p_placement_id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'supervisor_id', sup.id,
    'supervisor_name', trim(coalesce(sup.title || ' ', '') || p.full_name),
    'staff_number', sup.staff_number,
    'email', p.email,
    'faculty', sup.faculty,
    'department', sup.department,
    'placement_id', p_placement_id,
    'student_name', stu_p.full_name,
    'student_number', sp.student_number,
    'organization_name', ho.name
  )
  from public.academic_supervisors sup
  join public.profiles p on p.id = sup.user_id
  left join public.placements pl on pl.id = p_placement_id
  left join public.student_profiles sp on sp.id = pl.student_id
  left join public.profiles stu_p on stu_p.id = sp.user_id
  left join public.host_organizations ho on ho.id = pl.organization_id
  where sup.id = p_supervisor_id;
$$;

create or replace function private.validate_submission_payload(
  p_category public.report_category,
  p_form_data jsonb
)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_missing text[] := array[]::text[];
  v_orgs jsonb;
  v_actions jsonb;
  v_valid_orgs integer := 0;
  v_item jsonb;
begin
  if p_category = 'CAREER_FAIR' then
    if nullif(trim(coalesce(p_form_data ->> 'section_1_introduction', '')), '') is null
       or char_length(trim(p_form_data ->> 'section_1_introduction')) < 20 then
      v_missing := array_append(v_missing, 'Section 1.0 Introduction (minimum 20 characters)'::text);
    end if;

    if nullif(trim(coalesce(p_form_data #>> '{section_2_day_one,cv_cover_letter}', '')), '') is null then
      v_missing := array_append(v_missing, 'Section 2.0 CV and cover letter preparation'::text);
    end if;
    if nullif(trim(coalesce(p_form_data #>> '{section_2_day_one,interview_skills}', '')), '') is null then
      v_missing := array_append(v_missing, 'Section 2.0 Job interview skills'::text);
    end if;
    if nullif(trim(coalesce(p_form_data #>> '{section_2_day_one,linkedin_networking}', '')), '') is null then
      v_missing := array_append(v_missing, 'Section 2.0 LinkedIn profile creation and networking'::text);
    end if;
    if nullif(trim(coalesce(p_form_data #>> '{section_2_day_one,employability_impact}', '')), '') is null then
      v_missing := array_append(v_missing, 'Section 2.0 How skills improve employability'::text);
    end if;

    if nullif(trim(coalesce(p_form_data #>> '{section_3_day_two,opening_and_panel_lessons}', '')), '') is null then
      v_missing := array_append(v_missing, 'Section 3.0 Opening and panel discussion lessons'::text);
    end if;
    if nullif(trim(coalesce(p_form_data #>> '{section_3_day_two,booth_interactions}', '')), '') is null then
      v_missing := array_append(v_missing, 'Section 3.0 Campus booth employer interactions'::text);
    end if;

    v_orgs := p_form_data #> '{section_3_day_two,organisations_engaged}';
    if v_orgs is not null and jsonb_typeof(v_orgs) = 'array' then
      for v_item in select * from jsonb_array_elements(v_orgs)
      loop
        if nullif(trim(coalesce(v_item ->> 'organisation_name', '')), '') is not null
           and nullif(trim(coalesce(v_item ->> 'key_lesson_or_opportunity', '')), '') is not null then
          v_valid_orgs := v_valid_orgs + 1;
        end if;
      end loop;
    end if;
    if v_valid_orgs < 1 then
      v_missing := array_append(v_missing, 'Section 3.0 Organisations Engaged table (at least 1 completed organisation row)'::text);
    end if;

    if nullif(trim(coalesce(p_form_data #>> '{section_4_action_plan,major_lessons}', '')), '') is null then
      v_missing := array_append(v_missing, 'Section 4.0 Major lessons learned'::text);
    end if;

    v_actions := p_form_data #> '{section_4_action_plan,actions}';
    if v_actions is null or jsonb_typeof(v_actions) <> 'array' or jsonb_array_length(v_actions) < 3 then
      v_missing := array_append(v_missing, 'Section 4.0 Career Action Plan table (3 required actions)'::text);
    else
      for v_item in select * from jsonb_array_elements(v_actions)
      loop
        if nullif(trim(coalesce(v_item ->> 'target_date', '')), '') is null then
          v_missing := array_append(v_missing, ('Target date for "' || coalesce(v_item ->> 'action_label', 'Action') || '"')::text);
        end if;
      end loop;
    end if;

    if nullif(trim(coalesce(p_form_data #>> '{section_5_challenges_recommendations,challenges}', '')), '') is null then
      v_missing := array_append(v_missing, 'Section 5.0 Challenges encountered'::text);
    end if;
    if nullif(trim(coalesce(p_form_data #>> '{section_5_challenges_recommendations,recommendations}', '')), '') is null then
      v_missing := array_append(v_missing, 'Section 5.0 Recommendations for future career fairs'::text);
    end if;
    if nullif(trim(coalesce(p_form_data ->> 'section_6_conclusion', '')), '') is null then
      v_missing := array_append(v_missing, 'Section 6.0 Conclusion'::text);
    end if;
  elsif p_category in ('ACADEMIC_SUPERVISOR', 'INTERNSHIP_VISITATION') then
    if nullif(trim(coalesce(p_form_data ->> 'performance_observations', '')), '') is null then
      v_missing := array_append(v_missing, 'Student performance observations'::text);
    end if;
    if nullif(trim(coalesce(p_form_data ->> 'recommendations', '')), '') is null then
      v_missing := array_append(v_missing, 'Recommendations'::text);
    end if;
    if p_category = 'INTERNSHIP_VISITATION' and nullif(trim(coalesce(p_form_data ->> 'visit_date', '')), '') is null then
      v_missing := array_append(v_missing, 'Visit date'::text);
    end if;
  else
    if nullif(trim(coalesce(p_form_data ->> 'summary', p_form_data ->> 'executive_summary', '')), '') is null
       and jsonb_typeof(p_form_data) = 'object'
       and (select count(*) from jsonb_object_keys(p_form_data)) = 0 then
      v_missing := array_append(v_missing, 'Report content'::text);
    end if;
  end if;

  return v_missing;
end;
$$;

revoke all on function
  private.build_student_author_snapshot(uuid),
  private.build_supervisor_author_snapshot(uuid, uuid),
  private.validate_submission_payload(public.report_category, jsonb)
from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Coordinator Template Management & Assignment RPCs
-- ---------------------------------------------------------------------------
create or replace function public.coordinator_upsert_report_template(
  p_template_id uuid default null,
  p_code text default null,
  p_category public.report_category default 'CUSTOM',
  p_audience public.report_audience default 'STUDENT',
  p_title text default null,
  p_description text default null,
  p_is_provisional boolean default false,
  p_academic_year text default '2026/2027',
  p_reporting_period text default null,
  p_event_name text default null,
  p_event_theme text default null,
  p_instructions text default null,
  p_default_due_at timestamptz default null,
  p_is_historical_deadline boolean default false,
  p_requires_declaration boolean default true,
  p_declaration_text text default null,
  p_schema_definition jsonb default '{}'::jsonb,
  p_official_pdf_bucket text default null,
  p_official_pdf_path text default null,
  p_official_pdf_filename text default null,
  p_publish boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tpl public.report_templates;
  v_ver public.report_template_versions;
  v_next_ver integer;
  v_code text := lower(trim(coalesce(p_code, '')));
  v_title text := trim(coalesce(p_title, ''));
begin
  perform private.require_role('coordinator'::public.app_role);

  if char_length(v_title) < 3 then
    raise exception 'Template title must be at least 3 characters' using errcode = 'P0001';
  end if;

  if p_template_id is null then
    if v_code !~ '^[a-z0-9][a-z0-9-]{2,79}$' then
      raise exception 'Template code must be 3-80 lowercase letters, numbers, or hyphens' using errcode = 'P0001';
    end if;

    insert into public.report_templates (
      code, category, audience, title, description, is_provisional, status, created_by
    ) values (
      v_code, p_category, p_audience, v_title, nullif(trim(p_description), ''),
      coalesce(p_is_provisional, false),
      case when p_publish then 'PUBLISHED'::public.template_status else 'DRAFT'::public.template_status end,
      auth.uid()
    )
    returning * into v_tpl;

    insert into public.report_template_versions (
      template_id, version_number, academic_year, reporting_period, event_name, event_theme,
      instructions, default_due_at, is_historical_deadline, requires_declaration, declaration_text,
      schema_definition, official_pdf_bucket, official_pdf_path, official_pdf_filename,
      published_at, published_by
    ) values (
      v_tpl.id, 1, p_academic_year, nullif(trim(p_reporting_period), ''),
      nullif(trim(p_event_name), ''), nullif(trim(p_event_theme), ''),
      nullif(trim(p_instructions), ''), p_default_due_at, coalesce(p_is_historical_deadline, false),
      coalesce(p_requires_declaration, true), nullif(trim(p_declaration_text), ''),
      coalesce(p_schema_definition, '{}'::jsonb),
      nullif(trim(p_official_pdf_bucket), ''), nullif(trim(p_official_pdf_path), ''),
      nullif(trim(p_official_pdf_filename), ''),
      case when p_publish then now() else null end,
      case when p_publish then auth.uid() else null end
    )
    returning * into v_ver;

    update public.report_templates set current_version_id = v_ver.id where id = v_tpl.id;

    perform private.log_audit('REPORT_TEMPLATE_CREATED', 'report_templates', v_tpl.id::text,
      jsonb_build_object('code', v_tpl.code, 'version', 1, 'published', p_publish));
    return jsonb_build_object('template_id', v_tpl.id, 'version_id', v_ver.id, 'version_number', 1);
  end if;

  select * into v_tpl from public.report_templates where id = p_template_id for update;
  if not found then
    raise exception 'Report template not found' using errcode = 'P0002';
  end if;
  if v_tpl.status = 'ARCHIVED' then
    raise exception 'Archived templates cannot be edited' using errcode = 'P0001';
  end if;

  select * into v_ver from public.report_template_versions where id = v_tpl.current_version_id for update;

  -- If current version is already published, create a new immutable version so old submissions remain untouched
  if v_ver.id is not null and v_ver.published_at is null and not p_publish then
    update public.report_template_versions set
      academic_year          = p_academic_year,
      reporting_period       = nullif(trim(p_reporting_period), ''),
      event_name             = nullif(trim(p_event_name), ''),
      event_theme            = nullif(trim(p_event_theme), ''),
      instructions           = nullif(trim(p_instructions), ''),
      default_due_at         = p_default_due_at,
      is_historical_deadline = coalesce(p_is_historical_deadline, false),
      requires_declaration   = coalesce(p_requires_declaration, true),
      declaration_text       = nullif(trim(p_declaration_text), ''),
      schema_definition      = coalesce(p_schema_definition, schema_definition),
      official_pdf_bucket    = coalesce(nullif(trim(p_official_pdf_bucket), ''), official_pdf_bucket),
      official_pdf_path      = coalesce(nullif(trim(p_official_pdf_path), ''), official_pdf_path),
      official_pdf_filename  = coalesce(nullif(trim(p_official_pdf_filename), ''), official_pdf_filename)
    where id = v_ver.id
    returning * into v_ver;

    update public.report_templates set
      title       = v_title,
      description = nullif(trim(p_description), '')
    where id = v_tpl.id;
  elsif v_ver.id is not null and v_ver.published_at is null and p_publish then
    update public.report_template_versions set
      academic_year          = p_academic_year,
      reporting_period       = nullif(trim(p_reporting_period), ''),
      event_name             = nullif(trim(p_event_name), ''),
      event_theme            = nullif(trim(p_event_theme), ''),
      instructions           = nullif(trim(p_instructions), ''),
      default_due_at         = p_default_due_at,
      is_historical_deadline = coalesce(p_is_historical_deadline, false),
      requires_declaration   = coalesce(p_requires_declaration, true),
      declaration_text       = nullif(trim(p_declaration_text), ''),
      schema_definition      = coalesce(p_schema_definition, schema_definition),
      official_pdf_bucket    = coalesce(nullif(trim(p_official_pdf_bucket), ''), official_pdf_bucket),
      official_pdf_path      = coalesce(nullif(trim(p_official_pdf_path), ''), official_pdf_path),
      official_pdf_filename  = coalesce(nullif(trim(p_official_pdf_filename), ''), official_pdf_filename),
      published_at           = now(),
      published_by           = auth.uid()
    where id = v_ver.id
    returning * into v_ver;

    update public.report_templates set
      title       = v_title,
      description = nullif(trim(p_description), ''),
      status      = 'PUBLISHED'
    where id = v_tpl.id;
  else
    select coalesce(max(version_number), 0) + 1 into v_next_ver
    from public.report_template_versions
    where template_id = v_tpl.id;

    insert into public.report_template_versions (
      template_id, version_number, academic_year, reporting_period, event_name, event_theme,
      instructions, default_due_at, is_historical_deadline, requires_declaration, declaration_text,
      schema_definition, official_pdf_bucket, official_pdf_path, official_pdf_filename,
      published_at, published_by
    ) values (
      v_tpl.id, v_next_ver, p_academic_year, nullif(trim(p_reporting_period), ''),
      nullif(trim(p_event_name), ''), nullif(trim(p_event_theme), ''),
      nullif(trim(p_instructions), ''), p_default_due_at, coalesce(p_is_historical_deadline, false),
      coalesce(p_requires_declaration, true), nullif(trim(p_declaration_text), ''),
      coalesce(p_schema_definition, coalesce(v_ver.schema_definition, '{}'::jsonb)),
      coalesce(nullif(trim(p_official_pdf_bucket), ''), v_ver.official_pdf_bucket),
      coalesce(nullif(trim(p_official_pdf_path), ''), v_ver.official_pdf_path),
      coalesce(nullif(trim(p_official_pdf_filename), ''), v_ver.official_pdf_filename),
      case when p_publish then now() else null end,
      case when p_publish then auth.uid() else null end
    )
    returning * into v_ver;

    update public.report_templates set
      title              = v_title,
      description        = nullif(trim(p_description), ''),
      current_version_id = v_ver.id,
      status             = case when p_publish then 'PUBLISHED'::public.template_status else status end
    where id = v_tpl.id;
  end if;

  perform private.log_audit('REPORT_TEMPLATE_VERSION_SAVED', 'report_template_versions', v_ver.id::text,
    jsonb_build_object('template_id', v_tpl.id, 'version_number', v_ver.version_number, 'published', v_ver.published_at is not null));

  return jsonb_build_object('template_id', v_tpl.id, 'version_id', v_ver.id, 'version_number', v_ver.version_number);
end;
$$;

create or replace function public.coordinator_archive_report_template(p_template_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_role('coordinator'::public.app_role);
  update public.report_templates
  set status = 'ARCHIVED', archived_at = now()
  where id = p_template_id and status <> 'ARCHIVED';
  if not found then
    raise exception 'Template not found or already archived' using errcode = 'P0002';
  end if;
  perform private.log_audit('REPORT_TEMPLATE_ARCHIVED', 'report_templates', p_template_id::text);
end;
$$;

create or replace function public.coordinator_assign_report_template(
  p_template_version_id uuid,
  p_scope text,
  p_student_id uuid default null,
  p_supervisor_id uuid default null,
  p_placement_id uuid default null,
  p_due_at timestamptz default null,
  p_is_required boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ver public.report_template_versions;
  v_tpl public.report_templates;
  v_due timestamptz;
  v_count integer := 0;
  v_stu record;
  v_sup record;
begin
  perform private.require_role('coordinator'::public.app_role);

  select v.*, t.audience, t.title as tpl_title, t.status as tpl_status
  into v_ver
  from public.report_template_versions v
  join public.report_templates t on t.id = v.template_id
  where v.id = p_template_version_id;

  if not found then
    raise exception 'Template version not found' using errcode = 'P0002';
  end if;

  select * into v_tpl from public.report_templates where id = v_ver.template_id;
  if v_tpl.status <> 'PUBLISHED' or v_ver.published_at is null then
    raise exception 'Only PUBLISHED template versions can be assigned' using errcode = 'P0001';
  end if;

  v_due := coalesce(p_due_at, case when not v_ver.is_historical_deadline then v_ver.default_due_at else null end);

  if p_scope = 'ALL_ELIGIBLE_STUDENTS' then
    for v_stu in
      select sp.id as student_id, sp.user_id
      from public.student_profiles sp
      join public.profiles p on p.id = sp.user_id
      join public.user_roles ur on ur.user_id = p.id and ur.role = 'student'
      where p.is_active
    loop
      insert into public.report_assignments (
        template_version_id, academic_year, target_role, student_id, is_required, due_at, assigned_by
      ) values (
        v_ver.id, v_ver.academic_year, 'student', v_stu.student_id, coalesce(p_is_required, true), v_due, auth.uid()
      )
      on conflict do nothing;
      if found then
        v_count := v_count + 1;
        perform private.notify(v_stu.user_id, 'report', 'Report assigned: ' || v_tpl.title,
          'You have been assigned "' || v_tpl.title || '"' ||
          case when v_due is not null then ' (due ' || to_char(v_due, 'YYYY-MM-DD HH24:MI') || ').' else '.' end,
          '/app/student/reports');
      end if;
    end loop;
  elsif p_scope = 'ACTIVE_PLACEMENTS_STUDENTS' then
    for v_stu in
      select pl.id as placement_id, pl.student_id, sp.user_id
      from public.placements pl
      join public.student_profiles sp on sp.id = pl.student_id
      where pl.status = 'ACTIVE'
    loop
      insert into public.report_assignments (
        template_version_id, academic_year, target_role, student_id, placement_id, is_required, due_at, assigned_by
      ) values (
        v_ver.id, v_ver.academic_year, 'student', v_stu.student_id, v_stu.placement_id, coalesce(p_is_required, true), v_due, auth.uid()
      )
      on conflict do nothing;
      if found then
        v_count := v_count + 1;
        perform private.notify(v_stu.user_id, 'report', 'Report assigned: ' || v_tpl.title,
          'An internship report "' || v_tpl.title || '" has been assigned to your active placement.',
          '/app/student/reports');
      end if;
    end loop;
  elsif p_scope = 'SPECIFIC_STUDENT' then
    if p_student_id is null then
      raise exception 'A student must be selected' using errcode = 'P0001';
    end if;
    insert into public.report_assignments (
      template_version_id, academic_year, target_role, student_id, placement_id, is_required, due_at, assigned_by
    ) values (
      v_ver.id, v_ver.academic_year, 'student', p_student_id, p_placement_id, coalesce(p_is_required, true), v_due, auth.uid()
    )
    on conflict do nothing;
    if found then
      v_count := 1;
      perform private.notify(private.student_user_id(p_student_id), 'report', 'Report assigned: ' || v_tpl.title,
        'You have been assigned "' || v_tpl.title || '".', '/app/student/reports');
    end if;
  elsif p_scope = 'ALL_SUPERVISORS' then
    for v_sup in
      select distinct sa.supervisor_id, sup.user_id, sa.placement_id
      from public.supervisor_assignments sa
      join public.academic_supervisors sup on sup.id = sa.supervisor_id
      join public.placements pl on pl.id = sa.placement_id
      where sa.is_current and pl.status in ('CONFIRMED', 'ACTIVE')
    loop
      insert into public.report_assignments (
        template_version_id, academic_year, target_role, supervisor_id, placement_id, is_required, due_at, assigned_by
      ) values (
        v_ver.id, v_ver.academic_year, 'supervisor', v_sup.supervisor_id, v_sup.placement_id, coalesce(p_is_required, true), v_due, auth.uid()
      )
      on conflict do nothing;
      if found then
        v_count := v_count + 1;
        perform private.notify(v_sup.user_id, 'report', 'Supervisor report assigned: ' || v_tpl.title,
          'You have been assigned "' || v_tpl.title || '" for a supervised placement.',
          '/app/supervisor/reports');
      end if;
    end loop;
  elsif p_scope = 'SPECIFIC_SUPERVISOR' then
    if p_supervisor_id is null then
      raise exception 'An academic supervisor must be selected' using errcode = 'P0001';
    end if;
    insert into public.report_assignments (
      template_version_id, academic_year, target_role, supervisor_id, placement_id, is_required, due_at, assigned_by
    ) values (
      v_ver.id, v_ver.academic_year, 'supervisor', p_supervisor_id, p_placement_id, coalesce(p_is_required, true), v_due, auth.uid()
    )
    on conflict do nothing;
    if found then
      v_count := 1;
      perform private.notify((select user_id from public.academic_supervisors where id = p_supervisor_id),
        'report', 'Supervisor report assigned: ' || v_tpl.title,
        'You have been assigned "' || v_tpl.title || '".', '/app/supervisor/reports');
    end if;
  else
    raise exception 'Invalid assignment scope: %', p_scope using errcode = 'P0001';
  end if;

  perform private.log_audit('REPORT_TEMPLATE_ASSIGNED', 'report_template_versions', v_ver.id::text,
    jsonb_build_object('scope', p_scope, 'assigned_count', v_count));

  return jsonb_build_object('assigned_count', v_count);
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Student & Supervisor Report Submission RPCs
-- ---------------------------------------------------------------------------
create or replace function public.student_save_report_submission(
  p_submission_id uuid default null,
  p_template_version_id uuid default null,
  p_assignment_id uuid default null,
  p_placement_id uuid default null,
  p_form_data jsonb default '{}'::jsonb,
  p_declaration_accepted boolean default false,
  p_electronic_signature text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := private.current_student_id();
  v_sub public.report_submissions;
  v_ver public.report_template_versions;
  v_tpl public.report_templates;
  v_assign public.report_assignments;
  v_snapshot jsonb;
  v_id uuid;
begin
  if v_student is null then
    raise exception 'Only active verified students can save student report submissions' using errcode = '42501';
  end if;

  if p_submission_id is not null then
    select * into v_sub from public.report_submissions where id = p_submission_id for update;
    if not found or v_sub.author_user_id <> auth.uid() or v_sub.student_id <> v_student then
      raise exception 'Report submission not found' using errcode = 'P0002';
    end if;
    if v_sub.status not in ('DRAFT', 'CORRECTION_REQUIRED') then
      raise exception 'Submission cannot be edited in status %', v_sub.status using errcode = 'P0001';
    end if;

    v_snapshot := private.build_student_author_snapshot(v_student);
    update public.report_submissions set
      form_data            = coalesce(p_form_data, '{}'::jsonb),
      author_snapshot      = v_snapshot,
      declaration_accepted = coalesce(p_declaration_accepted, false),
      electronic_signature = nullif(trim(p_electronic_signature), '')
    where id = p_submission_id;

    perform private.log_audit('OFFICIAL_REPORT_DRAFT_SAVED', 'report_submissions', p_submission_id::text);
    return p_submission_id;
  end if;

  if p_assignment_id is not null then
    select * into v_assign from public.report_assignments
    where id = p_assignment_id and student_id = v_student and status = 'ACTIVE';
    if not found then
      raise exception 'Report assignment not found for this student' using errcode = 'P0002';
    end if;
    p_template_version_id := v_assign.template_version_id;
    p_placement_id := coalesce(p_placement_id, v_assign.placement_id);
  end if;

  select * into v_ver from public.report_template_versions where id = p_template_version_id;
  if not found or v_ver.published_at is null then
    raise exception 'Published report template version not found' using errcode = 'P0002';
  end if;

  select * into v_tpl from public.report_templates where id = v_ver.template_id;
  if v_tpl.audience <> 'STUDENT' or v_tpl.status = 'ARCHIVED' then
    raise exception 'This template is not available for student submission' using errcode = 'P0001';
  end if;

  if p_placement_id is not null and not exists (
    select 1 from public.placements pl where pl.id = p_placement_id and pl.student_id = v_student
  ) then
    raise exception 'Placement does not belong to the authenticated student' using errcode = '42501';
  end if;

  v_snapshot := private.build_student_author_snapshot(v_student);

  insert into public.report_submissions (
    template_version_id, assignment_id, author_user_id, student_id, placement_id,
    academic_year, author_snapshot, form_data, declaration_accepted, electronic_signature
  ) values (
    v_ver.id, p_assignment_id, auth.uid(), v_student, p_placement_id,
    v_ver.academic_year, v_snapshot, coalesce(p_form_data, '{}'::jsonb),
    coalesce(p_declaration_accepted, false), nullif(trim(p_electronic_signature), '')
  )
  on conflict do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id
    from public.report_submissions
    where template_version_id = v_ver.id
      and author_user_id = auth.uid()
      and (placement_id is not distinct from p_placement_id);

    if v_id is null then
      raise exception 'Could not create or locate report submission' using errcode = 'P0001';
    end if;

    update public.report_submissions set
      form_data            = coalesce(p_form_data, '{}'::jsonb),
      author_snapshot      = v_snapshot,
      declaration_accepted = coalesce(p_declaration_accepted, false),
      electronic_signature = nullif(trim(p_electronic_signature), '')
    where id = v_id and status in ('DRAFT', 'CORRECTION_REQUIRED');
  else
    insert into public.report_submission_reviews (submission_id, reviewer_id, from_status, to_status, comments)
    values (v_id, auth.uid(), null, 'DRAFT', 'Draft created');
  end if;

  perform private.log_audit('OFFICIAL_REPORT_DRAFT_SAVED', 'report_submissions', v_id::text);
  return v_id;
end;
$$;

create or replace function public.student_submit_report_submission(
  p_submission_id uuid,
  p_declaration_accepted boolean default null,
  p_electronic_signature text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := private.current_student_id();
  v_sub public.report_submissions;
  v_ver public.report_template_versions;
  v_tpl public.report_templates;
  v_missing text[];
  v_decl_ok boolean;
  v_sig text;
  v_snapshot jsonb;
begin
  if v_student is null then
    raise exception 'Only active verified students can submit reports' using errcode = '42501';
  end if;

  select * into v_sub from public.report_submissions where id = p_submission_id for update;
  if not found or v_sub.author_user_id <> auth.uid() or v_sub.student_id <> v_student then
    raise exception 'Report submission not found' using errcode = 'P0002';
  end if;
  if v_sub.status not in ('DRAFT', 'CORRECTION_REQUIRED') then
    raise exception 'Invalid transition: % -> SUBMITTED', v_sub.status using errcode = 'P0001';
  end if;

  select * into v_ver from public.report_template_versions where id = v_sub.template_version_id;
  select * into v_tpl from public.report_templates where id = v_ver.template_id;

  v_missing := private.validate_submission_payload(v_tpl.category, v_sub.form_data);

  v_decl_ok := coalesce(p_declaration_accepted, v_sub.declaration_accepted, false);
  v_sig := nullif(trim(coalesce(p_electronic_signature, v_sub.electronic_signature, '')), '');

  if v_ver.requires_declaration then
    if not v_decl_ok then
      v_missing := array_append(v_missing, 'Student declaration checkbox must be accepted'::text);
    end if;
    if v_sig is null or char_length(v_sig) < 2 then
      v_missing := array_append(v_missing, 'Electronic signature is required'::text);
    end if;
  end if;

  if coalesce(array_length(v_missing, 1), 0) > 0 then
    raise exception 'Report incomplete. Missing: %', array_to_string(v_missing, '; ') using errcode = 'P0001';
  end if;

  v_snapshot := private.build_student_author_snapshot(v_student);

  update public.report_submissions set
    status                    = 'SUBMITTED',
    author_snapshot           = v_snapshot,
    declaration_accepted      = v_decl_ok,
    declaration_text_snapshot = v_ver.declaration_text,
    electronic_signature      = v_sig,
    declared_at               = case when v_decl_ok then now() else declared_at end,
    declared_by_user_id       = case when v_decl_ok then auth.uid() else declared_by_user_id end,
    submitted_at              = now(),
    version                   = version + 1
  where id = p_submission_id
  returning * into v_sub;

  insert into public.report_submission_revisions (
    submission_id, version, form_data, author_snapshot,
    declaration_accepted, electronic_signature, declared_at
  ) values (
    v_sub.id, v_sub.version, v_sub.form_data, v_sub.author_snapshot,
    v_sub.declaration_accepted, v_sub.electronic_signature, v_sub.declared_at
  );

  insert into public.report_submission_reviews (submission_id, reviewer_id, from_status, to_status, comments)
  values (
    v_sub.id, auth.uid(),
    case when v_sub.version > 1 then 'CORRECTION_REQUIRED'::public.report_status else 'DRAFT'::public.report_status end,
    'SUBMITTED',
    case when v_sub.version > 1 then 'Resubmitted after corrections' else 'Submitted with electronic declaration' end
  );

  perform private.log_audit('OFFICIAL_REPORT_SUBMITTED', 'report_submissions', v_sub.id::text,
    jsonb_build_object('category', v_tpl.category, 'version', v_sub.version, 'declared_at', v_sub.declared_at));

  perform private.notify(auth.uid(), 'report', 'Report submitted: ' || v_tpl.title,
    'Your "' || v_tpl.title || '" submission has been recorded.', '/app/student/reports');
  perform private.notify_role('coordinator', 'report', 'New official report submitted',
    coalesce(v_snapshot ->> 'student_name', 'A student') || ' submitted "' || v_tpl.title || '".',
    '/app/coordinator/reports');
end;
$$;

create or replace function public.supervisor_save_report_submission(
  p_submission_id uuid default null,
  p_template_version_id uuid default null,
  p_placement_id uuid default null,
  p_assignment_id uuid default null,
  p_form_data jsonb default '{}'::jsonb,
  p_declaration_accepted boolean default false,
  p_electronic_signature text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sup uuid := private.current_supervisor_id();
  v_sub public.report_submissions;
  v_ver public.report_template_versions;
  v_tpl public.report_templates;
  v_pl public.placements;
  v_snapshot jsonb;
  v_id uuid;
begin
  if v_sup is null then
    raise exception 'Only active academic supervisors can author supervisor reports' using errcode = '42501';
  end if;

  if p_submission_id is not null then
    select * into v_sub from public.report_submissions where id = p_submission_id for update;
    if not found or v_sub.author_user_id <> auth.uid() or v_sub.supervisor_id <> v_sup then
      raise exception 'Supervisor report not found' using errcode = 'P0002';
    end if;
    if v_sub.status not in ('DRAFT', 'CORRECTION_REQUIRED') then
      raise exception 'Report cannot be edited in status %', v_sub.status using errcode = 'P0001';
    end if;
    v_snapshot := private.build_supervisor_author_snapshot(v_sup, v_sub.placement_id);
    update public.report_submissions set
      form_data            = coalesce(p_form_data, '{}'::jsonb),
      author_snapshot      = v_snapshot,
      declaration_accepted = coalesce(p_declaration_accepted, false),
      electronic_signature = nullif(trim(p_electronic_signature), '')
    where id = p_submission_id;
    return p_submission_id;
  end if;

  if p_placement_id is null or not private.is_placement_supervisor(p_placement_id) then
    raise exception 'You can only submit supervisor or visitation reports for placements assigned to you' using errcode = '42501';
  end if;

  select * into v_pl from public.placements where id = p_placement_id;
  select * into v_ver from public.report_template_versions where id = p_template_version_id;
  if not found or v_ver.published_at is null then
    raise exception 'Published supervisor template version not found' using errcode = 'P0002';
  end if;
  select * into v_tpl from public.report_templates where id = v_ver.template_id;
  if v_tpl.audience <> 'SUPERVISOR' or v_tpl.status = 'ARCHIVED' then
    raise exception 'This template is not available for academic supervisors' using errcode = 'P0001';
  end if;

  v_snapshot := private.build_supervisor_author_snapshot(v_sup, p_placement_id);

  insert into public.report_submissions (
    template_version_id, assignment_id, author_user_id, student_id, supervisor_id, placement_id,
    academic_year, author_snapshot, form_data, declaration_accepted, electronic_signature
  ) values (
    v_ver.id, p_assignment_id, auth.uid(), v_pl.student_id, v_sup, p_placement_id,
    v_ver.academic_year, v_snapshot, coalesce(p_form_data, '{}'::jsonb),
    coalesce(p_declaration_accepted, false), nullif(trim(p_electronic_signature), '')
  )
  on conflict do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from public.report_submissions
    where template_version_id = v_ver.id and author_user_id = auth.uid() and placement_id = p_placement_id;
    update public.report_submissions set
      form_data            = coalesce(p_form_data, '{}'::jsonb),
      author_snapshot      = v_snapshot,
      declaration_accepted = coalesce(p_declaration_accepted, false),
      electronic_signature = nullif(trim(p_electronic_signature), '')
    where id = v_id and status in ('DRAFT', 'CORRECTION_REQUIRED');
  else
    insert into public.report_submission_reviews (submission_id, reviewer_id, from_status, to_status, comments)
    values (v_id, auth.uid(), null, 'DRAFT', 'Supervisor draft created');
  end if;

  perform private.log_audit('SUPERVISOR_REPORT_DRAFT_SAVED', 'report_submissions', v_id::text);
  return v_id;
end;
$$;

create or replace function public.supervisor_submit_report_submission(
  p_submission_id uuid,
  p_declaration_accepted boolean default null,
  p_electronic_signature text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sup uuid := private.current_supervisor_id();
  v_sub public.report_submissions;
  v_ver public.report_template_versions;
  v_tpl public.report_templates;
  v_missing text[];
  v_decl_ok boolean;
  v_sig text;
  v_snapshot jsonb;
begin
  if v_sup is null then
    raise exception 'Only active academic supervisors can submit supervisor reports' using errcode = '42501';
  end if;

  select * into v_sub from public.report_submissions where id = p_submission_id for update;
  if not found or v_sub.author_user_id <> auth.uid() or v_sub.supervisor_id <> v_sup then
    raise exception 'Supervisor report not found' using errcode = 'P0002';
  end if;
  if v_sub.status not in ('DRAFT', 'CORRECTION_REQUIRED') then
    raise exception 'Invalid transition: % -> SUBMITTED', v_sub.status using errcode = 'P0001';
  end if;

  select * into v_ver from public.report_template_versions where id = v_sub.template_version_id;
  select * into v_tpl from public.report_templates where id = v_ver.template_id;

  v_missing := private.validate_submission_payload(v_tpl.category, v_sub.form_data);
  v_decl_ok := coalesce(p_declaration_accepted, v_sub.declaration_accepted, false);
  v_sig := nullif(trim(coalesce(p_electronic_signature, v_sub.electronic_signature, '')), '');

  if v_ver.requires_declaration then
    if not v_decl_ok then v_missing := array_append(v_missing, 'Supervisor declaration checkbox must be accepted'::text); end if;
    if v_sig is null or char_length(v_sig) < 2 then v_missing := array_append(v_missing, 'Supervisor signature is required'::text); end if;
  end if;

  if coalesce(array_length(v_missing, 1), 0) > 0 then
    raise exception 'Supervisor report incomplete. Missing: %', array_to_string(v_missing, '; ') using errcode = 'P0001';
  end if;

  v_snapshot := private.build_supervisor_author_snapshot(v_sup, v_sub.placement_id);

  update public.report_submissions set
    status                    = 'SUBMITTED',
    author_snapshot           = v_snapshot,
    declaration_accepted      = v_decl_ok,
    declaration_text_snapshot = v_ver.declaration_text,
    electronic_signature      = v_sig,
    declared_at               = case when v_decl_ok then now() else declared_at end,
    declared_by_user_id       = case when v_decl_ok then auth.uid() else declared_by_user_id end,
    submitted_at              = now(),
    version                   = version + 1
  where id = p_submission_id
  returning * into v_sub;

  insert into public.report_submission_revisions (
    submission_id, version, form_data, author_snapshot,
    declaration_accepted, electronic_signature, declared_at
  ) values (
    v_sub.id, v_sub.version, v_sub.form_data, v_sub.author_snapshot,
    v_sub.declaration_accepted, v_sub.electronic_signature, v_sub.declared_at
  );

  insert into public.report_submission_reviews (submission_id, reviewer_id, from_status, to_status, comments)
  values (
    v_sub.id, auth.uid(),
    case when v_sub.version > 1 then 'CORRECTION_REQUIRED'::public.report_status else 'DRAFT'::public.report_status end,
    'SUBMITTED',
    case when v_sub.version > 1 then 'Resubmitted by Academic Supervisor' else 'Submitted by Academic Supervisor' end
  );

  perform private.log_audit('SUPERVISOR_REPORT_SUBMITTED', 'report_submissions', v_sub.id::text,
    jsonb_build_object('category', v_tpl.category, 'version', v_sub.version));
  perform private.notify_role('coordinator', 'report', 'Supervisor report submitted',
    coalesce(v_snapshot ->> 'supervisor_name', 'A supervisor') || ' submitted "' || v_tpl.title || '".',
    '/app/coordinator/reports');
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Coordinator & Supervisor Review RPCs
-- ---------------------------------------------------------------------------
create or replace function public.reviewer_start_report_submission_review(p_submission_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub public.report_submissions;
  v_allowed boolean := false;
begin
  select * into v_sub from public.report_submissions where id = p_submission_id for update;
  if not found then
    raise exception 'Report submission not found' using errcode = 'P0002';
  end if;
  if v_sub.author_user_id = auth.uid() then
    raise exception 'You cannot review your own report submission' using errcode = '42501';
  end if;

  v_allowed := private.has_role('coordinator'::public.app_role)
    or (v_sub.placement_id is not null and private.is_placement_supervisor(v_sub.placement_id));
  if not v_allowed then
    raise exception 'Permission denied to review this report' using errcode = '42501';
  end if;
  if v_sub.status <> 'SUBMITTED' then
    raise exception 'Invalid transition: % -> UNDER_REVIEW', v_sub.status using errcode = 'P0001';
  end if;

  update public.report_submissions set status = 'UNDER_REVIEW' where id = p_submission_id;
  insert into public.report_submission_reviews (submission_id, reviewer_id, from_status, to_status, comments)
  values (p_submission_id, auth.uid(), 'SUBMITTED', 'UNDER_REVIEW', 'Review started');

  perform private.log_audit('OFFICIAL_REPORT_REVIEW_STARTED', 'report_submissions', p_submission_id::text);
end;
$$;

create or replace function public.reviewer_decide_report_submission(
  p_submission_id uuid,
  p_decision public.report_status,
  p_comments text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub public.report_submissions;
  v_tpl_title text;
  v_comments text := nullif(trim(p_comments), '');
  v_allowed boolean := false;
begin
  if p_decision not in ('ACCEPTED', 'CORRECTION_REQUIRED') then
    raise exception 'Invalid review decision %', p_decision using errcode = 'P0001';
  end if;

  select * into v_sub from public.report_submissions where id = p_submission_id for update;
  if not found then
    raise exception 'Report submission not found' using errcode = 'P0002';
  end if;
  if v_sub.author_user_id = auth.uid() then
    raise exception 'You cannot decide on your own report submission' using errcode = '42501';
  end if;

  v_allowed := private.has_role('coordinator'::public.app_role)
    or (v_sub.placement_id is not null and private.is_placement_supervisor(v_sub.placement_id));
  if not v_allowed then
    raise exception 'Permission denied to review this report' using errcode = '42501';
  end if;

  if v_sub.status not in ('SUBMITTED', 'UNDER_REVIEW') then
    raise exception 'Invalid transition: % -> %', v_sub.status, p_decision using errcode = 'P0001';
  end if;
  if p_decision = 'CORRECTION_REQUIRED' and (v_comments is null or char_length(v_comments) < 5) then
    raise exception 'Feedback comments (minimum 5 characters) are required when requesting corrections' using errcode = 'P0001';
  end if;

  select t.title into v_tpl_title
  from public.report_template_versions v
  join public.report_templates t on t.id = v.template_id
  where v.id = v_sub.template_version_id;

  update public.report_submissions
  set status = p_decision, reviewed_at = now()
  where id = p_submission_id;

  insert into public.report_submission_reviews (submission_id, reviewer_id, from_status, to_status, comments)
  values (p_submission_id, auth.uid(), v_sub.status, p_decision, coalesce(v_comments, 'Report accepted'));

  perform private.log_audit('OFFICIAL_REPORT_' || p_decision::text, 'report_submissions', p_submission_id::text,
    jsonb_build_object('comments', v_comments));

  perform private.notify(
    v_sub.author_user_id,
    'feedback',
    case when p_decision = 'ACCEPTED' then 'Report accepted: ' || coalesce(v_tpl_title, 'Official Report')
         else 'Report corrections requested: ' || coalesce(v_tpl_title, 'Official Report') end,
    coalesce(v_comments, 'Your submitted report has been accepted.'),
    case when v_sub.supervisor_id is not null then '/app/supervisor/reports' else '/app/student/reports' end
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Attachment Registration & Reporting Dashboard Metrics
-- ---------------------------------------------------------------------------
create or replace function public.register_report_attachment(
  p_submission_id uuid default null,
  p_progress_report_id uuid default null,
  p_bucket_id text default 'report-attachments',
  p_storage_path text default null,
  p_file_name text default null,
  p_mime_type text default null,
  p_size_bytes bigint default 0
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub public.report_submissions;
  v_prog public.progress_reports;
  v_id uuid;
begin
  if not private.is_active_user() then
    raise exception 'Permission denied' using errcode = '42501';
  end if;

  if (p_submission_id is not null)::int + (p_progress_report_id is not null)::int <> 1 then
    raise exception 'Provide exactly one of p_submission_id or p_progress_report_id' using errcode = 'P0001';
  end if;

  if p_submission_id is not null then
    select * into v_sub from public.report_submissions where id = p_submission_id;
    if not found or v_sub.author_user_id <> auth.uid() then
      raise exception 'Submission not found' using errcode = 'P0002';
    end if;
    if v_sub.status not in ('DRAFT', 'CORRECTION_REQUIRED') then
      raise exception 'Attachments can only be added while report is DRAFT or CORRECTION_REQUIRED' using errcode = 'P0001';
    end if;
  else
    select * into v_prog from public.progress_reports where id = p_progress_report_id;
    if not found or v_prog.student_id <> private.current_student_id() then
      raise exception 'Progress report not found' using errcode = 'P0002';
    end if;
    if v_prog.status not in ('DRAFT', 'CORRECTION_REQUIRED') then
      raise exception 'Attachments can only be added while progress report is DRAFT or CORRECTION_REQUIRED' using errcode = 'P0001';
    end if;
  end if;

  insert into public.report_attachments (
    submission_id, progress_report_id, uploaded_by, bucket_id, storage_path, file_name, mime_type, size_bytes
  ) values (
    p_submission_id, p_progress_report_id, auth.uid(), p_bucket_id, p_storage_path, p_file_name, p_mime_type, p_size_bytes
  )
  returning id into v_id;

  perform private.log_audit('REPORT_ATTACHMENT_UPLOADED', 'report_attachments', v_id::text,
    jsonb_build_object('file_name', p_file_name, 'size_bytes', p_size_bytes));
  return v_id;
end;
$$;

create or replace function public.get_reporting_dashboard_metrics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_student uuid := private.current_student_id();
  v_sup uuid := private.current_supervisor_id();
  v_is_coord boolean := private.has_role('coordinator'::public.app_role) or private.has_role('admin'::public.app_role);
begin
  if not private.is_active_user() then
    raise exception 'Permission denied' using errcode = '42501';
  end if;

  if v_is_coord then
    return jsonb_build_object(
      'scope', 'coordinator',
      'required_reports', (select count(*) from public.report_assignments where status = 'ACTIVE' and is_required),
      'submitted_reports', (
        (select count(*) from public.report_submissions where status in ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED'))
        + (select count(*) from public.progress_reports where status in ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED'))
      ),
      'outstanding_reports', (
        select count(*)
        from public.report_assignments ra
        where ra.status = 'ACTIVE' and ra.is_required
          and not exists (
            select 1 from public.report_submissions rs
            where rs.assignment_id = ra.id and rs.status in ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED')
          )
      ),
      'overdue_reports', (
        select count(*)
        from public.report_assignments ra
        join public.report_template_versions rtv on rtv.id = ra.template_version_id
        where ra.status = 'ACTIVE' and ra.is_required
          and ra.due_at is not null and ra.due_at < now()
          and not rtv.is_historical_deadline
          and not exists (
            select 1 from public.report_submissions rs
            where rs.assignment_id = ra.id and rs.status in ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED')
          )
      ),
      'awaiting_review', (
        (select count(*) from public.report_submissions where status in ('SUBMITTED', 'UNDER_REVIEW'))
        + (select count(*) from public.progress_reports where status in ('SUBMITTED', 'UNDER_REVIEW'))
      ),
      'accepted_reports', (
        (select count(*) from public.report_submissions where status = 'ACCEPTED')
        + (select count(*) from public.progress_reports where status = 'ACCEPTED')
      ),
      'correction_required', (
        (select count(*) from public.report_submissions where status = 'CORRECTION_REQUIRED')
        + (select count(*) from public.progress_reports where status = 'CORRECTION_REQUIRED')
      ),
      'career_fair_reports', (
        select count(*)
        from public.report_submissions rs
        join public.report_template_versions rtv on rtv.id = rs.template_version_id
        join public.report_templates rt on rt.id = rtv.template_id
        where rt.category = 'CAREER_FAIR' and rs.status <> 'DRAFT'
      ),
      'supervisor_reports', (
        select count(*)
        from public.report_submissions rs
        join public.report_template_versions rtv on rtv.id = rs.template_version_id
        join public.report_templates rt on rt.id = rtv.template_id
        where rt.category in ('ACADEMIC_SUPERVISOR', 'INTERNSHIP_VISITATION') and rs.status <> 'DRAFT'
      )
    );
  end if;

  if v_sup is not null then
    return jsonb_build_object(
      'scope', 'supervisor',
      'required_reports', (
        select count(*) from public.report_assignments ra
        where ra.status = 'ACTIVE' and ra.is_required and ra.supervisor_id = v_sup
      ),
      'submitted_reports', (
        (select count(*) from public.report_submissions where supervisor_id = v_sup and author_user_id = auth.uid() and status in ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED'))
        + (select count(*) from public.progress_reports pr where private.is_placement_supervisor(pr.placement_id) and pr.status in ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED'))
      ),
      'outstanding_reports', (
        select count(*)
        from public.report_assignments ra
        where ra.status = 'ACTIVE' and ra.is_required and ra.supervisor_id = v_sup
          and not exists (
            select 1 from public.report_submissions rs
            where rs.assignment_id = ra.id and rs.status in ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED')
          )
      ),
      'overdue_reports', (
        select count(*)
        from public.report_assignments ra
        join public.report_template_versions rtv on rtv.id = ra.template_version_id
        where ra.status = 'ACTIVE' and ra.is_required and ra.supervisor_id = v_sup
          and ra.due_at is not null and ra.due_at < now() and not rtv.is_historical_deadline
          and not exists (
            select 1 from public.report_submissions rs
            where rs.assignment_id = ra.id and rs.status in ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED')
          )
      ),
      'awaiting_review', (
        select count(*) from public.progress_reports pr
        where private.is_placement_supervisor(pr.placement_id) and pr.status in ('SUBMITTED', 'UNDER_REVIEW')
      ),
      'accepted_reports', (
        (select count(*) from public.report_submissions where supervisor_id = v_sup and status = 'ACCEPTED')
        + (select count(*) from public.progress_reports pr where private.is_placement_supervisor(pr.placement_id) and pr.status = 'ACCEPTED')
      ),
      'correction_required', (
        (select count(*) from public.report_submissions where supervisor_id = v_sup and status = 'CORRECTION_REQUIRED')
        + (select count(*) from public.progress_reports pr where private.is_placement_supervisor(pr.placement_id) and pr.status = 'CORRECTION_REQUIRED')
      ),
      'career_fair_reports', 0,
      'supervisor_reports', (
        select count(*) from public.report_submissions rs
        join public.report_template_versions rtv on rtv.id = rs.template_version_id
        join public.report_templates rt on rt.id = rtv.template_id
        where rs.supervisor_id = v_sup and rt.category in ('ACADEMIC_SUPERVISOR', 'INTERNSHIP_VISITATION')
      )
    );
  end if;

  if v_student is not null then
    return jsonb_build_object(
      'scope', 'student',
      'required_reports', (
        select count(*) from public.report_assignments ra
        where ra.status = 'ACTIVE' and ra.is_required and ra.student_id = v_student
      ),
      'submitted_reports', (
        (select count(*) from public.report_submissions where student_id = v_student and status in ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED'))
        + (select count(*) from public.progress_reports where student_id = v_student and status in ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED'))
      ),
      'outstanding_reports', (
        select count(*)
        from public.report_assignments ra
        where ra.status = 'ACTIVE' and ra.is_required and ra.student_id = v_student
          and not exists (
            select 1 from public.report_submissions rs
            where rs.assignment_id = ra.id and rs.status in ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED')
          )
      ),
      'overdue_reports', (
        select count(*)
        from public.report_assignments ra
        join public.report_template_versions rtv on rtv.id = ra.template_version_id
        where ra.status = 'ACTIVE' and ra.is_required and ra.student_id = v_student
          and ra.due_at is not null and ra.due_at < now() and not rtv.is_historical_deadline
          and not exists (
            select 1 from public.report_submissions rs
            where rs.assignment_id = ra.id and rs.status in ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED')
          )
      ),
      'awaiting_review', (
        (select count(*) from public.report_submissions where student_id = v_student and status in ('SUBMITTED', 'UNDER_REVIEW'))
        + (select count(*) from public.progress_reports where student_id = v_student and status in ('SUBMITTED', 'UNDER_REVIEW'))
      ),
      'accepted_reports', (
        (select count(*) from public.report_submissions where student_id = v_student and status = 'ACCEPTED')
        + (select count(*) from public.progress_reports where student_id = v_student and status = 'ACCEPTED')
      ),
      'correction_required', (
        (select count(*) from public.report_submissions where student_id = v_student and status = 'CORRECTION_REQUIRED')
        + (select count(*) from public.progress_reports where student_id = v_student and status = 'CORRECTION_REQUIRED')
      ),
      'career_fair_reports', (
        select count(*) from public.report_submissions rs
        join public.report_template_versions rtv on rtv.id = rs.template_version_id
        join public.report_templates rt on rt.id = rtv.template_id
        where rs.student_id = v_student and rt.category = 'CAREER_FAIR'
      ),
      'supervisor_reports', 0
    );
  end if;

  return jsonb_build_object(
    'scope', 'other',
    'required_reports', 0, 'submitted_reports', 0, 'outstanding_reports', 0,
    'overdue_reports', 0, 'awaiting_review', 0, 'accepted_reports', 0,
    'correction_required', 0, 'career_fair_reports', 0, 'supervisor_reports', 0
  );
end;
$$;

-- Extend get_management_statistics() with aggregate official report metrics (no PII exposure)
create or replace function public.get_management_statistics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_total_placements integer;
  v_completed_placements integer;
begin
  if not (private.has_role('management') or private.has_role('coordinator') or private.has_role('admin')) then
    raise exception 'Permission denied: management, coordinator or admin role required' using errcode = '42501';
  end if;

  select count(*) filter (where status <> 'CANCELLED'),
         count(*) filter (where status = 'COMPLETED')
  into v_total_placements, v_completed_placements
  from public.placements;

  return jsonb_build_object(
    'total_participating_students', (select count(*) from public.student_profiles),
    'total_applications', (select count(*) from public.internship_applications where status <> 'DRAFT'),
    'approved_applications', (select count(*) from public.internship_applications where status = 'APPROVED'),
    'active_internships', (select count(*) from public.placements where status = 'ACTIVE'),
    'completed_internships', v_completed_placements,
    'total_placements', v_total_placements,
    'completion_rate', case when v_total_placements > 0
      then round((v_completed_placements::numeric / v_total_placements::numeric) * 100, 1)
      else 0 end,
    'average_final_score', (
      select round(avg(final_score), 1) from public.assessments where status = 'FINALIZED' and final_score is not null
    ),
    'average_host_rating', (
      select round(avg(overall_rating), 2) from public.host_evaluations
    ),
    'total_verified_hours', (
      select coalesce(sum(hours_worked), 0) from public.progress_reports where status = 'ACCEPTED'
    ),
    'partner_organizations', (
      select count(*) from public.host_organizations where is_active
    ),
    'official_reports_summary', jsonb_build_object(
      'required_assignments', (select count(*) from public.report_assignments where status = 'ACTIVE' and is_required),
      'submitted_official_reports', (select count(*) from public.report_submissions where status in ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED')),
      'awaiting_review_official', (select count(*) from public.report_submissions where status in ('SUBMITTED', 'UNDER_REVIEW')),
      'accepted_official_reports', (select count(*) from public.report_submissions where status = 'ACCEPTED'),
      'correction_required_official', (select count(*) from public.report_submissions where status = 'CORRECTION_REQUIRED'),
      'outstanding_official_reports', (
        select count(*) from public.report_assignments ra
        where ra.status = 'ACTIVE' and ra.is_required
          and not exists (
            select 1 from public.report_submissions rs
            where rs.assignment_id = ra.id and rs.status in ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED')
          )
      ),
      'overdue_official_reports', (
        select count(*) from public.report_assignments ra
        join public.report_template_versions rtv on rtv.id = ra.template_version_id
        where ra.status = 'ACTIVE' and ra.is_required
          and ra.due_at is not null and ra.due_at < now() and not rtv.is_historical_deadline
          and not exists (
            select 1 from public.report_submissions rs
            where rs.assignment_id = ra.id and rs.status in ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED')
          )
      ),
      'career_fair_submitted', (
        select count(*) from public.report_submissions rs
        join public.report_template_versions rtv on rtv.id = rs.template_version_id
        join public.report_templates rt on rt.id = rtv.template_id
        where rt.category = 'CAREER_FAIR' and rs.status in ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED')
      ),
      'supervisor_reports_submitted', (
        select count(*) from public.report_submissions rs
        join public.report_template_versions rtv on rtv.id = rs.template_version_id
        join public.report_templates rt on rt.id = rtv.template_id
        where rt.category in ('ACADEMIC_SUPERVISOR', 'INTERNSHIP_VISITATION') and rs.status in ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED')
      )
    ),
    'by_faculty', coalesce((
      select jsonb_agg(row_to_json(f))
      from (
        select
          sp.faculty,
          count(distinct sp.id) as students,
          count(distinct a.id) filter (where a.status <> 'DRAFT') as applications,
          count(distinct p.id) filter (where p.status = 'ACTIVE') as active_placements,
          count(distinct p.id) filter (where p.status = 'COMPLETED') as completed_placements,
          round(avg(ass.final_score) filter (where ass.status = 'FINALIZED'), 1) as avg_score
        from public.student_profiles sp
        left join public.internship_applications a on a.student_id = sp.id
        left join public.placements p on p.student_id = sp.id and p.status <> 'CANCELLED'
        left join public.assessments ass on ass.placement_id = p.id
        group by sp.faculty
        order by students desc, sp.faculty
      ) f
    ), '[]'::jsonb),
    'by_industry', coalesce((
      select jsonb_agg(row_to_json(ind))
      from (
        select
          ho.industry,
          count(distinct ho.id) as organizations,
          count(distinct p.id) filter (where p.status <> 'CANCELLED') as placements,
          count(distinct p.id) filter (where p.status = 'ACTIVE') as active,
          count(distinct p.id) filter (where p.status = 'COMPLETED') as completed
        from public.host_organizations ho
        left join public.placements p on p.organization_id = ho.id
        where ho.is_active
        group by ho.industry
        order by placements desc, ho.industry
      ) ind
    ), '[]'::jsonb),
    'placement_status_breakdown', coalesce((
      select jsonb_agg(row_to_json(s))
      from (
        select status::text as status, count(*) as count
        from public.placements
        group by status
        order by status
      ) s
    ), '[]'::jsonb),
    'application_status_breakdown', coalesce((
      select jsonb_agg(row_to_json(s))
      from (
        select status::text as status, count(*) as count
        from public.internship_applications
        group by status
        order by status
      ) s
    ), '[]'::jsonb),
    'assessment_summaries', coalesce((
      select jsonb_agg(row_to_json(t))
      from (
        select
          sp.faculty,
          sp.programme,
          ho.name as organization_name,
          cr.status::text as completion_status,
          cr.accepted_reports,
          cr.total_hours,
          cr.host_evaluation_received,
          cr.final_score,
          cr.decided_at
        from public.completion_records cr
        join public.student_profiles sp on sp.id = cr.student_id
        join public.placements pl on pl.id = cr.placement_id
        join public.host_organizations ho on ho.id = pl.organization_id
        order by cr.updated_at desc
      ) t
    ), '[]'::jsonb)
  );
end;
$$;

-- Strict Function ACL: revoke PUBLIC/anon execute and grant only to authenticated, service_role
revoke execute on function
  public.coordinator_upsert_report_template(uuid, text, public.report_category, public.report_audience, text, text, boolean, text, text, text, text, text, timestamptz, boolean, boolean, text, jsonb, text, text, text, boolean),
  public.coordinator_archive_report_template(uuid),
  public.coordinator_assign_report_template(uuid, text, uuid, uuid, uuid, timestamptz, boolean),
  public.student_save_report_submission(uuid, uuid, uuid, uuid, jsonb, boolean, text),
  public.student_submit_report_submission(uuid, boolean, text),
  public.supervisor_save_report_submission(uuid, uuid, uuid, uuid, jsonb, boolean, text),
  public.supervisor_submit_report_submission(uuid, boolean, text),
  public.reviewer_start_report_submission_review(uuid),
  public.reviewer_decide_report_submission(uuid, public.report_status, text),
  public.register_report_attachment(uuid, uuid, text, text, text, text, bigint),
  public.get_reporting_dashboard_metrics()
from public, anon;

grant execute on function
  public.coordinator_upsert_report_template(uuid, text, public.report_category, public.report_audience, text, text, boolean, text, text, text, text, text, timestamptz, boolean, boolean, text, jsonb, text, text, text, boolean),
  public.coordinator_archive_report_template(uuid),
  public.coordinator_assign_report_template(uuid, text, uuid, uuid, uuid, timestamptz, boolean),
  public.student_save_report_submission(uuid, uuid, uuid, uuid, jsonb, boolean, text),
  public.student_submit_report_submission(uuid, boolean, text),
  public.supervisor_save_report_submission(uuid, uuid, uuid, uuid, jsonb, boolean, text),
  public.supervisor_submit_report_submission(uuid, boolean, text),
  public.reviewer_start_report_submission_review(uuid),
  public.reviewer_decide_report_submission(uuid, public.report_status, text),
  public.register_report_attachment(uuid, uuid, text, text, text, text, bigint),
  public.get_reporting_dashboard_metrics()
to authenticated, service_role;
