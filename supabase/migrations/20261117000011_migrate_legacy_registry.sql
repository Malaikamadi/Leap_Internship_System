-- =============================================================================
-- Migration 11: Non-Destructive Legacy Student Registry -> Student Identity Migration
-- Preserves all existing student accounts, applications, placements, reports,
-- assessments, and records reconciliation totals cleanly without inventing classes.
-- =============================================================================

do $$
declare
  v_reg record;
  v_sp record;
  v_identity_id uuid;
  v_migrated_reg_count integer := 0;
  v_migrated_sp_count integer := 0;
begin
  -- 1. Migrate all rows from private.university_student_registry into public.student_identities
  for v_reg in
    select * from private.university_student_registry order by created_at asc
  loop
    insert into public.student_identities (
      student_number,
      full_name,
      personal_email,
      activation_status,
      auth_user_id,
      activated_at,
      legacy_registry_id
    ) values (
      upper(trim(v_reg.student_number)),
      trim(v_reg.full_name),
      lower(trim(v_reg.institutional_email)),
      case
        when v_reg.claimed_by_user_id is not null then 'VERIFIED'
        when v_reg.enrollment_status = 'SUSPENDED' then 'SUSPENDED'
        else 'NOT_ACTIVATED'
      end,
      v_reg.claimed_by_user_id,
      v_reg.claimed_at,
      v_reg.id
    )
    on conflict (student_number) do update
      set legacy_registry_id = coalesce(public.student_identities.legacy_registry_id, excluded.legacy_registry_id),
          auth_user_id       = coalesce(public.student_identities.auth_user_id, excluded.auth_user_id),
          activated_at       = coalesce(public.student_identities.activated_at, excluded.activated_at)
    returning id into v_identity_id;

    v_migrated_reg_count := v_migrated_reg_count + 1;
  end loop;

  -- 2. Link any existing student_profiles rows (e.g. demo or previously migrated students)
  --    to their canonical student_identity record
  for v_sp in
    select sp.id as sp_id, sp.user_id, sp.student_number, sp.registry_id, sp.registry_verified_at,
           p.full_name, p.email, p.is_active
    from public.student_profiles sp
    join public.profiles p on p.id = sp.user_id
    where sp.student_identity_id is null
  loop
    insert into public.student_identities (
      student_number,
      full_name,
      personal_email,
      activation_status,
      auth_user_id,
      activated_at,
      legacy_registry_id
    ) values (
      upper(trim(v_sp.student_number)),
      coalesce(nullif(trim(v_sp.full_name), ''), v_sp.student_number),
      lower(trim(v_sp.email)),
      case when v_sp.is_active then 'VERIFIED' else 'SUSPENDED' end,
      v_sp.user_id,
      coalesce(v_sp.registry_verified_at, now()),
      v_sp.registry_id
    )
    on conflict (student_number) do update
      set auth_user_id       = coalesce(public.student_identities.auth_user_id, excluded.auth_user_id),
          personal_email     = coalesce(public.student_identities.personal_email, excluded.personal_email),
          activated_at       = coalesce(public.student_identities.activated_at, excluded.activated_at),
          activation_status  = case
            when public.student_identities.auth_user_id is not null and v_sp.is_active then 'VERIFIED'
            else public.student_identities.activation_status
          end
    returning id into v_identity_id;

    update public.student_profiles
    set student_identity_id  = v_identity_id,
        registry_verified_at = coalesce(registry_verified_at, now())
    where id = v_sp.sp_id;

    v_migrated_sp_count := v_migrated_sp_count + 1;
  end loop;

  -- Also ensure all previously claimed student_profiles pointing to legacy_registry_id have student_identity_id set
  update public.student_profiles sp
  set student_identity_id = si.id
  from public.student_identities si
  where sp.student_identity_id is null
    and si.auth_user_id = sp.user_id;

  -- Record immutable reconciliation audit event
  insert into public.audit_logs (action, entity_type, entity_id, details)
  values (
    'LEGACY_REGISTRY_MIGRATED_TO_CLASS_MODEL',
    'student_identities',
    'migration_000011',
    jsonb_build_object(
      'migrated_registry_rows', v_migrated_reg_count,
      'migrated_student_profiles', v_migrated_sp_count,
      'total_student_identities', (select count(*) from public.student_identities),
      'total_linked_student_profiles', (select count(*) from public.student_profiles where student_identity_id is not null),
      'unassigned_class_identities', (
        select count(*) from public.student_identities si
        where not exists (select 1 from public.class_enrolments ce where ce.student_identity_id = si.id)
      )
    )
  );
end $$;
