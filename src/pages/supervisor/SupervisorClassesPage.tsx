import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import {
  AcademicClassRow,
  ClassListImportErrorRow,
  ClassListImportRow,
  ClassRosterResponse,
} from '../../types/database';
import { Card, CardHeader, CardTitle } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import {
  ClassImportParseResult,
  downloadClassListCsvTemplate,
  downloadClassListXlsxTemplate,
  downloadImportErrorsCsv,
  parseClassListFile,
} from '../../lib/classListImport';
import { formatDateTime } from '../../lib/utils';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  KeyRound,
  Mail,
  MessageSquareWarning,
  Search,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';

interface IssuedCredential {
  mode: 'INVITATION_LINK' | 'ACTIVATION_CODE';
  student_number: string;
  target_email: string | null;
  secret_once: string;
  invitation_path: string | null;
  expires_at: string;
}

export const SupervisorClassesPage: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState<AcademicClassRow[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [rosterData, setRosterData] = useState<ClassRosterResponse | null>(null);
  const [imports, setImports] = useState<ClassListImportRow[]>([]);
  const [importErrors, setImportErrors] = useState<ClassListImportErrorRow[]>([]);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [activationFilter, setActivationFilter] = useState('ALL');
  const [internshipFilter, setInternshipFilter] = useState('ALL');

  // Upload & Import Preview state
  const [parsePreview, setParsePreview] = useState<ClassImportParseResult | null>(null);
  const [importing, setImporting] = useState(false);

  // Add Individual Student state
  const [addId, setAddId] = useState('');
  const [addName, setAddName] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addingStudent, setAddingStudent] = useState(false);

  // Issued Activation Token / Code display (shown once cleanly in memory)
  const [issuedCred, setIssuedCred] = useState<IssuedCredential | null>(null);
  const [correctionNotes, setCorrectionNotes] = useState<Record<string, string>>({});
  const [correctionOpenId, setCorrectionOpenId] = useState<string | null>(null);

  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadClassDetails = useCallback(async (classId: string | null) => {
    if (!classId) {
      setRosterData(null);
      setImports([]);
      setImportErrors([]);
      return;
    }

    const [{ data: rData, error: rErr }, { data: impRows }] = await Promise.all([
      supabase.rpc('get_class_roster_and_metrics', { p_class_id: classId }),
      supabase
        .from('class_list_imports')
        .select('*')
        .eq('class_id', classId)
        .order('created_at', { ascending: false }),
    ]);

    if (rErr) {
      setError(rErr.message);
      return;
    }

    setRosterData((rData as ClassRosterResponse) || null);
    const impList = (impRows || []) as ClassListImportRow[];
    setImports(impList);

    if (impList.length > 0) {
      const { data: errRows } = await supabase
        .from('class_list_import_errors')
        .select('*')
        .in(
          'import_id',
          impList.map((i) => i.id)
        )
        .order('row_number');
      setImportErrors((errRows || []) as ClassListImportErrorRow[]);
    } else {
      setImportErrors([]);
    }
  }, []);

  const loadAssignedClasses = useCallback(async () => {
    setLoading(true);
    // RLS ensures supervisor sees ONLY their assigned academic classes
    const { data, error: clsErr } = await supabase
      .from('academic_classes')
      .select('*')
      .order('academic_year', { ascending: false });

    if (clsErr) {
      setError(clsErr.message);
      setLoading(false);
      return;
    }

    const list = (data || []) as AcademicClassRow[];
    setClasses(list);

    const nextId =
      selectedClassId && list.some((c) => c.id === selectedClassId)
        ? selectedClassId
        : list[0]?.id || null;
    setSelectedClassId(nextId);
    await loadClassDetails(nextId);
    setLoading(false);
  }, [loadClassDetails, selectedClassId]);

  useEffect(() => {
    void loadAssignedClasses();
  }, [loadAssignedClasses]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setSuccess(null);

    const parsed = await parseClassListFile(file);
    setParsePreview(parsed);
    if (!parsed.ok && parsed.error) {
      setError(parsed.error);
    }
  };

  const handleConfirmImport = async () => {
    if (!selectedClassId || !parsePreview || !parsePreview.ok) return;
    setImporting(true);
    setError(null);
    setSuccess(null);

    const rowsPayload = parsePreview.rows.map((r) => ({
      student_number: r.student_number,
      full_name: r.full_name,
      personal_email: r.personal_email || null,
    }));

    const { data, error: rpcErr } = await supabase.rpc('supervisor_import_class_list', {
      p_class_id: selectedClassId,
      p_file_name: parsePreview.fileName || 'upload',
      p_file_type: parsePreview.fileType || 'CSV',
      p_rows: rowsPayload,
    });

    setImporting(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }

    const res = data as {
      imported_count: number;
      skipped_count: number;
      error_count: number;
      status: string;
    };
    setParsePreview(null);
    setSuccess(
      `Import ${res.status}: ${res.imported_count} added, ${res.skipped_count} existing skipped, ${res.error_count} row error(s).`
    );
    await loadClassDetails(selectedClassId);
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClassId) return;
    setError(null);
    setSuccess(null);
    setAddingStudent(true);

    const { data, error: rpcErr } = await supabase.rpc('supervisor_add_class_student', {
      p_class_id: selectedClassId,
      p_student_number: addId.trim().toUpperCase(),
      p_full_name: addName.trim(),
      p_personal_email: addEmail.trim() || null,
    });

    setAddingStudent(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }

    const res = data as { imported_count: number; error_count: number; skipped_count: number };
    if (res.error_count > 0) {
      setError('Student could not be added. Inspect the latest Import History error details below.');
      await loadClassDetails(selectedClassId);
      return;
    }

    setAddId('');
    setAddName('');
    setAddEmail('');
    setSuccess(
      res.imported_count > 0
        ? 'Student added to class roster.'
        : 'Student is already enrolled in this class.'
    );
    await loadClassDetails(selectedClassId);
  };

  const handleIssueActivation = async (
    studentIdentityId: string,
    mode: 'INVITATION_LINK' | 'ACTIVATION_CODE'
  ) => {
    if (!selectedClassId) return;
    setProcessing(true);
    setError(null);
    setSuccess(null);

    const { data, error: rpcErr } = await supabase.rpc('supervisor_issue_student_activation', {
      p_student_identity_id: studentIdentityId,
      p_class_id: selectedClassId,
      p_mode: mode,
      p_expiry_hours: 168,
    });

    setProcessing(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }

    setIssuedCred(data as IssuedCredential);
    await loadClassDetails(selectedClassId);
  };

  const handleRevokeActivation = async (studentIdentityId: string) => {
    if (!selectedClassId) return;
    setProcessing(true);
    setError(null);
    const { error: rpcErr } = await supabase.rpc('supervisor_revoke_student_activation', {
      p_student_identity_id: studentIdentityId,
      p_class_id: selectedClassId,
      p_reason: 'Revoked by Class Supervisor',
    });
    setProcessing(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setSuccess('Active activation token/code revoked.');
    await loadClassDetails(selectedClassId);
  };

  const handleRequestCorrection = async (studentIdentityId: string) => {
    if (!selectedClassId) return;
    const notes = (correctionNotes[studentIdentityId] || '').trim();
    if (notes.length < 5) {
      setError('Enter at least 5 characters describing the required identity correction.');
      return;
    }
    setProcessing(true);
    setError(null);
    const { error: rpcErr } = await supabase.rpc('supervisor_request_identity_correction', {
      p_student_identity_id: studentIdentityId,
      p_class_id: selectedClassId,
      p_notes: notes,
    });
    setProcessing(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setCorrectionOpenId(null);
    setSuccess('Correction request submitted to LEAP Coordinator.');
    await loadClassDetails(selectedClassId);
  };

  const selectedClass = classes.find((c) => c.id === selectedClassId) || null;
  const metrics = rosterData?.metrics;
  const roster = rosterData?.roster || [];

  const filteredRoster = roster.filter((st) => {
    const q = searchQuery.trim().toLowerCase();
    if (
      q &&
      !st.student_number.toLowerCase().includes(q) &&
      !st.full_name.toLowerCase().includes(q) &&
      !(st.personal_email || '').toLowerCase().includes(q)
    ) {
      return false;
    }
    if (activationFilter !== 'ALL' && st.activation_status !== activationFilter) return false;
    if (internshipFilter !== 'ALL') {
      if (internshipFilter === 'NO_APPLICATION' && st.application_status) return false;
      if (internshipFilter === 'APPLIED' && !st.application_status) return false;
      if (internshipFilter === 'PLACED' && !st.placement_status) return false;
      if (internshipFilter === 'COMPLETED' && st.completion_status !== 'COMPLETED') return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Class Supervisor Portal"
        title="My Assigned Classes & Student Verification"
        description="Upload official class lists, monitor student account activation, and issue secure activation invitations or one-time activation codes."
      />

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Single-use Issued Credential Panel (never stored in plaintext) */}
      {issuedCred && (
        <div className="rounded-xl border-2 border-teal-500 bg-teal-50/70 p-4 space-y-2 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-bold text-[#002B49] text-sm">
                Single-Use{' '}
                {issuedCred.mode === 'INVITATION_LINK' ? 'Activation Invitation' : 'Activation Code'}{' '}
                Generated for {issuedCred.student_number}
              </p>
              <p className="text-slate-600 mt-0.5">
                Copy and deliver this credential securely. For security, plaintext tokens/codes are
                only hashed in PostgreSQL and cannot be retrieved again after closing this panel.
              </p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => setIssuedCred(null)}>
              Dismiss
            </Button>
          </div>
          <div className="bg-white border border-teal-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-slate-900">
            <span className="break-all">
              {issuedCred.mode === 'INVITATION_LINK'
                ? `${window.location.origin}${issuedCred.invitation_path}`
                : issuedCred.secret_once}
            </span>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                const text =
                  issuedCred.mode === 'INVITATION_LINK'
                    ? `${window.location.origin}${issuedCred.invitation_path}`
                    : issuedCred.secret_once;
                void navigator.clipboard?.writeText(text);
              }}
            >
              <Copy className="w-3.5 h-3.5 mr-1" />
              Copy
            </Button>
          </div>
          <p className="text-[11px] text-slate-500">
            Expires: {formatDateTime(issuedCred.expires_at)}
            {issuedCred.target_email ? ` · Target Email: ${issuedCred.target_email}` : ''}
          </p>
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-xs text-slate-500">
          Loading your assigned classes...
        </div>
      ) : classes.length === 0 ? (
        <Card>
          <p className="text-sm text-slate-600 py-8 text-center">
            No academic classes are currently assigned to your supervisor account. Contact the LEAP
            Coordinator to be assigned to a class.
          </p>
        </Card>
      ) : (
        <>
          {/* Class Switcher Bar */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex-1 min-w-[260px]">
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Select Assigned Academic Class
                </label>
                <select
                  value={selectedClassId || ''}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedClassId(id);
                    setParsePreview(null);
                    setIssuedCred(null);
                    void loadClassDetails(id);
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold text-[#002B49] bg-white"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.class_name} ({c.class_code}) · AY {c.academic_year} [{c.status}]
                    </option>
                  ))}
                </select>
              </div>
              {selectedClass && (
                <div className="text-xs text-slate-600 space-y-0.5">
                  <p>
                    <strong>Programme:</strong> {selectedClass.programme}
                  </p>
                  <p>
                    <strong>Level &amp; Semester:</strong> Year {selectedClass.academic_level},
                    Semester {selectedClass.semester} · <strong>Faculty:</strong>{' '}
                    {selectedClass.faculty}
                  </p>
                </div>
              )}
            </div>
          </Card>

          {/* 10 Real Database-Backed Metrics */}
          {metrics && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <Card>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Enrolled</p>
                <p className="text-2xl font-bold text-[#002B49] mt-0.5">{metrics.total_enrolled}</p>
              </Card>
              <Card>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Verified Accounts</p>
                <p className="text-2xl font-bold text-emerald-700 mt-0.5">
                  {metrics.activated_accounts}{' '}
                  <span className="text-xs font-semibold text-slate-500">
                    ({metrics.activation_percentage}%)
                  </span>
                </p>
              </Card>
              <Card>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">
                  Awaiting Activation
                </p>
                <p className="text-2xl font-bold text-amber-700 mt-0.5">
                  {metrics.awaiting_activation}
                </p>
              </Card>
              <Card>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">
                  Pending Email Verify
                </p>
                <p className="text-2xl font-bold text-blue-700 mt-0.5">
                  {metrics.awaiting_email_verification}
                </p>
              </Card>
              <Card>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">
                  Applications / Placed
                </p>
                <p className="text-2xl font-bold text-teal-700 mt-0.5">
                  {metrics.submitted_applications} / {metrics.assigned_placements}
                </p>
              </Card>
            </div>
          )}

          {metrics && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-lg bg-white border border-slate-200 px-4 py-2.5 flex items-center justify-between">
                <span className="text-slate-600 font-medium">Approved Applications</span>
                <strong className="text-[#002B49]">{metrics.approved_applications}</strong>
              </div>
              <div className="rounded-lg bg-white border border-slate-200 px-4 py-2.5 flex items-center justify-between">
                <span className="text-slate-600 font-medium">Outstanding Official Reports</span>
                <strong className="text-amber-700">{metrics.outstanding_reports}</strong>
              </div>
              <div className="rounded-lg bg-white border border-slate-200 px-4 py-2.5 flex items-center justify-between">
                <span className="text-slate-600 font-medium">Completed Internships</span>
                <strong className="text-emerald-700">{metrics.completed_internships}</strong>
              </div>
            </div>
          )}

          {/* Upload Class List & Individual Add */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card className="lg:col-span-7">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-teal-700" />
                    Import Class List (.xlsx or .csv)
                  </CardTitle>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => downloadClassListCsvTemplate(selectedClass?.class_code)}
                    >
                      <Download className="w-3.5 h-3.5 mr-1" />
                      CSV Template
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void downloadClassListXlsxTemplate(selectedClass?.class_code)}
                    >
                      <Download className="w-3.5 h-3.5 mr-1" />
                      Excel (.xlsx) Template
                    </Button>
                  </div>
                </div>
              </CardHeader>

              <p className="text-xs text-slate-600 mb-3">
                Upload a spreadsheet containing <strong>Student ID</strong> (required),{' '}
                <strong>Full Name</strong> (required), and <strong>Personal Email</strong>{' '}
                (optional). Faculty, programme, level, semester, and academic year are assigned
                automatically from <strong>{selectedClass?.class_name}</strong>.
              </p>

              <label className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 px-4 py-5 cursor-pointer text-xs font-semibold text-[#002B49]">
                <Upload className="w-4 h-4 text-teal-700" />
                <span>Choose Excel (.xlsx) or CSV (.csv) File to Preview</span>
                <input
                  type="file"
                  accept=".csv,.xlsx"
                  className="hidden"
                  onChange={(e) => void handleFileUpload(e)}
                />
              </label>

              {parsePreview && parsePreview.ok && (
                <div className="mt-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span>
                      Preview: <strong>{parsePreview.fileName}</strong> —{' '}
                      <span className="text-emerald-700 font-semibold">
                        {parsePreview.validCount} valid
                      </span>
                      ,{' '}
                      <span className="text-rose-700 font-semibold">
                        {parsePreview.invalidCount} invalid
                      </span>
                    </span>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setParsePreview(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={importing}
                        onClick={() => void handleConfirmImport()}
                      >
                        {importing ? 'Importing...' : 'Confirm Import'}
                      </Button>
                    </div>
                  </div>

                  <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                          <th className="py-1.5 px-2.5">Row</th>
                          <th className="py-1.5 px-2.5">Student ID</th>
                          <th className="py-1.5 px-2.5">Full Name</th>
                          <th className="py-1.5 px-2.5">Personal Email</th>
                          <th className="py-1.5 px-2.5">Check</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsePreview.rows.map((r) => (
                          <tr key={r.rowNumber} className={r.clientValid ? '' : 'bg-rose-50/70'}>
                            <td className="py-1.5 px-2.5">{r.rowNumber}</td>
                            <td className="py-1.5 px-2.5 font-mono">{r.student_number}</td>
                            <td className="py-1.5 px-2.5">{r.full_name}</td>
                            <td className="py-1.5 px-2.5">{r.personal_email || '—'}</td>
                            <td className="py-1.5 px-2.5">
                              {r.clientValid ? (
                                <span className="text-emerald-700 font-semibold">Valid</span>
                              ) : (
                                <span className="text-rose-700">{r.clientError}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[#002B49]" />
                  Add Individual Student
                </CardTitle>
              </CardHeader>
              <form onSubmit={handleAddStudent} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Student ID *
                  </label>
                  <input
                    type="text"
                    required
                    value={addId}
                    onChange={(e) => setAddId(e.target.value)}
                    placeholder="LUCT-SL-2026-0155"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={addName}
                    onChange={(e) => setAddName(e.target.value)}
                    placeholder="Isatu Kamara"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Personal Email (optional — Gmail, Outlook, etc.)
                  </label>
                  <input
                    type="email"
                    value={addEmail}
                    onChange={(e) => setAddEmail(e.target.value)}
                    placeholder="isatu.kamara@gmail.com"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <Button type="submit" size="sm" disabled={addingStudent} className="w-full">
                  {addingStudent ? 'Enrolling...' : 'Add Student to Class'}
                </Button>
              </form>
            </Card>
          </div>

          {/* Search, Filter & Student Activation Roster */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CardTitle className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#002B49]" />
                  Class Students &amp; Activation Status ({filteredRoster.length})
                </CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search Student ID or name..."
                      className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                    />
                  </div>
                  <select
                    value={activationFilter}
                    onChange={(e) => setActivationFilter(e.target.value)}
                    className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                  >
                    <option value="ALL">All Activation States</option>
                    <option value="NOT_ACTIVATED">Not Activated</option>
                    <option value="INVITATION_ISSUED">Invitation Issued</option>
                    <option value="PENDING_EMAIL_VERIFICATION">Pending Email Verification</option>
                    <option value="VERIFIED">Verified</option>
                    <option value="SUSPENDED">Suspended</option>
                  </select>
                  <select
                    value={internshipFilter}
                    onChange={(e) => setInternshipFilter(e.target.value)}
                    className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                  >
                    <option value="ALL">All Internship States</option>
                    <option value="NO_APPLICATION">No Application Yet</option>
                    <option value="APPLIED">Application Submitted</option>
                    <option value="PLACED">Assigned Placement</option>
                    <option value="COMPLETED">Completed Internship</option>
                  </select>
                </div>
              </div>
            </CardHeader>

            {filteredRoster.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No students match the current filters.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-y border-slate-200 uppercase text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3">Student</th>
                      <th className="py-2.5 px-3">Personal Email</th>
                      <th className="py-2.5 px-3">Activation Status</th>
                      <th className="py-2.5 px-3">Internship Status</th>
                      <th className="py-2.5 px-3">Verification Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRoster.map((st) => (
                      <React.Fragment key={st.enrolment_id}>
                        <tr>
                          <td className="py-3 px-3">
                            <p className="font-semibold text-slate-900">{st.full_name}</p>
                            <p className="font-mono text-[11px] text-slate-500">
                              {st.student_number}
                            </p>
                          </td>
                          <td className="py-3 px-3 text-slate-600">
                            {st.personal_email || (
                              <span className="italic text-slate-400">No email provided</span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <StatusBadge status={st.activation_status} />
                            {st.latest_token_type && st.activation_status === 'INVITATION_ISSUED' && (
                              <p className="text-[10px] text-slate-500 mt-1">
                                {st.latest_token_type === 'INVITATION_LINK'
                                  ? 'Invite link active'
                                  : 'Activation code active'}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3 space-y-1">
                            {st.placement_status ? (
                              <StatusBadge status={st.placement_status} />
                            ) : st.application_status ? (
                              <StatusBadge status={st.application_status} />
                            ) : (
                              <span className="text-slate-400">Not applied</span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex flex-wrap gap-1.5">
                              {st.activation_status !== 'VERIFIED' &&
                                st.activation_status !== 'SUSPENDED' && (
                                  <>
                                    {st.personal_email && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        disabled={processing}
                                        onClick={() =>
                                          void handleIssueActivation(
                                            st.student_identity_id,
                                            'INVITATION_LINK'
                                          )
                                        }
                                      >
                                        <Mail className="w-3 h-3 mr-1" />
                                        {st.activation_status === 'INVITATION_ISSUED'
                                          ? 'Reissue Invite'
                                          : 'Send Invite'}
                                      </Button>
                                    )}
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      disabled={processing}
                                      onClick={() =>
                                        void handleIssueActivation(
                                          st.student_identity_id,
                                          'ACTIVATION_CODE'
                                        )
                                      }
                                    >
                                      <KeyRound className="w-3 h-3 mr-1" />
                                      {st.activation_status === 'INVITATION_ISSUED'
                                        ? 'Reissue Code'
                                        : 'Generate Code'}
                                    </Button>
                                    {st.activation_status === 'INVITATION_ISSUED' && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={processing}
                                        onClick={() =>
                                          void handleRevokeActivation(st.student_identity_id)
                                        }
                                      >
                                        <Ban className="w-3 h-3 mr-1" />
                                        Revoke
                                      </Button>
                                    )}
                                  </>
                                )}
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  setCorrectionOpenId((prev) =>
                                    prev === st.student_identity_id ? null : st.student_identity_id
                                  )
                                }
                              >
                                <MessageSquareWarning className="w-3 h-3 mr-1" />
                                Request Correction
                              </Button>
                            </div>
                          </td>
                        </tr>
                        {correctionOpenId === st.student_identity_id && (
                          <tr className="bg-amber-50/50">
                            <td colSpan={5} className="px-3 py-2.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="text"
                                  value={correctionNotes[st.student_identity_id] || ''}
                                  onChange={(e) =>
                                    setCorrectionNotes((prev) => ({
                                      ...prev,
                                      [st.student_identity_id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Describe spelling or identity correction needed..."
                                  className="flex-1 min-w-[240px] px-3 py-1.5 border border-slate-300 rounded text-xs bg-white"
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={processing}
                                  onClick={() =>
                                    void handleRequestCorrection(st.student_identity_id)
                                  }
                                >
                                  Send to Coordinator
                                </Button>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Import History */}
          <Card>
            <CardHeader>
              <CardTitle>Class List Import History ({imports.length})</CardTitle>
            </CardHeader>
            {imports.length === 0 ? (
              <p className="text-xs text-slate-500">No uploads recorded for this class yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {imports.map((imp) => {
                  const errs = importErrors.filter((er) => er.import_id === imp.id);
                  return (
                    <div
                      key={imp.id}
                      className="p-3 rounded-lg border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          {imp.file_name} ({imp.file_type}) · <StatusBadge status={imp.status} />
                        </p>
                        <p className="text-slate-600 mt-1">
                          Total Rows: {imp.total_rows} · Added: {imp.imported_count} · Skipped:{' '}
                          {imp.skipped_count} · Errors: {imp.error_count} ·{' '}
                          {formatDateTime(imp.created_at)}
                        </p>
                      </div>
                      {errs.length > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            downloadImportErrorsCsv(
                              errs,
                              `${selectedClass?.class_code || 'class'}-errors.csv`
                            )
                          }
                        >
                          <Download className="w-3.5 h-3.5 mr-1" />
                          Download Validation Errors CSV
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
};
