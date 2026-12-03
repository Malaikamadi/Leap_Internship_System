-- =============================================================================
-- Migration 10: Class Management, Class-Based Student Eligibility &
-- Hybrid Personal-Email Student Account Activation
-- Limkokwing University of Creative Technology — Sierra Leone
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Academic Classes & Class Supervisor Assignments
--    (Distinct from internship placement supervisor_assignments)
-- ---------------------------------------------------------------------------
create table if not exists public.academic_classes (
  id                  uuid primary key default gen_random_uuid(),
  class_code          text not null unique
    check (class_code = upper(trim(class_code)) and char_length(class_code) between 3 and 60),
  class_name          text not null
    check (char_length(trim(class_name)) between 3 and 160),
  faculty             text not null
    check (char_length(trim(faculty)) between 2 and 160),
  department          text
    check (department is null or char_length(trim(department)) <= 160),
  programme           text not null
    check (char_length(trim(programme)) between 2 and 180),
  academic_level      smallint not null check (academic_level between 1 and 6),
  semester            smallint not null check (semester between 1 and 12),
  academic_year       text not null check (academic_year ~ '^[0-9]{4}/[0-9]{4}$'),
  class_group         text not null default 'DEFAULT'
    check (char_length(trim(class_group)) between 1 and 30),
  status              text not null default 'ACTIVE'
    check (status in ('ACTIVE', 'ARCHIVED')),
  internship_eligible boolean not null default true,
  created_by          uuid references public.profiles (id) on delete set null,
  archived_at         timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create unique index if not exists academic_classes_cohort_unique_idx
  on public.academic_classes (
    lower(trim(programme)),
    academic_level,
    semester,
    academic_year,
    upper(trim(class_group))
  );

create index if not exists academic_classes_status_year_idx
  on public.academic_classes (status, academic_year, faculty);

drop trigger if exists academic_classes_updated_at on public.academic_classes;
create trigger academic_classes_updated_at
  before update on public.academic_classes
  for each row execute function public.set_updated_at();

create table if not exists public.class_supervisor_assignments (
  id            uuid primary key default gen_random_uuid(),
  class_id      uuid not null references public.academic_classes (id) on delete cascade,
  supervisor_id uuid not null references public.academic_supervisors (id) on delete cascade,
  is_active     boolean not null default true,
  assigned_by   uuid references public.profiles (id) on delete set null,
  assigned_at   timestamptz not null default now(),
  revoked_at    timestamptz
);

create unique index if not exists class_supervisor_active_unique_idx
  on public.class_supervisor_assignments (class_id, supervisor_id)
  where is_active;

create index if not exists class_supervisor_sup_idx
  on public.class_supervisor_assignments (supervisor_id, is_active);

-- ---------------------------------------------------------------------------
-- 2. Canonical Student Identities, Class Enrolments & Import Audit Tables
-- ---------------------------------------------------------------------------
create table if not exists public.student_identities (
  id                            uuid primary key default gen_random_uuid(),
  student_number                text not null unique
    check (
      student_number = upper(trim(student_number))
      and student_number ~ '^[A-Z0-9][A-Z0-9-]{2,39}$'
    ),
  full_name                     text not null
    check (char_length(trim(full_name)) between 2 and 120),
  personal_email                text
    check (
      personal_email is null
      or (
        personal_email = lower(trim(personal_email))
        and personal_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
      )
    ),
  activation_status             text not null default 'NOT_ACTIVATED'
    check (activation_status in (
      'NOT_ACTIVATED',
      'INVITATION_ISSUED',
      'PENDING_EMAIL_VERIFICATION',
      'VERIFIED',
      'SUSPENDED'
    )),
  auth_user_id                  uuid unique references public.profiles (id) on delete set null,
  activated_at                  timestamptz,
  suspended_at                  timestamptz,
  legacy_registry_id            uuid unique references private.university_student_registry (id) on delete set null,
  identity_correction_requested boolean not null default false,
  identity_correction_notes     text check (identity_correction_notes is null or char_length(identity_correction_notes) <= 1000),
  created_by                    uuid references public.profiles (id) on delete set null,
  created_at                    timestamptz not null default now(),
  updated_at                    timestamptz not null default now()
);

create unique index if not exists student_identities_email_unique_idx
  on public.student_identities (lower(personal_email))
  where personal_email is not null;

create or replace function private.normalize_student_identity_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.student_number := upper(trim(new.student_number));
  new.full_name := trim(new.full_name);
  if new.personal_email is not null then
    new.personal_email := nullif(lower(trim(new.personal_email)), '');
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists student_identities_normalize on public.student_identities;
create trigger student_identities_normalize
  before insert or update on public.student_identities
  for each row execute function private.normalize_student_identity_row();

create table if not exists public.class_list_imports (
  id             uuid primary key default gen_random_uuid(),
  class_id       uuid not null references public.academic_classes (id) on delete cascade,
  uploaded_by    uuid references public.profiles (id) on delete set null,
  file_name      text not null check (char_length(file_name) between 1 and 255),
  file_type      text not null check (file_type in ('CSV', 'XLSX', 'MANUAL')),
  total_rows     integer not null default 0 check (total_rows >= 0),
  imported_count integer not null default 0 check (imported_count >= 0),
  skipped_count  integer not null default 0 check (skipped_count >= 0),
  error_count    integer not null default 0 check (error_count >= 0),
  status         text not null default 'COMPLETED' check (status in ('COMPLETED', 'PARTIAL', 'FAILED')),
  summary        jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now()
);

create index if not exists class_list_imports_class_idx
  on public.class_list_imports (class_id, created_at desc);

create table if not exists public.class_list_import_errors (
  id                 uuid primary key default gen_random_uuid(),
  import_id          uuid not null references public.class_list_imports (id) on delete cascade,
  row_number         integer not null,
  student_number_raw text,
  full_name_raw      text,
  email_raw          text,
  error_code         text not null,
  error_message      text not null,
  created_at         timestamptz not null default now()
);

create index if not exists class_list_import_errors_imp_idx
  on public.class_list_import_errors (import_id, row_number);

create table if not exists public.class_enrolments (
  id                  uuid primary key default gen_random_uuid(),
  class_id            uuid not null references public.academic_classes (id) on delete cascade,
  student_identity_id uuid not null references public.student_identities (id) on delete cascade,
  enrolment_status    text not null default 'ENROLLED'
    check (enrolment_status in ('ENROLLED', 'COMPLETED', 'WITHDRAWN', 'DEFERRED')),
  internship_eligible boolean not null default true,
  import_id           uuid references public.class_list_imports (id) on delete set null,
  enrolled_by         uuid references public.profiles (id) on delete set null,
  enrolled_at         timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (class_id, student_identity_id)
);

create index if not exists class_enrolments_identity_idx
  on public.class_enrolments (student_identity_id, enrolled_at desc);

create index if not exists class_enrolments_class_idx
  on public.class_enrolments (class_id, enrolment_status);

drop trigger if exists class_enrolments_updated_at on public.class_enrolments;
create trigger class_enrolments_updated_at
  before update on public.class_enrolments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Private Activation Token Ledger & Rate-Limit Log (Hashed Tokens Only)
-- ---------------------------------------------------------------------------
create table if not exists private.student_activation_tokens (
  id                   uuid primary key default gen_random_uuid(),
  student_identity_id  uuid not null references public.student_identities (id) on delete cascade,
  class_id             uuid references public.academic_classes (id) on delete set null,
  token_type           text not null check (token_type in ('INVITATION_LINK', 'ACTIVATION_CODE')),
  token_hash           text not null unique,
  target_email         text,
  issued_by            uuid references public.profiles (id) on delete set null,
  expires_at           timestamptz not null,
  revoked_at           timestamptz,
  revoked_reason       text,
  consumed_at          timestamptz,
  consumed_by_user_id  uuid references auth.users (id) on delete set null,
  created_at           timestamptz not null default now()
);

create index if not exists student_activation_tokens_identity_idx
  on private.student_activation_tokens (student_identity_id, created_at desc);

alter table private.student_activation_tokens enable row level security;
revoke all on table private.student_activation_tokens from public, anon, authenticated;

create table if not exists private.student_activation_attempts (
  id                   uuid primary key default gen_random_uuid(),
  student_identity_id  uuid references public.student_identities (id) on delete set null,
  student_number_input text not null,
  email_input          text not null,
  attempt_status       text not null
    check (attempt_status in (
      'PRECHECK_PASSED',
      'VERIFIED',
      'REJECTED_NOT_FOUND',
      'REJECTED_INVALID_TOKEN',
      'REJECTED_EXPIRED_TOKEN',
      'REJECTED_EMAIL_MISMATCH',
      'REJECTED_EMAIL_IN_USE',
      'REJECTED_INELIGIBLE',
      'REJECTED_ALREADY_CLAIMED',
      'REJECTED_RATE_LIMITED'
    )),
  created_at           timestamptz not null default now()
);

create index if not exists student_activation_attempts_lookup_idx
  on private.student_activation_attempts (upper(student_number_input), lower(email_input), created_at desc);

alter table private.student_activation_attempts enable row level security;
revoke all on table private.student_activation_attempts from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Extend student_profiles & Private Storage Bucket for Student CVs/Docs
-- ---------------------------------------------------------------------------
alter table public.student_profiles
  add column if not exists student_identity_id uuid unique
    references public.student_identities (id) on delete restrict,
  add column if not exists residential_address text
    check (residential_address is null or char_length(residential_address) <= 300),
  add column if not exists career_interests text
    check (career_interests is null or char_length(career_interests) <= 500),
  add column if not exists cv_storage_path text,
  add column if not exists cv_file_name text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'student-documents',
  'student-documents',
  false,
  10485760,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists student_documents_bucket_select on storage.objects;
create policy student_documents_bucket_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'student-documents'
    and (
      owner = (select auth.uid())
      or (select private.is_staff())
    )
  );

drop policy if exists student_documents_bucket_insert on storage.objects;
create policy student_documents_bucket_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'student-documents'
    and (select private.has_role('student'))
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists student_documents_bucket_delete on storage.objects;
create policy student_documents_bucket_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'student-documents'
    and owner = (select auth.uid())
  );

-- Update student_profiles column-lock trigger to also lock student_identity_id
create or replace function private.lock_authoritative_student_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not private.is_staff() then
    if tg_op = 'UPDATE' then
      if new.student_number is distinct from old.student_number
         or new.faculty is distinct from old.faculty
         or new.programme is distinct from old.programme
         or new.year_of_study is distinct from old.year_of_study
         or new.semester is distinct from old.semester
         or new.gpa is distinct from old.gpa
         or new.credits_completed is distinct from old.credits_completed
         or new.registry_id is distinct from old.registry_id
         or new.registry_verified_at is distinct from old.registry_verified_at
         or new.student_identity_id is distinct from old.student_identity_id then
        raise exception 'Verified academic information cannot be modified by students.'
          using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end;
$$;

-- Extend update_my_profile with residential_address and career_interests
create or replace function public.update_my_profile(
  p_full_name text,
  p_phone text,
  p_skills text default null,
  p_emergency_contact text default null,
  p_residential_address text default null,
  p_career_interests text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if not private.is_active_user() then
    raise exception 'Permission denied' using errcode = '42501';
  end if;
  if p_full_name is null or char_length(trim(p_full_name)) < 2 then
    raise exception 'Full name must be at least 2 characters' using errcode = 'P0001';
  end if;

  update public.profiles
  set full_name = trim(p_full_name),
      phone = nullif(trim(p_phone), '')
  where id = v_uid;

  if private.has_role('student') then
    update public.student_profiles
    set skills = nullif(trim(p_skills), ''),
        emergency_contact = nullif(trim(p_emergency_contact), ''),
        residential_address = coalesce(nullif(trim(p_residential_address), ''), residential_address),
        career_interests = coalesce(nullif(trim(p_career_interests), ''), career_interests)
    where user_id = v_uid;
  end if;

  perform private.log_audit('PROFILE_UPDATED', 'profiles', v_uid::text);
end;
$$;

create or replace function public.update_my_student_cv(
  p_storage_path text,
  p_file_name text
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_student uuid := private.current_student_id();
begin
  if v_student is null then
    raise exception 'Only verified active students can update their CV' using errcode = '42501';
  end if;
  if p_storage_path is not null and split_part(p_storage_path, '/', 1) <> auth.uid()::text then
    raise exception 'Invalid document path ownership' using errcode = '42501';
  end if;

  update public.student_profiles
  set cv_storage_path = nullif(trim(p_storage_path), ''),
      cv_file_name = nullif(trim(p_file_name), '')
  where id = v_student;

  perform private.log_audit('STUDENT_CV_UPDATED', 'student_profiles', v_student::text);
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Authorization Helpers & Default-Deny RLS Policies
-- ---------------------------------------------------------------------------
create or replace function private.is_class_supervisor(p_class_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.class_supervisor_assignments csa
    where csa.class_id = p_class_id
      and csa.is_active
      and csa.supervisor_id = private.current_supervisor_id()
  );
$$;

create or replace function private.can_access_student_identity(p_identity_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select
    private.is_staff()
    or exists (
      select 1 from public.student_identities si
      where si.id = p_identity_id and si.auth_user_id = auth.uid()
    )
    or exists (
      select 1
      from public.class_enrolments ce
      join public.class_supervisor_assignments csa on csa.class_id = ce.class_id
      where ce.student_identity_id = p_identity_id
        and csa.is_active
        and csa.supervisor_id = private.current_supervisor_id()
    );
$$;

create or replace function private.current_student_id()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select sp.id
  from public.student_profiles sp
  left join public.student_identities si on si.id = sp.student_identity_id
  left join private.university_student_registry r on r.id = sp.registry_id
  where sp.user_id = auth.uid()
    and private.has_role('student')
    and (
      (si.id is not null and si.auth_user_id = auth.uid() and si.activation_status = 'VERIFIED')
      or (
        si.id is null
        and sp.registry_verified_at is not null
        and r.claimed_by_user_id = auth.uid()
        and r.enrollment_status = 'ENROLLED'
      )
    );
$$;

alter table public.academic_classes             enable row level security;
alter table public.class_supervisor_assignments enable row level security;
alter table public.student_identities           enable row level security;
alter table public.class_enrolments             enable row level security;
alter table public.class_list_imports           enable row level security;
alter table public.class_list_import_errors     enable row level security;

revoke all on table
  public.academic_classes,
  public.class_supervisor_assignments,
  public.student_identities,
  public.class_enrolments,
  public.class_list_imports,
  public.class_list_import_errors
from public, anon, authenticated;

grant select on table
  public.academic_classes,
  public.class_supervisor_assignments,
  public.student_identities,
  public.class_enrolments,
  public.class_list_imports,
  public.class_list_import_errors
to authenticated;

drop policy if exists academic_classes_select on public.academic_classes;
create policy academic_classes_select on public.academic_classes
  for select to authenticated
  using (
    (select private.is_staff())
    or (select private.is_class_supervisor(academic_classes.id))
    or exists (
      select 1
      from public.class_enrolments ce
      join public.student_identities si on si.id = ce.student_identity_id
      where ce.class_id = academic_classes.id and si.auth_user_id = (select auth.uid())
    )
  );

drop policy if exists class_supervisor_assignments_select on public.class_supervisor_assignments;
create policy class_supervisor_assignments_select on public.class_supervisor_assignments
  for select to authenticated
  using (
    (select private.is_staff())
    or supervisor_id = (select private.current_supervisor_id())
  );

drop policy if exists student_identities_select on public.student_identities;
create policy student_identities_select on public.student_identities
  for select to authenticated
  using ((select private.can_access_student_identity(id)));

drop policy if exists class_enrolments_select on public.class_enrolments;
create policy class_enrolments_select on public.class_enrolments
  for select to authenticated
  using (
    (select private.is_staff())
    or (select private.is_class_supervisor(class_id))
    or exists (
      select 1 from public.student_identities si
      where si.id = student_identity_id and si.auth_user_id = (select auth.uid())
    )
  );

drop policy if exists class_list_imports_select on public.class_list_imports;
create policy class_list_imports_select on public.class_list_imports
  for select to authenticated
  using (
    (select private.is_staff())
    or (select private.is_class_supervisor(class_id))
  );

drop policy if exists class_list_import_errors_select on public.class_list_import_errors;
create policy class_list_import_errors_select on public.class_list_import_errors
  for select to authenticated
  using (
    import_id in (select i.id from public.class_list_imports i)
  );

-- ---------------------------------------------------------------------------
-- 6. Coordinator Class Management RPCs
-- ---------------------------------------------------------------------------
create or replace function public.coordinator_upsert_academic_class(
  p_class_id uuid default null,
  p_class_code text default null,
  p_class_name text default null,
  p_faculty text default null,
  p_department text default null,
  p_programme text default null,
  p_academic_level smallint default 4,
  p_semester smallint default 8,
  p_academic_year text default '2026/2027',
  p_class_group text default 'DEFAULT',
  p_internship_eligible boolean default true,
  p_status text default 'ACTIVE'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_code text := upper(trim(coalesce(p_class_code, '')));
  v_name text := trim(coalesce(p_class_name, ''));
  v_group text := upper(coalesce(nullif(trim(p_class_group), ''), 'DEFAULT'));
begin
  if not private.has_role('coordinator') then
    raise exception 'Permission denied: LEAP Coordinator role required' using errcode = '42501';
  end if;

  if char_length(v_name) < 3 then
    raise exception 'Class name must be at least 3 characters' using errcode = 'P0001';
  end if;
  if p_faculty is null or char_length(trim(p_faculty)) < 2 then
    raise exception 'Faculty is required' using errcode = 'P0001';
  end if;
  if p_programme is null or char_length(trim(p_programme)) < 2 then
    raise exception 'Programme is required' using errcode = 'P0001';
  end if;
  if p_academic_year !~ '^[0-9]{4}/[0-9]{4}$' then
    raise exception 'Academic year must match YYYY/YYYY format' using errcode = 'P0001';
  end if;

  if p_class_id is null then
    if v_code = '' then
      v_code := upper(
        regexp_replace(left(p_programme, 6), '[^A-Za-z0-9]', '', 'g') ||
        '-Y' || p_academic_level::text ||
        '-S' || p_semester::text ||
        '-' || left(p_academic_year, 4) ||
        case when v_group <> 'DEFAULT' then '-' || regexp_replace(v_group, '[^A-Za-z0-9]', '', 'g') else '' end
      );
    end if;

    begin
      insert into public.academic_classes (
        class_code, class_name, faculty, department, programme,
        academic_level, semester, academic_year, class_group,
        internship_eligible, status, created_by
      ) values (
        v_code, v_name, trim(p_faculty), nullif(trim(p_department), ''), trim(p_programme),
        p_academic_level, p_semester, p_academic_year, v_group,
        coalesce(p_internship_eligible, true), coalesce(p_status, 'ACTIVE'), auth.uid()
      )
      returning id into v_id;
    exception when unique_violation then
      raise exception 'A class already exists for this programme, level, semester, academic year, and group (or class code).'
        using errcode = '23505';
    end;

    perform private.log_audit('ACADEMIC_CLASS_CREATED', 'academic_classes', v_id::text,
      jsonb_build_object('class_code', v_code, 'programme', trim(p_programme), 'academic_year', p_academic_year));
    return v_id;
  end if;

  update public.academic_classes set
    class_name          = v_name,
    faculty             = trim(p_faculty),
    department          = nullif(trim(p_department), ''),
    programme           = trim(p_programme),
    academic_level      = p_academic_level,
    semester            = p_semester,
    academic_year       = p_academic_year,
    class_group         = v_group,
    internship_eligible = coalesce(p_internship_eligible, internship_eligible),
    status              = coalesce(p_status, status),
    archived_at         = case when p_status = 'ARCHIVED' and archived_at is null then now()
                               when p_status = 'ACTIVE' then null
                               else archived_at end
  where id = p_class_id
  returning id into v_id;

  if v_id is null then
    raise exception 'Academic class not found' using errcode = 'P0002';
  end if;

  perform private.log_audit('ACADEMIC_CLASS_UPDATED', 'academic_classes', v_id::text,
    jsonb_build_object('status', p_status, 'internship_eligible', p_internship_eligible));
  return v_id;
end;
$$;

create or replace function public.coordinator_assign_class_supervisor(
  p_class_id uuid,
  p_supervisor_id uuid,
  p_replace_existing boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cls public.academic_classes;
  v_sup public.academic_supervisors;
  v_assign_id uuid;
begin
  if not private.has_role('coordinator') then
    raise exception 'Permission denied: LEAP Coordinator role required' using errcode = '42501';
  end if;

  select * into v_cls from public.academic_classes where id = p_class_id;
  if not found then
    raise exception 'Academic class not found' using errcode = 'P0002';
  end if;

  select * into v_sup from public.academic_supervisors where id = p_supervisor_id;
  if not found then
    raise exception 'Academic supervisor not found' using errcode = 'P0002';
  end if;

  if p_replace_existing then
    update public.class_supervisor_assignments
    set is_active = false, revoked_at = now()
    where class_id = p_class_id and is_active and supervisor_id <> p_supervisor_id;
  end if;

  insert into public.class_supervisor_assignments (class_id, supervisor_id, is_active, assigned_by)
  values (p_class_id, p_supervisor_id, true, auth.uid())
  on conflict (class_id, supervisor_id) where is_active do update
    set assigned_at = now(), assigned_by = auth.uid()
  returning id into v_assign_id;

  perform private.notify(
    v_sup.user_id,
    'class',
    'Assigned as Class Supervisor: ' || v_cls.class_name,
    'You have been assigned to manage student verification and class lists for ' || v_cls.class_name || ' (' || v_cls.academic_year || ').',
    '/app/supervisor/classes'
  );

  perform private.log_audit('CLASS_SUPERVISOR_ASSIGNED', 'class_supervisor_assignments', v_assign_id::text,
    jsonb_build_object('class_id', p_class_id, 'supervisor_id', p_supervisor_id));
  return v_assign_id;
end;
$$;

create or replace function public.coordinator_revoke_class_supervisor(
  p_class_id uuid,
  p_supervisor_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_role('coordinator') then
    raise exception 'Permission denied: LEAP Coordinator role required' using errcode = '42501';
  end if;

  update public.class_supervisor_assignments
  set is_active = false, revoked_at = now()
  where class_id = p_class_id and supervisor_id = p_supervisor_id and is_active;

  perform private.log_audit('CLASS_SUPERVISOR_REVOKED', 'academic_classes', p_class_id::text,
    jsonb_build_object('supervisor_id', p_supervisor_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Class List Validation, Import & Enrolment RPCs
-- ---------------------------------------------------------------------------
create or replace function public.supervisor_import_class_list(
  p_class_id uuid,
  p_file_name text,
  p_file_type text,
  p_rows jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cls public.academic_classes;
  v_is_coord boolean := private.has_role('coordinator');
  v_is_assigned boolean := private.is_class_supervisor(p_class_id);
  v_import_id uuid;
  v_row jsonb;
  v_idx integer := 0;
  v_total integer := 0;
  v_imported integer := 0;
  v_skipped integer := 0;
  v_errors integer := 0;
  v_seen_ids text[] := array[]::text[];
  v_raw_id text;
  v_raw_name text;
  v_raw_email text;
  v_norm_id text;
  v_norm_name text;
  v_norm_email text;
  v_ident public.student_identities;
  v_ident_id uuid;
  v_other_email_user uuid;
  v_err_code text;
  v_err_msg text;
  v_status text;
begin
  if not v_is_coord and not v_is_assigned then
    raise exception 'Permission denied: you are not assigned to this academic class' using errcode = '42501';
  end if;

  select * into v_cls from public.academic_classes where id = p_class_id;
  if not found then
    raise exception 'Academic class not found' using errcode = 'P0002';
  end if;
  if v_cls.status = 'ARCHIVED' then
    raise exception 'Cannot import students into an archived class' using errcode = 'P0001';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'Uploaded file contains no student rows' using errcode = 'P0001';
  end if;
  if p_file_type not in ('CSV', 'XLSX', 'MANUAL') then
    raise exception 'Unsupported file type: %. Only CSV, XLSX, or MANUAL entries are accepted.', p_file_type using errcode = 'P0001';
  end if;

  v_total := jsonb_array_length(p_rows);

  insert into public.class_list_imports (
    class_id, uploaded_by, file_name, file_type, total_rows, status
  ) values (
    p_class_id, auth.uid(), left(trim(p_file_name), 255), p_file_type, v_total, 'COMPLETED'
  ) returning id into v_import_id;

  for v_row in select * from jsonb_array_elements(p_rows)
  loop
    v_idx := v_idx + 1;
    v_raw_id := coalesce(v_row ->> 'student_number', '');
    v_raw_name := coalesce(v_row ->> 'full_name', '');
    v_raw_email := coalesce(v_row ->> 'personal_email', '');

    v_norm_id := upper(trim(v_raw_id));
    v_norm_name := trim(regexp_replace(v_raw_name, '\s+', ' ', 'g'));
    v_norm_email := nullif(lower(trim(v_raw_email)), '');
    v_err_code := null;
    v_err_msg := null;

    -- Validation checks
    if v_norm_id = '' or v_norm_id !~ '^[A-Z0-9][A-Z0-9-]{2,39}$' then
      v_err_code := 'INVALID_STUDENT_ID';
      v_err_msg := 'Student ID is missing or invalid (3-40 alphanumeric/hyphen characters required).';
    elsif char_length(v_norm_name) < 2 or char_length(v_norm_name) > 120 then
      v_err_code := 'INVALID_FULL_NAME';
      v_err_msg := 'Full Name must be between 2 and 120 characters.';
    elsif v_norm_email is not null and v_norm_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      v_err_code := 'INVALID_EMAIL';
      v_err_msg := 'Personal Email address format is invalid.';
    elsif v_norm_id = any(v_seen_ids) then
      v_err_code := 'DUPLICATE_IN_FILE';
      v_err_msg := 'Duplicate Student ID within the uploaded file.';
    end if;

    v_seen_ids := array_append(v_seen_ids, v_norm_id);

    if v_err_code is null then
      select * into v_ident
      from public.student_identities si
      where si.student_number = v_norm_id
      for update;

      if found then
        -- Protect against silently overwriting verified or conflicting student identities
        if lower(trim(v_ident.full_name)) <> lower(v_norm_name) then
          v_err_code := 'IDENTITY_NAME_CONFLICT';
          v_err_msg := 'Full Name conflicts with existing student record (' || v_ident.full_name || ').';
        elsif v_norm_email is not null
              and v_ident.personal_email is not null
              and v_ident.personal_email <> v_norm_email
              and v_ident.activation_status = 'VERIFIED' then
          v_err_code := 'VERIFIED_IDENTITY_EMAIL_CONFLICT';
          v_err_msg := 'Student already has a verified personal account email; use profile email change instead.';
        end if;
      end if;

      -- Ensure email is not claimed by a different identity or different existing account
      if v_err_code is null and v_norm_email is not null then
        if exists (
          select 1 from public.student_identities si2
          where lower(si2.personal_email) = v_norm_email
            and si2.student_number <> v_norm_id
        ) then
          v_err_code := 'EMAIL_OWNED_BY_OTHER_STUDENT';
          v_err_msg := 'Personal email is already linked to a different student identity.';
        else
          select p.id into v_other_email_user
          from public.profiles p
          where lower(p.email) = v_norm_email
          limit 1;

          if v_other_email_user is not null and (v_ident.auth_user_id is null or v_other_email_user <> v_ident.auth_user_id) then
            v_err_code := 'EMAIL_ALREADY_REGISTERED';
            v_err_msg := 'Email address is already associated with an existing user account.';
          end if;
        end if;
      end if;
    end if;

    if v_err_code is not null then
      v_errors := v_errors + 1;
      insert into public.class_list_import_errors (
        import_id, row_number, student_number_raw, full_name_raw, email_raw, error_code, error_message
      ) values (
        v_import_id, v_idx, v_raw_id, v_raw_name, v_raw_email, v_err_code, v_err_msg
      );
      continue;
    end if;

    -- Create or reuse canonical student_identity
    if v_ident.id is null then
      insert into public.student_identities (
        student_number, full_name, personal_email, activation_status, created_by
      ) values (
        v_norm_id, v_norm_name, v_norm_email, 'NOT_ACTIVATED', auth.uid()
      )
      returning id into v_ident_id;
    else
      v_ident_id := v_ident.id;
      -- Populate personal_email if not yet set and account not verified
      if v_ident.personal_email is null and v_norm_email is not null and v_ident.activation_status <> 'VERIFIED' then
        update public.student_identities
        set personal_email = v_norm_email
        where id = v_ident_id;
      end if;
    end if;

    -- Create class enrolment if not already enrolled in this class
    if exists (
      select 1 from public.class_enrolments ce
      where ce.class_id = p_class_id and ce.student_identity_id = v_ident_id
    ) then
      v_skipped := v_skipped + 1;
    else
      insert into public.class_enrolments (
        class_id, student_identity_id, enrolment_status, internship_eligible, import_id, enrolled_by
      ) values (
        p_class_id, v_ident_id, 'ENROLLED', v_cls.internship_eligible, v_import_id, auth.uid()
      );
      v_imported := v_imported + 1;

      -- If this existing student already has an activated profile (progression across semesters/years),
      -- update authoritative academic class metadata without creating a duplicate account
      if v_ident.auth_user_id is not null and v_cls.status = 'ACTIVE' then
        update public.student_profiles
        set faculty       = v_cls.faculty,
            programme     = v_cls.programme,
            year_of_study = v_cls.academic_level,
            semester      = v_cls.semester
        where user_id = v_ident.auth_user_id;

        perform private.notify(
          v_ident.auth_user_id,
          'class',
          'Enrolled in new class: ' || v_cls.class_name,
          'Your academic class enrolment has been updated to ' || v_cls.class_name || ' (' || v_cls.academic_year || ').',
          '/app/profile'
        );
      end if;
    end if;
  end loop;

  v_status := case
    when v_errors = 0 then 'COMPLETED'
    when v_imported > 0 or v_skipped > 0 then 'PARTIAL'
    else 'FAILED'
  end;

  update public.class_list_imports
  set imported_count = v_imported,
      skipped_count  = v_skipped,
      error_count    = v_errors,
      status         = v_status,
      summary        = jsonb_build_object(
        'class_name', v_cls.class_name,
        'academic_year', v_cls.academic_year,
        'imported', v_imported,
        'skipped', v_skipped,
        'errors', v_errors
      )
  where id = v_import_id;

  perform private.log_audit('CLASS_LIST_IMPORTED', 'class_list_imports', v_import_id::text,
    jsonb_build_object('class_id', p_class_id, 'total', v_total, 'imported', v_imported, 'skipped', v_skipped, 'errors', v_errors));

  if v_imported > 0 then
    perform private.notify_role(
      'coordinator',
      'class',
      'Class list imported: ' || v_cls.class_name,
      v_imported || ' student(s) imported into ' || v_cls.class_name || ' (' || v_errors || ' errors).',
      '/app/coordinator/classes'
    );
  end if;

  return jsonb_build_object(
    'import_id', v_import_id,
    'status', v_status,
    'total_rows', v_total,
    'imported_count', v_imported,
    'skipped_count', v_skipped,
    'error_count', v_errors
  );
end;
$$;

create or replace function public.supervisor_add_class_student(
  p_class_id uuid,
  p_student_number text,
  p_full_name text,
  p_personal_email text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  return public.supervisor_import_class_list(
    p_class_id,
    'manual-entry',
    'MANUAL',
    jsonb_build_array(
      jsonb_build_object(
        'student_number', p_student_number,
        'full_name', p_full_name,
        'personal_email', p_personal_email
      )
    )
  );
end;
$$;

create or replace function public.supervisor_request_identity_correction(
  p_student_identity_id uuid,
  p_class_id uuid,
  p_notes text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_si public.student_identities;
begin
  if not private.has_role('coordinator') and not private.is_class_supervisor(p_class_id) then
    raise exception 'Permission denied' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.class_enrolments ce
    where ce.class_id = p_class_id and ce.student_identity_id = p_student_identity_id
  ) then
    raise exception 'Student is not enrolled in this class' using errcode = 'P0002';
  end if;
  if p_notes is null or char_length(trim(p_notes)) < 5 then
    raise exception 'Correction description must be at least 5 characters' using errcode = 'P0001';
  end if;

  select * into v_si from public.student_identities where id = p_student_identity_id for update;
  update public.student_identities
  set identity_correction_requested = true,
      identity_correction_notes = trim(p_notes)
  where id = p_student_identity_id;

  perform private.notify_role(
    'coordinator',
    'class',
    'Student identity correction requested: ' || v_si.student_number,
    trim(p_notes),
    '/app/coordinator/classes'
  );
  perform private.log_audit('STUDENT_IDENTITY_CORRECTION_REQUESTED', 'student_identities', p_student_identity_id::text,
    jsonb_build_object('class_id', p_class_id, 'notes', trim(p_notes)));
end;
$$;

create or replace function public.coordinator_resolve_student_identity(
  p_student_identity_id uuid,
  p_full_name text default null,
  p_personal_email text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_si public.student_identities;
  v_email text := nullif(lower(trim(coalesce(p_personal_email, ''))), '');
begin
  if not private.has_role('coordinator') then
    raise exception 'Permission denied: LEAP Coordinator role required' using errcode = '42501';
  end if;
  select * into v_si from public.student_identities where id = p_student_identity_id for update;
  if not found then
    raise exception 'Student identity not found' using errcode = 'P0002';
  end if;

  if v_si.activation_status = 'VERIFIED' and v_email is not null and v_email <> v_si.personal_email then
    raise exception 'Verified account email must be changed by the account owner with email confirmation' using errcode = 'P0001';
  end if;

  update public.student_identities
  set full_name = coalesce(nullif(trim(p_full_name), ''), full_name),
      personal_email = case when p_personal_email is not null then v_email else personal_email end,
      identity_correction_requested = false,
      identity_correction_notes = null
  where id = p_student_identity_id;

  if v_si.auth_user_id is not null and p_full_name is not null then
    update public.profiles set full_name = trim(p_full_name) where id = v_si.auth_user_id;
  end if;

  perform private.log_audit('STUDENT_IDENTITY_RESOLVED', 'student_identities', p_student_identity_id::text);
end;
$$;

create or replace function public.coordinator_set_enrolment_eligibility(
  p_enrolment_id uuid,
  p_internship_eligible boolean,
  p_enrolment_status text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_role('coordinator') then
    raise exception 'Permission denied: LEAP Coordinator role required' using errcode = '42501';
  end if;

  update public.class_enrolments
  set internship_eligible = coalesce(p_internship_eligible, internship_eligible),
      enrolment_status    = coalesce(p_enrolment_status, enrolment_status)
  where id = p_enrolment_id;

  if not found then
    raise exception 'Class enrolment not found' using errcode = 'P0002';
  end if;

  perform private.log_audit('CLASS_ENROLMENT_UPDATED', 'class_enrolments', p_enrolment_id::text,
    jsonb_build_object('internship_eligible', p_internship_eligible, 'enrolment_status', p_enrolment_status));
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Hybrid Student Account Activation Token Management & Auth Integration
-- ---------------------------------------------------------------------------
create or replace function public.supervisor_issue_student_activation(
  p_student_identity_id uuid,
  p_class_id uuid,
  p_mode text default 'ACTIVATION_CODE',
  p_expiry_hours integer default 168
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_si public.student_identities;
  v_is_coord boolean := private.has_role('coordinator');
  v_is_assigned boolean := private.is_class_supervisor(p_class_id);
  v_raw_secret text;
  v_norm_secret text;
  v_hash text;
  v_chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_i integer;
  v_code text := '';
  v_expires_at timestamptz;
  v_token_id uuid;
begin
  if not v_is_coord and not v_is_assigned then
    raise exception 'Permission denied: you are not assigned to this class' using errcode = '42501';
  end if;

  if p_mode not in ('INVITATION_LINK', 'ACTIVATION_CODE') then
    raise exception 'Invalid activation mode: %', p_mode using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.class_enrolments ce
    where ce.class_id = p_class_id
      and ce.student_identity_id = p_student_identity_id
      and ce.enrolment_status = 'ENROLLED'
  ) then
    raise exception 'Student does not hold an active ENROLLED record in this class' using errcode = 'P0001';
  end if;

  select * into v_si from public.student_identities where id = p_student_identity_id for update;
  if not found then
    raise exception 'Student identity not found' using errcode = 'P0002';
  end if;
  if v_si.activation_status = 'VERIFIED' then
    raise exception 'Student account is already verified and active' using errcode = 'P0001';
  end if;
  if v_si.activation_status = 'SUSPENDED' then
    raise exception 'Student activation is currently suspended' using errcode = 'P0001';
  end if;

  if p_mode = 'INVITATION_LINK' and v_si.personal_email is null then
    raise exception 'Cannot issue an email invitation without a personal email address. Use Activation Code mode instead.'
      using errcode = 'P0001';
  end if;

  -- Revoke any existing active tokens for this student identity
  update private.student_activation_tokens
  set revoked_at = now(),
      revoked_reason = 'Superseded by reissued activation token'
  where student_identity_id = p_student_identity_id
    and consumed_at is null
    and revoked_at is null;

  v_expires_at := now() + make_interval(hours => greatest(1, least(coalesce(p_expiry_hours, 168), 720)));

  if p_mode = 'INVITATION_LINK' then
    v_raw_secret := encode(extensions.gen_random_bytes(24), 'hex');
    v_norm_secret := v_raw_secret;
  else
    -- Cryptographically random 8-character code formatted as LEAP-XXXX-YYYY
    v_bytes := extensions.gen_random_bytes(8);
    for v_i in 0..7 loop
      v_code := v_code || substr(v_chars, (get_byte(v_bytes, v_i) % length(v_chars)) + 1, 1);
    end loop;
    v_raw_secret := 'LEAP-' || substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4);
    v_norm_secret := 'LEAP' || v_code;
  end if;

  v_hash := encode(extensions.digest(v_norm_secret::bytea, 'sha256'), 'hex');

  insert into private.student_activation_tokens (
    student_identity_id, class_id, token_type, token_hash, target_email, issued_by, expires_at
  ) values (
    p_student_identity_id, p_class_id, p_mode, v_hash,
    case when p_mode = 'INVITATION_LINK' then v_si.personal_email else null end,
    auth.uid(), v_expires_at
  )
  returning id into v_token_id;

  update public.student_identities
  set activation_status = 'INVITATION_ISSUED'
  where id = p_student_identity_id
    and activation_status in ('NOT_ACTIVATED', 'INVITATION_ISSUED');

  perform private.log_audit('STUDENT_ACTIVATION_ISSUED', 'student_identities', p_student_identity_id::text,
    jsonb_build_object('mode', p_mode, 'class_id', p_class_id, 'token_id', v_token_id, 'expires_at', v_expires_at));

  return jsonb_build_object(
    'token_id', v_token_id,
    'mode', p_mode,
    'student_number', v_si.student_number,
    'target_email', v_si.personal_email,
    'secret_once', v_raw_secret,
    'invitation_path', case when p_mode = 'INVITATION_LINK' then '/register?invite=' || v_raw_secret else null end,
    'expires_at', v_expires_at
  );
end;
$$;

create or replace function public.supervisor_revoke_student_activation(
  p_student_identity_id uuid,
  p_class_id uuid,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_si public.student_identities;
begin
  if not private.has_role('coordinator') and not private.is_class_supervisor(p_class_id) then
    raise exception 'Permission denied' using errcode = '42501';
  end if;

  select * into v_si from public.student_identities where id = p_student_identity_id for update;
  if not found then
    raise exception 'Student identity not found' using errcode = 'P0002';
  end if;

  update private.student_activation_tokens
  set revoked_at = now(),
      revoked_reason = coalesce(nullif(trim(p_reason), ''), 'Revoked by supervisor/coordinator')
  where student_identity_id = p_student_identity_id
    and consumed_at is null
    and revoked_at is null;

  if v_si.activation_status = 'INVITATION_ISSUED' then
    update public.student_identities
    set activation_status = 'NOT_ACTIVATED'
    where id = p_student_identity_id;
  end if;

  perform private.log_audit('STUDENT_ACTIVATION_REVOKED', 'student_identities', p_student_identity_id::text,
    jsonb_build_object('class_id', p_class_id));
end;
$$;

create or replace function public.coordinator_set_student_activation_status(
  p_student_identity_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_si public.student_identities;
begin
  if not private.has_role('coordinator') and not private.has_role('admin') then
    raise exception 'Permission denied' using errcode = '42501';
  end if;
  if p_status not in ('SUSPENDED', 'VERIFIED', 'NOT_ACTIVATED') then
    raise exception 'Invalid activation status' using errcode = 'P0001';
  end if;

  select * into v_si from public.student_identities where id = p_student_identity_id for update;
  if not found then
    raise exception 'Student identity not found' using errcode = 'P0002';
  end if;

  update public.student_identities
  set activation_status = p_status,
      suspended_at      = case when p_status = 'SUSPENDED' then now() else null end
  where id = p_student_identity_id;

  if v_si.auth_user_id is not null then
    update public.profiles
    set is_active = (p_status = 'VERIFIED')
    where id = v_si.auth_user_id;
  end if;

  perform private.log_audit('STUDENT_ACTIVATION_STATUS_CHANGED', 'student_identities', p_student_identity_id::text,
    jsonb_build_object('status', p_status));
end;
$$;

-- Helper normalizing activation code or hex invitation token before SHA-256 hashing
create or replace function private.normalize_activation_secret(p_raw text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when trim(coalesce(p_raw, '')) ~ '^[0-9a-fA-F]{48}$' then lower(trim(p_raw))
    else upper(regexp_replace(trim(coalesce(p_raw, '')), '[^A-Za-z0-9]', '', 'g'))
  end;
$$;

-- Pre-signup candidate check (rate-limited, zero student/email enumeration)
create or replace function public.verify_student_activation_candidate(
  p_student_number text,
  p_email text,
  p_activation_secret text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_norm_id text := upper(trim(coalesce(p_student_number, '')));
  v_norm_email text := lower(trim(coalesce(p_email, '')));
  v_norm_secret text := private.normalize_activation_secret(p_activation_secret);
  v_hash text;
  v_recent_failures integer;
  v_si public.student_identities;
  v_tok private.student_activation_tokens;
  v_generic_error constant text :=
    'We could not verify your Student ID, activation credential, and email combination. Please confirm your details with your Class Supervisor.';
begin
  if v_norm_id = '' or v_norm_email = '' or v_norm_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' or v_norm_secret = '' then
    return jsonb_build_object('ok', false, 'error', v_generic_error);
  end if;

  select count(*) into v_recent_failures
  from private.student_activation_attempts saa
  where (upper(saa.student_number_input) = v_norm_id or lower(saa.email_input) = v_norm_email)
    and saa.attempt_status like 'REJECTED_%'
    and saa.created_at > (now() - interval '15 minutes');

  if v_recent_failures >= 5 then
    insert into private.student_activation_attempts (student_number_input, email_input, attempt_status)
    values (v_norm_id, v_norm_email, 'REJECTED_RATE_LIMITED');
    return jsonb_build_object(
      'ok', false,
      'rate_limited', true,
      'error', 'Too many unsuccessful verification attempts. Please wait 15 minutes or contact your Class Supervisor.'
    );
  end if;

  select * into v_si from public.student_identities where student_number = v_norm_id;
  if not found then
    insert into private.student_activation_attempts (student_number_input, email_input, attempt_status)
    values (v_norm_id, v_norm_email, 'REJECTED_NOT_FOUND');
    return jsonb_build_object('ok', false, 'error', v_generic_error);
  end if;

  if v_si.activation_status in ('VERIFIED', 'SUSPENDED') or v_si.auth_user_id is not null then
    insert into private.student_activation_attempts (student_identity_id, student_number_input, email_input, attempt_status)
    values (v_si.id, v_norm_id, v_norm_email, 'REJECTED_ALREADY_CLAIMED');
    return jsonb_build_object('ok', false, 'error', v_generic_error);
  end if;

  if not exists (
    select 1 from public.class_enrolments ce
    join public.academic_classes ac on ac.id = ce.class_id
    where ce.student_identity_id = v_si.id
      and ce.enrolment_status = 'ENROLLED'
      and ce.internship_eligible
      and ac.status = 'ACTIVE'
  ) then
    insert into private.student_activation_attempts (student_identity_id, student_number_input, email_input, attempt_status)
    values (v_si.id, v_norm_id, v_norm_email, 'REJECTED_INELIGIBLE');
    return jsonb_build_object('ok', false, 'error', v_generic_error);
  end if;

  v_hash := encode(extensions.digest(v_norm_secret::bytea, 'sha256'), 'hex');
  select * into v_tok
  from private.student_activation_tokens tok
  where tok.student_identity_id = v_si.id
    and tok.token_hash = v_hash
    and tok.revoked_at is null
    and tok.consumed_at is null;

  if not found then
    insert into private.student_activation_attempts (student_identity_id, student_number_input, email_input, attempt_status)
    values (v_si.id, v_norm_id, v_norm_email, 'REJECTED_INVALID_TOKEN');
    return jsonb_build_object('ok', false, 'error', v_generic_error);
  end if;

  if v_tok.expires_at < now() then
    insert into private.student_activation_attempts (student_identity_id, student_number_input, email_input, attempt_status)
    values (v_si.id, v_norm_id, v_norm_email, 'REJECTED_EXPIRED_TOKEN');
    return jsonb_build_object('ok', false, 'error', v_generic_error);
  end if;

  if v_tok.token_type = 'INVITATION_LINK' and v_tok.target_email is not null and lower(v_tok.target_email) <> v_norm_email then
    insert into private.student_activation_attempts (student_identity_id, student_number_input, email_input, attempt_status)
    values (v_si.id, v_norm_id, v_norm_email, 'REJECTED_EMAIL_MISMATCH');
    return jsonb_build_object('ok', false, 'error', v_generic_error);
  end if;

  -- Reject if email already belongs to a different account or student
  if exists (
    select 1 from public.profiles p where lower(p.email) = v_norm_email
  ) or exists (
    select 1 from public.student_identities si2 where lower(si2.personal_email) = v_norm_email and si2.id <> v_si.id
  ) then
    insert into private.student_activation_attempts (student_identity_id, student_number_input, email_input, attempt_status)
    values (v_si.id, v_norm_id, v_norm_email, 'REJECTED_EMAIL_IN_USE');
    return jsonb_build_object('ok', false, 'error', v_generic_error);
  end if;

  insert into private.student_activation_attempts (student_identity_id, student_number_input, email_input, attempt_status)
  values (v_si.id, v_norm_id, v_norm_email, 'PRECHECK_PASSED');

  return jsonb_build_object(
    'ok', true,
    'verified_candidate', true,
    'mode', v_tok.token_type
  );
end;
$$;

-- Atomic server-side activation helper called on Auth signup/email confirmation
create or replace function private.finalize_student_identity_activation(
  p_user_id uuid,
  p_email text,
  p_student_number text,
  p_activation_secret text,
  p_phone text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_norm_id text := upper(trim(coalesce(p_student_number, '')));
  v_norm_email text := lower(trim(coalesce(p_email, '')));
  v_norm_secret text := private.normalize_activation_secret(p_activation_secret);
  v_hash text;
  v_si public.student_identities;
  v_tok private.student_activation_tokens;
  v_cls public.academic_classes;
  v_generic_error constant text :=
    'Student identity activation failed: invalid, expired, revoked, or already claimed credential.';
begin
  if v_norm_id = '' or v_norm_email = '' or v_norm_secret = '' then
    raise exception '%', v_generic_error using errcode = 'P0001';
  end if;

  select * into v_si
  from public.student_identities si
  where si.student_number = v_norm_id
  for update;

  if not found then
    raise exception '%', v_generic_error using errcode = 'P0001';
  end if;
  if v_si.activation_status in ('VERIFIED', 'SUSPENDED') or (v_si.auth_user_id is not null and v_si.auth_user_id <> p_user_id) then
    raise exception '%', v_generic_error using errcode = '23505';
  end if;

  v_hash := encode(extensions.digest(v_norm_secret::bytea, 'sha256'), 'hex');
  select * into v_tok
  from private.student_activation_tokens tok
  where tok.student_identity_id = v_si.id
    and tok.token_hash = v_hash
    and tok.revoked_at is null
    and tok.consumed_at is null
  for update;

  if not found or v_tok.expires_at < now() then
    raise exception '%', v_generic_error using errcode = 'P0001';
  end if;

  if v_tok.token_type = 'INVITATION_LINK' and v_tok.target_email is not null and lower(v_tok.target_email) <> v_norm_email then
    raise exception '%', v_generic_error using errcode = 'P0001';
  end if;

  -- Fetch authoritative class info from active class enrolment (preferring token's class_id)
  select ac.* into v_cls
  from public.class_enrolments ce
  join public.academic_classes ac on ac.id = ce.class_id
  where ce.student_identity_id = v_si.id
    and ce.enrolment_status = 'ENROLLED'
    and ce.internship_eligible
    and ac.status = 'ACTIVE'
  order by (ac.id = v_tok.class_id) desc, ce.enrolled_at desc
  limit 1;

  if v_cls.id is null then
    raise exception 'No active eligible class enrolment found for this Student ID.' using errcode = 'P0001';
  end if;

  -- Consume activation token atomically
  update private.student_activation_tokens
  set consumed_at = now(),
      consumed_by_user_id = p_user_id
  where id = v_tok.id;

  -- Activate public.profiles using authoritative full_name and verified personal email
  insert into public.profiles (id, email, full_name, phone, is_active)
  values (p_user_id, v_norm_email, v_si.full_name, p_phone, true)
  on conflict (id) do update
    set email     = excluded.email,
        full_name = v_si.full_name,
        phone     = coalesce(excluded.phone, public.profiles.phone),
        is_active = true;

  -- Grant strictly the 'student' role
  insert into public.user_roles (user_id, role)
  values (p_user_id, 'student')
  on conflict (user_id, role) do nothing;

  -- Link & finalize canonical student_identity
  update public.student_identities
  set personal_email    = v_norm_email,
      activation_status = 'VERIFIED',
      auth_user_id      = p_user_id,
      activated_at      = coalesce(activated_at, now())
  where id = v_si.id;

  -- Upsert student_profiles strictly from verified class & identity attributes
  insert into public.student_profiles (
    user_id, student_identity_id, registry_verified_at,
    student_number, faculty, programme, year_of_study, semester, credits_completed
  ) values (
    p_user_id, v_si.id, now(),
    v_si.student_number, v_cls.faculty, v_cls.programme, v_cls.academic_level, v_cls.semester, 0
  )
  on conflict (user_id) do update
    set student_identity_id  = excluded.student_identity_id,
        registry_verified_at = coalesce(public.student_profiles.registry_verified_at, excluded.registry_verified_at),
        student_number       = excluded.student_number,
        faculty              = excluded.faculty,
        programme            = excluded.programme,
        year_of_study        = excluded.year_of_study,
        semester             = excluded.semester;

  insert into private.student_activation_attempts (student_identity_id, student_number_input, email_input, attempt_status)
  values (v_si.id, v_si.student_number, v_norm_email, 'VERIFIED');

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values (
    p_user_id,
    'STUDENT_ACCOUNT_ACTIVATED',
    'student_identities',
    v_si.id::text,
    jsonb_build_object(
      'student_number', v_si.student_number,
      'email', v_norm_email,
      'class_id', v_cls.id,
      'token_type', v_tok.token_type
    )
  );

  perform private.notify(
    p_user_id,
    'class',
    'Student account activated',
    'Welcome ' || v_si.full_name || '! Your student account is now verified for ' || v_cls.class_name || '.',
    '/app/student'
  );
end;
$$;

-- Replace handle_new_auth_user & handle_auth_user_email_confirmed to support
-- class-based activation tokens while protecting against concurrent / unverified signups
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_full_name text := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1));
  v_phone text := nullif(trim(new.raw_user_meta_data ->> 'phone'), '');
  v_student_number text := nullif(upper(trim(new.raw_user_meta_data ->> 'student_number')), '');
  v_activation_secret text := nullif(trim(new.raw_user_meta_data ->> 'activation_secret'), '');
  v_norm_email text := lower(trim(new.email));
  v_norm_secret text;
  v_hash text;
  v_si public.student_identities;
  v_tok private.student_activation_tokens;
  v_generic_error constant text :=
    'We could not verify your Student ID, activation credential, and email combination. Please confirm your details with your Class Supervisor.';
begin
  -- Staff / admin-seeded accounts (no student_number passed in signup metadata)
  if v_student_number is null then
    insert into public.profiles (id, email, full_name, phone, is_active)
    values (new.id, v_norm_email, v_full_name, v_phone, (new.email_confirmed_at is not null))
    on conflict (id) do update
      set email     = excluded.email,
          full_name = excluded.full_name,
          phone     = coalesce(excluded.phone, public.profiles.phone);
    return new;
  end if;

  if v_activation_secret is null then
    raise exception '%', v_generic_error using errcode = 'P0001';
  end if;

  select * into v_si
  from public.student_identities si
  where si.student_number = v_student_number
  for update;

  if not found or v_si.activation_status in ('VERIFIED', 'SUSPENDED') or v_si.auth_user_id is not null then
    raise exception '%', v_generic_error using errcode = 'P0001';
  end if;

  v_norm_secret := private.normalize_activation_secret(v_activation_secret);
  v_hash := encode(extensions.digest(v_norm_secret::bytea, 'sha256'), 'hex');

  select * into v_tok
  from private.student_activation_tokens tok
  where tok.student_identity_id = v_si.id
    and tok.token_hash = v_hash
    and tok.revoked_at is null
    and tok.consumed_at is null
    and tok.expires_at >= now()
  for update;

  if not found then
    raise exception '%', v_generic_error using errcode = 'P0001';
  end if;

  if v_tok.token_type = 'INVITATION_LINK' and v_tok.target_email is not null and lower(v_tok.target_email) <> v_norm_email then
    raise exception '%', v_generic_error using errcode = 'P0001';
  end if;

  if new.email_confirmed_at is null then
    -- Stage 1: Pending email verification; reserve identity with PENDING_EMAIL_VERIFICATION
    insert into public.profiles (id, email, full_name, phone, is_active)
    values (new.id, v_norm_email, v_si.full_name, v_phone, false)
    on conflict (id) do update
      set email     = excluded.email,
          full_name = v_si.full_name,
          is_active = false;

    update public.student_identities
    set activation_status = 'PENDING_EMAIL_VERIFICATION',
        personal_email    = coalesce(personal_email, v_norm_email),
        auth_user_id      = new.id
    where id = v_si.id;

    insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
    values (
      new.id,
      'STUDENT_REGISTRATION_PENDING_EMAIL',
      'student_identities',
      v_si.id::text,
      jsonb_build_object('email', v_norm_email, 'student_number', v_si.student_number)
    );
  else
    -- Stage 2: Email confirmed immediately -> finalize atomically
    perform private.finalize_student_identity_activation(new.id, v_norm_email, v_student_number, v_activation_secret, v_phone);
  end if;

  return new;
end;
$$;

create or replace function public.handle_auth_user_email_confirmed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_number text := nullif(upper(trim(new.raw_user_meta_data ->> 'student_number')), '');
  v_activation_secret text := nullif(trim(new.raw_user_meta_data ->> 'activation_secret'), '');
  v_phone text := nullif(trim(new.raw_user_meta_data ->> 'phone'), '');
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null and v_student_number is not null and v_activation_secret is not null then
    perform private.finalize_student_identity_activation(new.id, new.email, v_student_number, v_activation_secret, v_phone);
  end if;
  return new;
end;
$$;

-- Sync confirmed email address updates from auth.users -> public.profiles & student_identities
create or replace function public.handle_auth_user_email_updated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new_email text := lower(trim(new.email));
begin
  if old.email is distinct from new.email then
    update public.profiles
    set email = v_new_email
    where id = new.id;

    update public.student_identities
    set personal_email = v_new_email
    where auth_user_id = new.id;

    insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
    values (
      new.id,
      'USER_EMAIL_CHANGED',
      'profiles',
      new.id::text,
      jsonb_build_object('new_email', v_new_email)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_updated on auth.users;
create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function public.handle_auth_user_email_updated();

-- ---------------------------------------------------------------------------
-- 9. Supervisor & Coordinator Class Metrics + Roster RPC
--    (Exposes status without raw activation secrets or password hashes)
-- ---------------------------------------------------------------------------
create or replace function public.get_class_roster_and_metrics(p_class_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cls public.academic_classes;
  v_roster jsonb;
  v_metrics jsonb;
begin
  if not private.is_staff() and not private.is_class_supervisor(p_class_id) then
    raise exception 'Permission denied: not authorized for this academic class' using errcode = '42501';
  end if;

  select * into v_cls from public.academic_classes where id = p_class_id;
  if not found then
    raise exception 'Academic class not found' using errcode = 'P0002';
  end if;

  select jsonb_build_object(
    'total_enrolled', count(*),
    'activated_accounts', count(*) filter (where si.activation_status = 'VERIFIED'),
    'awaiting_activation', count(*) filter (where si.activation_status in ('NOT_ACTIVATED', 'INVITATION_ISSUED')),
    'awaiting_email_verification', count(*) filter (where si.activation_status = 'PENDING_EMAIL_VERIFICATION'),
    'suspended_accounts', count(*) filter (where si.activation_status = 'SUSPENDED'),
    'activation_percentage', case when count(*) = 0 then 0 else round((count(*) filter (where si.activation_status = 'VERIFIED')::numeric / count(*)::numeric) * 100, 1) end,
    'submitted_applications', count(*) filter (where exists (
      select 1 from public.student_profiles sp
      join public.internship_applications ia on ia.student_id = sp.id
      where sp.student_identity_id = si.id and ia.status <> 'DRAFT'
    )),
    'approved_applications', count(*) filter (where exists (
      select 1 from public.student_profiles sp
      join public.internship_applications ia on ia.student_id = sp.id
      where sp.student_identity_id = si.id and ia.status = 'APPROVED'
    )),
    'assigned_placements', count(*) filter (where exists (
      select 1 from public.student_profiles sp
      join public.placements pl on pl.student_id = sp.id
      where sp.student_identity_id = si.id and pl.status in ('PENDING', 'AWAITING_CONFIRMATION', 'CONFIRMED', 'ACTIVE', 'COMPLETED')
    )),
    'outstanding_reports', count(*) filter (where exists (
      select 1 from public.student_profiles sp
      join public.report_assignments ra on ra.student_id = sp.id and ra.status = 'ACTIVE' and ra.is_required
      left join public.report_submissions rs on rs.assignment_id = ra.id
      where sp.student_identity_id = si.id and (rs.id is null or rs.status in ('DRAFT', 'CORRECTION_REQUIRED'))
    )),
    'completed_internships', count(*) filter (where exists (
      select 1 from public.student_profiles sp
      join public.completion_records cr on cr.student_id = sp.id
      where sp.student_identity_id = si.id and cr.status = 'COMPLETED'
    ))
  ) into v_metrics
  from public.class_enrolments ce
  join public.student_identities si on si.id = ce.student_identity_id
  where ce.class_id = p_class_id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'enrolment_id', ce.id,
      'student_identity_id', si.id,
      'student_number', si.student_number,
      'full_name', si.full_name,
      'personal_email', si.personal_email,
      'activation_status', si.activation_status,
      'activated_at', si.activated_at,
      'enrolment_status', ce.enrolment_status,
      'internship_eligible', ce.internship_eligible,
      'identity_correction_requested', si.identity_correction_requested,
      'identity_correction_notes', si.identity_correction_notes,
      'latest_token_type', (
        select tok.token_type from private.student_activation_tokens tok
        where tok.student_identity_id = si.id and tok.revoked_at is null and tok.consumed_at is null
        order by tok.created_at desc limit 1
      ),
      'latest_token_expires_at', (
        select tok.expires_at from private.student_activation_tokens tok
        where tok.student_identity_id = si.id and tok.revoked_at is null and tok.consumed_at is null
        order by tok.created_at desc limit 1
      ),
      'application_status', (
        select ia.status from public.student_profiles sp
        join public.internship_applications ia on ia.student_id = sp.id
        where sp.student_identity_id = si.id
        order by ia.updated_at desc limit 1
      ),
      'placement_status', (
        select pl.status from public.student_profiles sp
        join public.placements pl on pl.student_id = sp.id
        where sp.student_identity_id = si.id
        order by pl.created_at desc limit 1
      ),
      'completion_status', (
        select cr.status from public.student_profiles sp
        join public.completion_records cr on cr.student_id = sp.id
        where sp.student_identity_id = si.id
        order by cr.updated_at desc limit 1
      )
    ) order by si.student_number asc
  ), '[]'::jsonb) into v_roster
  from public.class_enrolments ce
  join public.student_identities si on si.id = ce.student_identity_id
  where ce.class_id = p_class_id;

  return jsonb_build_object(
    'class', to_jsonb(v_cls),
    'metrics', v_metrics,
    'roster', v_roster
  );
end;
$$;

-- Student self-context RPC returning authoritative class & enrolment read-only details
create or replace function public.get_my_student_academic_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sp public.student_profiles;
  v_si public.student_identities;
  v_enrolment jsonb;
begin
  if v_uid is null or not private.has_role('student') then
    return null;
  end if;

  select * into v_sp from public.student_profiles where user_id = v_uid;
  select * into v_si from public.student_identities where id = v_sp.student_identity_id or auth_user_id = v_uid limit 1;

  select jsonb_build_object(
    'class_id', ac.id,
    'class_code', ac.class_code,
    'class_name', ac.class_name,
    'faculty', ac.faculty,
    'department', ac.department,
    'programme', ac.programme,
    'academic_level', ac.academic_level,
    'semester', ac.semester,
    'academic_year', ac.academic_year,
    'enrolment_status', ce.enrolment_status,
    'internship_eligible', ce.internship_eligible
  ) into v_enrolment
  from public.class_enrolments ce
  join public.academic_classes ac on ac.id = ce.class_id
  where ce.student_identity_id = v_si.id
  order by (ac.status = 'ACTIVE') desc, ce.enrolled_at desc
  limit 1;

  return jsonb_build_object(
    'student_number', coalesce(v_si.student_number, v_sp.student_number),
    'full_name', coalesce(v_si.full_name, (select full_name from public.profiles where id = v_uid)),
    'activation_status', coalesce(v_si.activation_status, 'VERIFIED'),
    'faculty', v_sp.faculty,
    'department', v_enrolment ->> 'department',
    'programme', v_sp.programme,
    'academic_level', v_sp.year_of_study,
    'semester', v_sp.semester,
    'academic_year', coalesce(v_enrolment ->> 'academic_year', null),
    'current_class', v_enrolment
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. Grants & RBAC Permission Entries
-- ---------------------------------------------------------------------------
revoke all on function
  public.coordinator_upsert_academic_class(uuid, text, text, text, text, text, smallint, smallint, text, text, boolean, text),
  public.coordinator_assign_class_supervisor(uuid, uuid, boolean),
  public.coordinator_revoke_class_supervisor(uuid, uuid),
  public.supervisor_import_class_list(uuid, text, text, jsonb),
  public.supervisor_add_class_student(uuid, text, text, text),
  public.supervisor_request_identity_correction(uuid, uuid, text),
  public.coordinator_resolve_student_identity(uuid, text, text),
  public.coordinator_set_enrolment_eligibility(uuid, boolean, text),
  public.supervisor_issue_student_activation(uuid, uuid, text, integer),
  public.supervisor_revoke_student_activation(uuid, uuid, text),
  public.coordinator_set_student_activation_status(uuid, text),
  public.get_class_roster_and_metrics(uuid),
  public.get_my_student_academic_context(),
  public.update_my_profile(text, text, text, text, text, text),
  public.update_my_student_cv(text, text),
  public.verify_student_activation_candidate(text, text, text)
from public;

grant execute on function
  public.coordinator_upsert_academic_class(uuid, text, text, text, text, text, smallint, smallint, text, text, boolean, text),
  public.coordinator_assign_class_supervisor(uuid, uuid, boolean),
  public.coordinator_revoke_class_supervisor(uuid, uuid),
  public.supervisor_import_class_list(uuid, text, text, jsonb),
  public.supervisor_add_class_student(uuid, text, text, text),
  public.supervisor_request_identity_correction(uuid, uuid, text),
  public.coordinator_resolve_student_identity(uuid, text, text),
  public.coordinator_set_enrolment_eligibility(uuid, boolean, text),
  public.supervisor_issue_student_activation(uuid, uuid, text, integer),
  public.supervisor_revoke_student_activation(uuid, uuid, text),
  public.coordinator_set_student_activation_status(uuid, text),
  public.get_class_roster_and_metrics(uuid),
  public.get_my_student_academic_context(),
  public.update_my_profile(text, text, text, text, text, text),
  public.update_my_student_cv(text, text)
to authenticated, service_role;

grant execute on function
  public.verify_student_activation_candidate(text, text, text)
to anon, authenticated, service_role;

revoke execute on function
  private.normalize_student_identity_row(),
  private.normalize_activation_secret(text),
  private.is_class_supervisor(uuid),
  private.can_access_student_identity(uuid),
  private.finalize_student_identity_activation(uuid, text, text, text, text)
from public, anon;

insert into public.permissions (code, module, description) values
  ('classes.manage', 'classes', 'Create, update, archive classes and assign class supervisors'),
  ('classes.import', 'classes', 'Upload CSV/XLSX class lists and view import history for assigned classes'),
  ('classes.activate', 'classes', 'Issue, revoke, and monitor student activation invitations and codes')
on conflict (code) do nothing;

insert into public.role_permissions (role, permission) values
  ('coordinator', 'classes.manage'),
  ('coordinator', 'classes.import'),
  ('coordinator', 'classes.activate'),
  ('supervisor', 'classes.import'),
  ('supervisor', 'classes.activate')
on conflict (role, permission) do nothing;
