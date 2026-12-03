import React from 'react';
import {
  ReportTemplateRow,
  ReportTemplateVersionRow,
  ReportSubmissionRow,
} from '../../types/database';
import { Button } from '../ui/Button';
import { StatusBadge } from '../ui/StatusBadge';
import { formatDateTime } from '../../lib/utils';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Eye,
  FileDown,
  Lock,
  Save,
  Send,
} from 'lucide-react';

interface GenericOfficialReportFormProps {
  template: Pick<ReportTemplateRow, 'title' | 'category' | 'code' | 'is_provisional'>;
  version: ReportTemplateVersionRow;
  submission: ReportSubmissionRow | null;
  authorSnapshot: Record<string, unknown>;
  formData: Record<string, unknown>;
  declarationAccepted: boolean;
  electronicSignature: string;
  canEdit: boolean;
  saving: boolean;
  submitting: boolean;
  dueAt?: string | null;
  onChangeData: (next: Record<string, unknown>) => void;
  onChangeDeclaration: (accepted: boolean) => void;
  onChangeSignature: (sig: string) => void;
  onSaveDraft: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onPreview: () => void;
  onDownloadBlankPdf: () => void;
  onDownloadCompletedPdf: () => void;
}

export const GenericOfficialReportForm: React.FC<GenericOfficialReportFormProps> = ({
  template,
  version,
  submission,
  authorSnapshot,
  formData,
  declarationAccepted,
  electronicSignature,
  canEdit,
  saving,
  submitting,
  dueAt,
  onChangeData,
  onChangeDeclaration,
  onChangeSignature,
  onSaveDraft,
  onSubmit,
  onPreview,
  onDownloadBlankPdf,
  onDownloadCompletedPdf,
}) => {
  const isSupervisorTemplate =
    template.category === 'ACADEMIC_SUPERVISOR' || template.category === 'INTERNSHIP_VISITATION';
  const isVisitation = template.category === 'INTERNSHIP_VISITATION';

  const setField = (key: string, value: string) => {
    onChangeData({ ...formData, [key]: value });
  };

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      {/* Header Card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-[#002B49] text-white px-6 py-5 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white/15 text-teal-200">
                {version.academic_year}
                {version.reporting_period ? ` · ${version.reporting_period}` : ''}
              </span>
              {template.is_provisional && (
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-300/30">
                  Provisional Template
                </span>
              )}
              <span className="text-xs text-slate-300">Template v{version.version_number}</span>
            </div>
            <h2 className="text-xl font-bold tracking-tight">{template.title}</h2>
            {version.instructions && (
              <p className="text-xs text-slate-200 max-w-2xl pt-0.5">{version.instructions}</p>
            )}
          </div>
          <div className="flex flex-col items-end gap-2">
            {submission ? (
              <StatusBadge status={submission.status} />
            ) : (
              <StatusBadge status="DRAFT" label="Not Started" />
            )}
            {(dueAt || version.default_due_at) && (
              <span className="inline-flex items-center gap-1.5 text-xs text-amber-200">
                <CalendarClock className="w-3.5 h-3.5" />
                Due: {formatDateTime(dueAt || version.default_due_at)}
              </span>
            )}
          </div>
        </div>

        {template.is_provisional && (
          <div className="bg-amber-50 border-b border-amber-200 px-6 py-2.5 flex items-center gap-2 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Provisional Schema:</strong> Structured placeholder fields are active until an
              official university template PDF &amp; specification is uploaded by the LEAP Coordinator.
            </span>
          </div>
        )}

        {/* Toolbar */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={onPreview}>
              <Eye className="w-4 h-4 mr-1.5" />
              Preview Report
            </Button>
            {version.official_pdf_path && (
              <Button type="button" variant="secondary" size="sm" onClick={onDownloadBlankPdf}>
                <FileDown className="w-4 h-4 mr-1.5" />
                Blank Official PDF
              </Button>
            )}
            <Button type="button" variant="secondary" size="sm" onClick={onDownloadCompletedPdf}>
              <FileDown className="w-4 h-4 mr-1.5" />
              Download Completed PDF (A4)
            </Button>
          </div>
          {!canEdit && (
            <span className="inline-flex items-center gap-1 text-xs text-slate-600 font-medium">
              <Lock className="w-3.5 h-3.5" />
              Read-only in current status
            </span>
          )}
        </div>

        {/* Verified Author / Placement Info */}
        <div className="p-6 border-b border-slate-200 space-y-3">
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#002B49]">
            Verified Author &amp; Placement Context
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4 text-sm">
            <div>
              <p className="text-xs font-medium text-slate-500">
                {authorSnapshot.supervisor_name ? 'Academic Supervisor' : 'Student Name'}
              </p>
              <p className="font-semibold text-slate-900">
                {String(authorSnapshot.supervisor_name || authorSnapshot.student_name || '—')}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                {authorSnapshot.staff_number ? 'Staff Identifier' : 'Student ID'}
              </p>
              <p className="font-semibold text-slate-900">
                {String(authorSnapshot.staff_number || authorSnapshot.student_number || '—')}
              </p>
            </div>
            {Boolean(authorSnapshot.student_name && authorSnapshot.supervisor_name) && (
              <div>
                <p className="text-xs font-medium text-slate-500">Supervised Student</p>
                <p className="font-semibold text-slate-900">
                  {String(authorSnapshot.student_name)} ({String(authorSnapshot.student_number || '')})
                </p>
              </div>
            )}
            {Boolean(authorSnapshot.organization_name) && (
              <div>
                <p className="text-xs font-medium text-slate-500">Host Organization</p>
                <p className="font-semibold text-slate-900">
                  {String(authorSnapshot.organization_name)}
                </p>
              </div>
            )}
            <div>
              <p className="text-xs font-medium text-slate-500">Department / Programme</p>
              <p className="font-semibold text-slate-900">
                {String(
                  authorSnapshot.department_programme ||
                    authorSnapshot.department ||
                    authorSnapshot.programme ||
                    '—'
                )}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Date of Submission</p>
              <p className="font-semibold text-slate-900">
                {submission?.submitted_at
                  ? formatDateTime(submission.submitted_at)
                  : 'Generated on submission'}
              </p>
            </div>
          </div>
        </div>

        {/* Dynamic Structured Fields */}
        <div className="p-6 space-y-5">
          {isVisitation && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Visit Date <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  disabled={!canEdit}
                  value={String(formData.visit_date || '')}
                  onChange={(e) => setField('visit_date', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-[#002B49] disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Visit Location / Modality <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={String(formData.visit_location || '')}
                  onChange={(e) => setField('visit_location', e.target.value)}
                  placeholder="On-site workplace address or Virtual meeting"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-[#002B49] disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Workplace Mentor / Host Met
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={String(formData.workplace_mentor_met || '')}
                  onChange={(e) => setField('workplace_mentor_met', e.target.value)}
                  placeholder="Name & designation"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-[#002B49] disabled:bg-slate-50"
                />
              </div>
            </div>
          )}

          {isSupervisorTemplate ? (
            <>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  1. Student Performance &amp; Workplace Observations{' '}
                  <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={4}
                  disabled={!canEdit}
                  value={String(formData.performance_observations || '')}
                  onChange={(e) => setField('performance_observations', e.target.value)}
                  placeholder="Summarize attendance, technical task execution, workplace integration, and logbook progress..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-[#002B49] disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  2. Challenges, Risks or Welfare Concerns
                </label>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={String(formData.challenges_concerns || '')}
                  onChange={(e) => setField('challenges_concerns', e.target.value)}
                  placeholder="Document any supervision issues, placement environment gaps, or student concerns..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-[#002B49] disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  3. Recommendations <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={String(formData.recommendations || '')}
                  onChange={(e) => setField('recommendations', e.target.value)}
                  placeholder="Provide academic and workplace recommendations..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-[#002B49] disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  4. Follow-Up Actions Required
                </label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={String(formData.follow_up_actions || '')}
                  onChange={(e) => setField('follow_up_actions', e.target.value)}
                  placeholder="Next review date, coordinator escalation, or remedial action plan..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-[#002B49] disabled:bg-slate-50"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  1. Executive Summary &amp; Role Overview <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={4}
                  disabled={!canEdit}
                  value={String(formData.executive_summary || '')}
                  onChange={(e) => setField('executive_summary', e.target.value)}
                  placeholder="Describe your placement organization, assigned department, and key responsibilities..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-[#002B49] disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  2. Key Projects, Deliverables &amp; Technical Skills Applied{' '}
                  <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={4}
                  disabled={!canEdit}
                  value={String(formData.projects_and_skills || '')}
                  onChange={(e) => setField('projects_and_skills', e.target.value)}
                  placeholder="Detail major outputs delivered, tools used, and competencies gained..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-[#002B49] disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  3. Challenges Encountered &amp; Lessons Learned
                </label>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={String(formData.challenges_and_lessons || '')}
                  onChange={(e) => setField('challenges_and_lessons', e.target.value)}
                  placeholder="Explain obstacles faced and how they were resolved..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-[#002B49] disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  4. Conclusion &amp; Recommendations <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={String(formData.conclusion_and_recommendations || '')}
                  onChange={(e) => setField('conclusion_and_recommendations', e.target.value)}
                  placeholder="Reflect on readiness for industry and recommendations for LEAP..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-[#002B49] disabled:bg-slate-50"
                />
              </div>
            </>
          )}
        </div>

        {/* Declaration */}
        {version.requires_declaration && (
          <div className="px-6 py-5 bg-slate-50 border-t border-slate-200 space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-[#002B49]">
              Declaration &amp; Electronic Signature
            </h3>
            <p className="text-sm italic text-slate-700 bg-white border border-slate-200 rounded-lg p-3">
              &ldquo;
              {version.declaration_text ||
                'I declare that the information recorded in this report is accurate and verified.'}
              &rdquo;
            </p>
            <label className="flex items-start gap-2.5 text-sm text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={declarationAccepted}
                onChange={(e) => onChangeDeclaration(e.target.checked)}
                className="mt-1 rounded border-slate-300 text-[#002B49] focus:ring-[#002B49]"
              />
              <span>
                I confirm and accept the official declaration above.{' '}
                <span className="text-red-500">*</span>
              </span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Electronic Signature (Type Full Legal Name) <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={electronicSignature}
                  onChange={(e) => onChangeSignature(e.target.value)}
                  placeholder={String(
                    authorSnapshot.supervisor_name || authorSnapshot.student_name || 'Full Name'
                  )}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Recorded Declaration Timestamp
                </label>
                <div className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-slate-100 text-slate-700 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    {submission?.declared_at
                      ? formatDateTime(submission.declared_at)
                      : 'Recorded automatically on submission'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        {canEdit && (
          <div className="px-6 py-4 bg-white border-t border-slate-200 flex flex-wrap items-center justify-end gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={saving || submitting}
              onClick={onSaveDraft}
            >
              <Save className="w-4 h-4 mr-1.5" />
              {saving ? 'Saving Draft...' : 'Save Draft'}
            </Button>
            <Button type="submit" disabled={saving || submitting}>
              <Send className="w-4 h-4 mr-1.5" />
              {submitting ? 'Submitting Report...' : 'Submit Official Report'}
            </Button>
          </div>
        )}
      </div>
    </form>
  );
};
