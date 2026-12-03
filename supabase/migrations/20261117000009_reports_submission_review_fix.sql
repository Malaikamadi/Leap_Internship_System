-- Reconciles exact prior status tracking during official report submissions
-- for both students and academic supervisors without modifying applied migrations.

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
  v_prev_status public.report_status;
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
  v_prev_status := v_sub.status;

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
    v_prev_status,
    'SUBMITTED',
    case when v_prev_status = 'CORRECTION_REQUIRED' then 'Resubmitted after corrections' else 'Submitted with electronic declaration' end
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
  v_prev_status public.report_status;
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
  v_prev_status := v_sub.status;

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
    v_prev_status,
    'SUBMITTED',
    case when v_prev_status = 'CORRECTION_REQUIRED' then 'Resubmitted by Academic Supervisor' else 'Submitted by Academic Supervisor' end
  );

  perform private.log_audit('SUPERVISOR_REPORT_SUBMITTED', 'report_submissions', v_sub.id::text,
    jsonb_build_object('category', v_tpl.category, 'version', v_sub.version));
  perform private.notify_role('coordinator', 'report', 'Supervisor report submitted',
    coalesce(v_snapshot ->> 'supervisor_name', 'A supervisor') || ' submitted "' || v_tpl.title || '".',
    '/app/coordinator/reports');
end;
$$;
