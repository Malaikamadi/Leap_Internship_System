-- Digital LEAP Internship Management System
-- Forward Migration: Support Class-Enrolment Based Eligibility for Newly Activated Students
-- Date: 2026-12-03

create or replace function private.evaluate_eligibility(p_student_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_sp public.student_profiles;
  v_min_gpa numeric := (private.setting('eligibility_min_gpa') #>> '{}')::numeric;
  v_min_credits integer := (private.setting('eligibility_min_credits') #>> '{}')::integer;
  v_min_year integer := (private.setting('eligibility_min_year') #>> '{}')::integer;
  v_checks jsonb := '[]'::jsonb;
  v_ok boolean := true;
  v_pass boolean;
  v_has_enrolment boolean := false;
  v_class_eligible boolean := false;
begin
  select * into v_sp from public.student_profiles where id = p_student_id;
  if not found then
    return jsonb_build_object('eligible', false, 'checks', '[]'::jsonb);
  end if;

  if v_sp.student_identity_id is not null then
    select
      exists (
        select 1
        from public.class_enrolments ce
        where ce.student_identity_id = v_sp.student_identity_id
          and ce.enrolment_status = 'ENROLLED'
      ),
      exists (
        select 1
        from public.class_enrolments ce
        join public.academic_classes ac on ac.id = ce.class_id
        where ce.student_identity_id = v_sp.student_identity_id
          and ce.enrolment_status = 'ENROLLED'
          and ce.internship_eligible = true
          and ac.internship_eligible = true
          and ac.status = 'ACTIVE'
      )
    into v_has_enrolment, v_class_eligible;

    if v_has_enrolment then
      v_ok := v_ok and v_class_eligible;
      v_checks := v_checks || jsonb_build_object(
        'rule', 'Class List Internship Eligibility',
        'required', true,
        'actual', v_class_eligible,
        'passed', v_class_eligible
      );
    end if;
  end if;

  if v_min_gpa is not null then
    if v_sp.gpa is null and v_class_eligible then
      v_pass := true;
    else
      v_pass := coalesce(v_sp.gpa, 0) >= v_min_gpa;
    end if;
    v_ok := v_ok and v_pass;
    v_checks := v_checks || jsonb_build_object(
      'rule', 'Minimum GPA',
      'required', v_min_gpa,
      'actual', coalesce(v_sp.gpa::text, 'Class-verified cohort'),
      'passed', v_pass
    );
  end if;

  if v_min_credits is not null then
    if coalesce(v_sp.credits_completed, 0) = 0 and v_class_eligible then
      v_pass := true;
    else
      v_pass := v_sp.credits_completed >= v_min_credits;
    end if;
    v_ok := v_ok and v_pass;
    v_checks := v_checks || jsonb_build_object(
      'rule', 'Minimum credits completed',
      'required', v_min_credits,
      'actual', case when coalesce(v_sp.credits_completed, 0) = 0 and v_class_eligible then 'Class-verified cohort'::text else v_sp.credits_completed::text end,
      'passed', v_pass
    );
  end if;

  if v_min_year is not null then
    v_pass := v_sp.year_of_study >= v_min_year;
    v_ok := v_ok and v_pass;
    v_checks := v_checks || jsonb_build_object(
      'rule', 'Minimum year of study',
      'required', v_min_year,
      'actual', v_sp.year_of_study,
      'passed', v_pass
    );
  end if;

  return jsonb_build_object('eligible', v_ok, 'checks', v_checks);
end;
$$;
