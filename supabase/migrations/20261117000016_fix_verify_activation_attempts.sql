-- Digital LEAP Internship Management System
-- Forward Migration: Align verify_student_activation_candidate with student_activation_attempts schema
-- Date: 2026-12-03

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

  select * into v_si
  from public.student_identities si
  where si.student_number = v_norm_id;

  if not found then
    insert into private.student_activation_attempts (student_number_input, email_input, attempt_status)
    values (v_norm_id, v_norm_email, 'REJECTED_NOT_FOUND');
    return jsonb_build_object('ok', false, 'error', v_generic_error);
  end if;

  if v_si.activation_status in ('VERIFIED', 'SUSPENDED', 'PENDING_EMAIL_VERIFICATION')
     or v_si.auth_user_id is not null then
    insert into private.student_activation_attempts (student_identity_id, student_number_input, email_input, attempt_status)
    values (v_si.id, v_norm_id, v_norm_email, 'REJECTED_ALREADY_CLAIMED');
    return jsonb_build_object('ok', false, 'error', v_generic_error);
  end if;

  if v_si.personal_email is not null and lower(v_si.personal_email) <> v_norm_email then
    insert into private.student_activation_attempts (student_identity_id, student_number_input, email_input, attempt_status)
    values (v_si.id, v_norm_id, v_norm_email, 'REJECTED_EMAIL_MISMATCH');
    return jsonb_build_object('ok', false, 'error', v_generic_error);
  end if;

  if not exists (
    select 1 from public.class_enrolments ce
    join public.academic_classes ac on ac.id = ce.class_id
    where ce.student_identity_id = v_si.id
      and ce.enrolment_status = 'ENROLLED'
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
    and tok.consumed_at is null
  limit 1;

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

  if v_tok.target_email is not null and lower(v_tok.target_email) <> v_norm_email then
    insert into private.student_activation_attempts (student_identity_id, student_number_input, email_input, attempt_status)
    values (v_si.id, v_norm_id, v_norm_email, 'REJECTED_EMAIL_MISMATCH');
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
