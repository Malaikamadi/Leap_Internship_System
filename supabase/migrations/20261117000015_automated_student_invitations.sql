-- Digital LEAP Internship Management System
-- Forward Migration: Mandatory Personal Email Imports, Automated Registration Invitations,
-- Configurable 48h Expiration, Delivery Tracking & Supervisor Email Updates
-- Date: 2026-12-03

-- ---------------------------------------------------------------------------
-- 1. Configurable Registration Code Expiration (Default: 48 hours)
-- ---------------------------------------------------------------------------
insert into public.system_settings (key, value, description, policy_confirmed)
values (
  'student_invitation_expiry_hours',
  to_jsonb(48),
  'Expiration window in hours for student registration invitation codes/links (default: 48 hours).',
  true
)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Invitation Email Delivery & History Table (No plaintext codes/hashes exposed)
-- ---------------------------------------------------------------------------
create table if not exists public.student_invitation_deliveries (
  id                  uuid primary key default gen_random_uuid(),
  token_id            uuid not null references private.student_activation_tokens (id) on delete cascade,
  student_identity_id uuid not null references public.student_identities (id) on delete cascade,
  class_id            uuid not null references public.academic_classes (id) on delete cascade,
  recipient_email     text,
  channel             text not null default 'EMAIL' check (channel in ('EMAIL', 'MANUAL_CODE')),
  delivery_status     text not null default 'PENDING'
    check (delivery_status in ('PENDING', 'SENT', 'DELIVERED', 'FAILED', 'BOUNCED')),
  provider            text,
  provider_message_id text,
  error_message       text,
  attempt_count       integer not null default 0 check (attempt_count >= 0),
  sent_at             timestamptz,
  delivered_at        timestamptz,
  last_attempt_at     timestamptz,
  expires_at          timestamptz not null,
  created_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists sid_deliv_identity_idx
  on public.student_invitation_deliveries (student_identity_id, created_at desc);

create index if not exists sid_deliv_class_status_idx
  on public.student_invitation_deliveries (class_id, channel, delivery_status, created_at desc);

create index if not exists sid_deliv_token_idx
  on public.student_invitation_deliveries (token_id);

drop trigger if exists student_invitation_deliveries_updated_at on public.student_invitation_deliveries;
create trigger student_invitation_deliveries_updated_at
  before update on public.student_invitation_deliveries
  for each row execute function public.set_updated_at();

alter table public.student_invitation_deliveries enable row level security;

revoke all on table public.student_invitation_deliveries from public, anon, authenticated;
grant select on table public.student_invitation_deliveries to authenticated;
grant all on table public.student_invitation_deliveries to service_role;

drop policy if exists student_invitation_deliveries_select on public.student_invitation_deliveries;
create policy student_invitation_deliveries_select on public.student_invitation_deliveries
  for select to authenticated
  using (
    (select private.is_staff())
    or (select private.is_class_supervisor(class_id))
  );

-- ---------------------------------------------------------------------------
-- 3. Update supervisor_import_class_list: Personal Email Mandatory & Queue List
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
  v_seen_emails text[] := array[]::text[];
  v_queued_ids uuid[] := array[]::uuid[];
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
  v_has_active_email_invite boolean;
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

    if v_norm_id = '' or v_norm_id !~ '^[A-Z0-9][A-Z0-9-]{2,39}$' then
      v_err_code := 'INVALID_STUDENT_ID';
      v_err_msg := 'Student ID is missing or invalid (3-40 alphanumeric/hyphen characters required).';
    elsif char_length(v_norm_name) < 2 or char_length(v_norm_name) > 120 then
      v_err_code := 'INVALID_FULL_NAME';
      v_err_msg := 'Full Name must be between 2 and 120 characters.';
    elsif v_norm_email is null then
      v_err_code := 'MISSING_PERSONAL_EMAIL';
      v_err_msg := 'Personal Email address is required for class list imports and manual entries.';
    elsif v_norm_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      v_err_code := 'INVALID_EMAIL';
      v_err_msg := 'Personal Email address format is invalid.';
    elsif v_norm_id = any(v_seen_ids) then
      v_err_code := 'DUPLICATE_IN_FILE';
      v_err_msg := 'Duplicate Student ID within the uploaded file.';
    elsif v_norm_email = any(v_seen_emails) then
      v_err_code := 'DUPLICATE_EMAIL_IN_FILE';
      v_err_msg := 'Duplicate Personal Email address within the uploaded file.';
    end if;

    v_seen_ids := array_append(v_seen_ids, v_norm_id);
    if v_norm_email is not null then
      v_seen_emails := array_append(v_seen_emails, v_norm_email);
    end if;

    v_ident := null;
    if v_err_code is null then
      select * into v_ident
      from public.student_identities si
      where si.student_number = v_norm_id
      for update;

      if found then
        if lower(trim(v_ident.full_name)) <> lower(v_norm_name) then
          v_err_code := 'IDENTITY_NAME_CONFLICT';
          v_err_msg := 'Full Name conflicts with existing student record (' || v_ident.full_name || ').';
        elsif v_ident.personal_email is not null
              and lower(v_ident.personal_email) <> v_norm_email then
          v_err_code := 'IDENTITY_EMAIL_CONFLICT';
          v_err_msg := 'Email conflicts with existing student record (' || v_ident.personal_email || '). Use Update Personal Email if prior to activation.';
        end if;
      end if;

      if v_err_code is null then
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
      if v_ident.personal_email is null and v_ident.activation_status <> 'VERIFIED' then
        update public.student_identities
        set personal_email = v_norm_email
        where id = v_ident_id;
      end if;
    end if;

    -- Enrol in class or skip duplicate class enrolment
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

    -- Queue for automatic email invitation ONLY if student is not verified/suspended/pending-email-verification
    -- and does NOT already have an active unconsumed, un-expired email invitation
    if coalesce(v_ident.activation_status, 'NOT_ACTIVATED') in ('NOT_ACTIVATED', 'INVITATION_ISSUED') then
      select exists (
        select 1
        from private.student_activation_tokens tok
        join public.student_invitation_deliveries deliv on deliv.token_id = tok.id
        where tok.student_identity_id = v_ident_id
          and tok.revoked_at is null
          and tok.consumed_at is null
          and tok.expires_at > now()
          and deliv.channel = 'EMAIL'
          and deliv.delivery_status in ('PENDING', 'SENT', 'DELIVERED')
      ) into v_has_active_email_invite;

      if not v_has_active_email_invite then
        v_queued_ids := array_append(v_queued_ids, v_ident_id);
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
        'errors', v_errors,
        'queued_invitations', coalesce(array_length(v_queued_ids, 1), 0)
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
    'error_count', v_errors,
    'queued_student_identity_ids', to_jsonb(v_queued_ids)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Supervisor Update Student Personal Email (Pre-Activation Only)
-- ---------------------------------------------------------------------------
create or replace function public.supervisor_update_student_email(
  p_student_identity_id uuid,
  p_class_id uuid,
  p_new_email text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_si public.student_identities;
  v_norm_email text := lower(trim(coalesce(p_new_email, '')));
  v_revoked_count integer := 0;
begin
  if not private.has_role('coordinator') and not private.is_class_supervisor(p_class_id) then
    raise exception 'Permission denied: you are not assigned to this academic class' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.class_enrolments ce
    where ce.class_id = p_class_id and ce.student_identity_id = p_student_identity_id
  ) then
    raise exception 'Student is not enrolled in this class' using errcode = 'P0002';
  end if;

  if v_norm_email = '' or v_norm_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter a valid personal email address.' using errcode = 'P0001';
  end if;

  select * into v_si from public.student_identities where id = p_student_identity_id for update;
  if not found then
    raise exception 'Student identity not found' using errcode = 'P0002';
  end if;

  if v_si.activation_status in ('VERIFIED', 'PENDING_EMAIL_VERIFICATION') or v_si.auth_user_id is not null then
    raise exception 'Cannot change the email address of an already verified or pending-verification student account.'
      using errcode = '42501';
  end if;

  if exists (
    select 1 from public.student_identities si2
    where lower(si2.personal_email) = v_norm_email and si2.id <> p_student_identity_id
  ) then
    raise exception 'This email address is already assigned to another student record.' using errcode = '23505';
  end if;

  if exists (
    select 1 from public.profiles p where lower(p.email) = v_norm_email
  ) then
    raise exception 'This email address already belongs to an existing user account.' using errcode = '23505';
  end if;

  -- Invalidate any existing unconsumed tokens when email changes
  update private.student_activation_tokens
  set revoked_at = now(),
      revoked_reason = 'Invalidated due to personal email update by supervisor'
  where student_identity_id = p_student_identity_id
    and consumed_at is null
    and revoked_at is null;
  get diagnostics v_revoked_count = row_count;

  update public.student_identities
  set personal_email = v_norm_email,
      activation_status = case when activation_status = 'INVITATION_ISSUED' then 'NOT_ACTIVATED' else activation_status end
  where id = p_student_identity_id;

  perform private.log_audit(
    'STUDENT_PERSONAL_EMAIL_UPDATED',
    'student_identities',
    p_student_identity_id::text,
    jsonb_build_object(
      'class_id', p_class_id,
      'previous_email', v_si.personal_email,
      'new_email', v_norm_email,
      'revoked_previous_tokens', v_revoked_count
    )
  );

  return jsonb_build_object(
    'student_identity_id', p_student_identity_id,
    'personal_email', v_norm_email,
    'revoked_previous_tokens', v_revoked_count
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Update Manual Code / Invitation Issuance to Use Configurable 48h Expiry
--    and Log Manual Code Entry Without Exposing Secrets Elsewhere
-- ---------------------------------------------------------------------------
create or replace function public.supervisor_issue_student_activation(
  p_student_identity_id uuid,
  p_class_id uuid,
  p_mode text default 'ACTIVATION_CODE',
  p_expiry_hours integer default null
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
  v_configured_hours integer := coalesce((private.setting('student_invitation_expiry_hours') #>> '{}')::integer, 48);
  v_hours integer;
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
  if v_si.activation_status in ('VERIFIED', 'PENDING_EMAIL_VERIFICATION') then
    raise exception 'Student account is already verified or awaiting email verification' using errcode = 'P0001';
  end if;
  if v_si.activation_status = 'SUSPENDED' then
    raise exception 'Student activation is currently suspended' using errcode = 'P0001';
  end if;

  if p_mode = 'INVITATION_LINK' and v_si.personal_email is null then
    raise exception 'Cannot issue an email invitation without a personal email address. Update the student email first or generate a manual code.'
      using errcode = 'P0001';
  end if;

  -- Immediately invalidate any previous active codes/tokens
  update private.student_activation_tokens
  set revoked_at = now(),
      revoked_reason = 'Superseded by reissued registration credential'
  where student_identity_id = p_student_identity_id
    and consumed_at is null
    and revoked_at is null;

  v_hours := greatest(1, least(coalesce(p_expiry_hours, v_configured_hours, 48), 720));
  v_expires_at := now() + make_interval(hours => v_hours);

  if p_mode = 'INVITATION_LINK' then
    v_raw_secret := encode(extensions.gen_random_bytes(24), 'hex');
    v_norm_secret := v_raw_secret;
  else
    v_bytes := extensions.gen_random_bytes(8);
    for v_i in 0..7 loop
      v_code := v_code || substr(v_chars, (get_byte(v_bytes, v_i) % length(v_chars)) + 1, 1);
    end loop;
    v_raw_secret := 'LEAP-' || substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4);
    v_norm_secret := 'LEAP' || v_code;
  end if;

  v_hash := encode(extensions.digest(v_norm_secret::bytea, 'sha256'), 'hex');

  -- Always bind to v_si.personal_email when present
  insert into private.student_activation_tokens (
    student_identity_id, class_id, token_type, token_hash, target_email, issued_by, expires_at
  ) values (
    p_student_identity_id, p_class_id, p_mode, v_hash, v_si.personal_email, auth.uid(), v_expires_at
  )
  returning id into v_token_id;

  insert into public.student_invitation_deliveries (
    token_id, student_identity_id, class_id, recipient_email, channel, delivery_status,
    provider, attempt_count, delivered_at, last_attempt_at, expires_at, created_by
  ) values (
    v_token_id, p_student_identity_id, p_class_id, v_si.personal_email, 'MANUAL_CODE', 'DELIVERED',
    'SUPERVISOR_DIALOG', 1, now(), now(), v_expires_at, auth.uid()
  );

  update public.student_identities
  set activation_status = 'INVITATION_ISSUED'
  where id = p_student_identity_id
    and activation_status in ('NOT_ACTIVATED', 'INVITATION_ISSUED');

  perform private.log_audit('STUDENT_ACTIVATION_ISSUED', 'student_identities', p_student_identity_id::text,
    jsonb_build_object('mode', p_mode, 'class_id', p_class_id, 'token_id', v_token_id, 'expires_at', v_expires_at, 'expiry_hours', v_hours));

  return jsonb_build_object(
    'token_id', v_token_id,
    'mode', p_mode,
    'student_number', v_si.student_number,
    'student_name', v_si.full_name,
    'target_email', v_si.personal_email,
    'secret_once', v_raw_secret,
    'invitation_path', case when p_mode = 'INVITATION_LINK' then '/register?invite=' || v_raw_secret else null end,
    'expires_at', v_expires_at,
    'expiry_hours', v_hours
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Strengthen Email Binding in verify_student_activation_candidate & handle_new_auth_user
-- ---------------------------------------------------------------------------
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
    'We could not verify your Student ID, registration code, and email combination. Please confirm your details with your Class Supervisor.';
begin
  if v_norm_id = '' or v_norm_email = '' or v_norm_secret = '' then
    return jsonb_build_object('ok', false, 'error', v_generic_error);
  end if;

  if v_norm_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'error', v_generic_error);
  end if;

  -- Persistent rate limiting: >= 5 failed attempts for this student number in 15 minutes
  select count(*) into v_recent_failures
  from private.student_activation_attempts a
  where a.student_number_input = v_norm_id
    and a.succeeded = false
    and a.attempted_at >= now() - interval '15 minutes';

  if v_recent_failures >= 5 then
    return jsonb_build_object(
      'ok', false,
      'rate_limited', true,
      'error', 'Too many verification attempts. Please wait 15 minutes before trying again or request a fresh invitation from your Class Supervisor.'
    );
  end if;

  select * into v_si
  from public.student_identities si
  where si.student_number = v_norm_id;

  if not found
     or v_si.activation_status in ('VERIFIED', 'SUSPENDED', 'PENDING_EMAIL_VERIFICATION')
     or v_si.auth_user_id is not null then
    insert into private.student_activation_attempts (student_number_input, email_input, succeeded)
    values (v_norm_id, v_norm_email, false);
    return jsonb_build_object('ok', false, 'error', v_generic_error);
  end if;

  -- Entered email MUST match approved class-list email whenever personal_email is set
  if v_si.personal_email is not null and lower(v_si.personal_email) <> v_norm_email then
    insert into private.student_activation_attempts (student_number_input, email_input, succeeded)
    values (v_norm_id, v_norm_email, false);
    return jsonb_build_object('ok', false, 'error', v_generic_error);
  end if;

  if not exists (
    select 1 from public.class_enrolments ce
    where ce.student_identity_id = v_si.id
      and ce.enrolment_status = 'ENROLLED'
  ) then
    insert into private.student_activation_attempts (student_number_input, email_input, succeeded)
    values (v_norm_id, v_norm_email, false);
    return jsonb_build_object('ok', false, 'error', v_generic_error);
  end if;

  v_hash := encode(extensions.digest(v_norm_secret::bytea, 'sha256'), 'hex');

  select * into v_tok
  from private.student_activation_tokens tok
  where tok.student_identity_id = v_si.id
    and tok.token_hash = v_hash
    and tok.revoked_at is null
    and tok.consumed_at is null
    and tok.expires_at >= now()
  limit 1;

  if not found then
    insert into private.student_activation_attempts (student_number_input, email_input, succeeded)
    values (v_norm_id, v_norm_email, false);
    return jsonb_build_object('ok', false, 'error', v_generic_error);
  end if;

  if v_tok.target_email is not null and lower(v_tok.target_email) <> v_norm_email then
    insert into private.student_activation_attempts (student_number_input, email_input, succeeded)
    values (v_norm_id, v_norm_email, false);
    return jsonb_build_object('ok', false, 'error', v_generic_error);
  end if;

  insert into private.student_activation_attempts (student_number_input, email_input, succeeded)
  values (v_norm_id, v_norm_email, true);

  return jsonb_build_object(
    'ok', true,
    'verified_candidate', true,
    'mode', v_tok.token_type
  );
end;
$$;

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
    'We could not verify your Student ID, registration code, and email combination. Please confirm your details with your Class Supervisor.';
begin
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

  if not found
     or v_si.activation_status in ('VERIFIED', 'SUSPENDED', 'PENDING_EMAIL_VERIFICATION')
     or v_si.auth_user_id is not null then
    raise exception '%', v_generic_error using errcode = 'P0001';
  end if;

  if v_si.personal_email is not null and lower(v_si.personal_email) <> v_norm_email then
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

  if v_tok.target_email is not null and lower(v_tok.target_email) <> v_norm_email then
    raise exception '%', v_generic_error using errcode = 'P0001';
  end if;

  if new.email_confirmed_at is null then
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
      'STUDENT_PENDING_EMAIL_VERIFICATION',
      'student_identities',
      v_si.id::text,
      jsonb_build_object('email', v_norm_email, 'student_number', v_si.student_number)
    );
    return new;
  end if;

  perform private.finalize_student_identity_activation(new.id, v_si.student_number, v_norm_email, v_norm_secret, v_phone);
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Invitation History RPC (Read-Only Safe Audit View, Zero Codes/Hashes)
-- ---------------------------------------------------------------------------
create or replace function public.supervisor_get_student_invitation_history(
  p_student_identity_id uuid,
  p_class_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
begin
  if not private.is_staff() and not private.is_class_supervisor(p_class_id) then
    raise exception 'Permission denied: not authorized for this academic class' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'delivery_id', deliv.id,
      'token_id', tok.id,
      'token_type', tok.token_type,
      'channel', deliv.channel,
      'recipient_email', deliv.recipient_email,
      'delivery_status', deliv.delivery_status,
      'provider', deliv.provider,
      'provider_message_id', deliv.provider_message_id,
      'error_message', deliv.error_message,
      'attempt_count', deliv.attempt_count,
      'created_at', deliv.created_at,
      'sent_at', deliv.sent_at,
      'delivered_at', deliv.delivered_at,
      'expires_at', tok.expires_at,
      'revoked_at', tok.revoked_at,
      'revoked_reason', tok.revoked_reason,
      'consumed_at', tok.consumed_at
    ) order by deliv.created_at desc
  ), '[]'::jsonb) into v_rows
  from public.student_invitation_deliveries deliv
  join private.student_activation_tokens tok on tok.id = deliv.token_id
  where deliv.student_identity_id = p_student_identity_id
    and deliv.class_id = p_class_id;

  return v_rows;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Update get_class_roster_and_metrics With Separated Activation & Email Status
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

  with roster_base as (
    select
      ce.id as enrolment_id,
      ce.enrolment_status,
      ce.internship_eligible,
      si.id as student_identity_id,
      si.student_number,
      si.full_name,
      si.personal_email,
      si.activation_status,
      si.activated_at,
      si.identity_correction_requested,
      si.identity_correction_notes,
      (
        select tok.token_type from private.student_activation_tokens tok
        where tok.student_identity_id = si.id and tok.revoked_at is null and tok.consumed_at is null
        order by tok.created_at desc limit 1
      ) as latest_token_type,
      (
        select tok.expires_at from private.student_activation_tokens tok
        where tok.student_identity_id = si.id and tok.revoked_at is null and tok.consumed_at is null
        order by tok.created_at desc limit 1
      ) as latest_token_expires_at,
      (
        select deliv.delivery_status from public.student_invitation_deliveries deliv
        where deliv.student_identity_id = si.id and deliv.class_id = p_class_id and deliv.channel = 'EMAIL'
        order by deliv.created_at desc limit 1
      ) as latest_email_status,
      (
        select deliv.sent_at from public.student_invitation_deliveries deliv
        where deliv.student_identity_id = si.id and deliv.class_id = p_class_id and deliv.channel = 'EMAIL'
        order by deliv.created_at desc limit 1
      ) as latest_email_sent_at,
      (
        select deliv.error_message from public.student_invitation_deliveries deliv
        where deliv.student_identity_id = si.id and deliv.class_id = p_class_id and deliv.channel = 'EMAIL'
        order by deliv.created_at desc limit 1
      ) as latest_email_error,
      (
        select deliv.attempt_count from public.student_invitation_deliveries deliv
        where deliv.student_identity_id = si.id and deliv.class_id = p_class_id and deliv.channel = 'EMAIL'
        order by deliv.created_at desc limit 1
      ) as latest_email_attempts
    from public.class_enrolments ce
    join public.student_identities si on si.id = ce.student_identity_id
    where ce.class_id = p_class_id
  )
  select
    jsonb_build_object(
      'total_enrolled', count(*),
      'activated_accounts', count(*) filter (where rb.activation_status = 'VERIFIED'),
      'verified_accounts', count(*) filter (where rb.activation_status = 'VERIFIED'),
      'awaiting_activation', count(*) filter (where rb.activation_status in ('NOT_ACTIVATED', 'INVITATION_ISSUED')),
      'awaiting_email_verification', count(*) filter (where rb.activation_status = 'PENDING_EMAIL_VERIFICATION'),
      'suspended_accounts', count(*) filter (where rb.activation_status = 'SUSPENDED'),
      'invitations_sent', count(*) filter (where rb.latest_email_status in ('SENT', 'DELIVERED')),
      'pending_invitations', count(*) filter (where rb.activation_status = 'NOT_ACTIVATED' or rb.latest_email_status = 'PENDING'),
      'failed_emails', count(*) filter (where rb.latest_email_status in ('FAILED', 'BOUNCED')),
      'expired_invitations', count(*) filter (where rb.activation_status = 'INVITATION_ISSUED' and rb.latest_token_expires_at is not null and rb.latest_token_expires_at <= now()),
      'activation_percentage', case when count(*) = 0 then 0 else round((count(*) filter (where rb.activation_status = 'VERIFIED')::numeric / count(*)::numeric) * 100, 1) end,
      'submitted_applications', count(*) filter (where exists (
        select 1 from public.student_profiles sp
        join public.internship_applications ia on ia.student_id = sp.id
        where sp.student_identity_id = rb.student_identity_id and ia.status <> 'DRAFT'
      )),
      'approved_applications', count(*) filter (where exists (
        select 1 from public.student_profiles sp
        join public.internship_applications ia on ia.student_id = sp.id
        where sp.student_identity_id = rb.student_identity_id and ia.status = 'APPROVED'
      )),
      'assigned_placements', count(*) filter (where exists (
        select 1 from public.student_profiles sp
        join public.placements pl on pl.student_id = sp.id
        where sp.student_identity_id = rb.student_identity_id and pl.status in ('PENDING', 'AWAITING_CONFIRMATION', 'CONFIRMED', 'ACTIVE', 'COMPLETED')
      )),
      'outstanding_reports', count(*) filter (where exists (
        select 1 from public.student_profiles sp
        join public.report_assignments ra on ra.student_id = sp.id and ra.status = 'ACTIVE' and ra.is_required
        left join public.report_submissions rs on rs.assignment_id = ra.id
        where sp.student_identity_id = rb.student_identity_id and (rs.id is null or rs.status in ('DRAFT', 'CORRECTION_REQUIRED'))
      )),
      'completed_internships', count(*) filter (where exists (
        select 1 from public.student_profiles sp
        join public.completion_records cr on cr.student_id = sp.id
        where sp.student_identity_id = rb.student_identity_id and cr.status = 'COMPLETED'
      ))
    ),
    coalesce(jsonb_agg(
      jsonb_build_object(
        'enrolment_id', rb.enrolment_id,
        'student_identity_id', rb.student_identity_id,
        'student_number', rb.student_number,
        'full_name', rb.full_name,
        'personal_email', rb.personal_email,
        'activation_status', rb.activation_status,
        'activated_at', rb.activated_at,
        'enrolment_status', rb.enrolment_status,
        'internship_eligible', rb.internship_eligible,
        'identity_correction_requested', rb.identity_correction_requested,
        'identity_correction_notes', rb.identity_correction_notes,
        'latest_token_type', rb.latest_token_type,
        'latest_token_expires_at', rb.latest_token_expires_at,
        'latest_token_expired', (rb.latest_token_expires_at is not null and rb.latest_token_expires_at <= now()),
        'latest_email_status', rb.latest_email_status,
        'latest_email_sent_at', rb.latest_email_sent_at,
        'latest_email_error', rb.latest_email_error,
        'latest_email_attempts', rb.latest_email_attempts,
        'application_status', (
          select ia.status from public.student_profiles sp
          join public.internship_applications ia on ia.student_id = sp.id
          where sp.student_identity_id = rb.student_identity_id
          order by ia.updated_at desc limit 1
        ),
        'placement_status', (
          select pl.status from public.student_profiles sp
          join public.placements pl on pl.student_id = sp.id
          where sp.student_identity_id = rb.student_identity_id
          order by pl.created_at desc limit 1
        ),
        'completion_status', (
          select cr.status from public.student_profiles sp
          join public.completion_records cr on cr.student_id = sp.id
          where sp.student_identity_id = rb.student_identity_id
          order by cr.updated_at desc limit 1
        )
      ) order by rb.student_number asc
    ), '[]'::jsonb)
  into v_metrics, v_roster
  from roster_base rb;

  return jsonb_build_object(
    'class', to_jsonb(v_cls),
    'metrics', v_metrics,
    'roster', v_roster
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Service-Role-Only Email Queue Preparation & Delivery Result Logging
--    (Strictly revoked from anon/authenticated; called only by Edge Function)
-- ---------------------------------------------------------------------------
create or replace function public.internal_prepare_student_invitation_emails(
  p_actor_id uuid,
  p_class_id uuid,
  p_mode text default 'PENDING',
  p_student_identity_ids uuid[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_coord boolean;
  v_is_sup boolean;
  v_cls public.academic_classes;
  v_sup_name text;
  v_sup_email text;
  v_configured_hours integer := coalesce((private.setting('student_invitation_expiry_hours') #>> '{}')::integer, 48);
  v_hours integer;
  v_chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_row record;
  v_bytes bytea;
  v_i integer;
  v_code text;
  v_raw_secret text;
  v_norm_secret text;
  v_hash text;
  v_expires_at timestamptz;
  v_token_id uuid;
  v_delivery_id uuid;
  v_items jsonb := '[]'::jsonb;
  v_skipped integer := 0;
  v_rate_limited integer := 0;
  v_recent_email_count integer := 0;
begin
  if p_actor_id is null or not exists (
    select 1 from public.profiles p where p.id = p_actor_id and p.is_active = true
  ) then
    raise exception 'Unauthorized actor account' using errcode = '42501';
  end if;

  select exists (
    select 1 from public.user_roles ur where ur.user_id = p_actor_id and ur.role = 'coordinator'
  ) into v_is_coord;

  select exists (
    select 1
    from public.class_supervisor_assignments csa
    join public.academic_supervisors sup on sup.id = csa.supervisor_id
    where csa.class_id = p_class_id
      and csa.is_active = true
      and sup.user_id = p_actor_id
  ) into v_is_sup;

  if not v_is_coord and not v_is_sup then
    raise exception 'Permission denied: caller is not coordinator or assigned supervisor for this class' using errcode = '42501';
  end if;

  select * into v_cls from public.academic_classes where id = p_class_id;
  if not found then
    raise exception 'Academic class not found' using errcode = 'P0002';
  end if;

  if p_mode not in ('IMPORT_BATCH', 'PENDING', 'RETRY_FAILED', 'RESEND_EXPIRED', 'SINGLE') then
    raise exception 'Invalid invitation batch mode: %', p_mode using errcode = 'P0001';
  end if;

  select p.full_name, p.email into v_sup_name, v_sup_email
  from public.profiles p
  where p.id = p_actor_id;

  v_hours := greatest(1, least(coalesce(v_configured_hours, 48), 720));

  for v_row in
    select
      si.id as student_identity_id,
      si.student_number,
      si.full_name,
      si.personal_email,
      si.activation_status,
      (
        select tok.expires_at from private.student_activation_tokens tok
        where tok.student_identity_id = si.id and tok.revoked_at is null and tok.consumed_at is null
        order by tok.created_at desc limit 1
      ) as active_expires_at,
      (
        select deliv.delivery_status from public.student_invitation_deliveries deliv
        where deliv.student_identity_id = si.id and deliv.class_id = p_class_id and deliv.channel = 'EMAIL'
        order by deliv.created_at desc limit 1
      ) as last_email_status
    from public.class_enrolments ce
    join public.student_identities si on si.id = ce.student_identity_id
    where ce.class_id = p_class_id
      and ce.enrolment_status = 'ENROLLED'
      and (p_student_identity_ids is null or si.id = any(p_student_identity_ids))
    order by si.student_number asc
  loop
    -- Never email VERIFIED, PENDING_EMAIL_VERIFICATION, SUSPENDED, or blank email students
    if v_row.activation_status in ('VERIFIED', 'PENDING_EMAIL_VERIFICATION', 'SUSPENDED')
       or v_row.personal_email is null then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    -- Mode-specific filtering & anti-duplicate protection
    if p_mode in ('IMPORT_BATCH', 'PENDING') then
      if v_row.last_email_status in ('SENT', 'DELIVERED', 'PENDING')
         and v_row.active_expires_at is not null
         and v_row.active_expires_at > now() then
        v_skipped := v_skipped + 1;
        continue;
      end if;
    elsif p_mode = 'RETRY_FAILED' then
      if coalesce(v_row.last_email_status, '') not in ('FAILED', 'BOUNCED', 'PENDING') then
        v_skipped := v_skipped + 1;
        continue;
      end if;
    elsif p_mode = 'RESEND_EXPIRED' then
      if not (v_row.activation_status = 'INVITATION_ISSUED' and v_row.active_expires_at is not null and v_row.active_expires_at <= now()) then
        v_skipped := v_skipped + 1;
        continue;
      end if;
    end if;

    -- Rate-limit: at most 5 emails to the same student identity within 15 minutes (unless single resend override? enforce on bulk >=5)
    select count(*) into v_recent_email_count
    from public.student_invitation_deliveries d
    where d.student_identity_id = v_row.student_identity_id
      and d.channel = 'EMAIL'
      and d.created_at >= now() - interval '15 minutes';

    if v_recent_email_count >= 5 then
      v_rate_limited := v_rate_limited + 1;
      continue;
    end if;

    -- Revoke any active unconsumed tokens before issuing a fresh one
    update private.student_activation_tokens
    set revoked_at = now(),
        revoked_reason = 'Superseded by email invitation (' || p_mode || ')'
    where student_identity_id = v_row.student_identity_id
      and consumed_at is null
      and revoked_at is null;

    -- Generate cryptographically random LEAP-XXXX-YYYY registration code
    v_code := '';
    v_bytes := extensions.gen_random_bytes(8);
    for v_i in 0..7 loop
      v_code := v_code || substr(v_chars, (get_byte(v_bytes, v_i) % length(v_chars)) + 1, 1);
    end loop;
    v_raw_secret := 'LEAP-' || substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4);
    v_norm_secret := 'LEAP' || v_code;
    v_hash := encode(extensions.digest(v_norm_secret::bytea, 'sha256'), 'hex');
    v_expires_at := now() + make_interval(hours => v_hours);

    insert into private.student_activation_tokens (
      student_identity_id, class_id, token_type, token_hash, target_email, issued_by, expires_at
    ) values (
      v_row.student_identity_id, p_class_id, 'ACTIVATION_CODE', v_hash, v_row.personal_email, p_actor_id, v_expires_at
    )
    returning id into v_token_id;

    insert into public.student_invitation_deliveries (
      token_id, student_identity_id, class_id, recipient_email, channel, delivery_status,
      expires_at, created_by
    ) values (
      v_token_id, v_row.student_identity_id, p_class_id, v_row.personal_email, 'EMAIL', 'PENDING',
      v_expires_at, p_actor_id
    )
    returning id into v_delivery_id;

    update public.student_identities
    set activation_status = 'INVITATION_ISSUED'
    where id = v_row.student_identity_id
      and activation_status in ('NOT_ACTIVATED', 'INVITATION_ISSUED');

    v_items := v_items || jsonb_build_object(
      'delivery_id', v_delivery_id,
      'token_id', v_token_id,
      'student_identity_id', v_row.student_identity_id,
      'student_number', v_row.student_number,
      'student_name', v_row.full_name,
      'recipient_email', v_row.personal_email,
      'registration_code', v_raw_secret,
      'expires_at', v_expires_at,
      'expiry_hours', v_hours
    );
  end loop;

  return jsonb_build_object(
    'class', jsonb_build_object(
      'id', v_cls.id,
      'class_code', v_cls.class_code,
      'class_name', v_cls.class_name,
      'programme', v_cls.programme,
      'faculty', v_cls.faculty,
      'academic_level', v_cls.academic_level,
      'semester', v_cls.semester,
      'academic_year', v_cls.academic_year
    ),
    'supervisor', jsonb_build_object(
      'full_name', coalesce(v_sup_name, 'Academic Supervisor'),
      'email', coalesce(v_sup_email, 'leap@limkokwing.edu.sl')
    ),
    'skipped', v_skipped,
    'rate_limited', v_rate_limited,
    'items', v_items
  );
end;
$$;

create or replace function public.internal_record_invitation_delivery_result(
  p_delivery_id uuid,
  p_actor_id uuid,
  p_status text,
  p_provider text,
  p_provider_message_id text default null,
  p_error_message text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deliv public.student_invitation_deliveries;
begin
  if p_status not in ('PENDING', 'SENT', 'DELIVERED', 'FAILED', 'BOUNCED') then
    raise exception 'Invalid delivery status: %', p_status using errcode = 'P0001';
  end if;

  update public.student_invitation_deliveries
  set delivery_status     = p_status,
      provider            = left(coalesce(nullif(trim(p_provider), ''), 'UNKNOWN'), 60),
      provider_message_id = nullif(trim(p_provider_message_id), ''),
      error_message       = left(nullif(trim(p_error_message), ''), 500),
      attempt_count       = attempt_count + 1,
      last_attempt_at     = now(),
      sent_at             = case when p_status in ('SENT', 'DELIVERED') then coalesce(sent_at, now()) else sent_at end,
      delivered_at        = case when p_status = 'DELIVERED' then coalesce(delivered_at, now()) else delivered_at end
  where id = p_delivery_id
  returning * into v_deliv;

  if not found then
    return;
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values (
    p_actor_id,
    case
      when p_status in ('SENT', 'DELIVERED') then 'INVITATION_EMAIL_SENT'
      else 'INVITATION_EMAIL_FAILED'
    end,
    'student_invitation_deliveries',
    p_delivery_id::text,
    jsonb_build_object(
      'student_identity_id', v_deliv.student_identity_id,
      'class_id', v_deliv.class_id,
      'recipient_email', v_deliv.recipient_email,
      'delivery_status', p_status,
      'provider', p_provider,
      'error_message', left(coalesce(p_error_message, ''), 200)
    )
  );
end;
$$;

-- Grants for newly added / updated RPCs
revoke all on function
  public.supervisor_update_student_email(uuid, uuid, text),
  public.supervisor_get_student_invitation_history(uuid, uuid),
  public.supervisor_issue_student_activation(uuid, uuid, text, integer)
from public, anon;

grant execute on function
  public.supervisor_update_student_email(uuid, uuid, text),
  public.supervisor_get_student_invitation_history(uuid, uuid),
  public.supervisor_issue_student_activation(uuid, uuid, text, integer)
to authenticated, service_role;

revoke all on function
  public.internal_prepare_student_invitation_emails(uuid, uuid, text, uuid[]),
  public.internal_record_invitation_delivery_result(uuid, uuid, text, text, text, text)
from public, anon, authenticated;

grant execute on function
  public.internal_prepare_student_invitation_emails(uuid, uuid, text, uuid[]),
  public.internal_record_invitation_delivery_result(uuid, uuid, text, text, text, text)
to service_role;
