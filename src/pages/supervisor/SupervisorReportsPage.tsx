import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import {
  AcademicSupervisorRow,
  HostOrganizationRow,
  PlacementRow,
  ProgressReportRow,
  ReportAssignmentRow,
  ReportFeedbackRow,
  ReportStatus,
  ReportSubmissionReviewRow,
  ReportSubmissionRevisionRow,
  ReportSubmissionRow,
  ReportTemplateRow,
  ReportTemplateVersionRow,
  StudentProfileRow,
} from '../../types/database';
import { UserProfile } from '../../types/auth';
import { Card, CardHeader, CardTitle } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Button } from '../../components/ui/Button';
import { GenericOfficialReportForm } from '../../components/reports/GenericOfficialReportForm';
import { ReportAttachmentsPanel } from '../../components/reports/ReportAttachmentsPanel';
import { ReportPreviewModal } from '../../components/reports/ReportPreviewModal';
import { downloadOfficialBlankTemplate, generateOfficialReportPdf } from '../../lib/reportPdf';
import { formatDate, formatDateTime } from '../../lib/utils';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Eye,
  FileCheck2,
  FileDown,
  FileSpreadsheet,
  History,
  Play,
  RotateCcw,
} from 'lucide-react';

type SupervisorTab = 'logbooks' | 'official-student' | 'supervisor-reports';

export const SupervisorReportsPage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const categoryParam = searchParams.get('category');

  const initialTab: SupervisorTab =
    tabParam === 'supervisor-reports'
      ? 'supervisor-reports'
      : tabParam === 'official-student'
      ? 'official-student'
      : 'logbooks';

  const [activeTab, setActiveTab] = useState<SupervisorTab>(initialTab);
  const [loading, setLoading] = useState(true);

  // Shared lookup state
  const [supervisorProfile, setSupervisorProfile] = useState<AcademicSupervisorRow | null>(null);
  const [placements, setPlacements] = useState<PlacementRow[]>([]);
  const [organizations, setOrganizations] = useState<HostOrganizationRow[]>([]);
  const [students, setStudents] = useState<StudentProfileRow[]>([]);
  const [profiles, setProfiles] = useState<UserProfile[]>([]);

  // Logbooks state (preserved)
  const [reports, setReports] = useState<ProgressReportRow[]>([]);
  const [feedback, setFeedback] = useState<ReportFeedbackRow[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [comments, setComments] = useState('');
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Official Reports state
  const [templates, setTemplates] = useState<ReportTemplateRow[]>([]);
  const [versions, setVersions] = useState<ReportTemplateVersionRow[]>([]);
  const [assignments, setAssignments] = useState<ReportAssignmentRow[]>([]);
  const [officialSubmissions, setOfficialSubmissions] = useState<ReportSubmissionRow[]>([]);
  const [submissionReviews, setSubmissionReviews] = useState<ReportSubmissionReviewRow[]>([]);
  const [submissionRevisions, setSubmissionRevisions] = useState<ReportSubmissionRevisionRow[]>([]);

  // Student Official Submission Review state
  const [selectedStudentSubId, setSelectedStudentSubId] = useState<string | null>(null);
  const [studentReviewNotes, setStudentReviewNotes] = useState('');
  const [studentPreviewOpen, setStudentPreviewOpen] = useState(false);

  // Supervisor Authoring state (Academic Supervisor / Visitation Report)
  const [selectedSupTemplateId, setSelectedSupTemplateId] = useState<string | null>(null);
  const [selectedPlacementId, setSelectedPlacementId] = useState<string>('');
  const [supFormData, setSupFormData] = useState<Record<string, unknown>>({});
  const [supDeclAccepted, setSupDeclAccepted] = useState(false);
  const [supSignature, setSupSignature] = useState('');
  const [supPreviewOpen, setSupPreviewOpen] = useState(false);
  const [supSaving, setSupSaving] = useState(false);
  const [supSubmitting, setSupSubmitting] = useState(false);
  const [supError, setSupError] = useState<string | null>(null);
  const [supSuccess, setSupSuccess] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    const [
      { data: repRows },
      { data: spRows },
      { data: profRows },
      { data: fbRows },
      { data: supRows },
      { data: saRows },
      { data: plRows },
      { data: orgRows },
      { data: tmplRows },
      { data: verRows },
      { data: assignRows },
      { data: officialSubRows },
      { data: officialRevRows },
      { data: officialHistRows },
    ] = await Promise.all([
      supabase.from('progress_reports').select('*').order('updated_at', { ascending: false }),
      supabase.from('student_profiles').select('*'),
      supabase.from('profiles').select('*'),
      supabase.from('report_feedback').select('*').order('created_at', { ascending: false }),
      user?.id
        ? supabase.from('academic_supervisors').select('*').eq('user_id', user.id).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase.from('supervisor_assignments').select('placement_id, supervisor_id').eq('is_current', true),
      supabase.from('placements').select('*').order('created_at', { ascending: false }),
      supabase.from('host_organizations').select('*'),
      supabase.from('report_templates').select('*').neq('status', 'DRAFT').order('created_at'),
      supabase.from('report_template_versions').select('*'),
      supabase.from('report_assignments').select('*').eq('status', 'ACTIVE'),
      supabase.from('report_submissions').select('*').order('updated_at', { ascending: false }),
      supabase
        .from('report_submission_reviews')
        .select('*')
        .order('created_at', { ascending: false }),
      supabase
        .from('report_submission_revisions')
        .select('*')
        .order('version', { ascending: false }),
    ]);

    const repList = (repRows || []) as ProgressReportRow[];
    setReports(repList);
    setStudents((spRows || []) as StudentProfileRow[]);
    setProfiles((profRows || []) as UserProfile[]);
    setFeedback((fbRows || []) as ReportFeedbackRow[]);

    const supRow = (supRows as AcademicSupervisorRow) || null;
    setSupervisorProfile(supRow);
    const assignedPlacementIds = new Set(
      ((saRows || []) as Array<{ placement_id: string; supervisor_id: string }>)
        .filter((sa) => !supRow || sa.supervisor_id === supRow.id)
        .map((sa) => sa.placement_id)
    );
    const allPl = (plRows || []) as PlacementRow[];
    const myPl = supRow ? allPl.filter((p) => assignedPlacementIds.has(p.id)) : allPl;
    setPlacements(myPl);
    setSelectedPlacementId((prev) => (prev && myPl.some((p) => p.id === prev) ? prev : myPl[0]?.id || ''));
    setOrganizations((orgRows || []) as HostOrganizationRow[]);
    setTemplates((tmplRows || []) as ReportTemplateRow[]);
    setVersions((verRows || []) as ReportTemplateVersionRow[]);
    setAssignments((assignRows || []) as ReportAssignmentRow[]);
    setOfficialSubmissions((officialSubRows || []) as ReportSubmissionRow[]);
    setSubmissionReviews((officialRevRows || []) as ReportSubmissionReviewRow[]);
    setSubmissionRevisions((officialHistRows || []) as ReportSubmissionRevisionRow[]);

    if (!selectedReportId && repList.length > 0) {
      setSelectedReportId(repList[0].id);
    }
    setLoading(false);
  }, [selectedReportId, user?.id]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const spById = Object.fromEntries(students.map((s) => [s.id, s]));
  const profById = Object.fromEntries(profiles.map((p) => [p.id, p]));
  const orgById = Object.fromEntries(organizations.map((o) => [o.id, o]));
  const verById = Object.fromEntries(versions.map((v) => [v.id, v]));
  const tmplById = Object.fromEntries(templates.map((t) => [t.id, t]));

  // Supervisor Authoring Templates
  const supervisorTemplates = useMemo(
    () => templates.filter((t) => t.audience === 'SUPERVISOR' && t.status === 'PUBLISHED'),
    [templates]
  );

  useEffect(() => {
    if (supervisorTemplates.length === 0) return;
    if (!selectedSupTemplateId) {
      const preferred =
        (categoryParam && supervisorTemplates.find((t) => t.category === categoryParam)) ||
        supervisorTemplates[0];
      setSelectedSupTemplateId(preferred.id);
    }
  }, [supervisorTemplates, categoryParam, selectedSupTemplateId]);

  const activeSupTemplate =
    supervisorTemplates.find((t) => t.id === selectedSupTemplateId) || supervisorTemplates[0] || null;

  const activeSupSubmission = useMemo(() => {
    if (!activeSupTemplate || !selectedPlacementId || !supervisorProfile) return null;
    const tVers = new Set(
      versions.filter((v) => v.template_id === activeSupTemplate.id).map((v) => v.id)
    );
    return (
      officialSubmissions.find(
        (s) =>
          s.supervisor_id === supervisorProfile.id &&
          s.placement_id === selectedPlacementId &&
          tVers.has(s.template_version_id)
      ) || null
    );
  }, [activeSupTemplate, selectedPlacementId, supervisorProfile, versions, officialSubmissions]);

  const activeSupVersion = useMemo(() => {
    if (!activeSupTemplate) return null;
    if (activeSupSubmission && verById[activeSupSubmission.template_version_id]) {
      return verById[activeSupSubmission.template_version_id];
    }
    return activeSupTemplate.current_version_id
      ? verById[activeSupTemplate.current_version_id] || null
      : null;
  }, [activeSupTemplate, activeSupSubmission, verById]);

  const activeSupAssignment = useMemo(() => {
    if (!activeSupVersion || !supervisorProfile) return null;
    return (
      assignments.find(
        (a) =>
          a.template_version_id === activeSupVersion.id &&
          a.supervisor_id === supervisorProfile.id
      ) || null
    );
  }, [assignments, activeSupVersion, supervisorProfile]);

  useEffect(() => {
    setSupFormData(activeSupSubmission?.form_data || {});
    setSupDeclAccepted(Boolean(activeSupSubmission?.declaration_accepted));
    setSupSignature(activeSupSubmission?.electronic_signature || user?.full_name || '');
  }, [activeSupSubmission, activeSupTemplate?.id, selectedPlacementId, user?.full_name]);

  const selectedPlacement = placements.find((p) => p.id === selectedPlacementId) || null;
  const supAuthorSnapshot = useMemo(() => {
    const stu = selectedPlacement ? spById[selectedPlacement.student_id] : undefined;
    const stuProf = stu ? profById[stu.user_id] : undefined;
    const org = selectedPlacement ? orgById[selectedPlacement.organization_id] : undefined;
    return {
      supervisor_name: user?.full_name || '',
      staff_number: supervisorProfile?.staff_number || '',
      department_programme: supervisorProfile?.department || '',
      student_name: stuProf?.full_name || '',
      student_number: stu?.student_number || '',
      organization_name: org?.name || '',
    };
  }, [selectedPlacement, spById, profById, orgById, user?.full_name, supervisorProfile]);

  const canEditSupReport =
    Boolean(selectedPlacement) &&
    (!activeSupSubmission ||
      activeSupSubmission.status === 'DRAFT' ||
      activeSupSubmission.status === 'CORRECTION_REQUIRED');

  // Student Official Submissions (placed under this supervisor)
  const supervisedStudentSubs = useMemo(() => {
    const myPlacementIds = new Set(placements.map((p) => p.id));
    return officialSubmissions.filter(
      (s) => s.student_id !== null && s.placement_id !== null && myPlacementIds.has(s.placement_id) && s.status !== 'DRAFT'
    );
  }, [officialSubmissions, placements]);

  const selectedStudentSub =
    supervisedStudentSubs.find((s) => s.id === selectedStudentSubId) ||
    supervisedStudentSubs[0] ||
    null;
  const selectedStudentSubVer = selectedStudentSub
    ? verById[selectedStudentSub.template_version_id]
    : undefined;
  const selectedStudentSubTmpl = selectedStudentSubVer
    ? tmplById[selectedStudentSubVer.template_id]
    : undefined;

  // Existing Logbooks handlers (preserved)
  const filteredReports = reports.filter((r) =>
    statusFilter === 'ALL' ? true : r.status === statusFilter
  );
  const selectedReport = reports.find((r) => r.id === selectedReportId) || null;
  const selectedFeedback = feedback.filter((f) => f.report_id === selectedReportId);

  const handleStartReview = async (reportId: string) => {
    setError(null);
    setSuccess(null);
    setProcessing(true);
    const { error: rpcErr } = await supabase.rpc('supervisor_start_report_review', {
      p_report_id: reportId,
    });
    setProcessing(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    await loadReports();
    setSuccess('Report moved to UNDER_REVIEW.');
  };

  const handleReviewDecision = async (decision: ReportStatus) => {
    if (!selectedReport) return;
    setError(null);
    setSuccess(null);
    if (comments.trim().length < 5) {
      setError('Feedback comments must be at least 5 characters.');
      return;
    }
    setProcessing(true);
    const { error: rpcErr } = await supabase.rpc('supervisor_review_report', {
      p_report_id: selectedReport.id,
      p_decision: decision,
      p_comments: comments.trim(),
    });
    setProcessing(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setComments('');
    await loadReports();
    setSuccess(`Report #${selectedReport.report_number} marked ${decision}.`);
  };

  // Student Official Submission Review Handlers
  const handleStudentSubStartReview = async () => {
    if (!selectedStudentSub) return;
    setProcessing(true);
    setError(null);
    const { error: rpcErr } = await supabase.rpc('reviewer_start_report_submission_review', {
      p_submission_id: selectedStudentSub.id,
    });
    setProcessing(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setSuccess('Student official report marked Under Review.');
    await loadReports();
  };

  const handleStudentSubDecision = async (decision: 'ACCEPTED' | 'CORRECTION_REQUIRED') => {
    if (!selectedStudentSub) return;
    if (decision === 'CORRECTION_REQUIRED' && !studentReviewNotes.trim()) {
      setError('Comments are required when requesting corrections.');
      return;
    }
    setProcessing(true);
    setError(null);
    const { error: rpcErr } = await supabase.rpc('reviewer_decide_report_submission', {
      p_submission_id: selectedStudentSub.id,
      p_decision: decision,
      p_comments: studentReviewNotes.trim() || 'Reviewed by Academic Supervisor.',
    });
    setProcessing(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setStudentReviewNotes('');
    setSuccess(`Student official report marked ${decision}.`);
    await loadReports();
  };

  // Supervisor / Visitation Report Authoring Handlers
  const handleSaveSupervisorDraft = async (): Promise<string | null> => {
    if (!activeSupVersion || !selectedPlacementId) return null;
    setSupError(null);
    setSupSuccess(null);
    setSupSaving(true);

    const { data, error: rpcErr } = await supabase.rpc('supervisor_save_report_submission', {
      p_submission_id: activeSupSubmission?.id || null,
      p_template_version_id: activeSupVersion.id,
      p_placement_id: selectedPlacementId,
      p_assignment_id: activeSupAssignment?.id || null,
      p_form_data: supFormData,
      p_declaration_accepted: supDeclAccepted,
      p_electronic_signature: supSignature.trim() || null,
    });

    setSupSaving(false);
    if (rpcErr) {
      setSupError(rpcErr.message);
      return null;
    }

    const id = data as string;
    await loadReports();
    setSupSuccess('Supervisor report draft saved to PostgreSQL.');
    return id;
  };

  const handleSubmitSupervisorReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSupTemplate || !activeSupVersion || !selectedPlacementId) return;
    setSupError(null);
    setSupSuccess(null);

    if (activeSupTemplate.category === 'INTERNSHIP_VISITATION') {
      if (!String(supFormData.visit_date || '').trim() || !String(supFormData.visit_location || '').trim()) {
        setSupError('Visit date and visit location / modality are required for Visitation Reports.');
        return;
      }
    }
    if (
      !String(supFormData.performance_observations || '').trim() ||
      !String(supFormData.recommendations || '').trim()
    ) {
      setSupError('Performance observations and recommendations are required.');
      return;
    }
    if (activeSupVersion.requires_declaration) {
      if (!supDeclAccepted) {
        setSupError('Please accept the Academic Supervisor Declaration before submitting.');
        return;
      }
      if (!supSignature.trim()) {
        setSupError('Electronic signature is required.');
        return;
      }
    }

    setSupSubmitting(true);
    const savedId = await handleSaveSupervisorDraft();
    if (!savedId) {
      setSupSubmitting(false);
      return;
    }

    const { error: subErr } = await supabase.rpc('supervisor_submit_report_submission', {
      p_submission_id: savedId,
      p_declaration_accepted: supDeclAccepted,
      p_electronic_signature: supSignature.trim() || null,
    });
    setSupSubmitting(false);

    if (subErr) {
      setSupError(subErr.message);
      return;
    }

    await loadReports();
    setSupSuccess('Supervisor report submitted for LEAP Coordinator review.');
  };

  const handleDownloadSupPdf = async () => {
    if (!activeSupTemplate || !activeSupVersion) return;
    const targetSub: ReportSubmissionRow = activeSupSubmission || {
      id: 'sup-preview',
      template_version_id: activeSupVersion.id,
      assignment_id: activeSupAssignment?.id || null,
      author_user_id: user?.id || '',
      student_id: selectedPlacement?.student_id || null,
      supervisor_id: supervisorProfile?.id || null,
      placement_id: selectedPlacementId || null,
      academic_year: activeSupVersion.academic_year,
      author_snapshot: supAuthorSnapshot,
      form_data: supFormData,
      status: 'DRAFT',
      version: 1,
      declaration_accepted: supDeclAccepted,
      declaration_text_snapshot: activeSupVersion.declaration_text,
      electronic_signature: supSignature,
      declared_at: null,
      declared_by_user_id: null,
      submitted_at: null,
      reviewed_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    await generateOfficialReportPdf({
      template: activeSupTemplate,
      version: activeSupVersion,
      submission: {
        ...targetSub,
        author_snapshot:
          targetSub.author_snapshot && Object.keys(targetSub.author_snapshot).length > 0
            ? targetSub.author_snapshot
            : supAuthorSnapshot,
        form_data: supFormData,
        electronic_signature: supSignature || targetSub.electronic_signature,
        declaration_accepted: supDeclAccepted || targetSub.declaration_accepted,
      },
    });
  };

  const supRevs = activeSupSubmission
    ? submissionReviews.filter((r) => r.submission_id === activeSupSubmission.id)
    : [];
  const supHists = activeSupSubmission
    ? submissionRevisions.filter((r) => r.submission_id === activeSupSubmission.id)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-200">
        <div>
          <h2 className="text-xl font-bold text-[#002B49]">
            Supervision Reports &amp; Student Logbook Review
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Review assigned student logbooks and official reports, or author provisional Academic
            Supervisor and Internship Visitation reports
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-100 p-1 gap-1">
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
            Student Progress Logbooks ({reports.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('official-student');
              setSearchParams({ tab: 'official-student' });
            }}
            className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors flex items-center gap-1.5 ${
              activeTab === 'official-student'
                ? 'bg-[#002B49] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            Student Official Reports ({supervisedStudentSubs.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('supervisor-reports');
              setSearchParams({ tab: 'supervisor-reports' });
            }}
            className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors flex items-center gap-1.5 ${
              activeTab === 'supervisor-reports'
                ? 'bg-[#002B49] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Supervisor &amp; Visitation Reports
          </button>
        </div>
      </div>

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

      {loading ? (
        <div className="py-12 text-center text-xs text-slate-500">Loading supervision reports...</div>
      ) : activeTab === 'logbooks' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-end gap-2">
            <label htmlFor="sup-rep-filter" className="text-xs font-medium text-slate-600">
              Status:
            </label>
            <select
              id="sup-rep-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
            >
              <option value="ALL">All ({reports.length})</option>
              <option value="SUBMITTED">SUBMITTED</option>
              <option value="UNDER_REVIEW">UNDER_REVIEW</option>
              <option value="CORRECTION_REQUIRED">CORRECTION_REQUIRED</option>
              <option value="ACCEPTED">ACCEPTED</option>
            </select>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Reports List */}
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <ClipboardList className="h-4 w-4 text-teal-600" />
                  <span>Student Reports ({filteredReports.length})</span>
                </CardTitle>
              </CardHeader>

              {filteredReports.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No reports match your filter.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {filteredReports.map((rep) => {
                    const sp = spById[rep.student_id];
                    const up = sp ? profById[sp.user_id] : undefined;
                    const active = rep.id === selectedReportId;
                    return (
                      <div
                        key={rep.id}
                        onClick={() => {
                          setSelectedReportId(rep.id);
                          setError(null);
                          setSuccess(null);
                        }}
                        className={`cursor-pointer rounded-xl border p-3.5 text-xs space-y-1.5 transition-all ${
                          active
                            ? 'border-[#002B49] bg-slate-50'
                            : 'border-slate-200 hover:border-slate-300 bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900">
                            {up?.full_name || 'Student'} — Report #{rep.report_number}
                          </span>
                          <StatusBadge status={rep.status} />
                        </div>
                        <p className="text-slate-500">
                          {formatDate(rep.period_start)} to {formatDate(rep.period_end)} •{' '}
                          <strong>{rep.hours_worked} hrs</strong> (v{rep.version})
                        </p>
                        <p className="text-slate-600 line-clamp-2">{rep.activities}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Report Inspector & Feedback Form */}
            <div className="lg:col-span-7 space-y-4">
              <Card>
                {!selectedReport ? (
                  <p className="py-12 text-center text-xs text-slate-500">
                    Select a progress report to inspect and review.
                  </p>
                ) : (
                  <div className="space-y-4 text-xs">
                    <CardHeader>
                      <div>
                        <CardTitle className="text-base">
                          Report #{selectedReport.report_number} —{' '}
                          {profById[spById[selectedReport.student_id]?.user_id || '']?.full_name}
                        </CardTitle>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Period: {formatDate(selectedReport.period_start)} to{' '}
                          {formatDate(selectedReport.period_end)} • Hours Worked:{' '}
                          <strong>{selectedReport.hours_worked}</strong> • Version:{' '}
                          {selectedReport.version}
                        </p>
                      </div>
                      <StatusBadge status={selectedReport.status} />
                    </CardHeader>

                    <div className="space-y-3">
                      <div className="rounded-lg border border-slate-200 p-3">
                        <span className="font-bold text-slate-800">Activities Completed</span>
                        <p className="text-slate-700 mt-1 whitespace-pre-line">
                          {selectedReport.activities}
                        </p>
                      </div>

                      <div className="rounded-lg border border-slate-200 p-3">
                        <span className="font-bold text-slate-800">Skills & Learning Outcomes</span>
                        <p className="text-slate-700 mt-1 whitespace-pre-line">
                          {selectedReport.learning_outcomes}
                        </p>
                      </div>

                      {selectedReport.challenges && (
                        <div className="rounded-lg border border-slate-200 p-3">
                          <span className="font-bold text-slate-800">Challenges</span>
                          <p className="text-slate-700 mt-1">{selectedReport.challenges}</p>
                        </div>
                      )}

                      {selectedReport.next_steps && (
                        <div className="rounded-lg border border-slate-200 p-3">
                          <span className="font-bold text-slate-800">Next Period Plan</span>
                          <p className="text-slate-700 mt-1">{selectedReport.next_steps}</p>
                        </div>
                      )}
                    </div>

                    {/* Review Actions */}
                    {(selectedReport.status === 'SUBMITTED' ||
                      selectedReport.status === 'UNDER_REVIEW') && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                        {selectedReport.status === 'SUBMITTED' && (
                          <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                            <span className="text-slate-600">
                              Optionally mark report as UNDER_REVIEW or submit your decision directly:
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              isLoading={processing}
                              onClick={() => handleStartReview(selectedReport.id)}
                            >
                              <Play className="mr-1 h-3.5 w-3.5" />
                              Mark Under Review
                            </Button>
                          </div>
                        )}

                        <div>
                          <label
                            htmlFor="sup-feedback-comments"
                            className="block font-bold text-slate-800"
                          >
                            Supervisor Feedback Comments * (min 5 characters)
                          </label>
                          <textarea
                            id="sup-feedback-comments"
                            rows={3}
                            value={comments}
                            onChange={(e) => setComments(e.target.value)}
                            placeholder="Provide constructive academic feedback or specify required revisions..."
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            isLoading={processing}
                            onClick={() => handleReviewDecision('ACCEPTED')}
                          >
                            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                            Accept Report
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            isLoading={processing}
                            onClick={() => handleReviewDecision('CORRECTION_REQUIRED')}
                          >
                            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                            Request Corrections
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Previous Feedback History */}
                    {selectedFeedback.length > 0 && (
                      <div className="pt-3 border-t border-slate-100 space-y-2">
                        <p className="font-bold text-slate-800">Recorded Feedback History</p>
                        {selectedFeedback.map((fb) => (
                          <div key={fb.id} className="rounded-lg border border-slate-200 p-3 space-y-1">
                            <div className="flex items-center justify-between">
                              <StatusBadge status={fb.decision} />
                              <span className="text-[10px] text-slate-400">
                                {formatDateTime(fb.created_at)}
                              </span>
                            </div>
                            <p className="text-slate-700">{fb.comments}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </Card>

              {selectedReport && (
                <ReportAttachmentsPanel
                  progressReportId={selectedReport.id}
                  canEdit={false}
                  title="Student Logbook Supporting Attachments"
                />
              )}
            </div>
          </div>
        </div>
      ) : activeTab === 'official-student' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-4">
            <CardHeader>
              <CardTitle className="text-base">
                Supervised Student Official Reports ({supervisedStudentSubs.length})
              </CardTitle>
            </CardHeader>
            {supervisedStudentSubs.length === 0 ? (
              <p className="text-xs text-slate-500">
                No placement-linked official student reports have been submitted for your assigned
                students yet.
              </p>
            ) : (
              <div className="space-y-2">
                {supervisedStudentSubs.map((sub) => {
                  const ver = verById[sub.template_version_id];
                  const tmpl = ver ? tmplById[ver.template_id] : undefined;
                  const active = selectedStudentSub?.id === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setSelectedStudentSubId(sub.id)}
                      className={`w-full text-left p-3 rounded-xl border text-xs space-y-1 ${
                        active ? 'border-[#002B49] bg-slate-50' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">
                          {String(sub.author_snapshot.student_name || 'Student')}
                        </span>
                        <StatusBadge status={sub.status} />
                      </div>
                      <p className="text-[#002B49] font-medium">{tmpl?.title || 'Official Report'}</p>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          <div className="lg:col-span-8 space-y-4">
            {selectedStudentSub && selectedStudentSubTmpl && selectedStudentSubVer ? (
              <>
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle>{selectedStudentSubTmpl.title}</CardTitle>
                        <p className="text-xs text-slate-500 mt-1">
                          Student:{' '}
                          {String(selectedStudentSub.author_snapshot.student_name || 'Student')} (
                          {String(selectedStudentSub.author_snapshot.student_number || '')}) · v
                          {selectedStudentSub.version}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={selectedStudentSub.status} />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setStudentPreviewOpen(true)}
                        >
                          <Eye className="w-3.5 h-3.5 mr-1" />
                          Preview
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void generateOfficialReportPdf({
                              template: selectedStudentSubTmpl,
                              version: selectedStudentSubVer,
                              submission: selectedStudentSub,
                            })
                          }
                        >
                          <FileDown className="w-3.5 h-3.5 mr-1" />
                          PDF
                        </Button>
                      </div>
                    </div>
                  </CardHeader>

                  {selectedStudentSub.status !== 'ACCEPTED' && (
                    <div className="space-y-3 border-t border-slate-100 pt-3">
                      <textarea
                        rows={2}
                        value={studentReviewNotes}
                        onChange={(e) => setStudentReviewNotes(e.target.value)}
                        placeholder="Review notes or correction instructions..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                      />
                      <div className="flex flex-wrap gap-2">
                        {selectedStudentSub.status === 'SUBMITTED' && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={processing}
                            onClick={() => void handleStudentSubStartReview()}
                          >
                            Start Review
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          disabled={processing}
                          onClick={() => void handleStudentSubDecision('ACCEPTED')}
                        >
                          Accept Report
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          disabled={processing}
                          onClick={() => void handleStudentSubDecision('CORRECTION_REQUIRED')}
                        >
                          Request Corrections
                        </Button>
                      </div>
                    </div>
                  )}
                </Card>

                <ReportAttachmentsPanel submissionId={selectedStudentSub.id} canEdit={false} />

                <ReportPreviewModal
                  open={studentPreviewOpen}
                  template={selectedStudentSubTmpl}
                  version={selectedStudentSubVer}
                  submission={selectedStudentSub}
                  authorSnapshot={selectedStudentSub.author_snapshot}
                  formData={selectedStudentSub.form_data}
                  declarationAccepted={selectedStudentSub.declaration_accepted}
                  electronicSignature={selectedStudentSub.electronic_signature || ''}
                  onClose={() => setStudentPreviewOpen(false)}
                />
              </>
            ) : (
              <Card>
                <p className="text-xs text-slate-500 py-8 text-center">
                  Select a student official submission to inspect.
                </p>
              </Card>
            )}
          </div>
        </div>
      ) : (
        /* Supervisor & Visitation Reports Authoring Tab */
        <div className="space-y-5">
          {supError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
              {supError}
            </div>
          )}
          {supSuccess && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{supSuccess}</span>
            </div>
          )}

          <Card>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Report Template Type
                </label>
                <select
                  value={activeSupTemplate?.id || ''}
                  onChange={(e) => {
                    setSelectedSupTemplateId(e.target.value);
                    setSupError(null);
                    setSupSuccess(null);
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  {supervisorTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} {t.is_provisional ? '(Provisional)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Assigned Student Placement
                </label>
                <select
                  value={selectedPlacementId}
                  onChange={(e) => {
                    setSelectedPlacementId(e.target.value);
                    setSupError(null);
                    setSupSuccess(null);
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  {placements.length === 0 ? (
                    <option value="">No assigned placements found</option>
                  ) : (
                    placements.map((pl) => {
                      const stu = spById[pl.student_id];
                      const stuProf = stu ? profById[stu.user_id] : undefined;
                      const org = orgById[pl.organization_id];
                      return (
                        <option key={pl.id} value={pl.id}>
                          {stuProf?.full_name || 'Student'} ({stu?.student_number || ''}) —{' '}
                          {org?.name || 'Host'} ({pl.status})
                        </option>
                      );
                    })
                  )}
                </select>
              </div>
            </div>
          </Card>

          {activeSupTemplate && activeSupVersion && selectedPlacement ? (
            <>
              <GenericOfficialReportForm
                template={activeSupTemplate}
                version={activeSupVersion}
                submission={activeSupSubmission}
                authorSnapshot={supAuthorSnapshot}
                formData={supFormData}
                declarationAccepted={supDeclAccepted}
                electronicSignature={supSignature}
                canEdit={canEditSupReport}
                saving={supSaving}
                submitting={supSubmitting}
                dueAt={activeSupAssignment?.due_at}
                onChangeData={setSupFormData}
                onChangeDeclaration={setSupDeclAccepted}
                onChangeSignature={setSupSignature}
                onSaveDraft={() => void handleSaveSupervisorDraft()}
                onSubmit={(e) => void handleSubmitSupervisorReport(e)}
                onPreview={() => setSupPreviewOpen(true)}
                onDownloadBlankPdf={() =>
                  void downloadOfficialBlankTemplate(
                    activeSupVersion,
                    activeSupTemplate.category
                  )
                }
                onDownloadCompletedPdf={() => void handleDownloadSupPdf()}
              />

              <ReportAttachmentsPanel
                submissionId={activeSupSubmission?.id || null}
                canEdit={canEditSupReport}
                title="Visitation & Supervision Supporting Evidence"
              />

              {(supHists.length > 0 || supRevs.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-sm flex items-center gap-1.5">
                        <History className="w-4 h-4" />
                        Submission History ({supHists.length})
                      </CardTitle>
                    </CardHeader>
                    <ul className="space-y-2 text-xs">
                      {supHists.map((h) => (
                        <li key={h.id} className="p-2 rounded bg-slate-50 border border-slate-200">
                          Version v{h.version} · Signed {h.electronic_signature || '—'} ·{' '}
                          {formatDateTime(h.created_at)}
                        </li>
                      ))}
                    </ul>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-sm">
                        Coordinator Review Feedback ({supRevs.length})
                      </CardTitle>
                    </CardHeader>
                    {supRevs.length === 0 ? (
                      <p className="text-xs text-slate-500">Pending Coordinator review.</p>
                    ) : (
                      <ul className="space-y-2 text-xs">
                        {supRevs.map((rv) => (
                          <li key={rv.id} className="p-2 rounded bg-slate-50 border border-slate-200">
                            <StatusBadge status={rv.to_status} />{' '}
                            <span className="text-slate-500 ml-2">{formatDateTime(rv.created_at)}</span>
                            {rv.comments && <p className="mt-1 text-slate-700">{rv.comments}</p>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                </div>
              )}

              <ReportPreviewModal
                open={supPreviewOpen}
                template={activeSupTemplate}
                version={activeSupVersion}
                submission={activeSupSubmission}
                authorSnapshot={supAuthorSnapshot}
                formData={supFormData}
                declarationAccepted={supDeclAccepted}
                electronicSignature={supSignature}
                onClose={() => setSupPreviewOpen(false)}
                onDownloadPdf={() => void handleDownloadSupPdf()}
              />
            </>
          ) : (
            <Card>
              <p className="text-xs text-slate-500 py-6 text-center">
                Select a placement and report template to create or edit a supervision/visitation
                report.
              </p>
            </Card>
          )}
        </div>
      )}
    </div>
  );
};
