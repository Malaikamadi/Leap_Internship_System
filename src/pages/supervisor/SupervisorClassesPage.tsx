import React, { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import {
  AcademicClassRow,
  ClassListImportErrorRow,
  ClassListImportRow,
  ClassRosterResponse,
  ClassRosterStudentItem,
  InvitationHistoryItem,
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
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  History,
  KeyRound,
  Mail,
  MessageSquareWarning,
  MoreVertical,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

interface IssuedCredential {
  mode: 'INVITATION_LINK' | 'ACTIVATION_CODE';
  student_number: string;
  student_name?: string;
  target_email: string | null;
  secret_once: string;
  invitation_path: string | null;
  expires_at: string;
  expiry_hours?: number;
}

interface InvitationBatchResponse {
  ok: boolean;
  attempted: number;
  sent: number;
  failed: number;
  skipped: number;
  rate_limited?: number;
  error?: string;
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
  const [emailFilter, setEmailFilter] = useState('ALL');
  const [internshipFilter, setInternshipFilter] = useState('ALL');

  // Upload & Import Preview state
  const [parsePreview, setParsePreview] = useState<ClassImportParseResult | null>(null);
  const [importing, setImporting] = useState(false);

  // Add Individual Student state (Personal Email mandatory)
  const [addId, setAddId] = useState('');
  const [addName, setAddName] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addingStudent, setAddingStudent] = useState(false);

  // Action menu & Dialog state
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  // Centered Single-Use Manual Registration Code Dialog
  const [issuedCred, setIssuedCred] = useState<IssuedCredential | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Update Email Dialog (pre-activation only)
  const [emailEditStudent, setEmailEditStudent] = useState<ClassRosterStudentItem | null>(null);
  const [emailEditValue, setEmailEditValue] = useState('');
  const [savingEmail, setSavingEmail] = useState(false);

  // Invitation History Dialog
  const [historyStudent, setHistoryStudent] = useState<ClassRosterStudentItem | null>(null);
  const [historyRows, setHistoryRows] = useState<InvitationHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Identity Correction Dialog
  const [correctionStudent, setCorrectionStudent] = useState<ClassRosterStudentItem | null>(null);
  const [correctionText, setCorrectionText] = useState('');

  const [processing, setProcessing] = useState(false);
  const [batchSending, setBatchSending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setOpenMenuId(null);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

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

  const parseInvokeError = async (
    fnErr: unknown
  ): Promise<{ message: string; code?: string; status?: number }> => {
    const errObj = fnErr as {
      name?: string;
      message?: string;
      context?: Response;
    };

    if (errObj?.context && typeof errObj.context.json === 'function') {
      const status = errObj.context.status;
      try {
        const cloned = errObj.context.clone ? errObj.context.clone() : errObj.context;
        const payload = (await cloned.json()) as { error?: string; code?: string };
        if (payload?.error) {
          return { message: payload.error, code: payload.code, status };
        }
      } catch {
        // Fallback to plain text/status below
      }
      if (status === 401) {
        return {
          message:
            'Your login session is no longer valid on the server. Please sign out and sign back in, then retry.',
          code: 'SESSION_INVALID',
          status,
        };
      }
      if (status === 404) {
        return {
          message:
            'The send-student-invitations Edge Function is not deployed or reachable at this Supabase project.',
          status,
        };
      }
    }

    const rawMsg = errObj?.message || 'Invitation email service request failed.';
    if (
      errObj?.name === 'FunctionsFetchError' ||
      /failed to fetch|failed to send a request/i.test(rawMsg)
    ) {
      return {
        message:
          'Could not connect to the send-student-invitations Edge Function (network or CORS failure). Confirm Supabase Edge Functions are running locally or deployed on your hosted project.',
      };
    }

    return { message: rawMsg };
  };

  const dispatchInvitationEmails = async (
    classId: string,
    mode: 'IMPORT_BATCH' | 'PENDING' | 'RETRY_FAILED' | 'RESEND_EXPIRED' | 'SINGLE',
    studentIdentityIds?: string[]
  ): Promise<InvitationBatchResponse> => {
    const {
      data: { session: currentSession },
    } = await supabase.auth.getSession();

    if (!currentSession) {
      const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
      if (refreshErr || !refreshed.session) {
        return {
          ok: false,
          attempted: studentIdentityIds?.length || 0,
          sent: 0,
          failed: studentIdentityIds?.length || 0,
          skipped: 0,
          error: 'No active login session found. Please sign out and sign in again before sending invitations.',
        };
      }
    } else if (
      currentSession.expires_at &&
      currentSession.expires_at * 1000 < Date.now() + 60_000
    ) {
      await supabase.auth.refreshSession().catch(() => null);
    }

    const invokeOnce = () =>
      supabase.functions.invoke('send-student-invitations', {
        body: {
          class_id: classId,
          mode,
          student_identity_ids: studentIdentityIds || null,
          origin: window.location.origin,
        },
      });

    let { data, error: fnErr } = await invokeOnce();

    if (fnErr) {
      const parsedErr = await parseInvokeError(fnErr);
      if (parsedErr.status === 401 || parsedErr.code === 'SESSION_INVALID') {
        const { data: refreshed } = await supabase.auth.refreshSession().catch(() => ({
          data: { session: null },
        }));
        if (refreshed?.session) {
          const retried = await invokeOnce();
          data = retried.data;
          fnErr = retried.error;
        }
      }
    }

    if (fnErr) {
      const finalErr = await parseInvokeError(fnErr);
      return {
        ok: false,
        attempted: studentIdentityIds?.length || 0,
        sent: 0,
        failed: studentIdentityIds?.length || 0,
        skipped: 0,
        error: finalErr.message,
      };
    }

    const res = data as InvitationBatchResponse;
    if (!res?.ok) {
      return {
        ok: false,
        attempted: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        error: res?.error || 'Invitation email service rejected the request.',
      };
    }
    return res;
  };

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

    if (rpcErr) {
      setImporting(false);
      setError(rpcErr.message);
      return;
    }

    const res = data as {
      imported_count: number;
      skipped_count: number;
      error_count: number;
      status: string;
      queued_student_identity_ids?: string[];
    };

    const queuedIds = Array.isArray(res.queued_student_identity_ids)
      ? res.queued_student_identity_ids
      : [];

    let emailNotice = 'No new invitation emails needed.';
    let emailErrorMsg: string | null = null;
    if (queuedIds.length > 0) {
      const emailRes = await dispatchInvitationEmails(selectedClassId, 'IMPORT_BATCH', queuedIds);
      if (emailRes.error) {
        emailErrorMsg = `Class import succeeded, but automatic invitation email dispatch failed: ${emailRes.error}`;
        emailNotice = 'Use Retry Failed Invitations or Send Pending Invitations after resolving the issue.';
      } else {
        emailNotice = `Automatic invitations: ${emailRes.sent} email(s) sent, ${emailRes.failed} failed, ${emailRes.skipped} skipped.`;
        if (emailRes.failed > 0) {
          emailErrorMsg = `${emailRes.failed} invitation email(s) failed delivery. Check the Error / Retry details in the roster below.`;
        }
      }
    }

    setImporting(false);
    setParsePreview(null);
    if (emailErrorMsg) {
      setError(emailErrorMsg);
    }
    setSuccess(
      `Import ${res.status}: ${res.imported_count} added, ${res.skipped_count} duplicate/existing skipped, ${res.error_count} row error(s). ${emailNotice}`
    );
    await loadClassDetails(selectedClassId);
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClassId) return;
    setError(null);
    setSuccess(null);

    const trimmedEmail = addEmail.trim().toLowerCase();
    if (!trimmedEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmedEmail)) {
      setError('A valid personal email address is required when adding a student.');
      return;
    }

    setAddingStudent(true);

    const { data, error: rpcErr } = await supabase.rpc('supervisor_add_class_student', {
      p_class_id: selectedClassId,
      p_student_number: addId.trim().toUpperCase(),
      p_full_name: addName.trim(),
      p_personal_email: trimmedEmail,
    });

    if (rpcErr) {
      setAddingStudent(false);
      setError(rpcErr.message);
      return;
    }

    const res = data as {
      imported_count: number;
      error_count: number;
      skipped_count: number;
      queued_student_identity_ids?: string[];
    };
    if (res.error_count > 0) {
      setAddingStudent(false);
      setError('Student could not be added. Inspect the latest Import History error details below.');
      await loadClassDetails(selectedClassId);
      return;
    }

    const queuedIds = Array.isArray(res.queued_student_identity_ids)
      ? res.queued_student_identity_ids
      : [];
    let inviteSummary = '';
    if (queuedIds.length > 0) {
      const emailRes = await dispatchInvitationEmails(selectedClassId, 'IMPORT_BATCH', queuedIds);
      if (emailRes.error || emailRes.failed > 0) {
        setError(
          `Student saved to roster, but invitation email delivery failed: ${
            emailRes.error || 'Email transport rejected message'
          }`
        );
      } else {
        inviteSummary = ` Registration email sent (${trimmedEmail}).`;
      }
    }

    setAddingStudent(false);
    setAddId('');
    setAddName('');
    setAddEmail('');
    setSuccess(
      (res.imported_count > 0
        ? 'Student added to class roster.'
        : 'Student is already enrolled in this class.') + inviteSummary
    );
    await loadClassDetails(selectedClassId);
  };

  const handleBulkInvitations = async (
    mode: 'PENDING' | 'RETRY_FAILED' | 'RESEND_EXPIRED',
    label: string
  ) => {
    if (!selectedClassId) return;
    setBatchSending(mode);
    setError(null);
    setSuccess(null);

    const res = await dispatchInvitationEmails(selectedClassId, mode);
    setBatchSending(null);

    if (res.error) {
      setError(`${label} failed: ${res.error}`);
      await loadClassDetails(selectedClassId);
      return;
    }

    if (res.attempted === 0) {
      setSuccess(
        `No eligible students matched "${label}" (${res.skipped} verified/already-active skipped).`
      );
      return;
    }

    if (res.failed > 0) {
      setError(
        `${label}: ${res.failed} email(s) failed delivery. Inspect the Failed error badge on affected student rows.`
      );
    }

    setSuccess(
      `${label}: ${res.sent} email(s) sent, ${res.failed} failed${
        res.rate_limited ? `, ${res.rate_limited} rate-limited` : ''
      }.`
    );
    await loadClassDetails(selectedClassId);
  };

  const handleSendSingleInvitationEmail = async (st: ClassRosterStudentItem) => {
    if (!selectedClassId) return;
    setOpenMenuId(null);
    setProcessing(true);
    setError(null);
    setSuccess(null);

    const res = await dispatchInvitationEmails(selectedClassId, 'SINGLE', [st.student_identity_id]);
    setProcessing(false);

    if (res.error || res.failed > 0) {
      const detail = (res as unknown as { results?: Array<{ error_message?: string }> })
        ?.results?.[0]?.error_message;
      setError(
        `Invitation email could not be delivered to ${st.personal_email}: ${
          detail || res.error || 'Provider rejected message'
        }`
      );
      await loadClassDetails(selectedClassId);
      return;
    }

    if (res.rate_limited && res.rate_limited > 0) {
      setError(
        `Rate limit reached for ${st.student_number}. Wait before sending another email to this student.`
      );
      return;
    }

    setSuccess(
      `Registration invitation email sent to ${st.personal_email} for ${st.student_number}. Previous codes were invalidated.`
    );
    await loadClassDetails(selectedClassId);
  };

  const handleGenerateManualCode = async (st: ClassRosterStudentItem) => {
    if (!selectedClassId) return;
    setOpenMenuId(null);
    setProcessing(true);
    setError(null);
    setSuccess(null);
    setCopiedCode(false);

    const { data, error: rpcErr } = await supabase.rpc('supervisor_issue_student_activation', {
      p_student_identity_id: st.student_identity_id,
      p_class_id: selectedClassId,
      p_mode: 'ACTIVATION_CODE',
      p_expiry_hours: null,
    });

    setProcessing(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }

    setIssuedCred(data as IssuedCredential);
    await loadClassDetails(selectedClassId);
  };

  const handleRevokeActivation = async (st: ClassRosterStudentItem) => {
    if (!selectedClassId) return;
    setOpenMenuId(null);
    setProcessing(true);
    setError(null);
    setSuccess(null);

    const { error: rpcErr } = await supabase.rpc('supervisor_revoke_student_activation', {
      p_student_identity_id: st.student_identity_id,
      p_class_id: selectedClassId,
      p_reason: 'Revoked by Class Supervisor',
    });

    setProcessing(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setSuccess(`Active invitation and registration code revoked for ${st.student_number}.`);
    await loadClassDetails(selectedClassId);
  };

  const handleSaveEmailUpdate = async (sendEmailImmediately: boolean) => {
    if (!selectedClassId || !emailEditStudent) return;
    const trimmed = emailEditValue.trim().toLowerCase();
    if (!trimmed || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmed)) {
      setError('Please enter a valid personal email address.');
      return;
    }

    setSavingEmail(true);
    setError(null);
    setSuccess(null);

    const { error: rpcErr } = await supabase.rpc('supervisor_update_student_email', {
      p_student_identity_id: emailEditStudent.student_identity_id,
      p_class_id: selectedClassId,
      p_new_email: trimmed,
    });

    if (rpcErr) {
      setSavingEmail(false);
      setError(rpcErr.message);
      return;
    }

    let emailMsg = '';
    if (sendEmailImmediately) {
      const dispatch = await dispatchInvitationEmails(selectedClassId, 'SINGLE', [
        emailEditStudent.student_identity_id,
      ]);
      if (dispatch.sent > 0) {
        emailMsg = ` New registration invitation emailed to ${trimmed}.`;
      } else {
        setError(
          `Personal email updated to ${trimmed}, but sending the invitation failed: ${
            dispatch.error || 'Email transport rejected message'
          }`
        );
      }
    }

    setSavingEmail(false);
    setEmailEditStudent(null);
    setEmailEditValue('');
    setSuccess(`Personal email updated to ${trimmed} (previous codes invalidated).${emailMsg}`);
    await loadClassDetails(selectedClassId);
  };

  const handleOpenHistory = async (st: ClassRosterStudentItem) => {
    if (!selectedClassId) return;
    setOpenMenuId(null);
    setHistoryStudent(st);
    setHistoryLoading(true);
    setHistoryRows([]);

    const { data, error: rpcErr } = await supabase.rpc(
      'supervisor_get_student_invitation_history',
      {
        p_student_identity_id: st.student_identity_id,
        p_class_id: selectedClassId,
      }
    );

    setHistoryLoading(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setHistoryRows((data as InvitationHistoryItem[]) || []);
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClassId || !correctionStudent) return;
    const notes = correctionText.trim();
    if (notes.length < 5) {
      setError('Enter at least 5 characters describing the required identity correction.');
      return;
    }

    setProcessing(true);
    setError(null);
    const { error: rpcErr } = await supabase.rpc('supervisor_request_identity_correction', {
      p_student_identity_id: correctionStudent.student_identity_id,
      p_class_id: selectedClassId,
      p_notes: notes,
    });
    setProcessing(false);

    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }

    setCorrectionStudent(null);
    setCorrectionText('');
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
    if (emailFilter !== 'ALL') {
      if (emailFilter === 'NOT_SENT' && st.latest_email_status) return false;
      if (
        emailFilter === 'EXPIRED' &&
        !(st.activation_status === 'INVITATION_ISSUED' && st.latest_token_expired)
      ) {
        return false;
      }
      if (
        emailFilter !== 'NOT_SENT' &&
        emailFilter !== 'EXPIRED' &&
        st.latest_email_status !== emailFilter
      ) {
        return false;
      }
    }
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
        title="My Assigned Classes & Student Invitations"
        description="Import verified class lists with personal email addresses, automate single-use registration invitations, monitor email delivery and verification, or generate manual registration codes."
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
                    setOpenMenuId(null);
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

          {/* Concise Invitation & Account Activation Summary Bar */}
          {metrics && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <Card>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">
                  Total Enrolled
                </p>
                <p className="text-2xl font-bold text-[#002B49] mt-0.5">
                  {metrics.total_enrolled}
                </p>
              </Card>
              <Card>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">
                  Invitations Sent
                </p>
                <p className="text-2xl font-bold text-blue-700 mt-0.5">
                  {metrics.invitations_sent ?? 0}
                </p>
              </Card>
              <Card>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">
                  Pending Invitations
                </p>
                <p className="text-2xl font-bold text-amber-700 mt-0.5">
                  {metrics.pending_invitations ?? metrics.awaiting_activation}
                </p>
              </Card>
              <Card>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Failed Emails</p>
                <p className="text-2xl font-bold text-rose-700 mt-0.5">
                  {metrics.failed_emails ?? 0}
                </p>
              </Card>
              <Card>
                <p className="text-[11px] font-semibold text-slate-500 uppercase">
                  Verified Accounts
                </p>
                <p className="text-2xl font-bold text-emerald-700 mt-0.5">
                  {metrics.verified_accounts ?? metrics.activated_accounts}{' '}
                  <span className="text-xs font-semibold text-slate-500">
                    ({metrics.activation_percentage}%)
                  </span>
                </p>
              </Card>
            </div>
          )}

          {metrics && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg bg-white border border-slate-200 px-4 py-2.5 flex items-center justify-between">
                <span className="text-slate-600 font-medium">Awaiting Email Verify</span>
                <strong className="text-amber-700">{metrics.awaiting_email_verification}</strong>
              </div>
              <div className="rounded-lg bg-white border border-slate-200 px-4 py-2.5 flex items-center justify-between">
                <span className="text-slate-600 font-medium">Submitted Applications</span>
                <strong className="text-[#002B49]">{metrics.submitted_applications}</strong>
              </div>
              <div className="rounded-lg bg-white border border-slate-200 px-4 py-2.5 flex items-center justify-between">
                <span className="text-slate-600 font-medium">Assigned Placements</span>
                <strong className="text-teal-700">{metrics.assigned_placements}</strong>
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
                (required). Confirming import automatically generates unique 48-hour registration
                codes and emails unactivated students without duplicating verified accounts.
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
                        {importing
                          ? 'Importing & Sending Invitations...'
                          : 'Confirm Import & Send Invitations'}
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
                    Personal Email * (Gmail, Outlook, etc.)
                  </label>
                  <input
                    type="email"
                    required
                    value={addEmail}
                    onChange={(e) => setAddEmail(e.target.value)}
                    placeholder="isatu.kamara@gmail.com"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <Button type="submit" size="sm" disabled={addingStudent} className="w-full">
                  {addingStudent ? 'Enrolling & Sending Invite...' : 'Add & Send Invitation'}
                </Button>
              </form>
            </Card>
          </div>

          {/* Search, Bulk Actions & Simplified Student Roster */}
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <CardTitle className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#002B49]" />
                    Class Students &amp; Activation Status ({filteredRoster.length})
                  </CardTitle>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={Boolean(batchSending) || processing}
                      onClick={() => void handleBulkInvitations('PENDING', 'Send Pending Invitations')}
                    >
                      <Send className="w-3.5 h-3.5 mr-1.5" />
                      {batchSending === 'PENDING' ? 'Sending...' : 'Send Pending Invitations'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={Boolean(batchSending) || processing}
                      onClick={() =>
                        void handleBulkInvitations('RETRY_FAILED', 'Retry Failed Invitations')
                      }
                    >
                      <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                      {batchSending === 'RETRY_FAILED' ? 'Retrying...' : 'Retry Failed Invitations'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={Boolean(batchSending) || processing}
                      onClick={() =>
                        void handleBulkInvitations('RESEND_EXPIRED', 'Resend Expired Invitations')
                      }
                    >
                      <Clock className="w-3.5 h-3.5 mr-1.5" />
                      {batchSending === 'RESEND_EXPIRED'
                        ? 'Resending...'
                        : 'Resend Expired Invitations'}
                    </Button>
                  </div>
                </div>

                {/* Filters */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <div className="relative flex-1 min-w-[200px] max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search Student ID, name, or email..."
                      className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                    />
                  </div>
                  <select
                    aria-label="Filter by activation status"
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
                    aria-label="Filter by email delivery status"
                    value={emailFilter}
                    onChange={(e) => setEmailFilter(e.target.value)}
                    className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                  >
                    <option value="ALL">All Email Statuses</option>
                    <option value="NOT_SENT">Not Emailed Yet</option>
                    <option value="PENDING">Email Pending</option>
                    <option value="SENT">Email Sent</option>
                    <option value="DELIVERED">Email Delivered</option>
                    <option value="FAILED">Email Failed</option>
                    <option value="BOUNCED">Email Bounced</option>
                    <option value="EXPIRED">Code Expired</option>
                  </select>
                  <select
                    aria-label="Filter by internship status"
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
              <div ref={menuContainerRef} className="overflow-x-auto pb-16">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-y border-slate-200 uppercase text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3">Student</th>
                      <th className="py-2.5 px-3">Personal Email</th>
                      <th className="py-2.5 px-3">Account Activation</th>
                      <th className="py-2.5 px-3">Invitation Email</th>
                      <th className="py-2.5 px-3">Internship Status</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRoster.map((st) => {
                      const canActivateOrEdit =
                        st.activation_status !== 'VERIFIED' &&
                        st.activation_status !== 'PENDING_EMAIL_VERIFICATION' &&
                        st.activation_status !== 'SUSPENDED';
                      const hasEmail = Boolean(st.personal_email);
                      const isIssued = st.activation_status === 'INVITATION_ISSUED';
                      const isMenuOpen = openMenuId === st.student_identity_id;

                      return (
                        <tr key={st.enrolment_id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-3">
                            <p className="font-semibold text-slate-900">{st.full_name}</p>
                            <p className="font-mono text-[11px] text-slate-500">
                              {st.student_number}
                            </p>
                          </td>
                          <td className="py-3 px-3">
                            {st.personal_email ? (
                              <span className="text-slate-700 font-medium">{st.personal_email}</span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                                No email provided
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <div className="space-y-1">
                              <StatusBadge status={st.activation_status} />
                              {isIssued && st.latest_token_expires_at && (
                                <p
                                  className={`text-[10px] ${
                                    st.latest_token_expired
                                      ? 'text-rose-600 font-semibold'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  {st.latest_token_expired
                                    ? 'Code expired'
                                    : `Expires ${formatDateTime(st.latest_token_expires_at)}`}
                                </p>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            {st.latest_email_status ? (
                              <div className="space-y-1">
                                <StatusBadge status={st.latest_email_status} />
                                {st.latest_email_sent_at && (
                                  <p className="text-[10px] text-slate-500">
                                    {formatDateTime(st.latest_email_sent_at)}
                                  </p>
                                )}
                                {st.latest_email_error &&
                                  (st.latest_email_status === 'FAILED' ||
                                    st.latest_email_status === 'BOUNCED') && (
                                    <p
                                      className="text-[10px] text-rose-700 max-w-[200px] truncate"
                                      title={st.latest_email_error}
                                    >
                                      {st.latest_email_error}
                                    </p>
                                  )}
                              </div>
                            ) : (
                              <span className="text-slate-400">
                                {st.activation_status === 'VERIFIED' ? 'Not required' : 'Not emailed'}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            {st.placement_status ? (
                              <StatusBadge status={st.placement_status} />
                            ) : st.application_status ? (
                              <StatusBadge status={st.application_status} />
                            ) : (
                              <span className="text-slate-400">Not applied</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <div className="relative inline-block text-left">
                              <button
                                type="button"
                                aria-label={`Actions for ${st.full_name}`}
                                aria-expanded={isMenuOpen}
                                disabled={processing}
                                onClick={() =>
                                  setOpenMenuId((prev) =>
                                    prev === st.student_identity_id ? null : st.student_identity_id
                                  )
                                }
                                className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 hover:text-[#002B49] focus:outline-none focus:ring-2 focus:ring-[#002B49]"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>

                              {isMenuOpen && (
                                <div
                                  role="menu"
                                  className="absolute right-0 mt-1.5 w-56 rounded-xl border border-slate-200 bg-white shadow-xl z-40 py-1.5 text-left"
                                >
                                  {canActivateOrEdit && hasEmail && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => void handleSendSingleInvitationEmail(st)}
                                      className="w-full px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-teal-50 hover:text-[#002B49] flex items-center gap-2"
                                    >
                                      <Mail className="w-3.5 h-3.5 text-teal-700" />
                                      <span>
                                        {isIssued || st.latest_email_status
                                          ? 'Resend invitation'
                                          : 'Send invitation'}
                                      </span>
                                    </button>
                                  )}

                                  {canActivateOrEdit && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => void handleGenerateManualCode(st)}
                                      className="w-full px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-teal-50 hover:text-[#002B49] flex items-center gap-2"
                                    >
                                      <KeyRound className="w-3.5 h-3.5 text-[#002B49]" />
                                      <span>
                                        {isIssued
                                          ? 'Reissue registration code'
                                          : 'Generate registration code'}
                                      </span>
                                    </button>
                                  )}

                                  {canActivateOrEdit && isIssued && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => void handleRevokeActivation(st)}
                                      className="w-full px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 flex items-center gap-2"
                                    >
                                      <Ban className="w-3.5 h-3.5" />
                                      <span>Revoke invitation</span>
                                    </button>
                                  )}

                                  {canActivateOrEdit && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        setEmailEditStudent(st);
                                        setEmailEditValue(st.personal_email || '');
                                      }}
                                      className="w-full px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                                    >
                                      <Mail className="w-3.5 h-3.5 text-slate-500" />
                                      <span>Update personal email</span>
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => void handleOpenHistory(st)}
                                    className="w-full px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                                  >
                                    <History className="w-3.5 h-3.5 text-slate-500" />
                                    <span>View invitation history</span>
                                  </button>

                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setCorrectionStudent(st);
                                      setCorrectionText('');
                                    }}
                                    className="w-full px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-amber-50 flex items-center gap-2"
                                  >
                                    <MessageSquareWarning className="w-3.5 h-3.5 text-amber-600" />
                                    <span>Request correction</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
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

      {/* DIALOG 1: Centered Single-Use Manual Registration Code Modal */}
      {issuedCred && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="issued-code-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="bg-[#002B49] px-5 py-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-teal-300" />
                <h3 id="issued-code-dialog-title" className="text-sm font-bold">
                  Single-Use Registration Code Generated
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close registration code dialog"
                onClick={() => setIssuedCred(null)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div>
                <p className="text-slate-600">
                  Student:{' '}
                  <strong className="text-slate-900">
                    {issuedCred.student_name || issuedCred.student_number}
                  </strong>{' '}
                  (<span className="font-mono font-semibold">{issuedCred.student_number}</span>)
                </p>
                {issuedCred.target_email && (
                  <p className="text-slate-600 mt-1">
                    Bound Personal Email:{' '}
                    <strong className="text-slate-900">{issuedCred.target_email}</strong>
                  </p>
                )}
              </div>

              <div className="rounded-xl border-2 border-teal-500 bg-teal-50/70 p-4 text-center space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-teal-800">
                  Registration Code
                </p>
                <p className="font-mono text-2xl font-extrabold tracking-widest text-[#002B49] select-all">
                  {issuedCred.secret_once}
                </p>
                <div className="flex justify-center">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      void navigator.clipboard?.writeText(issuedCred.secret_once);
                      setCopiedCode(true);
                    }}
                  >
                    {copiedCode ? (
                      <>
                        <Check className="w-3.5 h-3.5 mr-1" />
                        Copied Code
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 mr-1" />
                        Copy Code
                      </>
                    )}
                  </Button>
                </div>
              </div>

              <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-amber-900 space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  Important Security Notice
                </p>
                <p>
                  This registration code is stored only as a cryptographic hash and{' '}
                  <strong>cannot be retrieved again after closing this dialog</strong>. Any
                  previous code for this student has been invalidated. If lost, use{' '}
                  <strong>Reissue registration code</strong> from the student action menu.
                </p>
              </div>

              <p className="text-[11px] text-slate-600">
                <strong>Expires:</strong> {formatDateTime(issuedCred.expires_at)} (
                {issuedCred.expiry_hours || 48} hours)
              </p>

              <div className="flex justify-end pt-1">
                <Button type="button" variant="primary" size="sm" onClick={() => setIssuedCred(null)}>
                  Done &amp; Close
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DIALOG 2: Update Personal Email Modal (Pre-Activation Only) */}
      {emailEditStudent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-email-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="bg-[#002B49] px-5 py-4 text-white flex items-center justify-between">
              <h3 id="edit-email-dialog-title" className="text-sm font-bold">
                Update Student Personal Email
              </h3>
              <button
                type="button"
                aria-label="Close email update dialog"
                onClick={() => setEmailEditStudent(null)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-600">
                Student: <strong>{emailEditStudent.full_name}</strong> (
                <span className="font-mono">{emailEditStudent.student_number}</span>). Updating
                the email invalidates any previously issued invitation code.
              </p>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Approved Personal Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={emailEditValue}
                  onChange={(e) => setEmailEditValue(e.target.value)}
                  placeholder="student@gmail.com"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setEmailEditStudent(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={savingEmail}
                  onClick={() => void handleSaveEmailUpdate(false)}
                >
                  Save Email Only
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={savingEmail}
                  onClick={() => void handleSaveEmailUpdate(true)}
                >
                  <Send className="w-3.5 h-3.5 mr-1" />
                  {savingEmail ? 'Saving...' : 'Save & Send Invitation'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DIALOG 3: View Invitation History Modal */}
      {historyStudent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="history-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="w-full max-w-2xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="bg-[#002B49] px-5 py-4 text-white flex items-center justify-between">
              <h3 id="history-dialog-title" className="text-sm font-bold">
                Invitation &amp; Delivery History — {historyStudent.full_name} (
                {historyStudent.student_number})
              </h3>
              <button
                type="button"
                aria-label="Close invitation history dialog"
                onClick={() => setHistoryStudent(null)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-[70vh] overflow-y-auto space-y-3 text-xs">
              {historyLoading ? (
                <p className="text-slate-500 text-center py-6">Loading invitation history...</p>
              ) : historyRows.length === 0 ? (
                <p className="text-slate-500 text-center py-6">
                  No invitations or manual registration codes have been issued for this student yet.
                </p>
              ) : (
                historyRows.map((h) => (
                  <div
                    key={h.delivery_id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#002B49]">
                          {h.channel === 'EMAIL' ? 'Email Invitation' : 'Manual Code'}
                        </span>
                        <StatusBadge status={h.delivery_status} />
                        {h.provider && (
                          <span className="font-mono text-[10px] text-slate-500">
                            via {h.provider}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500">
                        Issued {formatDateTime(h.created_at)}
                      </span>
                    </div>
                    {h.recipient_email && (
                      <p className="text-slate-600">
                        Recipient: <span className="font-medium">{h.recipient_email}</span> ·
                        Attempts: {h.attempt_count}
                      </p>
                    )}
                    <p className="text-slate-500 text-[11px]">
                      Expires: {formatDateTime(h.expires_at)}
                      {h.consumed_at ? ` · Activated: ${formatDateTime(h.consumed_at)}` : ''}
                      {h.revoked_at ? ` · Revoked: ${formatDateTime(h.revoked_at)}` : ''}
                    </p>
                    {h.revoked_reason && (
                      <p className="text-[11px] text-slate-500">Reason: {h.revoked_reason}</p>
                    )}
                    {h.error_message && (
                      <p className="text-[11px] text-rose-700 font-medium">
                        Provider Error: {h.error_message}
                      </p>
                    )}
                  </div>
                ))
              )}
              <div className="flex justify-end pt-2">
                <Button type="button" size="sm" variant="outline" onClick={() => setHistoryStudent(null)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DIALOG 4: Request Identity Correction Modal */}
      {correctionStudent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="correction-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="bg-[#002B49] px-5 py-4 text-white flex items-center justify-between">
              <h3 id="correction-dialog-title" className="text-sm font-bold">
                Request Identity Correction
              </h3>
              <button
                type="button"
                aria-label="Close correction dialog"
                onClick={() => setCorrectionStudent(null)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitCorrection} className="p-5 space-y-4 text-xs">
              <p className="text-slate-600">
                Notify the LEAP Coordinator of a Student ID or Full Name discrepancy for{' '}
                <strong>{correctionStudent.full_name}</strong> ({correctionStudent.student_number}
                ).
              </p>
              <textarea
                rows={3}
                required
                value={correctionText}
                onChange={(e) => setCorrectionText(e.target.value)}
                placeholder="Describe spelling, Student ID, or email discrepancy to resolve..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setCorrectionStudent(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={processing}>
                  Send to Coordinator
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
