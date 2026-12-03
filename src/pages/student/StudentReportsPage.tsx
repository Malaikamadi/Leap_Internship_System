import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import {
  CareerFairFormData,
  PlacementRow,
  ProgressReportRow,
  ReportAssignmentRow,
  ReportFeedbackRow,
  ReportSubmissionReviewRow,
  ReportSubmissionRevisionRow,
  ReportSubmissionRow,
  ReportTemplateRow,
  ReportTemplateVersionRow,
  StudentProfileRow,
} from '../../types/database';
import { Card, CardHeader, CardTitle } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Button } from '../../components/ui/Button';
import { CareerFairReportForm } from '../../components/reports/CareerFairReportForm';
import { GenericOfficialReportForm } from '../../components/reports/GenericOfficialReportForm';
import { ReportAttachmentsPanel } from '../../components/reports/ReportAttachmentsPanel';
import { ReportPreviewModal } from '../../components/reports/ReportPreviewModal';
import {
  createDefaultCareerFairData,
  downloadOfficialBlankTemplate,
  generateOfficialReportPdf,
  normalizeCareerFairData,
} from '../../lib/reportPdf';
import { formatDate, formatDateTime } from '../../lib/utils';
import {
  AlertCircle,
  Award,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileDown,
  History,
  Lock,
  Plus,
  Save,
  Send,
} from 'lucide-react';

interface OfficialTemplateItem {
  template: ReportTemplateRow;
  version: ReportTemplateVersionRow;
  assignment: ReportAssignmentRow | null;
  submission: ReportSubmissionRow | null;
}

export const StudentReportsPage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'logbooks' ? 'logbooks' : 'official';
  const requestedCategory = searchParams.get('category');

  const [activeTab, setActiveTab] = useState<'official' | 'logbooks'>(initialTab);
  const [loading, setLoading] = useState(true);
  const [studentProfile, setStudentProfile] = useState<StudentProfileRow | null>(null);
  const [placement, setPlacement] = useState<PlacementRow | null>(null);

  // Official Reports state
  const [officialTemplates, setOfficialTemplates] = useState<ReportTemplateRow[]>([]);
  const [officialVersions, setOfficialVersions] = useState<ReportTemplateVersionRow[]>([]);
  const [assignments, setAssignments] = useState<ReportAssignmentRow[]>([]);
  const [officialSubmissions, setOfficialSubmissions] = useState<ReportSubmissionRow[]>([]);
  const [submissionReviews, setSubmissionReviews] = useState<ReportSubmissionReviewRow[]>([]);
  const [submissionRevisions, setSubmissionRevisions] = useState<ReportSubmissionRevisionRow[]>([]);

  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [cfFormData, setCfFormData] = useState<CareerFairFormData>(createDefaultCareerFairData());
  const [genericFormData, setGenericFormData] = useState<Record<string, unknown>>({});
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [electronicSignature, setElectronicSignature] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [officialSaving, setOfficialSaving] = useState(false);
  const [officialSubmitting, setOfficialSubmitting] = useState(false);
  const [officialError, setOfficialError] = useState<string | null>(null);
  const [officialSuccess, setOfficialSuccess] = useState<string | null>(null);

  // Progress Logbooks state (preserved existing behavior)
  const [reports, setReports] = useState<ProgressReportRow[]>([]);
  const [feedbackByReport, setFeedbackByReport] = useState<Record<string, ReportFeedbackRow[]>>(
    {}
  );
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [periodStart, setPeriodStart] = useState('2026-12-01');
  const [periodEnd, setPeriodEnd] = useState('2026-12-14');
  const [hoursWorked, setHoursWorked] = useState<number>(80);
  const [activities, setActivities] = useState('');
  const [learningOutcomes, setLearningOutcomes] = useState('');
  const [challenges, setChallenges] = useState('');
  const [nextSteps, setNextSteps] = useState('');

  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);

    const { data: sp } = await supabase
      .from('student_profiles')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();

    const spRow = (sp as StudentProfileRow) || null;
    setStudentProfile(spRow);

    if (!spRow) {
      setLoading(false);
      return;
    }

    const [
      { data: plRows },
      { data: repRows },
      { data: tmplRows },
      { data: verRows },
      { data: assignRows },
      { data: subRows },
      { data: revRows },
      { data: histRows },
    ] = await Promise.all([
      supabase
        .from('placements')
        .select('*')
        .eq('student_id', spRow.id)
        .order('created_at', { ascending: false })
        .limit(1),
      supabase
        .from('progress_reports')
        .select('*')
        .eq('student_id', spRow.id)
        .order('report_number', { ascending: true }),
      supabase
        .from('report_templates')
        .select('*')
        .eq('audience', 'STUDENT')
        .neq('status', 'DRAFT')
        .order('created_at', { ascending: true }),
      supabase.from('report_template_versions').select('*'),
      supabase
        .from('report_assignments')
        .select('*')
        .eq('student_id', spRow.id)
        .eq('status', 'ACTIVE'),
      supabase
        .from('report_submissions')
        .select('*')
        .eq('student_id', spRow.id)
        .order('updated_at', { ascending: false }),
      supabase.from('report_submission_reviews').select('*').order('created_at', { ascending: false }),
      supabase.from('report_submission_revisions').select('*').order('version', { ascending: false }),
    ]);

    const pl = (plRows?.[0] as PlacementRow) || null;
    const repList = (repRows || []) as ProgressReportRow[];
    setPlacement(pl);
    setReports(repList);
    if (pl) setPeriodStart(pl.start_date);

    setOfficialTemplates((tmplRows || []) as ReportTemplateRow[]);
    setOfficialVersions((verRows || []) as ReportTemplateVersionRow[]);
    setAssignments((assignRows || []) as ReportAssignmentRow[]);
    setOfficialSubmissions((subRows || []) as ReportSubmissionRow[]);
    setSubmissionReviews((revRows || []) as ReportSubmissionReviewRow[]);
    setSubmissionRevisions((histRows || []) as ReportSubmissionRevisionRow[]);

    if (repList.length > 0) {
      const ids = repList.map((r) => r.id);
      const { data: fbRows } = await supabase
        .from('report_feedback')
        .select('*')
        .in('report_id', ids)
        .order('created_at', { ascending: false });

      const grouped: Record<string, ReportFeedbackRow[]> = {};
      for (const fb of (fbRows || []) as ReportFeedbackRow[]) {
        grouped[fb.report_id] = grouped[fb.report_id] || [];
        grouped[fb.report_id].push(fb);
      }
      setFeedbackByReport(grouped);
    } else {
      setFeedbackByReport({});
    }

    setLoading(false);
  }, [user?.id]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const officialItems: OfficialTemplateItem[] = useMemo(() => {
    const verById = Object.fromEntries(officialVersions.map((v) => [v.id, v]));
    const list: OfficialTemplateItem[] = [];

    for (const tmpl of officialTemplates) {
      // Find student's submission bound to any version of this template first
      const tmplVersionIds = new Set(
        officialVersions.filter((v) => v.template_id === tmpl.id).map((v) => v.id)
      );
      const matchingSub =
        officialSubmissions.find((s) => tmplVersionIds.has(s.template_version_id)) || null;
      const matchingAssign =
        assignments.find((a) => tmplVersionIds.has(a.template_version_id)) || null;

      // Version locked onto existing submission > assigned version > current published version
      const activeVersion =
        (matchingSub ? verById[matchingSub.template_version_id] : undefined) ||
        (matchingAssign ? verById[matchingAssign.template_version_id] : undefined) ||
        (tmpl.current_version_id ? verById[tmpl.current_version_id] : undefined);

      if (!activeVersion) continue;
      if (tmpl.status === 'ARCHIVED' && !matchingSub && !matchingAssign) continue;

      list.push({
        template: tmpl,
        version: activeVersion,
        assignment: matchingAssign,
        submission: matchingSub,
      });
    }
    return list;
  }, [officialTemplates, officialVersions, officialSubmissions, assignments]);

  useEffect(() => {
    if (officialItems.length === 0) return;
    if (!selectedTemplateId) {
      const preferred =
        (requestedCategory &&
          officialItems.find((i) => i.template.category === requestedCategory)) ||
        officialItems[0];
      setSelectedTemplateId(preferred.template.id);
    }
  }, [officialItems, requestedCategory, selectedTemplateId]);

  const selectedOfficialItem =
    officialItems.find((i) => i.template.id === selectedTemplateId) || officialItems[0] || null;

  // Hydrate form state when switching selected official report or after submission reload
  useEffect(() => {
    if (!selectedOfficialItem) return;
    const { template, submission } = selectedOfficialItem;
    if (template.category === 'CAREER_FAIR') {
      setCfFormData(normalizeCareerFairData(submission?.form_data));
    } else {
      setGenericFormData(submission?.form_data || {});
    }
    setDeclarationAccepted(Boolean(submission?.declaration_accepted));
    setElectronicSignature(
      submission?.electronic_signature || user?.full_name || ''
    );
  }, [selectedOfficialItem, user?.full_name]);

  const verifiedAuthorSnapshot = useMemo(() => {
    return {
      student_name: user?.full_name || '',
      student_number: studentProfile?.student_number || '',
      department_programme: studentProfile?.programme || '',
      faculty: studentProfile?.faculty || '',
      level_year: studentProfile?.year_of_study ? `Year ${studentProfile.year_of_study}` : '',
      year_of_study: studentProfile?.year_of_study ?? null,
      semester: studentProfile?.semester ?? null,
    };
  }, [user?.full_name, studentProfile]);

  const canEditOfficial =
    !selectedOfficialItem?.submission ||
    selectedOfficialItem.submission.status === 'DRAFT' ||
    selectedOfficialItem.submission.status === 'CORRECTION_REQUIRED';

  const handleSaveOfficialDraft = async (): Promise<string | null> => {
    if (!selectedOfficialItem) return null;
    setOfficialError(null);
    setOfficialSuccess(null);
    setOfficialSaving(true);

    const payload =
      selectedOfficialItem.template.category === 'CAREER_FAIR' ? cfFormData : genericFormData;

    const { data, error: rpcErr } = await supabase.rpc('student_save_report_submission', {
      p_submission_id: selectedOfficialItem.submission?.id || null,
      p_template_version_id: selectedOfficialItem.version.id,
      p_assignment_id: selectedOfficialItem.assignment?.id || null,
      p_placement_id: placement?.id || null,
      p_form_data: payload,
      p_declaration_accepted: declarationAccepted,
      p_electronic_signature: electronicSignature.trim() || null,
    });

    setOfficialSaving(false);
    if (rpcErr) {
      setOfficialError(rpcErr.message);
      return null;
    }

    const id = data as string;
    await loadReports();
    setOfficialSuccess('Report draft saved securely to PostgreSQL.');
    return id;
  };

  const handleSubmitOfficial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOfficialItem) return;
    setOfficialError(null);
    setOfficialSuccess(null);

    if (selectedOfficialItem.template.category === 'CAREER_FAIR') {
      if (!cfFormData.section_1_introduction.trim()) {
        setOfficialError('Section 1.0 (Introduction) is required.');
        return;
      }
      if (
        !cfFormData.section_2_day_one.cv_cover_letter.trim() ||
        !cfFormData.section_2_day_one.interview_skills.trim() ||
        !cfFormData.section_2_day_one.linkedin_networking.trim() ||
        !cfFormData.section_2_day_one.employability_impact.trim()
      ) {
        setOfficialError('All fields in Section 2.0 (Day One: Career Readiness) are required.');
        return;
      }
      if (
        !cfFormData.section_3_day_two.opening_and_panel_lessons.trim() ||
        !cfFormData.section_3_day_two.booth_interactions.trim()
      ) {
        setOfficialError('Panel discussion and booth interaction reflections in Section 3.0 are required.');
        return;
      }
      const filledOrgs = cfFormData.section_3_day_two.organisations_engaged.filter(
        (o) => o.organisation_name.trim() && o.key_lesson_or_opportunity.trim()
      );
      if (filledOrgs.length === 0) {
        setOfficialError('Record at least one Organisation Engaged and key lesson/opportunity in Section 3.0.');
        return;
      }
      if (!cfFormData.section_4_action_plan.major_lessons.trim()) {
        setOfficialError('Section 4.0 major lessons learned summary is required.');
        return;
      }
      const missingDate = cfFormData.section_4_action_plan.actions.find((a) => !a.target_date.trim());
      if (missingDate) {
        setOfficialError(`Please enter a target date for "${missingDate.action_label}".`);
        return;
      }
      if (
        !cfFormData.section_5_challenges_recommendations.challenges.trim() ||
        !cfFormData.section_5_challenges_recommendations.recommendations.trim() ||
        !cfFormData.section_6_conclusion.trim()
      ) {
        setOfficialError('Sections 5.0 (Challenges & Recommendations) and 6.0 (Conclusion) are required.');
        return;
      }
    } else {
      if (
        !String(genericFormData.executive_summary || '').trim() ||
        !String(genericFormData.projects_and_skills || '').trim() ||
        !String(genericFormData.conclusion_and_recommendations || '').trim()
      ) {
        setOfficialError('Executive summary, projects/skills, and conclusion fields are required.');
        return;
      }
    }

    if (selectedOfficialItem.version.requires_declaration) {
      if (!declarationAccepted) {
        setOfficialError('You must check and confirm the Student Declaration before submitting.');
        return;
      }
      if (!electronicSignature.trim()) {
        setOfficialError('Electronic signature (full legal name) is required.');
        return;
      }
    }

    setOfficialSubmitting(true);
    const savedId = await handleSaveOfficialDraft();
    if (!savedId) {
      setOfficialSubmitting(false);
      return;
    }

    const { error: subErr } = await supabase.rpc('student_submit_report_submission', {
      p_submission_id: savedId,
      p_declaration_accepted: declarationAccepted,
      p_electronic_signature: electronicSignature.trim() || null,
    });
    setOfficialSubmitting(false);

    if (subErr) {
      setOfficialError(subErr.message);
      return;
    }

    await loadReports();
    setOfficialSuccess('Official report submitted and snapshot archived.');
  };

  const handleDownloadOfficialBlank = async () => {
    if (!selectedOfficialItem) return;
    const res = await downloadOfficialBlankTemplate(
      selectedOfficialItem.version,
      selectedOfficialItem.template.category
    );
    if (!res.ok && res.error) setOfficialError(res.error);
  };

  const handleDownloadOfficialCompleted = async () => {
    if (!selectedOfficialItem) return;
    const fallbackSub: ReportSubmissionRow = selectedOfficialItem.submission || {
      id: 'draft-preview',
      template_version_id: selectedOfficialItem.version.id,
      assignment_id: selectedOfficialItem.assignment?.id || null,
      author_user_id: user?.id || '',
      student_id: studentProfile?.id || null,
      supervisor_id: null,
      placement_id: placement?.id || null,
      academic_year: selectedOfficialItem.version.academic_year,
      author_snapshot: verifiedAuthorSnapshot,
      form_data:
        selectedOfficialItem.template.category === 'CAREER_FAIR'
          ? (cfFormData as unknown as Record<string, unknown>)
          : genericFormData,
      status: 'DRAFT',
      version: 1,
      declaration_accepted: declarationAccepted,
      declaration_text_snapshot: selectedOfficialItem.version.declaration_text,
      electronic_signature: electronicSignature,
      declared_at: null,
      declared_by_user_id: null,
      submitted_at: null,
      reviewed_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    await generateOfficialReportPdf({
      template: selectedOfficialItem.template,
      version: selectedOfficialItem.version,
      submission: {
        ...fallbackSub,
        author_snapshot:
          fallbackSub.author_snapshot && Object.keys(fallbackSub.author_snapshot).length > 0
            ? fallbackSub.author_snapshot
            : verifiedAuthorSnapshot,
        form_data:
          selectedOfficialItem.template.category === 'CAREER_FAIR'
            ? (cfFormData as unknown as Record<string, unknown>)
            : genericFormData,
        electronic_signature: electronicSignature || fallbackSub.electronic_signature,
        declaration_accepted: declarationAccepted || fallbackSub.declaration_accepted,
      },
    });
  };

  // Existing Progress Report Handlers
  const selectedReport = reports.find((r) => r.id === selectedReportId) || null;
  const isActivePlacement = placement?.status === 'ACTIVE';
  const canEditSelected =
    isActivePlacement &&
    (!selectedReport ||
      selectedReport.status === 'DRAFT' ||
      selectedReport.status === 'CORRECTION_REQUIRED');

  const handleSelectReport = (rep: ProgressReportRow) => {
    setError(null);
    setSuccess(null);
    setSelectedReportId(rep.id);
    setPeriodStart(rep.period_start);
    setPeriodEnd(rep.period_end);
    setHoursWorked(rep.hours_worked);
    setActivities(rep.activities);
    setLearningOutcomes(rep.learning_outcomes);
    setChallenges(rep.challenges || '');
    setNextSteps(rep.next_steps || '');
  };

  const handleNewReport = () => {
    setError(null);
    setSuccess(null);
    setSelectedReportId(null);
    setPeriodStart(placement?.start_date || '2026-12-01');
    setPeriodEnd('2026-12-14');
    setHoursWorked(80);
    setActivities('');
    setLearningOutcomes('');
    setChallenges('');
    setNextSteps('');
  };

  const handleSaveDraft = async (): Promise<string | null> => {
    setError(null);
    setSuccess(null);
    setSaving(true);

    const { data: repId, error: rpcErr } = await supabase.rpc('student_save_report', {
      p_report_id: selectedReportId,
      p_period_start: periodStart,
      p_period_end: periodEnd,
      p_hours_worked: Number(hoursWorked),
      p_activities: activities.trim(),
      p_learning_outcomes: learningOutcomes.trim(),
      p_challenges: challenges.trim(),
      p_next_steps: nextSteps.trim(),
    });

    setSaving(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return null;
    }

    const id = repId as string;
    setSelectedReportId(id);
    await loadReports();
    setSuccess('Progress report draft saved to PostgreSQL.');
    return id;
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (activities.trim().length < 50) {
      setError(
        `Activities description must be at least 50 characters (currently ${activities.trim().length}).`
      );
      return;
    }
    if (learningOutcomes.trim().length < 30) {
      setError(
        `Learning outcomes must be at least 30 characters (currently ${learningOutcomes.trim().length}).`
      );
      return;
    }
    if (Number(hoursWorked) <= 0) {
      setError('Hours worked must be greater than zero.');
      return;
    }

    setSubmitting(true);
    const savedId = await handleSaveDraft();
    if (!savedId) {
      setSubmitting(false);
      return;
    }

    const { error: subErr } = await supabase.rpc('student_submit_report', {
      p_report_id: savedId,
    });
    setSubmitting(false);

    if (subErr) {
      setError(subErr.message);
      return;
    }

    await loadReports();
    setSuccess('Progress report submitted to your Academic Supervisor for review.');
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-xs text-slate-500">
        Loading reports and templates...
      </div>
    );
  }

  const activeOfficialReviews = selectedOfficialItem?.submission
    ? submissionReviews.filter((r) => r.submission_id === selectedOfficialItem.submission?.id)
    : [];
  const activeOfficialRevisions = selectedOfficialItem?.submission
    ? submissionRevisions.filter((r) => r.submission_id === selectedOfficialItem.submission?.id)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-200">
        <div>
          <h2 className="text-xl font-bold text-[#002B49]">
            Student Reports &amp; Official Templates
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Complete assigned Career Fair &amp; official university report templates alongside your
            ongoing placement progress logbooks
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setActiveTab('official');
              setSearchParams({ tab: 'official' });
            }}
            className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors flex items-center gap-1.5 ${
              activeTab === 'official'
                ? 'bg-[#002B49] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            Official &amp; Event Reports ({officialItems.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('logbooks');
              setSearchParams({ tab: 'logbooks' });
            }}
            className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors flex items-center gap-1.5 ${
              activeTab === 'logbooks'
                ? 'bg-[#002B49] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            Placement Progress Logbooks ({reports.length})
          </button>
        </div>
      </div>

      {activeTab === 'official' ? (
        <div className="space-y-6">
          {officialError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700 flex items-start gap-2.5"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{officialError}</span>
            </div>
          )}

          {officialSuccess && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800 flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{officialSuccess}</span>
            </div>
          )}

          {/* Available / Required Templates Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {officialItems.map((item) => {
              const dueAt = item.assignment?.due_at || item.version.default_due_at;
              const isSelected = selectedOfficialItem?.template.id === item.template.id;
              const isOverdue =
                !item.version.is_historical_deadline &&
                dueAt &&
                new Date(dueAt).getTime() < Date.now() &&
                (!item.submission || item.submission.status === 'DRAFT');

              return (
                <div
                  key={item.template.id}
                  onClick={() => {
                    setSelectedTemplateId(item.template.id);
                    setOfficialError(null);
                    setOfficialSuccess(null);
                  }}
                  className={`cursor-pointer rounded-xl border p-4 transition-all space-y-2 ${
                    isSelected
                      ? 'border-[#002B49] bg-[#002B49]/5 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#002B49]">{item.template.title}</p>
                      <p className="text-xs text-slate-500">
                        AY {item.version.academic_year} · v{item.version.version_number}
                      </p>
                    </div>
                    {item.submission ? (
                      <StatusBadge status={item.submission.status} />
                    ) : (
                      <StatusBadge status="PENDING" label="NOT STARTED" />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {item.assignment?.is_required && (
                      <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-800 font-semibold border border-teal-200">
                        Required
                      </span>
                    )}
                    {item.template.is_provisional && (
                      <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-medium border border-amber-200">
                        Provisional
                      </span>
                    )}
                    {isOverdue && (
                      <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 font-semibold border border-rose-200">
                        Overdue
                      </span>
                    )}
                  </div>

                  {dueAt && (
                    <p className="text-[11px] text-slate-600 flex items-center gap-1">
                      <CalendarClock className="w-3 h-3" />
                      Deadline: {formatDateTime(dueAt)}
                      {item.version.is_historical_deadline ? ' (Reference)' : ''}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {selectedOfficialItem ? (
            <div className="space-y-6">
              {selectedOfficialItem.submission?.status === 'CORRECTION_REQUIRED' &&
                activeOfficialReviews[0]?.comments && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 space-y-1">
                    <p className="font-bold">Coordinator Feedback — Corrections Required</p>
                    <p>{activeOfficialReviews[0].comments}</p>
                  </div>
                )}

              {selectedOfficialItem.template.category === 'CAREER_FAIR' ? (
                <CareerFairReportForm
                  templateTitle={selectedOfficialItem.template.title}
                  version={selectedOfficialItem.version}
                  submission={selectedOfficialItem.submission}
                  authorSnapshot={
                    selectedOfficialItem.submission?.author_snapshot &&
                    Object.keys(selectedOfficialItem.submission.author_snapshot).length > 0
                      ? selectedOfficialItem.submission.author_snapshot
                      : verifiedAuthorSnapshot
                  }
                  formData={cfFormData}
                  declarationAccepted={declarationAccepted}
                  electronicSignature={electronicSignature}
                  canEdit={canEditOfficial}
                  saving={officialSaving}
                  submitting={officialSubmitting}
                  dueAt={selectedOfficialItem.assignment?.due_at}
                  onChangeData={setCfFormData}
                  onChangeDeclaration={setDeclarationAccepted}
                  onChangeSignature={setElectronicSignature}
                  onSaveDraft={() => void handleSaveOfficialDraft()}
                  onSubmit={(e) => void handleSubmitOfficial(e)}
                  onPreview={() => setPreviewOpen(true)}
                  onDownloadBlankPdf={() => void handleDownloadOfficialBlank()}
                  onDownloadCompletedPdf={() => void handleDownloadOfficialCompleted()}
                />
              ) : (
                <GenericOfficialReportForm
                  template={selectedOfficialItem.template}
                  version={selectedOfficialItem.version}
                  submission={selectedOfficialItem.submission}
                  authorSnapshot={
                    selectedOfficialItem.submission?.author_snapshot &&
                    Object.keys(selectedOfficialItem.submission.author_snapshot).length > 0
                      ? selectedOfficialItem.submission.author_snapshot
                      : verifiedAuthorSnapshot
                  }
                  formData={genericFormData}
                  declarationAccepted={declarationAccepted}
                  electronicSignature={electronicSignature}
                  canEdit={canEditOfficial}
                  saving={officialSaving}
                  submitting={officialSubmitting}
                  dueAt={selectedOfficialItem.assignment?.due_at}
                  onChangeData={setGenericFormData}
                  onChangeDeclaration={setDeclarationAccepted}
                  onChangeSignature={setElectronicSignature}
                  onSaveDraft={() => void handleSaveOfficialDraft()}
                  onSubmit={(e) => void handleSubmitOfficial(e)}
                  onPreview={() => setPreviewOpen(true)}
                  onDownloadBlankPdf={() => void handleDownloadOfficialBlank()}
                  onDownloadCompletedPdf={() => void handleDownloadOfficialCompleted()}
                />
              )}

              <ReportAttachmentsPanel
                submissionId={selectedOfficialItem.submission?.id || null}
                canEdit={canEditOfficial}
              />

              {/* Revision & Review History */}
              {(activeOfficialRevisions.length > 0 || activeOfficialReviews.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-sm flex items-center gap-1.5">
                        <History className="w-4 h-4" />
                        Submission History ({activeOfficialRevisions.length})
                      </CardTitle>
                    </CardHeader>
                    {activeOfficialRevisions.length === 0 ? (
                      <p className="text-xs text-slate-500">Not submitted yet.</p>
                    ) : (
                      <ul className="space-y-2 text-xs">
                        {activeOfficialRevisions.map((rev) => (
                          <li
                            key={rev.id}
                            className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between"
                          >
                            <div>
                              <p className="font-semibold text-slate-800">Version v{rev.version}</p>
                              <p className="text-slate-500">
                                Signed: {rev.electronic_signature || '—'} ·{' '}
                                {formatDateTime(rev.created_at)}
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void handleDownloadOfficialCompleted()}
                            >
                              <FileDown className="w-3.5 h-3.5 mr-1" />
                              PDF
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-sm">
                        Reviewer Feedback ({activeOfficialReviews.length})
                      </CardTitle>
                    </CardHeader>
                    {activeOfficialReviews.length === 0 ? (
                      <p className="text-xs text-slate-500">No coordinator feedback yet.</p>
                    ) : (
                      <ul className="space-y-2 text-xs">
                        {activeOfficialReviews.map((rv) => (
                          <li
                            key={rv.id}
                            className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1"
                          >
                            <div className="flex items-center justify-between">
                              <StatusBadge status={rv.to_status} />
                              <span className="text-slate-500">{formatDateTime(rv.created_at)}</span>
                            </div>
                            {rv.comments && <p className="text-slate-700">{rv.comments}</p>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                </div>
              )}

              <ReportPreviewModal
                open={previewOpen}
                template={selectedOfficialItem.template}
                version={selectedOfficialItem.version}
                submission={selectedOfficialItem.submission}
                authorSnapshot={verifiedAuthorSnapshot}
                formData={
                  selectedOfficialItem.template.category === 'CAREER_FAIR'
                    ? (cfFormData as unknown as Record<string, unknown>)
                    : genericFormData
                }
                declarationAccepted={declarationAccepted}
                electronicSignature={electronicSignature}
                onClose={() => setPreviewOpen(false)}
                onDownloadPdf={() => void handleDownloadOfficialCompleted()}
              />
            </div>
          ) : (
            <Card>
              <p className="text-sm text-slate-500">
                No official student report templates have been published yet.
              </p>
            </Card>
          )}
        </div>
      ) : (
        /* Preserved Placement Progress Logbooks Tab */
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-600">
              Submit structured progress logbooks for your active placement and review academic
              supervisor feedback.
            </p>
            {isActivePlacement && (
              <Button variant="outline" size="sm" onClick={handleNewReport}>
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                New Progress Report
              </Button>
            )}
          </div>

          {!isActivePlacement && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
              <span>
                Progress reporting requires an <strong>ACTIVE</strong> placement. Current placement
                status: <strong>{placement?.status || 'NONE'}</strong>.
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700 flex items-start gap-2.5"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800 flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{success}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Submitted / Draft Reports List */}
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <ClipboardList className="h-4 w-4 text-teal-600" />
                  <span>Your Reports ({reports.length})</span>
                </CardTitle>
              </CardHeader>

              {reports.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No progress reports created yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {reports.map((rep) => {
                    const fbs = feedbackByReport[rep.id] || [];
                    const isSelected = rep.id === selectedReportId;
                    return (
                      <div
                        key={rep.id}
                        onClick={() => handleSelectReport(rep)}
                        className={`cursor-pointer rounded-xl border p-3.5 transition-all text-xs space-y-2 ${
                          isSelected
                            ? 'border-[#002B49] bg-slate-50'
                            : 'border-slate-200 hover:border-slate-300 bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900">
                            Report #{rep.report_number} (v{rep.version})
                          </span>
                          <StatusBadge status={rep.status} />
                        </div>
                        <p className="text-slate-500">
                          Period: {formatDate(rep.period_start)} — {formatDate(rep.period_end)} •{' '}
                          <strong>{rep.hours_worked} hrs</strong>
                        </p>
                        <p className="text-slate-700 line-clamp-2">{rep.activities}</p>

                        {fbs.length > 0 && (
                          <div className="rounded-lg bg-slate-100 p-2.5 border border-slate-200 space-y-1">
                            <p className="font-bold text-slate-800">
                              Supervisor Feedback ({formatDateTime(fbs[0].created_at)}):
                            </p>
                            <p className="text-slate-700">{fbs[0].comments}</p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Right: Report Editor / Viewer */}
            <div className="lg:col-span-7 space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    {selectedReport
                      ? `Report #${selectedReport.report_number} (${selectedReport.status})`
                      : 'Create New Progress Report'}
                  </CardTitle>
                  {selectedReport && <StatusBadge status={selectedReport.status} />}
                </CardHeader>

                <form onSubmit={handleSubmitReport} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label
                        htmlFor="rep-start"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Period Start *
                      </label>
                      <input
                        id="rep-start"
                        type="date"
                        required
                        disabled={!canEditSelected}
                        value={periodStart}
                        onChange={(e) => setPeriodStart(e.target.value)}
                        className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
                      />
                    </div>

                    <div>
                      <label htmlFor="rep-end" className="block text-xs font-semibold text-slate-700">
                        Period End *
                      </label>
                      <input
                        id="rep-end"
                        type="date"
                        required
                        disabled={!canEditSelected}
                        value={periodEnd}
                        onChange={(e) => setPeriodEnd(e.target.value)}
                        className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="rep-hours"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Hours Worked (1–200) *
                      </label>
                      <input
                        id="rep-hours"
                        type="number"
                        min={1}
                        max={200}
                        required
                        disabled={!canEditSelected}
                        value={hoursWorked}
                        onChange={(e) => setHoursWorked(Number(e.target.value))}
                        className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="rep-activities"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Tasks & Activities Completed * (min 50 characters)
                      </label>
                      <span className="text-[11px] text-slate-500">
                        {activities.trim().length} / 50+ chars
                      </span>
                    </div>
                    <textarea
                      id="rep-activities"
                      rows={4}
                      required
                      disabled={!canEditSelected}
                      value={activities}
                      onChange={(e) => setActivities(e.target.value)}
                      placeholder="Describe the engineering, analytical, or operational tasks you performed during this reporting period..."
                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="rep-outcomes"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Skills & Learning Outcomes * (min 30 characters)
                      </label>
                      <span className="text-[11px] text-slate-500">
                        {learningOutcomes.trim().length} / 30+ chars
                      </span>
                    </div>
                    <textarea
                      id="rep-outcomes"
                      rows={3}
                      required
                      disabled={!canEditSelected}
                      value={learningOutcomes}
                      onChange={(e) => setLearningOutcomes(e.target.value)}
                      placeholder="Document technical competencies, professional practices, and tools mastered..."
                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="rep-challenges"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Challenges Encountered
                      </label>
                      <textarea
                        id="rep-challenges"
                        rows={2}
                        disabled={!canEditSelected}
                        value={challenges}
                        onChange={(e) => setChallenges(e.target.value)}
                        className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
                      />
                    </div>

                    <div>
                      <label htmlFor="rep-next" className="block text-xs font-semibold text-slate-700">
                        Plan for Next Period
                      </label>
                      <textarea
                        id="rep-next"
                        rows={2}
                        disabled={!canEditSelected}
                        value={nextSteps}
                        onChange={(e) => setNextSteps(e.target.value)}
                        className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
                      />
                    </div>
                  </div>

                  {canEditSelected ? (
                    <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
                      <Button
                        type="button"
                        variant="outline"
                        size="md"
                        isLoading={saving}
                        onClick={handleSaveDraft}
                      >
                        <Save className="mr-1.5 h-4 w-4" />
                        <span>Save Draft</span>
                      </Button>
                      <Button type="submit" variant="primary" size="md" isLoading={submitting}>
                        <Send className="mr-1.5 h-4 w-4" />
                        <span>
                          {selectedReport?.status === 'CORRECTION_REQUIRED'
                            ? 'Resubmit Corrected Report'
                            : 'Submit Report to Supervisor'}
                        </span>
                      </Button>
                    </div>
                  ) : (
                    selectedReport && (
                      <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 border border-slate-200 flex items-center gap-2">
                        <Lock className="h-4 w-4 text-slate-500 shrink-0" />
                        <span>
                          {selectedReport.status === 'ACCEPTED'
                            ? 'This report has been accepted by your supervisor and is permanently locked.'
                            : 'This report is currently under supervisor review.'}
                        </span>
                      </div>
                    )
                  )}
                </form>
              </Card>

              <ReportAttachmentsPanel
                progressReportId={selectedReport?.id || null}
                canEdit={canEditSelected}
                title="Logbook Supporting Evidence & Timesheets"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
