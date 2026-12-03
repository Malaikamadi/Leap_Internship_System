import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import {
  ReportingDashboardMetrics,
  ReportTemplateRow,
  ReportTemplateVersionRow,
} from '../../types/database';
import { Card, CardHeader, CardTitle } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { downloadOfficialBlankTemplate } from '../../lib/reportPdf';
import { formatDateTime } from '../../lib/utils';
import {
  Award,
  Building2,
  ClipboardList,
  FileCheck2,
  FileDown,
  FileSpreadsheet,
  FolderKanban,
  GraduationCap,
  MapPin,
  Settings2,
} from 'lucide-react';

export const ReportsHubPage: React.FC = () => {
  const { activeRole } = useAuth();
  const [loading, setLoading] = useState(true);
  const [metrics, setMetrics] = useState<ReportingDashboardMetrics | null>(null);
  const [templates, setTemplates] = useState<ReportTemplateRow[]>([]);
  const [versions, setVersions] = useState<Record<string, ReportTemplateVersionRow>>({});
  const [hostEvalCount, setHostEvalCount] = useState<number>(0);
  const [downloadMsg, setDownloadMsg] = useState<string | null>(null);

  const loadHub = useCallback(async () => {
    setLoading(true);
    const [metricsRes, tmplRes, verRes, hostRes] = await Promise.all([
      supabase.rpc('get_reporting_dashboard_metrics'),
      supabase.from('report_templates').select('*').neq('status', 'ARCHIVED').order('created_at'),
      supabase.from('report_template_versions').select('*'),
      supabase.from('host_evaluations').select('id', { count: 'exact', head: true }),
    ]);

    if (!metricsRes.error && metricsRes.data) {
      setMetrics(metricsRes.data as ReportingDashboardMetrics);
    }
    const verMap: Record<string, ReportTemplateVersionRow> = {};
    for (const v of (verRes.data || []) as ReportTemplateVersionRow[]) {
      verMap[v.id] = v;
    }
    setVersions(verMap);
    setTemplates((tmplRes.data || []) as ReportTemplateRow[]);
    setHostEvalCount(hostRes.count || 0);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const role = activeRole || 'student';

  const getCareerFairLink = () => {
    if (role === 'student') return '/app/student/reports?category=CAREER_FAIR';
    if (role === 'coordinator' || role === 'admin') return '/app/coordinator/reports?category=CAREER_FAIR';
    if (role === 'management') return '/app/management/reports';
    return null;
  };

  const getStudentInternshipLink = () => {
    if (role === 'student') return '/app/student/reports';
    if (role === 'supervisor') return '/app/supervisor/reports';
    if (role === 'coordinator' || role === 'admin') return '/app/coordinator/reports';
    return '/app/management/reports';
  };

  const getSupervisorReportLink = () => {
    if (role === 'supervisor') return '/app/supervisor/reports?tab=supervisor-reports';
    if (role === 'coordinator' || role === 'admin')
      return '/app/coordinator/reports?category=ACADEMIC_SUPERVISOR';
    if (role === 'management') return '/app/management/reports';
    return null;
  };

  const getVisitationLink = () => {
    if (role === 'supervisor')
      return '/app/supervisor/reports?tab=supervisor-reports&category=INTERNSHIP_VISITATION';
    if (role === 'coordinator' || role === 'admin')
      return '/app/coordinator/reports?category=INTERNSHIP_VISITATION';
    if (role === 'management') return '/app/management/reports';
    return null;
  };

  const getHostEvalLink = () => {
    if (role === 'host') return '/app/host/evaluations';
    if (role === 'coordinator' || role === 'admin') return '/app/coordinator/monitoring';
    if (role === 'supervisor') return '/app/supervisor/assessments';
    if (role === 'management') return '/app/management/reports';
    return null;
  };

  const careerFairTemplate = templates.find((t) => t.category === 'CAREER_FAIR');
  const careerFairVersion = careerFairTemplate?.current_version_id
    ? versions[careerFairTemplate.current_version_id]
    : undefined;

  const handleBlankCareerFairDownload = async () => {
    setDownloadMsg(null);
    const result = await downloadOfficialBlankTemplate(
      careerFairVersion || {
        official_pdf_bucket: null,
        official_pdf_path: null,
        official_pdf_filename: 'CAREER FAIR (2026) REPORT TEMPLATE.pdf',
      },
      'CAREER_FAIR'
    );
    if (!result.ok && result.error) setDownloadMsg(result.error);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Centralized Reporting & Official Templates"
        title="Reports & Templates Hub"
        description="Unified workspace for Career Fair participation reports, internship reports, progress logbooks, academic supervisor and visitation reports, and host organization evaluations."
        actions={
          (role === 'coordinator' || role === 'admin') && (
            <div className="flex flex-wrap items-center gap-2">
              <Link to="/app/coordinator/templates">
                <Button size="sm" variant="secondary">
                  <Settings2 className="w-4 h-4 mr-1.5" />
                  Manage Templates
                </Button>
              </Link>
              <Link to="/app/coordinator/reports">
                <Button size="sm">
                  <FileCheck2 className="w-4 h-4 mr-1.5" />
                  Review Official Submissions
                </Button>
              </Link>
            </div>
          )
        }
      />

      {downloadMsg && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
          {downloadMsg}
        </div>
      )}

      {/* Live DB Metrics Strip */}
      {!loading && metrics && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-4">
          <Card>
            <p className="text-xs font-medium text-slate-500">Required Official Reports</p>
            <p className="text-2xl font-bold text-[#002B49] mt-1">{metrics.required_reports}</p>
          </Card>
          <Card>
            <p className="text-xs font-medium text-slate-500">Submitted / Under Review</p>
            <p className="text-2xl font-bold text-teal-700 mt-1">{metrics.submitted_reports}</p>
          </Card>
          <Card>
            <p className="text-xs font-medium text-slate-500">Outstanding</p>
            <p className="text-2xl font-bold text-amber-700 mt-1">{metrics.outstanding_reports}</p>
          </Card>
          <Card>
            <p className="text-xs font-medium text-slate-500">Accepted Reports</p>
            <p className="text-2xl font-bold text-emerald-700 mt-1">{metrics.accepted_reports}</p>
          </Card>
          <Card>
            <p className="text-xs font-medium text-slate-500">Overdue</p>
            <p className="text-2xl font-bold text-red-700 mt-1">{metrics.overdue_reports}</p>
          </Card>
        </div>
      )}

      {/* 5 Supported Official Report Workflows */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        <Card className="flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="p-2.5 rounded-lg bg-[#002B49]/10 text-[#002B49]">
                <Award className="w-5 h-5" />
              </div>
              <StatusBadge status="PUBLISHED" label="Official 2026 PDF" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900">Career Fair Student Participation Report</h3>
              <p className="text-xs text-slate-600 mt-1">
                Exact university template: verified student info, Day One readiness, Day Two panel &amp;
                5+ Organisations Engaged, Action Plan targets, and student declaration.
              </p>
            </div>
            {careerFairVersion?.default_due_at && (
              <p className="text-xs text-slate-500">
                Reference deadline: {formatDateTime(careerFairVersion.default_due_at)}
              </p>
            )}
          </div>
          <div className="pt-4 mt-4 border-t border-slate-100 flex flex-wrap items-center gap-2">
            {getCareerFairLink() && (
              <Link to={getCareerFairLink()!}>
                <Button size="sm">Open Workspace</Button>
              </Link>
            )}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void handleBlankCareerFairDownload()}
            >
              <FileDown className="w-3.5 h-3.5 mr-1" />
              Blank PDF
            </Button>
          </div>
        </Card>

        <Card className="flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="p-2.5 rounded-lg bg-teal-50 text-teal-700">
                <GraduationCap className="w-5 h-5" />
              </div>
              <StatusBadge status="DRAFT" label="Provisional + Logbooks" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900">Student Internship Report &amp; Logbooks</h3>
              <p className="text-xs text-slate-600 mt-1">
                Integrates ongoing placement progress logbooks with the provisional final Student
                Internship Report template and supporting attachments.
              </p>
            </div>
          </div>
          <div className="pt-4 mt-4 border-t border-slate-100 flex items-center gap-2">
            <Link to={getStudentInternshipLink()}>
              <Button size="sm">Open Student Reports</Button>
            </Link>
          </div>
        </Card>

        <Card className="flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="p-2.5 rounded-lg bg-indigo-50 text-indigo-700">
                <ClipboardList className="w-5 h-5" />
              </div>
              <StatusBadge status="DRAFT" label="Provisional Template" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900">Academic Supervisor Report</h3>
              <p className="text-xs text-slate-600 mt-1">
                Structured supervision observation, challenges/concerns, recommendations, follow-up
                actions, declaration, and electronic signature per assigned student.
              </p>
            </div>
          </div>
          <div className="pt-4 mt-4 border-t border-slate-100 flex items-center gap-2">
            {getSupervisorReportLink() ? (
              <Link to={getSupervisorReportLink()!}>
                <Button size="sm">Open Supervisor Reports</Button>
              </Link>
            ) : (
              <span className="text-xs text-slate-500">Accessible to Supervisors &amp; Coordinators</span>
            )}
          </div>
        </Card>

        <Card className="flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="p-2.5 rounded-lg bg-sky-50 text-sky-700">
                <MapPin className="w-5 h-5" />
              </div>
              <StatusBadge status="DRAFT" label="Provisional Template" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900">Internship Visitation Report</h3>
              <p className="text-xs text-slate-600 mt-1">
                Dedicated workplace/virtual visitation report capturing visit date, modality/location,
                mentor met, observations, recommendations, and follow-up actions.
              </p>
            </div>
          </div>
          <div className="pt-4 mt-4 border-t border-slate-100 flex items-center gap-2">
            {getVisitationLink() ? (
              <Link to={getVisitationLink()!}>
                <Button size="sm">Open Visitation Reports</Button>
              </Link>
            ) : (
              <span className="text-xs text-slate-500">Accessible to Supervisors &amp; Coordinators</span>
            )}
          </div>
        </Card>

        <Card className="flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-700">
                <Building2 className="w-5 h-5" />
              </div>
              <StatusBadge status="ACCEPTED" label={`${hostEvalCount} Recorded`} />
            </div>
            <div>
              <h3 className="font-bold text-slate-900">Host Organization Evaluation</h3>
              <p className="text-xs text-slate-600 mt-1">
                Preserved existing workplace supervisor evaluation workflow integrated into completion
                eligibility and coordinator monitoring.
              </p>
            </div>
          </div>
          <div className="pt-4 mt-4 border-t border-slate-100 flex items-center gap-2">
            {getHostEvalLink() ? (
              <Link to={getHostEvalLink()!}>
                <Button size="sm">Open Host Evaluations</Button>
              </Link>
            ) : (
              <span className="text-xs text-slate-500">Submitted by Host Organizations</span>
            )}
          </div>
        </Card>

        {(role === 'coordinator' || role === 'admin' || role === 'management') && (
          <Card className="flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="p-2.5 rounded-lg bg-slate-100 text-slate-700">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <StatusBadge status="ACTIVE" label="Executive Oversight" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900">Management Reporting &amp; Compliance</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Faculty breakdown, completion outcomes, official report submission compliance, and CSV
                  export without altering individual records.
                </p>
              </div>
            </div>
            <div className="pt-4 mt-4 border-t border-slate-100 flex items-center gap-2">
              <Link to={role === 'management' ? '/app/management/reports' : '/app/coordinator/templates'}>
                <Button size="sm" variant="secondary">
                  <FolderKanban className="w-3.5 h-3.5 mr-1.5" />
                  View Oversight
                </Button>
              </Link>
            </div>
          </Card>
        )}
      </div>

      {/* Active Published Templates Catalog */}
      <Card>
        <CardHeader>
          <CardTitle>Active Report Templates Registry</CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-y border-slate-200 text-xs uppercase text-slate-600">
              <tr>
                <th className="py-2.5 px-4">Title</th>
                <th className="py-2.5 px-4">Audience</th>
                <th className="py-2.5 px-4">Version</th>
                <th className="py-2.5 px-4">Academic Year</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Official PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {templates.map((t) => {
                const ver = t.current_version_id ? versions[t.current_version_id] : undefined;
                return (
                  <tr key={t.id}>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{t.title}</p>
                      <p className="text-xs text-slate-500">{t.code}</p>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-700">{t.audience}</td>
                    <td className="py-3 px-4 text-xs">
                      {ver ? `v${ver.version_number}` : '—'}
                      {t.is_provisional && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px]">
                          Provisional
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs">{ver?.academic_year || '—'}</td>
                    <td className="py-3 px-4">
                      <StatusBadge status={t.status} />
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {ver?.official_pdf_path || t.category === 'CAREER_FAIR' ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            void downloadOfficialBlankTemplate(
                              ver || {
                                official_pdf_bucket: null,
                                official_pdf_path: null,
                                official_pdf_filename: null,
                              },
                              t.category
                            )
                          }
                        >
                          <FileDown className="w-3.5 h-3.5 mr-1" />
                          Download PDF
                        </Button>
                      ) : (
                        <span className="text-slate-400">Digital schema only</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};
