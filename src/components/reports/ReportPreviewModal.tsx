import React from 'react';
import {
  ReportSubmissionRow,
  ReportTemplateRow,
  ReportTemplateVersionRow,
  SupervisorReportFormData,
} from '../../types/database';
import { normalizeCareerFairData } from '../../lib/reportPdf';
import { Button } from '../ui/Button';
import { StatusBadge } from '../ui/StatusBadge';
import { formatDate, formatDateTime } from '../../lib/utils';
import { FileDown, Printer, X } from 'lucide-react';

interface ReportPreviewModalProps {
  open: boolean;
  template: Pick<ReportTemplateRow, 'title' | 'category' | 'code' | 'is_provisional'>;
  version: ReportTemplateVersionRow;
  submission: ReportSubmissionRow | null;
  authorSnapshot: Record<string, unknown>;
  formData: Record<string, unknown>;
  declarationAccepted: boolean;
  electronicSignature: string;
  onClose: () => void;
  onDownloadPdf?: () => void;
}

export const ReportPreviewModal: React.FC<ReportPreviewModalProps> = ({
  open,
  template,
  version,
  submission,
  authorSnapshot,
  formData,
  declarationAccepted,
  electronicSignature,
  onClose,
  onDownloadPdf,
}) => {
  if (!open) return null;

  const snap = submission?.author_snapshot && Object.keys(submission.author_snapshot).length > 0
    ? submission.author_snapshot
    : authorSnapshot;

  const isCareerFair = template.category === 'CAREER_FAIR';
  const cf = isCareerFair ? normalizeCareerFairData(formData) : null;
  const sup = !isCareerFair ? (formData as Partial<SupervisorReportFormData> & Record<string, unknown>) : null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto print:bg-white print:p-0">
      <div className="bg-white w-full max-w-4xl rounded-xl shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col print:max-h-none print:shadow-none print:border-0">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 border-b border-slate-200 bg-slate-50 rounded-t-xl print:hidden">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-bold text-[#002B49]">Document Preview</h3>
            {submission && <StatusBadge status={submission.status} />}
            {template.is_provisional && (
              <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                Provisional Template
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {onDownloadPdf && (
              <Button type="button" variant="secondary" size="sm" onClick={onDownloadPdf}>
                <FileDown className="w-4 h-4 mr-1.5" />
                Download PDF
              </Button>
            )}
            <Button type="button" variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="w-4 h-4 mr-1.5" />
              Print
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={onClose}>
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Printable A4-style Sheet */}
        <div className="p-8 overflow-y-auto space-y-6 text-slate-900 bg-white">
          <div className="border-b-2 border-[#002B49] pb-4 flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src="/limkokwing-logo.png"
                alt="Limkokwing University"
                className="w-14 h-14 object-contain"
              />
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Limkokwing University of Creative Technology &middot; Digital LEAP
                </p>
                <h2 className="text-lg font-bold text-[#002B49]">
                  {version.event_name || template.title}
                </h2>
                {version.event_theme && (
                  <p className="text-sm italic text-slate-700">{version.event_theme}</p>
                )}
              </div>
            </div>
            <div className="text-right text-xs text-slate-600 shrink-0">
              <p>Academic Year: {version.academic_year}</p>
              <p>Template v{version.version_number}</p>
              {submission && <p>Submission v{submission.version}</p>}
            </div>
          </div>

          {isCareerFair && cf ? (
            <>
              <section className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#002B49]">
                  Student Information
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm border border-slate-200 rounded-lg p-4 bg-slate-50/50">
                  <div>
                    <span className="font-semibold">Student Name:</span>{' '}
                    {String(snap.student_name || '—')}
                  </div>
                  <div>
                    <span className="font-semibold">Student ID:</span>{' '}
                    {String(snap.student_number || '—')}
                  </div>
                  <div>
                    <span className="font-semibold">Department/Programme:</span>{' '}
                    {String(snap.department_programme || snap.programme || '—')}
                  </div>
                  <div>
                    <span className="font-semibold">Level/Year:</span>{' '}
                    {String(
                      snap.level_year ||
                        (snap.year_of_study ? `Year ${snap.year_of_study}` : '—')
                    )}
                  </div>
                  <div className="sm:col-span-2">
                    <span className="font-semibold">Date of Submission:</span>{' '}
                    {submission?.submitted_at
                      ? formatDateTime(submission.submitted_at)
                      : 'Pending final submission'}
                  </div>
                </div>
              </section>

              <section className="space-y-1.5">
                <h4 className="text-sm font-bold text-[#002B49]">1.0 INTRODUCTION</h4>
                <p className="text-sm whitespace-pre-wrap leading-relaxed">
                  {cf.section_1_introduction || '—'}
                </p>
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-bold text-[#002B49]">
                  2.0 DAY ONE: CAREER READINESS WORKSHOPS
                </h4>
                <div className="space-y-2 text-sm">
                  <div>
                    <p className="font-semibold text-slate-800">CV and Cover Letter Preparation:</p>
                    <p className="whitespace-pre-wrap">{cf.section_2_day_one.cv_cover_letter || '—'}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-800">Job Interview Skills:</p>
                    <p className="whitespace-pre-wrap">{cf.section_2_day_one.interview_skills || '—'}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-800">
                      LinkedIn Profile Creation and Professional Networking:
                    </p>
                    <p className="whitespace-pre-wrap">{cf.section_2_day_one.linkedin_networking || '—'}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-800">
                      How these skills will improve employability:
                    </p>
                    <p className="whitespace-pre-wrap">{cf.section_2_day_one.employability_impact || '—'}</p>
                  </div>
                </div>
              </section>

              <section className="space-y-3">
                <h4 className="text-sm font-bold text-[#002B49]">
                  3.0 DAY TWO: CAREER FAIR &amp; INDUSTRY ENGAGEMENT
                </h4>
                <div className="space-y-2 text-sm">
                  <div>
                    <p className="font-semibold text-slate-800">
                      Official Opening and Panel Discussion Key Lessons:
                    </p>
                    <p className="whitespace-pre-wrap">
                      {cf.section_3_day_two.opening_and_panel_lessons || '—'}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-800">
                      Interactions with Employers and Companies at Campus Booths:
                    </p>
                    <p className="whitespace-pre-wrap">
                      {cf.section_3_day_two.booth_interactions || '—'}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-800 mb-1.5">Organisations Engaged</p>
                    <table className="w-full text-sm border-collapse border border-slate-300">
                      <thead className="bg-slate-100">
                        <tr>
                          <th className="border border-slate-300 px-3 py-1.5 text-left w-14">No.</th>
                          <th className="border border-slate-300 px-3 py-1.5 text-left">
                            Organisation/Company
                          </th>
                          <th className="border border-slate-300 px-3 py-1.5 text-left">
                            Key Lesson or Opportunity
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {cf.section_3_day_two.organisations_engaged.map((org) => (
                          <tr key={org.row_number}>
                            <td className="border border-slate-300 px-3 py-1.5">{org.row_number}</td>
                            <td className="border border-slate-300 px-3 py-1.5">
                              {org.organisation_name || '—'}
                            </td>
                            <td className="border border-slate-300 px-3 py-1.5 whitespace-pre-wrap">
                              {org.key_lesson_or_opportunity || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>

              <section className="space-y-3">
                <h4 className="text-sm font-bold text-[#002B49]">
                  4.0 KEY LESSONS &amp; CAREER ACTION PLAN
                </h4>
                <p className="text-sm whitespace-pre-wrap">
                  {cf.section_4_action_plan.major_lessons || '—'}
                </p>
                <table className="w-full text-sm border-collapse border border-slate-300">
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="border border-slate-300 px-3 py-1.5 text-left">Action Required</th>
                      <th className="border border-slate-300 px-3 py-1.5 text-left w-44">Target Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cf.section_4_action_plan.actions.map((act) => (
                      <tr key={act.action_key}>
                        <td className="border border-slate-300 px-3 py-1.5 font-medium">
                          {act.action_label}
                          {act.plan_details ? (
                            <p className="text-xs font-normal text-slate-600 mt-0.5">{act.plan_details}</p>
                          ) : null}
                        </td>
                        <td className="border border-slate-300 px-3 py-1.5">
                          {act.target_date ? formatDate(act.target_date) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section className="space-y-2 text-sm">
                <h4 className="text-sm font-bold text-[#002B49]">5.0 CHALLENGES AND RECOMMENDATIONS</h4>
                <div>
                  <p className="font-semibold">Challenges encountered:</p>
                  <p className="whitespace-pre-wrap">
                    {cf.section_5_challenges_recommendations.challenges || '—'}
                  </p>
                </div>
                <div>
                  <p className="font-semibold">Recommendations for future career fairs:</p>
                  <p className="whitespace-pre-wrap">
                    {cf.section_5_challenges_recommendations.recommendations || '—'}
                  </p>
                </div>
              </section>

              <section className="space-y-1.5 text-sm">
                <h4 className="text-sm font-bold text-[#002B49]">6.0 CONCLUSION</h4>
                <p className="whitespace-pre-wrap">{cf.section_6_conclusion || '—'}</p>
              </section>

              <section className="border border-slate-300 rounded-lg p-4 bg-slate-50/50 space-y-2 text-sm">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#002B49]">
                  Student Declaration
                </h4>
                <p className="italic">
                  {submission?.declaration_text_snapshot ||
                    version.declaration_text ||
                    'I declare that this report accurately reflects my participation and learning experiences during Career Fair 2026.'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 text-xs">
                  <div>
                    <span className="font-semibold">Student Name:</span>{' '}
                    {String(snap.student_name || '—')}
                  </div>
                  <div>
                    <span className="font-semibold">Signature:</span>{' '}
                    {submission?.electronic_signature || electronicSignature || 'Pending'}
                  </div>
                  <div>
                    <span className="font-semibold">Declaration Accepted:</span>{' '}
                    {(submission?.declaration_accepted ?? declarationAccepted) ? 'Yes' : 'No'}
                    {submission?.declared_at ? ` (${formatDateTime(submission.declared_at)})` : ''}
                  </div>
                </div>
              </section>

              {version.is_historical_deadline && (
                <p className="text-xs italic text-slate-600 pt-2">
                  The deadline for submission of this is Wednesday, 11th November 2026 at 12:00 pm.
                </p>
              )}
            </>
          ) : (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border border-slate-200 rounded-lg p-4 bg-slate-50/50">
                <div>
                  <span className="font-semibold">Author:</span>{' '}
                  {String(snap.supervisor_name || snap.student_name || '—')}
                </div>
                <div>
                  <span className="font-semibold">Identifier:</span>{' '}
                  {String(snap.staff_number || snap.student_number || '—')}
                </div>
                {Boolean(snap.organization_name) && (
                  <div>
                    <span className="font-semibold">Host Organization:</span>{' '}
                    {String(snap.organization_name)}
                  </div>
                )}
                {Boolean(snap.student_name && snap.supervisor_name) && (
                  <div>
                    <span className="font-semibold">Supervised Student:</span>{' '}
                    {String(snap.student_name)} ({String(snap.student_number || '')})
                  </div>
                )}
                <div className="sm:col-span-2">
                  <span className="font-semibold">Submission Timestamp:</span>{' '}
                  {submission?.submitted_at
                    ? formatDateTime(submission.submitted_at)
                    : 'Pending submission'}
                </div>
              </div>

              {sup?.visit_date && (
                <div>
                  <p className="font-semibold text-[#002B49]">Visit Date</p>
                  <p>{formatDate(String(sup.visit_date))}</p>
                </div>
              )}
              {sup?.visit_location && (
                <div>
                  <p className="font-semibold text-[#002B49]">Visit Location / Mode</p>
                  <p>{String(sup.visit_location)}</p>
                </div>
              )}
              {sup?.workplace_mentor_met && (
                <div>
                  <p className="font-semibold text-[#002B49]">Workplace Supervisor / Mentor Met</p>
                  <p>{String(sup.workplace_mentor_met)}</p>
                </div>
              )}

              {Object.entries(sup || {}).map(([key, value]) => {
                if (['visit_date', 'visit_location', 'workplace_mentor_met'].includes(key)) {
                  return null;
                }
                if (value === null || value === undefined || String(value).trim() === '') {
                  return null;
                }
                const heading = key
                  .replace(/_/g, ' ')
                  .replace(/\b\w/g, (c) => c.toUpperCase());
                return (
                  <div key={key}>
                    <p className="font-semibold text-[#002B49]">{heading}</p>
                    <p className="whitespace-pre-wrap">
                      {typeof value === 'string' ? value : JSON.stringify(value, null, 2)}
                    </p>
                  </div>
                );
              })}

              {(version.declaration_text || declarationAccepted) && (
                <section className="border border-slate-300 rounded-lg p-4 bg-slate-50/50 space-y-2 text-sm">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#002B49]">
                    Declaration
                  </h4>
                  <p className="italic">
                    {submission?.declaration_text_snapshot ||
                      version.declaration_text ||
                      'I declare that the information recorded in this report is accurate.'}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="font-semibold">Electronic Signature:</span>{' '}
                      {submission?.electronic_signature || electronicSignature || 'Pending'}
                    </div>
                    <div>
                      <span className="font-semibold">Accepted:</span>{' '}
                      {(submission?.declaration_accepted ?? declarationAccepted) ? 'Yes' : 'No'}
                    </div>
                    <div>
                      <span className="font-semibold">Declared At:</span>{' '}
                      {submission?.declared_at ? formatDateTime(submission.declared_at) : 'Pending'}
                    </div>
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
