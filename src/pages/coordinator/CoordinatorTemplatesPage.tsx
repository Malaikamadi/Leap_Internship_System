import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import {
  AcademicSupervisorRow,
  ReportAssignmentRow,
  ReportAudience,
  ReportCategory,
  ReportSubmissionRow,
  ReportTemplateRow,
  ReportTemplateVersionRow,
  StudentProfileRow,
} from '../../types/database';
import { UserProfile } from '../../types/auth';
import { Card, CardHeader, CardTitle } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { downloadOfficialBlankTemplate } from '../../lib/reportPdf';
import { formatDateTime } from '../../lib/utils';
import {
  Archive,
  CalendarClock,
  CheckCircle2,
  FileDown,
  FilePlus2,
  Send,
  Upload,
  Users,
} from 'lucide-react';

type AssignScope =
  | 'ALL_ELIGIBLE_STUDENTS'
  | 'ACTIVE_PLACEMENTS_STUDENTS'
  | 'SPECIFIC_STUDENT'
  | 'ALL_SUPERVISORS'
  | 'SPECIFIC_SUPERVISOR';

export const CoordinatorTemplatesPage: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [templates, setTemplates] = useState<ReportTemplateRow[]>([]);
  const [versions, setVersions] = useState<ReportTemplateVersionRow[]>([]);
  const [assignments, setAssignments] = useState<ReportAssignmentRow[]>([]);
  const [submissions, setSubmissions] = useState<ReportSubmissionRow[]>([]);
  const [students, setStudents] = useState<StudentProfileRow[]>([]);
  const [supervisors, setSupervisors] = useState<AcademicSupervisorRow[]>([]);
  const [profilesMap, setProfilesMap] = useState<Record<string, UserProfile>>({});

  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [creatingNew, setCreatingNew] = useState(false);

  // Template form state
  const [code, setCode] = useState('');
  const [category, setCategory] = useState<ReportCategory>('CAREER_FAIR');
  const [audience, setAudience] = useState<ReportAudience>('STUDENT');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [academicYear, setAcademicYear] = useState('2026/2027');
  const [reportingPeriod, setReportingPeriod] = useState('');
  const [eventName, setEventName] = useState('');
  const [eventTheme, setEventTheme] = useState('');
  const [instructions, setInstructions] = useState('');
  const [defaultDueAt, setDefaultDueAt] = useState('');
  const [isHistoricalDeadline, setIsHistoricalDeadline] = useState(false);
  const [isProvisional, setIsProvisional] = useState(false);
  const [requiresDeclaration, setRequiresDeclaration] = useState(true);
  const [declarationText, setDeclarationText] = useState('');
  const [pdfBucket, setPdfBucket] = useState<string | null>(null);
  const [pdfPath, setPdfPath] = useState<string | null>(null);
  const [pdfFilename, setPdfFilename] = useState<string | null>(null);

  // Assignment state
  const [assignScope, setAssignScope] = useState<AssignScope>('ALL_ELIGIBLE_STUDENTS');
  const [targetStudentId, setTargetStudentId] = useState('');
  const [targetSupervisorId, setTargetSupervisorId] = useState('');
  const [assignDueAt, setAssignDueAt] = useState('');
  const [assignRequired, setAssignRequired] = useState(true);

  const [saving, setSaving] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const populateForm = useCallback(
    (tmpl: ReportTemplateRow | null, verList: ReportTemplateVersionRow[]) => {
      if (!tmpl) {
        setCode('');
        setCategory('CUSTOM');
        setAudience('STUDENT');
        setTitle('');
        setDescription('');
        setAcademicYear('2026/2027');
        setReportingPeriod('');
        setEventName('');
        setEventTheme('');
        setInstructions('');
        setDefaultDueAt('');
        setIsHistoricalDeadline(false);
        setIsProvisional(false);
        setRequiresDeclaration(true);
        setDeclarationText('');
        setPdfBucket(null);
        setPdfPath(null);
        setPdfFilename(null);
        return;
      }

      const ver =
        verList.find((v) => v.id === tmpl.current_version_id) ||
        verList.find((v) => v.template_id === tmpl.id);

      setCode(tmpl.code);
      setCategory(tmpl.category);
      setAudience(tmpl.audience);
      setTitle(tmpl.title);
      setDescription(tmpl.description || '');
      setIsProvisional(tmpl.is_provisional);
      setAcademicYear(ver?.academic_year || '2026/2027');
      setReportingPeriod(ver?.reporting_period || '');
      setEventName(ver?.event_name || '');
      setEventTheme(ver?.event_theme || '');
      setInstructions(ver?.instructions || '');
      setDefaultDueAt(
        ver?.default_due_at ? new Date(ver.default_due_at).toISOString().slice(0, 16) : ''
      );
      setIsHistoricalDeadline(Boolean(ver?.is_historical_deadline));
      setRequiresDeclaration(ver ? ver.requires_declaration : true);
      setDeclarationText(ver?.declaration_text || '');
      setPdfBucket(ver?.official_pdf_bucket || null);
      setPdfPath(ver?.official_pdf_path || null);
      setPdfFilename(ver?.official_pdf_filename || null);
      setAssignScope(tmpl.audience === 'SUPERVISOR' ? 'ALL_SUPERVISORS' : 'ALL_ELIGIBLE_STUDENTS');
      setAssignDueAt(
        ver?.default_due_at ? new Date(ver.default_due_at).toISOString().slice(0, 16) : ''
      );
    },
    []
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    const [tmplRes, verRes, assignRes, subRes, stuRes, supRes, profRes] = await Promise.all([
      supabase.from('report_templates').select('*').order('created_at', { ascending: false }),
      supabase
        .from('report_template_versions')
        .select('*')
        .order('version_number', { ascending: false }),
      supabase.from('report_assignments').select('*').order('assigned_at', { ascending: false }),
      supabase.from('report_submissions').select('*'),
      supabase.from('student_profiles').select('*').order('student_number'),
      supabase.from('academic_supervisors').select('*').order('staff_number'),
      supabase.from('profiles').select('id, full_name, email, phone, is_active, created_at, updated_at'),
    ]);

    const tList = (tmplRes.data || []) as ReportTemplateRow[];
    const vList = (verRes.data || []) as ReportTemplateVersionRow[];
    setTemplates(tList);
    setVersions(vList);
    setAssignments((assignRes.data || []) as ReportAssignmentRow[]);
    setSubmissions((subRes.data || []) as ReportSubmissionRow[]);
    setStudents((stuRes.data || []) as StudentProfileRow[]);
    setSupervisors((supRes.data || []) as AcademicSupervisorRow[]);

    const pMap: Record<string, UserProfile> = {};
    for (const p of (profRes.data || []) as UserProfile[]) {
      pMap[p.id] = p;
    }
    setProfilesMap(pMap);

    setSelectedTemplateId((prev) => {
      if (creatingNew) return null;
      const target = prev ? tList.find((t) => t.id === prev) : tList[0];
      if (target) {
        populateForm(target, vList);
        return target.id;
      }
      return null;
    });

    setLoading(false);
  }, [creatingNew, populateForm]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId) || null;
  const currentVersion = selectedTemplate
    ? versions.find((v) => v.id === selectedTemplate.current_version_id) ||
      versions.find((v) => v.template_id === selectedTemplate.id) ||
      null
    : null;

  const handleSelectTemplate = (tmpl: ReportTemplateRow) => {
    setCreatingNew(false);
    setSelectedTemplateId(tmpl.id);
    setError(null);
    setSuccess(null);
    populateForm(tmpl, versions);
  };

  const handleNewTemplate = () => {
    setCreatingNew(true);
    setSelectedTemplateId(null);
    setError(null);
    setSuccess(null);
    populateForm(null, versions);
  };

  const handleUploadOfficialPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadingPdf(true);
    setError(null);
    const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const codeSlug = (code || title || 'template').toLowerCase().replace(/[^a-z0-9-_]/g, '-');
    const storagePath = `${codeSlug}/${Date.now()}-${cleanName}`;

    const { error: uploadErr } = await supabase.storage
      .from('report-templates')
      .upload(storagePath, file, {
        contentType: file.type || 'application/pdf',
        upsert: true,
      });

    if (uploadErr) {
      setError(uploadErr.message);
      setUploadingPdf(false);
      return;
    }

    setPdfBucket('report-templates');
    setPdfPath(storagePath);
    setPdfFilename(file.name);
    setUploadingPdf(false);
    setSuccess(`Uploaded "${file.name}" to official templates storage. Click Save or Publish to bind it to this version.`);
  };

  const handleSaveTemplate = async (publish: boolean) => {
    if (!title.trim()) {
      setError('Template title is required.');
      return;
    }
    if (creatingNew && !code.trim()) {
      setError('Template code is required when creating a new template.');
      return;
    }
    if (!/^[0-9]{4}\/[0-9]{4}$/.test(academicYear.trim())) {
      setError('Academic year must match YYYY/YYYY format (for example, 2026/2027).');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(null);

    const dueIso = defaultDueAt ? new Date(defaultDueAt).toISOString() : null;

    const { data, error: rpcErr } = await supabase.rpc('coordinator_upsert_report_template', {
      p_template_id: creatingNew ? null : selectedTemplateId,
      p_code: creatingNew ? code.trim().toLowerCase() : null,
      p_category: category,
      p_audience: audience,
      p_title: title.trim(),
      p_description: description.trim() || null,
      p_is_provisional: isProvisional,
      p_academic_year: academicYear.trim() || '2026',
      p_reporting_period: reportingPeriod.trim() || null,
      p_event_name: eventName.trim() || null,
      p_event_theme: eventTheme.trim() || null,
      p_instructions: instructions.trim() || null,
      p_default_due_at: dueIso,
      p_is_historical_deadline: isHistoricalDeadline,
      p_requires_declaration: requiresDeclaration,
      p_declaration_text: declarationText.trim() || null,
      p_schema_definition: currentVersion?.schema_definition || {},
      p_official_pdf_bucket: pdfBucket,
      p_official_pdf_path: pdfPath,
      p_official_pdf_filename: pdfFilename,
      p_publish: publish,
    });

    setSaving(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }

    const res = data as { template_id: string; version_number: number } | null;
    setCreatingNew(false);
    if (res?.template_id) setSelectedTemplateId(res.template_id);
    setSuccess(
      publish
        ? `Template published at version v${res?.version_number || 1}. Existing submissions remain bound to their original snapshot versions.`
        : `Draft version v${res?.version_number || 1} saved.`
    );
    await loadData();
  };

  const handleArchive = async () => {
    if (!selectedTemplate) return;
    setSaving(true);
    setError(null);
    const { error: arcErr } = await supabase.rpc('coordinator_archive_report_template', {
      p_template_id: selectedTemplate.id,
    });
    setSaving(false);
    if (arcErr) {
      setError(arcErr.message);
      return;
    }
    setSuccess(`Archived template "${selectedTemplate.title}". Historical submissions remain intact.`);
    await loadData();
  };

  const handleAssignTemplate = async () => {
    if (!currentVersion) {
      setError('Publish or select a template version before assigning.');
      return;
    }
    if (assignScope === 'SPECIFIC_STUDENT' && !targetStudentId) {
      setError('Select a student to assign this template.');
      return;
    }
    if (assignScope === 'SPECIFIC_SUPERVISOR' && !targetSupervisorId) {
      setError('Select an academic supervisor to assign this template.');
      return;
    }

    setAssigning(true);
    setError(null);
    setSuccess(null);

    const { data, error: assignErr } = await supabase.rpc('coordinator_assign_report_template', {
      p_template_version_id: currentVersion.id,
      p_scope: assignScope,
      p_student_id: assignScope === 'SPECIFIC_STUDENT' ? targetStudentId : null,
      p_supervisor_id: assignScope === 'SPECIFIC_SUPERVISOR' ? targetSupervisorId : null,
      p_placement_id: null,
      p_due_at: assignDueAt ? new Date(assignDueAt).toISOString() : null,
      p_is_required: assignRequired,
    });

    setAssigning(false);
    if (assignErr) {
      setError(assignErr.message);
      return;
    }

    const res = data as { assigned_count?: number } | null;
    setSuccess(`Assigned template v${currentVersion.version_number} (${res?.assigned_count ?? 0} assignment records processed).`);
    await loadData();
  };

  const versionAssignments = currentVersion
    ? assignments.filter((a) => a.template_version_id === currentVersion.id && a.status === 'ACTIVE')
    : [];

  const getSubmissionForAssignment = (a: ReportAssignmentRow) =>
    submissions.find(
      (s) =>
        s.assignment_id === a.id ||
        (s.template_version_id === a.template_version_id &&
          ((a.student_id && s.student_id === a.student_id) ||
            (a.supervisor_id && s.supervisor_id === a.supervisor_id)))
    );

  const submittedCount = versionAssignments.filter((a) => {
    const sub = getSubmissionForAssignment(a);
    return sub && sub.status !== 'DRAFT';
  }).length;
  const overdueCount = versionAssignments.filter((a) => {
    const sub = getSubmissionForAssignment(a);
    const pending = !sub || sub.status === 'DRAFT' || sub.status === 'CORRECTION_REQUIRED';
    return pending && a.due_at && new Date(a.due_at).getTime() < Date.now();
  }).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="LEAP Coordinator · Template Governance"
        title="Official Report Templates & Assignments"
        description="Configure academic years, deadlines, upload official PDFs, publish versioned templates without altering existing submissions, and track outstanding assignments."
        actions={
          <Button size="sm" onClick={handleNewTemplate}>
            <FilePlus2 className="w-4 h-4 mr-1.5" />
            New Report Template
          </Button>
        }
      />

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">{error}</div>
      )}
      {success && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {loading ? (
        <div className="h-48 flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#002B49]" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Template Directory */}
          <div className="lg:col-span-4 space-y-3">
            <Card>
              <CardHeader>
                <CardTitle>Report Templates ({templates.length})</CardTitle>
              </CardHeader>
              <div className="space-y-2">
                {templates.map((tmpl) => {
                  const ver = versions.find((v) => v.id === tmpl.current_version_id);
                  const active = !creatingNew && tmpl.id === selectedTemplateId;
                  return (
                    <button
                      key={tmpl.id}
                      type="button"
                      onClick={() => handleSelectTemplate(tmpl)}
                      className={`w-full text-left p-3 rounded-lg border transition-colors ${
                        active
                          ? 'bg-[#002B49]/5 border-[#002B49]'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900">{tmpl.title}</p>
                        <StatusBadge status={tmpl.status} />
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        {tmpl.audience} · v{ver?.version_number || 1} · AY {ver?.academic_year || '—'}
                      </p>
                      {tmpl.is_provisional && (
                        <span className="inline-block mt-1 px-1.5 py-0.5 text-[10px] font-medium bg-amber-100 text-amber-800 rounded">
                          Provisional
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </Card>
          </div>

          {/* Template Editor & Assignments */}
          <div className="lg:col-span-8 space-y-6">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>
                    {creatingNew
                      ? 'Create New Report Template'
                      : `${selectedTemplate?.title || 'Template Configuration'} (Current v${currentVersion?.version_number || 1})`}
                  </CardTitle>
                  {selectedTemplate && selectedTemplate.status !== 'ARCHIVED' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-red-600 hover:bg-red-50"
                      disabled={saving}
                      onClick={() => void handleArchive()}
                    >
                      <Archive className="w-4 h-4 mr-1" />
                      Archive Template
                    </Button>
                  )}
                </div>
              </CardHeader>

              <div className="space-y-4">
                {selectedTemplate?.status === 'PUBLISHED' && (
                  <p className="text-xs bg-sky-50 border border-sky-200 text-sky-900 rounded-lg px-3 py-2">
                    <strong>Version Isolation:</strong> Publishing changes to an already-published
                    template automatically creates a new immutable version while preserving prior student
                    and supervisor submissions on their original version.
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Template Code
                    </label>
                    <input
                      type="text"
                      disabled={!creatingNew}
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder="career-fair-2027"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as ReportCategory)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                    >
                      <option value="CAREER_FAIR">CAREER_FAIR</option>
                      <option value="STUDENT_INTERNSHIP">STUDENT_INTERNSHIP</option>
                      <option value="ACADEMIC_SUPERVISOR">ACADEMIC_SUPERVISOR</option>
                      <option value="INTERNSHIP_VISITATION">INTERNSHIP_VISITATION</option>
                      <option value="CUSTOM">CUSTOM</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Audience</label>
                    <select
                      value={audience}
                      onChange={(e) => setAudience(e.target.value as ReportAudience)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                    >
                      <option value="STUDENT">STUDENT</option>
                      <option value="SUPERVISOR">SUPERVISOR</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Title</label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Academic Year / Period
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={academicYear}
                        onChange={(e) => setAcademicYear(e.target.value)}
                        placeholder="2026/2027"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                      />
                      <input
                        type="text"
                        value={reportingPeriod}
                        onChange={(e) => setReportingPeriod(e.target.value)}
                        placeholder="Semester 2"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Event Name</label>
                    <input
                      type="text"
                      value={eventName}
                      onChange={(e) => setEventName(e.target.value)}
                      placeholder="CAREER FAIR 2026"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Event Theme</label>
                    <input
                      type="text"
                      value={eventTheme}
                      onChange={(e) => setEventTheme(e.target.value)}
                      placeholder='Preparing Talents for the Future of Work'
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Default Submission Deadline
                    </label>
                    <input
                      type="datetime-local"
                      value={defaultDueAt}
                      onChange={(e) => setDefaultDueAt(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>
                  <div className="flex flex-col justify-end gap-2 text-xs text-slate-700 pb-1">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isHistoricalDeadline}
                        onChange={(e) => setIsHistoricalDeadline(e.target.checked)}
                      />
                      Preserve historical event deadline notice (allows future submissions)
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isProvisional}
                        onChange={(e) => setIsProvisional(e.target.checked)}
                      />
                      Mark template schema as provisional
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Instructions</label>
                  <textarea
                    rows={2}
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                  <div>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 mb-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={requiresDeclaration}
                        onChange={(e) => setRequiresDeclaration(e.target.checked)}
                      />
                      Require Signed Declaration on Submit
                    </label>
                    <textarea
                      rows={2}
                      value={declarationText}
                      onChange={(e) => setDeclarationText(e.target.value)}
                      placeholder="Exact declaration wording..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>

                  {/* Official Blank PDF Upload */}
                  <div className="border border-slate-200 rounded-lg p-3 bg-slate-50 space-y-2">
                    <p className="text-xs font-semibold text-slate-700">Official Blank PDF Template</p>
                    <p className="text-xs text-slate-600 truncate">
                      {pdfFilename ? `Attached: ${pdfFilename}` : 'No blank PDF attached yet.'}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-100 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingPdf ? 'Uploading...' : 'Upload PDF'}
                        <input
                          type="file"
                          accept=".pdf"
                          className="hidden"
                          disabled={uploadingPdf}
                          onChange={(e) => void handleUploadOfficialPdf(e)}
                        />
                      </label>
                      {pdfPath && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            void downloadOfficialBlankTemplate(
                              {
                                official_pdf_bucket: pdfBucket,
                                official_pdf_path: pdfPath,
                                official_pdf_filename: pdfFilename,
                              },
                              category
                            )
                          }
                        >
                          <FileDown className="w-3.5 h-3.5 mr-1" />
                          Download
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200 flex flex-wrap justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={saving}
                    onClick={() => void handleSaveTemplate(false)}
                  >
                    Save Draft Version
                  </Button>
                  <Button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveTemplate(true)}
                  >
                    <Send className="w-4 h-4 mr-1.5" />
                    Publish Version
                  </Button>
                </div>
              </div>
            </Card>

            {/* Assignment & Compliance Tracking */}
            {!creatingNew && selectedTemplate && currentVersion && (
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#002B49]" />
                      Assign &amp; Track Compliance (v{currentVersion.version_number})
                    </CardTitle>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                        Assigned: {versionAssignments.length}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-medium">
                        Submitted: {submittedCount}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-medium">
                        Outstanding: {Math.max(0, versionAssignments.length - submittedCount)}
                      </span>
                      {overdueCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-red-100 text-red-800 font-medium">
                          Overdue: {overdueCount}
                        </span>
                      )}
                    </div>
                  </div>
                </CardHeader>

                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Assignment Scope
                      </label>
                      <select
                        value={assignScope}
                        onChange={(e) => setAssignScope(e.target.value as AssignScope)}
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                      >
                        <option value="ALL_ELIGIBLE_STUDENTS">All Registered Students</option>
                        <option value="ACTIVE_PLACEMENTS_STUDENTS">Students with Placements</option>
                        <option value="SPECIFIC_STUDENT">Specific Student</option>
                        <option value="ALL_SUPERVISORS">All Academic Supervisors</option>
                        <option value="SPECIFIC_SUPERVISOR">Specific Supervisor</option>
                      </select>
                    </div>

                    {assignScope === 'SPECIFIC_STUDENT' && (
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Student</label>
                        <select
                          value={targetStudentId}
                          onChange={(e) => setTargetStudentId(e.target.value)}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                        >
                          <option value="">Select student...</option>
                          {students.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.student_number} — {profilesMap[st.user_id]?.full_name || 'Student'}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {assignScope === 'SPECIFIC_SUPERVISOR' && (
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Supervisor
                        </label>
                        <select
                          value={targetSupervisorId}
                          onChange={(e) => setTargetSupervisorId(e.target.value)}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                        >
                          <option value="">Select supervisor...</option>
                          {supervisors.map((sp) => (
                            <option key={sp.id} value={sp.id}>
                              {sp.staff_number} — {profilesMap[sp.user_id]?.full_name || 'Supervisor'}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Due Date Override
                      </label>
                      <input
                        type="datetime-local"
                        value={assignDueAt}
                        onChange={(e) => setAssignDueAt(e.target.value)}
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                      />
                    </div>

                    <div className="flex items-end justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 pb-2">
                        <input
                          type="checkbox"
                          checked={assignRequired}
                          onChange={(e) => setAssignRequired(e.target.checked)}
                        />
                        Required
                      </label>
                      <Button
                        type="button"
                        size="sm"
                        disabled={assigning || selectedTemplate.status !== 'PUBLISHED'}
                        onClick={() => void handleAssignTemplate()}
                      >
                        {assigning ? 'Assigning...' : 'Assign'}
                      </Button>
                    </div>
                  </div>

                  {versionAssignments.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No active assignments for this template version yet.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 border-y border-slate-200 uppercase text-slate-600">
                          <tr>
                            <th className="py-2 px-3">Recipient</th>
                            <th className="py-2 px-3">Due</th>
                            <th className="py-2 px-3">Status</th>
                            <th className="py-2 px-3">Submitted At</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {versionAssignments.map((a) => {
                            const st = students.find((s) => s.id === a.student_id);
                            const sup = supervisors.find((s) => s.id === a.supervisor_id);
                            const name = st
                              ? `${profilesMap[st.user_id]?.full_name || 'Student'} (${st.student_number})`
                              : sup
                              ? `${profilesMap[sup.user_id]?.full_name || 'Supervisor'} (${sup.staff_number})`
                              : 'Assigned Recipient';
                            const sub = getSubmissionForAssignment(a);
                            const overdue =
                              (!sub || sub.status === 'DRAFT' || sub.status === 'CORRECTION_REQUIRED') &&
                              a.due_at &&
                              new Date(a.due_at).getTime() < Date.now();
                            return (
                              <tr key={a.id}>
                                <td className="py-2 px-3 font-medium text-slate-800">{name}</td>
                                <td className="py-2 px-3 text-slate-600">
                                  {a.due_at ? (
                                    <span className="inline-flex items-center gap-1">
                                      <CalendarClock className="w-3 h-3" />
                                      {formatDateTime(a.due_at)}
                                    </span>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                                <td className="py-2 px-3">
                                  {sub ? (
                                    <StatusBadge status={sub.status} />
                                  ) : overdue ? (
                                    <StatusBadge status="REJECTED" label="OVERDUE" />
                                  ) : (
                                    <StatusBadge status="PENDING" label="OUTSTANDING" />
                                  )}
                                </td>
                                <td className="py-2 px-3 text-slate-600">
                                  {sub?.submitted_at ? formatDateTime(sub.submitted_at) : '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
