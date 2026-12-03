-- =============================================================================
-- Migration 8: Storage Buckets for Official Report Templates & Attachments,
-- RBAC Permission Catalog Updates, and Seeded Official / Provisional Templates
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Private Storage Buckets & RLS Policies
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'report-templates',
    'report-templates',
    false,
    15728640,
    array['application/pdf']
  ),
  (
    'report-attachments',
    'report-attachments',
    false,
    10485760,
    array[
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/png',
      'image/jpeg'
    ]
  )
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists report_templates_bucket_select on storage.objects;
create policy report_templates_bucket_select on storage.objects
  for select to authenticated
  using (bucket_id = 'report-templates' and (select private.is_active_user()));

drop policy if exists report_templates_bucket_insert on storage.objects;
create policy report_templates_bucket_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'report-templates' and (select private.has_role('coordinator')));

drop policy if exists report_templates_bucket_update on storage.objects;
create policy report_templates_bucket_update on storage.objects
  for update to authenticated
  using (bucket_id = 'report-templates' and (select private.has_role('coordinator')))
  with check (bucket_id = 'report-templates' and (select private.has_role('coordinator')));

drop policy if exists report_templates_bucket_delete on storage.objects;
create policy report_templates_bucket_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'report-templates' and (select private.has_role('coordinator')));

drop policy if exists report_attachments_bucket_select on storage.objects;
create policy report_attachments_bucket_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'report-attachments'
    and (
      (select private.has_role('coordinator'))
      or owner = (select auth.uid())
      or exists (
        select 1
        from public.report_attachments ra
        where ra.bucket_id = 'report-attachments'
          and ra.storage_path = name
          and (
            (ra.submission_id is not null and ra.submission_id in (select s.id from public.report_submissions s))
            or (ra.progress_report_id is not null and ra.progress_report_id in (select pr.id from public.progress_reports pr))
          )
      )
    )
  );

drop policy if exists report_attachments_bucket_insert on storage.objects;
create policy report_attachments_bucket_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'report-attachments'
    and (select private.is_active_user())
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists report_attachments_bucket_delete on storage.objects;
create policy report_attachments_bucket_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'report-attachments'
    and owner = (select auth.uid())
  );

-- Delete attachment RPC
create or replace function public.delete_report_attachment(p_attachment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_att public.report_attachments;
  v_status public.report_status;
begin
  select * into v_att from public.report_attachments where id = p_attachment_id for update;
  if not found or v_att.uploaded_by <> auth.uid() then
    raise exception 'Attachment not found' using errcode = 'P0002';
  end if;

  if v_att.submission_id is not null then
    select status into v_status from public.report_submissions where id = v_att.submission_id;
  else
    select status into v_status from public.progress_reports where id = v_att.progress_report_id;
  end if;

  if v_status not in ('DRAFT', 'CORRECTION_REQUIRED') then
    raise exception 'Attachments cannot be removed once report is %', v_status using errcode = 'P0001';
  end if;

  delete from public.report_attachments where id = p_attachment_id;
  perform private.log_audit('REPORT_ATTACHMENT_DELETED', 'report_attachments', p_attachment_id::text);
end;
$$;

revoke execute on function public.delete_report_attachment(uuid) from public, anon;
grant execute on function public.delete_report_attachment(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Reference RBAC Catalog Entries
-- ---------------------------------------------------------------------------
insert into public.permissions (code, module, description) values
  ('template.manage',              'reports', 'Create, publish, version, archive, and assign official report templates'),
  ('official_report.submit',       'reports', 'Draft, declare, submit, and export official event and internship reports'),
  ('official_report.review',       'reports', 'Review submitted official reports and request corrections or accept')
on conflict (code) do nothing;

insert into public.role_permissions (role, permission) values
  ('student',     'official_report.submit'),
  ('supervisor',  'official_report.submit'),
  ('supervisor',  'official_report.review'),
  ('coordinator', 'template.manage'),
  ('coordinator', 'official_report.review')
on conflict (role, permission) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Seed Official Career Fair 2026 Template & Provisional Templates
-- ---------------------------------------------------------------------------
do $$
declare
  v_tpl_id uuid;
  v_ver_id uuid;
begin
  -- 3A. Career Fair Student Participation Report (2026) — Source of Truth: CAREER FAIR (2026) REPORT TEMPLATE.pdf
  insert into public.report_templates (
    code, category, audience, title, description, is_provisional, status
  ) values (
    'career-fair-participation',
    'CAREER_FAIR',
    'STUDENT',
    'Career Fair Student Participation Report',
    'Official Limkokwing University Sierra Leone student participation report capturing Day One career readiness workshops, Day Two industry engagement, organisations engaged, career action plan, and student declaration.',
    false,
    'PUBLISHED'
  )
  on conflict (code) do nothing
  returning id into v_tpl_id;

  if v_tpl_id is not null then
    insert into public.report_template_versions (
      template_id, version_number, academic_year, reporting_period, event_name, event_theme,
      instructions, default_due_at, is_historical_deadline, requires_declaration, declaration_text,
      official_pdf_bucket, official_pdf_path, official_pdf_filename,
      schema_definition, published_at
    ) values (
      v_tpl_id,
      1,
      '2026/2027',
      'Career Fair 2026 Event Cycle',
      'CAREER FAIR 2026',
      'Preparing Talents for the Future of Work',
      'Complete all six sections reflecting your participation in Career Fair 2026, complete at least one row in Organisations Engaged (five rows provided), specify target dates for all three Career Action Plan items, and sign the Student Declaration.',
      '2026-11-11 12:00:00+00'::timestamptz,
      true,
      true,
      'I declare that this report accurately reflects my participation and learning experiences during Career Fair 2026.',
      'report-templates',
      'career-fair-2026/career-fair-2026-report-template.pdf',
      'CAREER FAIR (2026) REPORT TEMPLATE.pdf',
      jsonb_build_object(
        'template_source', 'CAREER FAIR (2026) REPORT TEMPLATE.pdf',
        'historical_deadline_note', 'The deadline for submission of this is Wednesday, 11th November 2026 at 12:00 pm.',
        'sections', jsonb_build_array(
          jsonb_build_object('number', '1.0', 'title', 'INTRODUCTION', 'type', 'textarea'),
          jsonb_build_object('number', '2.0', 'title', 'DAY ONE: CAREER READINESS', 'type', 'structured_group'),
          jsonb_build_object('number', '3.0', 'title', 'DAY TWO: CAREER FAIR AND INDUSTRY ENGAGEMENT', 'type', 'structured_with_table', 'initial_org_rows', 5),
          jsonb_build_object('number', '4.0', 'title', 'KEY LESSONS AND CAREER ACTION PLAN', 'type', 'lessons_and_action_table'),
          jsonb_build_object('number', '5.0', 'title', 'CHALLENGES AND RECOMMENDATIONS', 'type', 'two_fields'),
          jsonb_build_object('number', '6.0', 'title', 'CONCLUSION', 'type', 'textarea')
        )
      ),
      now()
    )
    returning id into v_ver_id;

    update public.report_templates set current_version_id = v_ver_id where id = v_tpl_id;
  end if;

  -- 3B. Provisional Student Internship Report (awaiting official university template PDF)
  insert into public.report_templates (
    code, category, audience, title, description, is_provisional, status
  ) values (
    'student-internship-report',
    'STUDENT_INTERNSHIP',
    'STUDENT',
    'Student Internship Summary Report (Provisional)',
    'Provisional end-of-placement student internship summary structure pending university-approved official template.',
    true,
    'PUBLISHED'
  )
  on conflict (code) do nothing
  returning id into v_tpl_id;

  if v_tpl_id is not null then
    insert into public.report_template_versions (
      template_id, version_number, academic_year, reporting_period, event_name,
      instructions, requires_declaration, declaration_text, schema_definition, published_at
    ) values (
      v_tpl_id, 1, '2026/2027', 'End of Placement', 'LEAP Internship Placement',
      'Provisional internship summary form. Periodic placement logbooks continue under Placement Progress Logbooks.',
      true,
      'I declare that this internship report accurately represents my workplace experience and deliverables.',
      jsonb_build_object('provisional', true, 'fields', jsonb_build_array('executive_summary', 'key_projects', 'skills_applied', 'challenges', 'recommendations')),
      now()
    )
    returning id into v_ver_id;

    update public.report_templates set current_version_id = v_ver_id where id = v_tpl_id;
  end if;

  -- 3C. Provisional Academic Supervisor Report
  insert into public.report_templates (
    code, category, audience, title, description, is_provisional, status
  ) values (
    'academic-supervisor-report',
    'ACADEMIC_SUPERVISOR',
    'SUPERVISOR',
    'Academic Supervisor Supervision Report (Provisional)',
    'Provisional academic supervision report structure capturing student performance observations, challenges, recommendations, and follow-up actions pending university-approved template.',
    true,
    'PUBLISHED'
  )
  on conflict (code) do nothing
  returning id into v_tpl_id;

  if v_tpl_id is not null then
    insert into public.report_template_versions (
      template_id, version_number, academic_year, reporting_period, event_name,
      instructions, requires_declaration, declaration_text, schema_definition, published_at
    ) values (
      v_tpl_id, 1, '2026/2027', 'Academic Supervision Cycle', 'LEAP Academic Supervision',
      'Select an assigned student placement, document observations, challenges, recommendations, and follow-up actions, and sign the supervisor declaration.',
      true,
      'I declare that this academic supervision report accurately reflects my observations and assessment of the assigned student.',
      jsonb_build_object('provisional', true, 'fields', jsonb_build_array('performance_observations', 'challenges_concerns', 'recommendations', 'follow_up_actions')),
      now()
    )
    returning id into v_ver_id;

    update public.report_templates set current_version_id = v_ver_id where id = v_tpl_id;
  end if;

  -- 3D. Provisional Internship Visitation Report
  insert into public.report_templates (
    code, category, audience, title, description, is_provisional, status
  ) values (
    'internship-visitation-report',
    'INTERNSHIP_VISITATION',
    'SUPERVISOR',
    'Internship Visitation Report (Provisional)',
    'Provisional workplace visitation report structure capturing visit date, site location, performance observations, workplace concerns, recommendations, and follow-up actions pending university-approved template.',
    true,
    'PUBLISHED'
  )
  on conflict (code) do nothing
  returning id into v_tpl_id;

  if v_tpl_id is not null then
    insert into public.report_template_versions (
      template_id, version_number, academic_year, reporting_period, event_name,
      instructions, requires_declaration, declaration_text, schema_definition, published_at
    ) values (
      v_tpl_id, 1, '2026/2027', 'Workplace Visitation', 'LEAP Workplace Site Visit',
      'Record visit date, location, student performance observations, workplace concerns, recommendations, and follow-up actions.',
      true,
      'I declare that this visitation report accurately records the workplace visit conducted for the assigned intern.',
      jsonb_build_object('provisional', true, 'fields', jsonb_build_array('visit_date', 'visit_location', 'workplace_mentor_met', 'performance_observations', 'challenges_concerns', 'recommendations', 'follow_up_actions')),
      now()
    )
    returning id into v_ver_id;

    update public.report_templates set current_version_id = v_ver_id where id = v_tpl_id;
  end if;
end $$;
