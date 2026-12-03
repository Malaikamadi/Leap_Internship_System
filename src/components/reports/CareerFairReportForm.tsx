import React from 'react';
import {
  CareerFairFormData,
  ReportSubmissionRow,
  ReportTemplateVersionRow,
} from '../../types/database';
import { Button } from '../ui/Button';
import { StatusBadge } from '../ui/StatusBadge';
import { formatDateTime } from '../../lib/utils';
import {
  FileDown,
  Eye,
  Save,
  Send,
  Plus,
  Trash2,
  Lock,
  CheckCircle2,
  CalendarClock,
} from 'lucide-react';

interface CareerFairReportFormProps {
  templateTitle: string;
  version: ReportTemplateVersionRow;
  submission: ReportSubmissionRow | null;
  authorSnapshot: Record<string, unknown>;
  formData: CareerFairFormData;
  declarationAccepted: boolean;
  electronicSignature: string;
  canEdit: boolean;
  saving: boolean;
  submitting: boolean;
  dueAt?: string | null;
  onChangeData: (next: CareerFairFormData) => void;
  onChangeDeclaration: (accepted: boolean) => void;
  onChangeSignature: (sig: string) => void;
  onSaveDraft: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onPreview: () => void;
  onDownloadBlankPdf: () => void;
  onDownloadCompletedPdf: () => void;
}

export const CareerFairReportForm: React.FC<CareerFairReportFormProps> = ({
  templateTitle,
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
  const studentName = String(authorSnapshot.student_name || '');
  const studentId = String(authorSnapshot.student_number || '');
  const deptProgramme = String(
    authorSnapshot.department_programme || authorSnapshot.programme || ''
  );
  const levelYear = String(
    authorSnapshot.level_year ||
      (authorSnapshot.year_of_study ? `Year ${authorSnapshot.year_of_study}` : '')
  );
  const submittedDate = submission?.submitted_at
    ? formatDateTime(submission.submitted_at)
    : 'Generated automatically upon submission';

  const updateOrgRow = (
    idx: number,
    field: 'organisation_name' | 'key_lesson_or_opportunity',
    val: string
  ) => {
    const updated = formData.section_3_day_two.organisations_engaged.map((row, i) =>
      i === idx ? { ...row, [field]: val } : row
    );
    onChangeData({
      ...formData,
      section_3_day_two: { ...formData.section_3_day_two, organisations_engaged: updated },
    });
  };

  const addOrgRow = () => {
    const nextNum = formData.section_3_day_two.organisations_engaged.length + 1;
    onChangeData({
      ...formData,
      section_3_day_two: {
        ...formData.section_3_day_two,
        organisations_engaged: [
          ...formData.section_3_day_two.organisations_engaged,
          { row_number: nextNum, organisation_name: '', key_lesson_or_opportunity: '' },
        ],
      },
    });
  };

  const removeExtraOrgRow = (idx: number) => {
    if (idx < 5) return;
    const filtered = formData.section_3_day_two.organisations_engaged
      .filter((_, i) => i !== idx)
      .map((r, i) => ({ ...r, row_number: i + 1 }));
    onChangeData({
      ...formData,
      section_3_day_two: { ...formData.section_3_day_two, organisations_engaged: filtered },
    });
  };

  const updateActionDate = (idx: number, targetDate: string) => {
    const updated = formData.section_4_action_plan.actions.map((act, i) =>
      i === idx ? { ...act, target_date: targetDate } : act
    );
    onChangeData({
      ...formData,
      section_4_action_plan: { ...formData.section_4_action_plan, actions: updated },
    });
  };

  const effectiveDeadline = dueAt || version.default_due_at;

  return (
    <form onSubmit={onSubmit} className="space-y-6 text-xs">
      {/* Institutional Document Header matching CAREER FAIR (2026) REPORT TEMPLATE.pdf */}
      <div className="rounded-lg border border-slate-300 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <img
              src="/limkokwing-logo.png"
              alt="Limkokwing University of Creative Technology — Sierra Leone"
              className="h-11 w-auto object-contain"
            />
            <div>
              <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-teal-700">
                {version.event_name || templateTitle} • v{version.version_number}
              </p>
              <h3 className="text-base sm:text-lg font-bold text-[#002B49]">
                STUDENT PARTICIPATION REPORT
              </h3>
              {version.event_theme && (
                <p className="text-xs font-medium text-slate-700">
                  Theme: &ldquo;{version.event_theme}&rdquo;
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {submission && <StatusBadge status={submission.status} />}
            <Button type="button" variant="outline" size="sm" onClick={onDownloadBlankPdf}>
              <FileDown className="h-3.5 w-3.5" />
              <span>Blank Template PDF</span>
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={onPreview}>
              <Eye className="h-3.5 w-3.5" />
              <span>Preview</span>
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={onDownloadCompletedPdf}>
              <FileDown className="h-3.5 w-3.5" />
              <span>Download A4 PDF</span>
            </Button>
          </div>
        </div>

        {effectiveDeadline && (
          <div className="rounded-md bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-slate-700">
              <CalendarClock className="h-4 w-4 text-teal-700 shrink-0" />
              <span>
                {version.is_historical_deadline
                  ? 'Historical template reference deadline: Wednesday, 11th November 2026 at 12:00 pm (recorded for historical accuracy, not blocking submissions).'
                  : `Submission deadline: ${formatDateTime(effectiveDeadline)}`}
              </span>
            </span>
            <span className="font-mono text-[11px] text-slate-500">
              Academic Year {version.academic_year}
            </span>
          </div>
        )}

        {/* STUDENT INFORMATION (Locked & Auto-Populated from Verified Registry) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#002B49]">
              STUDENT INFORMATION
            </h4>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
              <Lock className="h-3 w-3 text-teal-700" />
              <span>Auto-populated from verified University Student Registry (read-only)</span>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 rounded-lg border border-slate-200 bg-slate-50/80 p-3.5">
            <div>
              <span className="block text-[11px] font-semibold text-slate-500">Student Name</span>
              <input
                type="text"
                readOnly
                disabled
                value={studentName}
                aria-label="Student Name"
                className="mt-1 w-full rounded border border-slate-200 bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-900"
              />
            </div>
            <div>
              <span className="block text-[11px] font-semibold text-slate-500">Student ID</span>
              <input
                type="text"
                readOnly
                disabled
                value={studentId}
                aria-label="Student ID"
                className="mt-1 w-full rounded border border-slate-200 bg-slate-100 px-2.5 py-1.5 font-mono font-semibold text-slate-900"
              />
            </div>
            <div>
              <span className="block text-[11px] font-semibold text-slate-500">Level/Year</span>
              <input
                type="text"
                readOnly
                disabled
                value={levelYear}
                aria-label="Level/Year"
                className="mt-1 w-full rounded border border-slate-200 bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <span className="block text-[11px] font-semibold text-slate-500">
                Department/Programme
              </span>
              <input
                type="text"
                readOnly
                disabled
                value={deptProgramme}
                aria-label="Department/Programme"
                className="mt-1 w-full rounded border border-slate-200 bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-900"
              />
            </div>
            <div>
              <span className="block text-[11px] font-semibold text-slate-500">
                Date of Submission
              </span>
              <input
                type="text"
                readOnly
                disabled
                value={submittedDate}
                aria-label="Date of Submission"
                className="mt-1 w-full rounded border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-slate-700"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 1.0 INTRODUCTION */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-2.5">
        <label htmlFor="cf-intro" className="block text-sm font-bold text-[#002B49]">
          1.0 INTRODUCTION *
        </label>
        <p className="text-slate-600">
          Briefly introduce Career Fair 2026 and explain its relevance to your career and
          professional development.
        </p>
        <textarea
          id="cf-intro"
          rows={4}
          disabled={!canEdit}
          value={formData.section_1_introduction}
          onChange={(e) =>
            onChangeData({ ...formData, section_1_introduction: e.target.value })
          }
          placeholder="Write your introduction and explain its relevance to your career development..."
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
        />
      </div>

      {/* 2.0 DAY ONE: CAREER READINESS */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div>
          <h4 className="text-sm font-bold text-[#002B49]">2.0 DAY ONE: CAREER READINESS *</h4>
          <p className="text-slate-600 mt-0.5">Reflect on what you learned about:</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cf-cv" className="block font-semibold text-slate-800 mb-1">
              CV and cover letter preparation *
            </label>
            <textarea
              id="cf-cv"
              rows={3}
              disabled={!canEdit}
              value={formData.section_2_day_one.cv_cover_letter}
              onChange={(e) =>
                onChangeData({
                  ...formData,
                  section_2_day_one: {
                    ...formData.section_2_day_one,
                    cv_cover_letter: e.target.value,
                  },
                })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
            />
          </div>

          <div>
            <label htmlFor="cf-interview" className="block font-semibold text-slate-800 mb-1">
              Job interview skills *
            </label>
            <textarea
              id="cf-interview"
              rows={3}
              disabled={!canEdit}
              value={formData.section_2_day_one.interview_skills}
              onChange={(e) =>
                onChangeData({
                  ...formData,
                  section_2_day_one: {
                    ...formData.section_2_day_one,
                    interview_skills: e.target.value,
                  },
                })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
            />
          </div>

          <div>
            <label htmlFor="cf-linkedin" className="block font-semibold text-slate-800 mb-1">
              LinkedIn profile creation and professional networking *
            </label>
            <textarea
              id="cf-linkedin"
              rows={3}
              disabled={!canEdit}
              value={formData.section_2_day_one.linkedin_networking}
              onChange={(e) =>
                onChangeData({
                  ...formData,
                  section_2_day_one: {
                    ...formData.section_2_day_one,
                    linkedin_networking: e.target.value,
                  },
                })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
            />
          </div>

          <div>
            <label htmlFor="cf-employability" className="block font-semibold text-slate-800 mb-1">
              Explain how these skills will improve your employability *
            </label>
            <textarea
              id="cf-employability"
              rows={3}
              disabled={!canEdit}
              value={formData.section_2_day_one.employability_impact}
              onChange={(e) =>
                onChangeData({
                  ...formData,
                  section_2_day_one: {
                    ...formData.section_2_day_one,
                    employability_impact: e.target.value,
                  },
                })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
            />
          </div>
        </div>
      </div>

      {/* 3.0 DAY TWO: CAREER FAIR AND INDUSTRY ENGAGEMENT */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <h4 className="text-sm font-bold text-[#002B49]">
          3.0 DAY TWO: CAREER FAIR AND INDUSTRY ENGAGEMENT *
        </h4>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cf-panel" className="block font-semibold text-slate-800 mb-1">
              Summarize the key lessons from the official opening and the panel discussion on the
              event theme *
            </label>
            <textarea
              id="cf-panel"
              rows={3}
              disabled={!canEdit}
              value={formData.section_3_day_two.opening_and_panel_lessons}
              onChange={(e) =>
                onChangeData({
                  ...formData,
                  section_3_day_two: {
                    ...formData.section_3_day_two,
                    opening_and_panel_lessons: e.target.value,
                  },
                })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
            />
          </div>

          <div>
            <label htmlFor="cf-booths" className="block font-semibold text-slate-800 mb-1">
              Describe your interactions with employers and companies at their campus booths *
            </label>
            <textarea
              id="cf-booths"
              rows={3}
              disabled={!canEdit}
              value={formData.section_3_day_two.booth_interactions}
              onChange={(e) =>
                onChangeData({
                  ...formData,
                  section_3_day_two: {
                    ...formData.section_3_day_two,
                    booth_interactions: e.target.value,
                  },
                })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h5 className="font-bold text-slate-900">
              Organisations Engaged (5 initial rows; complete at least 1)
            </h5>
            {canEdit && (
              <Button type="button" variant="outline" size="sm" onClick={addOrgRow}>
                <Plus className="h-3.5 w-3.5" />
                <span>Add Row</span>
              </Button>
            )}
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2 w-14">No.</th>
                  <th className="px-3 py-2 w-1/3">Organisation/Company</th>
                  <th className="px-3 py-2">Key lesson or Opportunity</th>
                  {canEdit && <th className="px-2 py-2 w-10" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {formData.section_3_day_two.organisations_engaged.map((row, idx) => (
                  <tr key={row.row_number}>
                    <td className="px-3 py-2 font-mono font-bold text-slate-700">
                      {row.row_number}.
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        disabled={!canEdit}
                        aria-label={`Organisation row ${row.row_number}`}
                        value={row.organisation_name}
                        onChange={(e) => updateOrgRow(idx, 'organisation_name', e.target.value)}
                        placeholder="e.g. Orange Sierra Leone"
                        className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-slate-900 disabled:bg-slate-100"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        disabled={!canEdit}
                        aria-label={`Key lesson or opportunity row ${row.row_number}`}
                        value={row.key_lesson_or_opportunity}
                        onChange={(e) =>
                          updateOrgRow(idx, 'key_lesson_or_opportunity', e.target.value)
                        }
                        placeholder="Key takeaway, skill expectation, or internship opportunity..."
                        className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-slate-900 disabled:bg-slate-100"
                      />
                    </td>
                    {canEdit && (
                      <td className="px-2 py-2 text-right">
                        {idx >= 5 && (
                          <button
                            type="button"
                            onClick={() => removeExtraOrgRow(idx)}
                            aria-label={`Remove row ${row.row_number}`}
                            className="p-1 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 4.0 KEY LESSONS AND CAREER ACTION PLAN */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div>
          <h4 className="text-sm font-bold text-[#002B49]">
            4.0 KEY LESSONS AND CAREER ACTION PLAN *
          </h4>
          <p className="text-slate-600 mt-0.5">
            Identify your major lessons from the two-day event and the steps you will take to
            improve your career readiness.
          </p>
        </div>

        <div>
          <label htmlFor="cf-lessons" className="block font-semibold text-slate-800 mb-1">
            Major lessons learned *
          </label>
          <textarea
            id="cf-lessons"
            rows={3}
            disabled={!canEdit}
            value={formData.section_4_action_plan.major_lessons}
            onChange={(e) =>
              onChangeData({
                ...formData,
                section_4_action_plan: {
                  ...formData.section_4_action_plan,
                  major_lessons: e.target.value,
                },
              })
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
          />
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
              <tr>
                <th className="px-3 py-2">Action required</th>
                <th className="px-3 py-2 w-56">Target Date *</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {formData.section_4_action_plan.actions.map((act, idx) => (
                <tr key={act.action_key}>
                  <td className="px-3 py-2.5 font-semibold text-slate-800">{act.action_label}</td>
                  <td className="px-3 py-2">
                    <input
                      type="date"
                      disabled={!canEdit}
                      aria-label={`Target Date for ${act.action_label}`}
                      value={act.target_date}
                      onChange={(e) => updateActionDate(idx, e.target.value)}
                      className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-slate-900 disabled:bg-slate-100"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5.0 CHALLENGES AND RECOMMENDATIONS */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <h4 className="text-sm font-bold text-[#002B49]">
          5.0 CHALLENGES AND RECOMMENDATIONS *
        </h4>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cf-challenges" className="block font-semibold text-slate-800 mb-1">
              Challenges encountered: *
            </label>
            <textarea
              id="cf-challenges"
              rows={3}
              disabled={!canEdit}
              value={formData.section_5_challenges_recommendations.challenges}
              onChange={(e) =>
                onChangeData({
                  ...formData,
                  section_5_challenges_recommendations: {
                    ...formData.section_5_challenges_recommendations,
                    challenges: e.target.value,
                  },
                })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
            />
          </div>

          <div>
            <label htmlFor="cf-recommendations" className="block font-semibold text-slate-800 mb-1">
              Recommendations for future career fairs: *
            </label>
            <textarea
              id="cf-recommendations"
              rows={3}
              disabled={!canEdit}
              value={formData.section_5_challenges_recommendations.recommendations}
              onChange={(e) =>
                onChangeData({
                  ...formData,
                  section_5_challenges_recommendations: {
                    ...formData.section_5_challenges_recommendations,
                    recommendations: e.target.value,
                  },
                })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
            />
          </div>
        </div>
      </div>

      {/* 6.0 CONCLUSION */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-2.5">
        <label htmlFor="cf-conclusion" className="block text-sm font-bold text-[#002B49]">
          6.0 CONCLUSION *
        </label>
        <p className="text-slate-600">
          Briefly explain how Career Fair 2026 has influenced your career goals and prepared you for
          the future of work.
        </p>
        <textarea
          id="cf-conclusion"
          rows={3}
          disabled={!canEdit}
          value={formData.section_6_conclusion}
          onChange={(e) => onChangeData({ ...formData, section_6_conclusion: e.target.value })}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
        />
      </div>

      {/* STUDENT DECLARATION */}
      <div className="rounded-lg border border-slate-300 bg-slate-50/70 p-5 space-y-4">
        <h4 className="text-sm font-bold text-[#002B49]">STUDENT DECLARATION</h4>

        <label className="flex items-start gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            disabled={!canEdit}
            checked={declarationAccepted}
            onChange={(e) => onChangeDeclaration(e.target.checked)}
            className="mt-0.5 rounded border-slate-400 text-[#002B49]"
          />
          <span className="font-medium text-slate-900 leading-relaxed">
            {version.declaration_text ||
              'I declare that this report accurately reflects my participation and learning experiences during Career Fair 2026.'}
          </span>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <span className="block font-semibold text-slate-600 mb-1">Student Name</span>
            <input
              type="text"
              readOnly
              disabled
              value={studentName}
              className="w-full rounded border border-slate-200 bg-slate-100 px-3 py-1.5 font-semibold text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="cf-signature" className="block font-semibold text-slate-700 mb-1">
              Electronic Signature *
            </label>
            <input
              id="cf-signature"
              type="text"
              disabled={!canEdit}
              value={electronicSignature}
              onChange={(e) => onChangeSignature(e.target.value)}
              placeholder={`Type full name: ${studentName}`}
              className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 font-serif italic text-slate-900 disabled:bg-slate-100"
            />
          </div>
          <div>
            <span className="block font-semibold text-slate-600 mb-1">Declaration Timestamp</span>
            <input
              type="text"
              readOnly
              disabled
              value={
                submission?.declared_at
                  ? formatDateTime(submission.declared_at)
                  : 'Recorded on submission'
              }
              className="w-full rounded border border-slate-200 bg-slate-100 px-3 py-1.5 text-slate-700"
            />
          </div>
        </div>

        {canEdit ? (
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200">
            <Button
              type="button"
              variant="outline"
              size="md"
              isLoading={saving}
              onClick={onSaveDraft}
            >
              <Save className="h-4 w-4" />
              <span>Save Draft</span>
            </Button>
            <Button type="button" variant="outline" size="md" onClick={onPreview}>
              <Eye className="h-4 w-4" />
              <span>Preview Report</span>
            </Button>
            <Button type="submit" variant="primary" size="md" isLoading={submitting}>
              <Send className="h-4 w-4" />
              <span>
                {submission?.status === 'CORRECTION_REQUIRED'
                  ? 'Resubmit Corrected Report'
                  : 'Submit Report'}
              </span>
            </Button>
          </div>
        ) : (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900 flex items-center gap-2">
            {submission?.status === 'ACCEPTED' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
            ) : (
              <Lock className="h-4 w-4 text-slate-600 shrink-0" />
            )}
            <span>
              {submission?.status === 'ACCEPTED'
                ? 'This official report has been accepted and permanently locked.'
                : `This report is currently ${submission?.status} and locked while under review.`}
            </span>
          </div>
        )}
      </div>
    </form>
  );
};
