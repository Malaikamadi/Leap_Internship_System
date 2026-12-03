import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import {
  ReportCategory,
  ReportStatus,
  ReportSubmissionReviewRow,
  ReportSubmissionRevisionRow,
  ReportSubmissionRow,
  ReportTemplateRow,
  ReportTemplateVersionRow,
} from '../../types/database';
import { Card, CardHeader, CardTitle } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ReportAttachmentsPanel } from '../../components/reports/ReportAttachmentsPanel';
import { ReportPreviewModal } from '../../components/reports/ReportPreviewModal';
import { generateOfficialReportPdf, normalizeCareerFairData } from '../../lib/reportPdf';
import { formatDateTime } from '../../lib/utils';
import { CheckCircle2, Eye, FileDown, History, MessageSquareWarning, Play } from 'lucide-react';

export const CoordinatorReportsReviewPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialCat = searchParams.get('category') || 'ALL';

  const [loading, setLoading] = useState(true);
  const [submissions, setSubmissions] = useState<ReportSubmissionRow[]>([]);
  const [versions, setVersions] = useState<Record<string, ReportTemplateVersionRow>>({});
  const [templates, setTemplates] = useState<Record<string, ReportTemplateRow>>({});
  const [reviews, setReviews] = useState<ReportSubmissionReviewRow[]>([]);
  const [revisions, setRevisions] = useState<ReportSubmissionRevisionRow[]>([]);

  const [statusFilter, setStatusFilter] = useState<'ALL' | ReportStatus>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>(initialCat);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reviewComment, setReviewComment] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);

  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [subRes, verRes, tmplRes, revRes, histRes] = await Promise.all([
      supabase
        .from('report_submissions')
        .select('*')
        .neq('status', 'DRAFT')
        .order('submitted_at', { ascending: false }),
      supabase.from('report_template_versions').select('*'),
      supabase.from('report_templates').select('*'),
      supabase.from('report_submission_reviews').select('*').order('created_at', { ascending: false }),
      supabase.from('report_submission_revisions').select('*').order('version', { ascending: false }),
    ]);

    const vMap: Record<string, ReportTemplateVersionRow> = {};
    for (const v of (verRes.data || []) as ReportTemplateVersionRow[]) vMap[v.id] = v;

    const tMap: Record<string, ReportTemplateRow> = {};
    for (const t of (tmplRes.data || []) as ReportTemplateRow[]) tMap[t.id] = t;

    const subs = (subRes.data || []) as ReportSubmissionRow[];
    setVersions(vMap);
    setTemplates(tMap);
    setSubmissions(subs);
    setReviews((revRes.data || []) as ReportSubmissionReviewRow[]);
    setRevisions((histRes.data || []) as ReportSubmissionRevisionRow[]);
    setSelectedId((prev) => (prev && subs.some((s) => s.id === prev) ? prev : subs[0]?.id || null));
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredSubmissions = submissions.filter((s) => {
    const ver = versions[s.template_version_id];
    const tmpl = ver ? templates[ver.template_id] : undefined;
    if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
    if (categoryFilter !== 'ALL' && tmpl?.category !== (categoryFilter as ReportCategory)) return false;
    return true;
  });

  const selected =
    filteredSubmissions.find((s) => s.id === selectedId) || filteredSubmissions[0] || null;
  const selectedVersion = selected ? versions[selected.template_version_id] : undefined;
  const selectedTemplate = selectedVersion ? templates[selectedVersion.template_id] : undefined;

  const selectedReviews = selected ? reviews.filter((r) => r.submission_id === selected.id) : [];
  const selectedRevisions = selected ? revisions.filter((r) => r.submission_id === selected.id) : [];

  const handleStartReview = async () => {
    if (!selected) return;
    setProcessing(true);
    setError(null);
    const { error: rpcErr } = await supabase.rpc('reviewer_start_report_submission_review', {
      p_submission_id: selected.id,
    });
    setProcessing(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setSuccess('Submission moved to Under Review.');
    await loadData();
  };

  const handleDecision = async (decision: 'ACCEPTED' | 'CORRECTION_REQUIRED') => {
    if (!selected) return;
    if (decision === 'CORRECTION_REQUIRED' && !reviewComment.trim()) {
      setError('Correction comments are required when requesting revisions.');
      return;
    }

    setProcessing(true);
    setError(null);
    const { error: rpcErr } = await supabase.rpc('reviewer_decide_report_submission', {
      p_submission_id: selected.id,
      p_decision: decision,
      p_comments: reviewComment.trim() || 'Reviewed and accepted.',
    });
    setProcessing(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    setReviewComment('');
    setSuccess(
      decision === 'ACCEPTED'
        ? 'Official report accepted and permanently locked.'
        : 'Correction request sent to the author.'
    );
    await loadData();
  };

  const handleDownloadPdf = async () => {
    if (!selected || !selectedTemplate || !selectedVersion) return;
    await generateOfficialReportPdf({
      template: selectedTemplate,
      version: selectedVersion,
      submission: selected,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="LEAP Coordinator · Submission Review"
        title="Official Report Submissions Queue"
        description="Review submitted Career Fair participation reports, student internship reports, and academic supervisor/visitation reports."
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

      {/* Filter Bar */}
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
          >
            <option value="ALL">All Categories</option>
            <option value="CAREER_FAIR">Career Fair Reports</option>
            <option value="STUDENT_INTERNSHIP">Student Internship Reports</option>
            <option value="ACADEMIC_SUPERVISOR">Academic Supervisor Reports</option>
            <option value="INTERNSHIP_VISITATION">Internship Visitation Reports</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ReportStatus)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
          >
            <option value="ALL">All Submitted Statuses</option>
            <option value="SUBMITTED">Submitted</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="CORRECTION_REQUIRED">Correction Required</option>
            <option value="ACCEPTED">Accepted</option>
          </select>

          <span className="text-xs text-slate-500 ml-auto">
            Showing {filteredSubmissions.length} submission(s)
          </span>
        </div>
      </Card>

      {loading ? (
        <div className="h-48 flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#002B49]" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Queue */}
          <div className="lg:col-span-4 space-y-2">
            {filteredSubmissions.length === 0 ? (
              <Card>
                <p className="text-sm text-slate-500">No official submissions match the selected filters.</p>
              </Card>
            ) : (
              filteredSubmissions.map((sub) => {
                const ver = versions[sub.template_version_id];
                const tmpl = ver ? templates[ver.template_id] : undefined;
                const snap = sub.author_snapshot || {};
                const author = String(
                  snap.student_name || snap.supervisor_name || 'Submitted Report'
                );
                const idCode = String(snap.student_number || snap.staff_number || '');
                const active = selected?.id === sub.id;

                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(sub.id);
                      setError(null);
                      setSuccess(null);
                    }}
                    className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                      active
                        ? 'bg-[#002B49]/5 border-[#002B49]'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{author}</p>
                        <p className="text-xs text-slate-500">{idCode}</p>
                      </div>
                      <StatusBadge status={sub.status} />
                    </div>
                    <p className="text-xs font-medium text-[#002B49] mt-2">
                      {tmpl?.title || 'Official Report'} (v{sub.version})
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Submitted {sub.submitted_at ? formatDateTime(sub.submitted_at) : '—'}
                    </p>
                  </button>
                );
              })
            )}
          </div>

          {/* Detail Inspector */}
          <div className="lg:col-span-8 space-y-5">
            {selected && selectedTemplate && selectedVersion ? (
              <>
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <CardTitle>{selectedTemplate.title}</CardTitle>
                        <p className="text-xs text-slate-500 mt-1">
                          Author:{' '}
                          <strong>
                            {String(
                              selected.author_snapshot.student_name ||
                                selected.author_snapshot.supervisor_name ||
                                'N/A'
                            )}
                          </strong>{' '}
                          ({String(
                            selected.author_snapshot.student_number ||
                              selected.author_snapshot.staff_number ||
                              ''
                          )}) · Submission v{selected.version}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={selected.status} />
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => setPreviewOpen(true)}
                        >
                          <Eye className="w-3.5 h-3.5 mr-1" />
                          Full Preview
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => void handleDownloadPdf()}
                        >
                          <FileDown className="w-3.5 h-3.5 mr-1" />
                          A4 PDF
                        </Button>
                      </div>
                    </div>
                  </CardHeader>

                  {/* Structured Summary Preview */}
                  <div className="space-y-4 text-sm">
                    {selectedTemplate.category === 'CAREER_FAIR' ? (
                      (() => {
                        const cf = normalizeCareerFairData(selected.form_data);
                        return (
                          <div className="space-y-3">
                            <div>
                              <p className="font-semibold text-[#002B49]">1.0 Introduction</p>
                              <p className="text-slate-700 whitespace-pre-wrap">
                                {cf.section_1_introduction || '—'}
                              </p>
                            </div>
                            <div>
                              <p className="font-semibold text-[#002B49]">
                                3.0 Organisations Engaged ({cf.section_3_day_two.organisations_engaged.filter((o) => o.organisation_name.trim()).length} filled)
                              </p>
                              <ul className="list-disc pl-5 text-xs text-slate-700 space-y-1 mt-1">
                                {cf.section_3_day_two.organisations_engaged
                                  .filter((o) => o.organisation_name.trim())
                                  .map((o) => (
                                    <li key={o.row_number}>
                                      <strong>{o.organisation_name}:</strong> {o.key_lesson_or_opportunity}
                                    </li>
                                  ))}
                              </ul>
                            </div>
                            <div>
                              <p className="font-semibold text-[#002B49]">6.0 Conclusion</p>
                              <p className="text-slate-700 whitespace-pre-wrap">
                                {cf.section_6_conclusion || '—'}
                              </p>
                            </div>
                          </div>
                        );
                      })()
                    ) : (
                      <div className="space-y-2">
                        {Object.entries(selected.form_data || {}).map(([k, v]) => (
                          <div key={k}>
                            <p className="font-semibold text-[#002B49] capitalize">
                              {k.replace(/_/g, ' ')}
                            </p>
                            <p className="text-slate-700 whitespace-pre-wrap text-xs">
                              {typeof v === 'string' ? v : JSON.stringify(v)}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Declaration Record */}
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                      <p className="font-semibold text-slate-800">Verified Declaration &amp; Signature</p>
                      <p className="italic text-slate-600">{selected.declaration_text_snapshot || '—'}</p>
                      <p>
                        Signed by: <strong>{selected.electronic_signature || '—'}</strong> · Declared at:{' '}
                        {selected.declared_at ? formatDateTime(selected.declared_at) : '—'}
                      </p>
                    </div>
                  </div>
                </Card>

                <ReportAttachmentsPanel
                  submissionId={selected.id}
                  canEdit={false}
                  title="Submitted Supporting Attachments"
                />

                {/* Coordinator Review Actions */}
                {selected.status !== 'ACCEPTED' && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Coordinator Review Decision</CardTitle>
                    </CardHeader>
                    <div className="space-y-3">
                      <textarea
                        rows={3}
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        placeholder="Enter feedback, approval notes, or required corrections..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        {selected.status === 'SUBMITTED' && (
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={processing}
                            onClick={() => void handleStartReview()}
                          >
                            <Play className="w-4 h-4 mr-1.5" />
                            Start Review
                          </Button>
                        )}
                        <Button
                          type="button"
                          disabled={processing}
                          onClick={() => void handleDecision('ACCEPTED')}
                        >
                          <CheckCircle2 className="w-4 h-4 mr-1.5" />
                          Accept &amp; Lock Report
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          disabled={processing}
                          onClick={() => void handleDecision('CORRECTION_REQUIRED')}
                        >
                          <MessageSquareWarning className="w-4 h-4 mr-1.5" />
                          Request Corrections
                        </Button>
                      </div>
                    </div>
                  </Card>
                )}

                {/* Revision & Review History */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-1.5 text-sm">
                        <History className="w-4 h-4" />
                        Submission Revisions ({selectedRevisions.length})
                      </CardTitle>
                    </CardHeader>
                    {selectedRevisions.length === 0 ? (
                      <p className="text-xs text-slate-500">No revision snapshots yet.</p>
                    ) : (
                      <ul className="space-y-2 text-xs">
                        {selectedRevisions.map((rev) => (
                          <li key={rev.id} className="p-2 rounded bg-slate-50 border border-slate-200">
                            <p className="font-semibold text-slate-800">Version v{rev.version}</p>
                            <p className="text-slate-600">
                              Signed: {rev.electronic_signature || '—'} · {formatDateTime(rev.created_at)}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-sm">Review Audit Log ({selectedReviews.length})</CardTitle>
                    </CardHeader>
                    {selectedReviews.length === 0 ? (
                      <p className="text-xs text-slate-500">No review actions recorded yet.</p>
                    ) : (
                      <ul className="space-y-2 text-xs">
                        {selectedReviews.map((rv) => (
                          <li key={rv.id} className="p-2 rounded bg-slate-50 border border-slate-200">
                            <div className="flex items-center justify-between">
                              <StatusBadge status={rv.to_status} />
                              <span className="text-slate-500">{formatDateTime(rv.created_at)}</span>
                            </div>
                            {rv.comments && <p className="text-slate-700 mt-1">{rv.comments}</p>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                </div>

                <ReportPreviewModal
                  open={previewOpen}
                  template={selectedTemplate}
                  version={selectedVersion}
                  submission={selected}
                  authorSnapshot={selected.author_snapshot}
                  formData={selected.form_data}
                  declarationAccepted={selected.declaration_accepted}
                  electronicSignature={selected.electronic_signature || ''}
                  onClose={() => setPreviewOpen(false)}
                  onDownloadPdf={() => void handleDownloadPdf()}
                />
              </>
            ) : (
              <Card>
                <p className="text-sm text-slate-500">Select a report submission to inspect and review.</p>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
