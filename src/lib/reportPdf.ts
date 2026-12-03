import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { supabase } from './supabase';
import { formatDate, formatDateTime } from './utils';
import {
  CareerFairFormData,
  ReportCategory,
  ReportSubmissionRow,
  ReportTemplateRow,
  ReportTemplateVersionRow,
  SupervisorReportFormData,
} from '../types/database';

export function createDefaultCareerFairData(): CareerFairFormData {
  return {
    section_1_introduction: '',
    section_2_day_one: {
      cv_cover_letter: '',
      interview_skills: '',
      linkedin_networking: '',
      employability_impact: '',
    },
    section_3_day_two: {
      opening_and_panel_lessons: '',
      booth_interactions: '',
      organisations_engaged: [1, 2, 3, 4, 5].map((n) => ({
        row_number: n,
        organisation_name: '',
        key_lesson_or_opportunity: '',
      })),
    },
    section_4_action_plan: {
      major_lessons: '',
      actions: [
        {
          action_key: 'improve_cv_interview',
          action_label: 'Improve CV and interview skills',
          target_date: '',
        },
        {
          action_key: 'develop_digital_skills',
          action_label: 'Develop digital/professional skills',
          target_date: '',
        },
        {
          action_key: 'pursue_internships',
          action_label: 'Pursue internships and networking',
          target_date: '',
        },
      ],
    },
    section_5_challenges_recommendations: {
      challenges: '',
      recommendations: '',
    },
    section_6_conclusion: '',
  };
}

export function normalizeCareerFairData(raw?: Record<string, unknown> | null): CareerFairFormData {
  const defaults = createDefaultCareerFairData();
  if (!raw || typeof raw !== 'object') return defaults;

  const s2 = (raw.section_2_day_one as Record<string, unknown>) || {};
  const s3 = (raw.section_3_day_two as Record<string, unknown>) || {};
  const s4 = (raw.section_4_action_plan as Record<string, unknown>) || {};
  const s5 = (raw.section_5_challenges_recommendations as Record<string, unknown>) || {};

  const rawOrgs = Array.isArray(s3.organisations_engaged) ? s3.organisations_engaged : [];
  const orgRows = [1, 2, 3, 4, 5].map((idx) => {
    const found = rawOrgs[idx - 1] as Record<string, unknown> | undefined;
    return {
      row_number: idx,
      organisation_name: String(found?.organisation_name || ''),
      key_lesson_or_opportunity: String(found?.key_lesson_or_opportunity || ''),
    };
  });
  for (let i = 5; i < rawOrgs.length; i += 1) {
    const extra = rawOrgs[i] as Record<string, unknown>;
    orgRows.push({
      row_number: i + 1,
      organisation_name: String(extra?.organisation_name || ''),
      key_lesson_or_opportunity: String(extra?.key_lesson_or_opportunity || ''),
    });
  }

  const rawActions = Array.isArray(s4.actions) ? s4.actions : [];
  const actions = defaults.section_4_action_plan.actions.map((def, idx) => {
    const match =
      (rawActions.find(
        (a) => (a as Record<string, unknown>)?.action_key === def.action_key
      ) as Record<string, unknown> | undefined) ||
      (rawActions[idx] as Record<string, unknown> | undefined);
    return {
      action_key: def.action_key,
      action_label: def.action_label,
      plan_details: match?.plan_details ? String(match.plan_details) : undefined,
      target_date: String(match?.target_date || ''),
    };
  });

  return {
    section_1_introduction: String(raw.section_1_introduction || ''),
    section_2_day_one: {
      cv_cover_letter: String(s2.cv_cover_letter || ''),
      interview_skills: String(s2.interview_skills || ''),
      linkedin_networking: String(s2.linkedin_networking || ''),
      employability_impact: String(s2.employability_impact || ''),
    },
    section_3_day_two: {
      opening_and_panel_lessons: String(s3.opening_and_panel_lessons || ''),
      booth_interactions: String(s3.booth_interactions || ''),
      organisations_engaged: orgRows,
    },
    section_4_action_plan: {
      major_lessons: String(s4.major_lessons || ''),
      actions,
    },
    section_5_challenges_recommendations: {
      challenges: String(s5.challenges || ''),
      recommendations: String(s5.recommendations || ''),
    },
    section_6_conclusion: String(raw.section_6_conclusion || ''),
  };
}

async function loadLogoDataUrl(): Promise<string | null> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;
  try {
    const res = await fetch('/limkokwing-logo.png');
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function downloadOfficialBlankTemplate(
  version: Pick<ReportTemplateVersionRow, 'official_pdf_bucket' | 'official_pdf_path' | 'official_pdf_filename'>,
  fallbackCategory?: ReportCategory
): Promise<{ ok: boolean; error?: string }> {
  if (version.official_pdf_bucket && version.official_pdf_path) {
    const { data, error } = await supabase.storage
      .from(version.official_pdf_bucket)
      .createSignedUrl(version.official_pdf_path, 120);

    if (!error && data?.signedUrl) {
      const a = document.createElement('a');
      a.href = data.signedUrl;
      a.target = '_blank';
      a.download = version.official_pdf_filename || 'official-report-template.pdf';
      a.click();
      return { ok: true };
    }
  }

  if (fallbackCategory === 'CAREER_FAIR') {
    const a = document.createElement('a');
    a.href = '/templates/career-fair-2026-report-template.pdf';
    a.download = version.official_pdf_filename || 'CAREER FAIR (2026) REPORT TEMPLATE.pdf';
    a.click();
    return { ok: true };
  }

  return {
    ok: false,
    error: 'No official blank PDF file has been uploaded for this template version yet.',
  };
}

export async function generateOfficialReportPdf(params: {
  template: Pick<ReportTemplateRow, 'title' | 'category' | 'code'>;
  version: Pick<
    ReportTemplateVersionRow,
    | 'version_number'
    | 'academic_year'
    | 'event_name'
    | 'event_theme'
    | 'declaration_text'
    | 'is_historical_deadline'
    | 'default_due_at'
  >;
  submission: ReportSubmissionRow;
  saveFile?: boolean;
}): Promise<jsPDF> {
  const { template, version, submission, saveFile = true } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 20;
  const contentWidth = pageWidth - margin * 2;
  let y = 18;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 20) {
      doc.addPage();
      y = 20;
    }
  };

  const writeHeading = (text: string) => {
    ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(0, 0, 0);
    doc.text(text, margin, y);
    y += 5.5;
  };

  const writeSubLabelAndBody = (label: string | null, body: string) => {
    doc.setTextColor(0, 0, 0);
    if (label) {
      ensureSpace(10);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(label, margin, y);
      y += 4.8;
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const clean = body?.trim() || 'Not provided.';
    const lines = doc.splitTextToSize(clean, contentWidth) as string[];
    for (const line of lines) {
      ensureSpace(6);
      doc.text(line, margin, y);
      y += 4.8;
    }
    y += 2.5;
  };

  // Header & University Logo
  const logoDataUrl = await loadLogoDataUrl();
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', pageWidth / 2 - 20, y, 40, 22);
      y += 26;
    } catch {
      y += 2;
    }
  }

  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  if (template.category === 'CAREER_FAIR') {
    doc.text((version.event_name || 'CAREER FAIR 2026').toUpperCase(), pageWidth / 2, y, {
      align: 'center',
    });
    y += 5.5;
    doc.text('STUDENT PARTICIPATION REPORT', pageWidth / 2, y, { align: 'center' });
    y += 5.5;
    if (version.event_theme) {
      doc.setFontSize(11);
      doc.text(`Theme: "${version.event_theme}"`, pageWidth / 2, y, { align: 'center' });
      y += 4;
    }
  } else {
    doc.text('LIMKOKWING UNIVERSITY OF CREATIVE TECHNOLOGY — SIERRA LEONE', pageWidth / 2, y, {
      align: 'center',
    });
    y += 6;
    doc.text(template.title.toUpperCase(), pageWidth / 2, y, { align: 'center' });
    y += 5;
  }

  // Double horizontal rule matching official template
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.7);
  doc.line(margin, y, pageWidth - margin, y);
  doc.setLineWidth(0.3);
  doc.line(margin, y + 1.2, pageWidth - margin, y + 1.2);
  y += 9;

  const snap = (submission.author_snapshot || {}) as Record<string, unknown>;
  const submittedStr = submission.submitted_at
    ? formatDateTime(submission.submitted_at)
    : `Draft (${formatDate(new Date().toISOString())})`;

  if (template.category === 'CAREER_FAIR') {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('STUDENT INFORMATION', pageWidth / 2, y, { align: 'center' });
    y += 8;

    const infoRows: Array<[string, string]> = [
      ['Student Name:', String(snap.student_name || 'N/A')],
      ['Student ID:', String(snap.student_number || 'N/A')],
      ['Department/Programme:', String(snap.department_programme || snap.programme || 'N/A')],
      ['Level/Year:', String(snap.level_year || `Year ${snap.year_of_study || ''}`)],
      ['Date of Submission:', submittedStr],
    ];

    for (const [k, v] of infoRows) {
      ensureSpace(7);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(k, margin, y);
      doc.setFont('helvetica', 'normal');
      doc.text(v, margin + 45, y);
      y += 6.2;
    }
    y += 4;

    const cf = normalizeCareerFairData(submission.form_data);

    writeHeading('1.0 INTRODUCTION');
    writeSubLabelAndBody(null, cf.section_1_introduction);

    writeHeading('2.0 DAY ONE: CAREER READINESS');
    writeSubLabelAndBody('CV and Cover Letter Preparation:', cf.section_2_day_one.cv_cover_letter);
    writeSubLabelAndBody('Job Interview Skills:', cf.section_2_day_one.interview_skills);
    writeSubLabelAndBody(
      'LinkedIn Profile Creation and Professional Networking:',
      cf.section_2_day_one.linkedin_networking
    );
    writeSubLabelAndBody(
      'How These Skills Will Improve Employability:',
      cf.section_2_day_one.employability_impact
    );

    writeHeading('3.0 DAY TWO: CAREER FAIR AND INDUSTRY ENGAGEMENT');
    writeSubLabelAndBody(
      'Key Lessons from Official Opening and Panel Discussion:',
      cf.section_3_day_two.opening_and_panel_lessons
    );
    writeSubLabelAndBody(
      'Interactions with Employers and Companies at Campus Booths:',
      cf.section_3_day_two.booth_interactions
    );

    ensureSpace(35);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('Organisations Engaged', margin, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 9.5,
        textColor: [0, 0, 0],
        lineColor: [0, 0, 0],
        lineWidth: 0.25,
        cellPadding: 2.5,
      },
      headStyles: {
        fillColor: [242, 242, 242],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
      },
      head: [['No.', 'Organisation/Company', 'Key lesson or Opportunity']],
      body: cf.section_3_day_two.organisations_engaged.map((row) => [
        `${row.row_number}.`,
        row.organisation_name || '—',
        row.key_lesson_or_opportunity || '—',
      ]),
      columnStyles: {
        0: { cellWidth: 14 },
        1: { cellWidth: 58 },
        2: { cellWidth: contentWidth - 72 },
      },
    });
    y = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY
      ? ((doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8)
      : y + 40;

    writeHeading('4.0 KEY LESSONS AND CAREER ACTION PLAN');
    writeSubLabelAndBody('Major Lessons from the Two-Day Event:', cf.section_4_action_plan.major_lessons);

    ensureSpace(30);
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 9.5,
        textColor: [0, 0, 0],
        lineColor: [0, 0, 0],
        lineWidth: 0.25,
        cellPadding: 2.5,
      },
      headStyles: {
        fillColor: [242, 242, 242],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
      },
      head: [['Action required', 'Target Date']],
      body: cf.section_4_action_plan.actions.map((act) => [
        act.action_label,
        act.target_date ? formatDate(act.target_date) : '—',
      ]),
      columnStyles: {
        0: { cellWidth: contentWidth * 0.65 },
        1: { cellWidth: contentWidth * 0.35 },
      },
    });
    y = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY
      ? ((doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8)
      : y + 32;

    writeHeading('5.0 CHALLENGES AND RECOMMENDATIONS');
    writeSubLabelAndBody(
      'Challenges encountered:',
      cf.section_5_challenges_recommendations.challenges
    );
    writeSubLabelAndBody(
      'Recommendations for future career fairs:',
      cf.section_5_challenges_recommendations.recommendations
    );

    writeHeading('6.0 CONCLUSION');
    writeSubLabelAndBody(null, cf.section_6_conclusion);

    // Student Declaration
    ensureSpace(38);
    writeHeading('STUDENT DECLARATION');
    const declText =
      submission.declaration_text_snapshot ||
      version.declaration_text ||
      'I declare that this report accurately reflects my participation and learning experiences during Career Fair 2026.';
    writeSubLabelAndBody(null, declText);

    ensureSpace(18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('Student Name:', margin, y);
    doc.setFont('helvetica', 'normal');
    doc.text(String(snap.student_name || ''), margin + 32, y);
    y += 7;
    doc.setFont('helvetica', 'bold');
    doc.text('Signature:', margin, y);
    doc.setFont('helvetica', 'normal');
    doc.text(submission.electronic_signature || 'Pending signature', margin + 24, y);
    doc.setFont('helvetica', 'bold');
    doc.text('Date:', margin + 95, y);
    doc.setFont('helvetica', 'normal');
    doc.text(
      submission.declared_at ? formatDateTime(submission.declared_at) : submittedStr,
      margin + 108,
      y
    );
    y += 10;

    if (version.is_historical_deadline) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9);
      doc.text(
        'The deadline for submission of this is Wednesday, 11th November 2026 at 12:00 pm.',
        margin,
        y
      );
    }
  } else {
    // Academic Supervisor / Visitation / Student Internship / Custom PDF
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    const metaRows: Array<[string, string]> = [
      ['Academic Year:', version.academic_year],
      ['Author:', String(snap.supervisor_name || snap.student_name || 'N/A')],
      [
        'Identifier:',
        String(snap.staff_number || snap.student_number || 'N/A'),
      ],
      ['Status / Version:', `${submission.status} (v${submission.version})`],
      ['Date of Submission:', submittedStr],
    ];
    if (snap.organization_name) {
      metaRows.push(['Host Organization:', String(snap.organization_name)]);
    }
    if (snap.student_name && snap.supervisor_name) {
      metaRows.push([
        'Supervised Student:',
        `${String(snap.student_name)} (${String(snap.student_number || '')})`,
      ]);
    }

    for (const [k, v] of metaRows) {
      ensureSpace(7);
      doc.setFont('helvetica', 'bold');
      doc.text(k, margin, y);
      doc.setFont('helvetica', 'normal');
      doc.text(v, margin + 42, y);
      y += 6;
    }
    y += 4;

    const fd = (submission.form_data || {}) as Partial<SupervisorReportFormData> &
      Record<string, unknown>;
    if (fd.visit_date) writeSubLabelAndBody('Visit Date:', formatDate(String(fd.visit_date)));
    if (fd.visit_location) writeSubLabelAndBody('Visit Location / Mode:', String(fd.visit_location));
    if (fd.workplace_mentor_met)
      writeSubLabelAndBody('Workplace Supervisor / Mentor Met:', String(fd.workplace_mentor_met));

    for (const [key, val] of Object.entries(fd)) {
      if (['visit_date', 'visit_location', 'workplace_mentor_met'].includes(key)) continue;
      if (val !== null && val !== undefined && String(val).trim() !== '') {
        const label = key
          .replace(/_/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase());
        writeSubLabelAndBody(`${label}:`, typeof val === 'string' ? val : JSON.stringify(val));
      }
    }

    if (submission.declaration_accepted || version.declaration_text) {
      ensureSpace(24);
      writeHeading('DECLARATION');
      writeSubLabelAndBody(
        null,
        submission.declaration_text_snapshot ||
          version.declaration_text ||
          'I declare that the information recorded in this report is accurate.'
      );
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('Electronic Signature:', margin, y);
      doc.setFont('helvetica', 'normal');
      doc.text(submission.electronic_signature || 'Pending', margin + 42, y);
      doc.setFont('helvetica', 'bold');
      doc.text('Date:', margin + 110, y);
      doc.setFont('helvetica', 'normal');
      doc.text(
        submission.declared_at ? formatDateTime(submission.declared_at) : submittedStr,
        margin + 123,
        y
      );
    }
  }

  if (saveFile) {
    const idSlug = String(snap.student_number || snap.staff_number || submission.id.slice(0, 8));
    doc.save(`${template.code}-${idSlug}-v${Math.max(1, submission.version)}.pdf`);
  }

  return doc;
}
