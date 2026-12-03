import { describe, it, expect } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../contexts/AuthContext';
import { AppRoutes } from '../routes/AppRoutes';
import { StatusBadge } from '../components/ui/StatusBadge';
import { CareerFairReportForm } from '../components/reports/CareerFairReportForm';
import {
  createDefaultCareerFairData,
  generateOfficialReportPdf,
  normalizeCareerFairData,
} from '../lib/reportPdf';
import { parseCsvText, parseClassListFile } from '../lib/classListImport';
import { ReportTemplateVersionRow } from '../types/database';

function renderWithRoute(initialRoute = '/') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialRoute]}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Digital LEAP Internship Management System — Public UI, Login & Registration', () => {
  it('renders the public landing page at / with Create Student Account and Sign In buttons, and zero demo credentials', () => {
    renderWithRoute('/');
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /Digital LEAP Internship Management System/i,
      })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Bridging Academic Excellence and Industry Practice in Sierra Leone/i)
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Create Student Account/i).length).toBeGreaterThan(0);

    // Must not expose any demo credentials on the landing page
    expect(screen.queryByText(/LeapDemo!2026/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Six Role Demonstration Accounts/i)).not.toBeInTheDocument();

    // Verify Sierra Leone campus focus, 16-district SVG map, labels, and absence of old global cities
    expect(
      screen.getByText(/LIMKOKWING UNIVERSITY OF CREATIVE TECHNOLOGY · SIERRA LEONE/i)
    ).toBeInTheDocument();
    expect(screen.getAllByText(/SIERRA LEONE INTERNSHIP NETWORK/i).length).toBeGreaterThan(0);
    expect(
      screen.getByText(/16 Districts · One Connected Internship Network/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Connecting students to opportunities across Sierra Leone\./i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Freetown · University Hub/i)).toBeInTheDocument();
    expect(screen.getByText(/Connected internship stakeholders/i)).toBeInTheDocument();
    expect(screen.getByText(/From application to completion/i)).toBeInTheDocument();
    expect(screen.getByText(/Secure university registration/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Western Area Urban/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Falaba/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Karene/i })).toBeInTheDocument();
    expect(screen.queryByText(/Kuala Lumpur/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Gaborone/i)).not.toBeInTheDocument();
  });

  it('renders a clean shared login page at /login without exposing demo accounts or test credentials', () => {
    renderWithRoute('/login');
    expect(
      screen.getByRole('heading', { name: /Sign In to Digital LEAP/i })
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Email Address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument();
    expect(screen.getByText(/Forgot Password\?/i)).toBeInTheDocument();
    expect(screen.getByText(/Create Student Account/i)).toBeInTheDocument();

    // Verify demo credentials and one-click buttons are completely absent
    expect(screen.queryByText(/Six Role Demonstration Accounts/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/LeapDemo!2026/i)).not.toBeInTheDocument();
    expect(screen.queryByText('student@limkokwing.edu.sl')).not.toBeInTheDocument();
    expect(screen.queryByText('coordinator@limkokwing.edu.sl')).not.toBeInTheDocument();
    expect(screen.queryByText('admin@limkokwing.edu.sl')).not.toBeInTheDocument();
  });

  it('renders the redesigned personal-email student activation page at /register and reset-password at /reset-password', () => {
    renderWithRoute('/register');
    expect(
      screen.getByRole('heading', { name: /Create Student Account/i })
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Student ID/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Personal Email Address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Registration Code/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Password/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Confirm Password/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/University Email Address/i)).not.toBeInTheDocument();

    cleanup();
    renderWithRoute('/register?student_id=LUCT-SL-2026-0101&email=fatmata@gmail.com');
    expect(screen.getByDisplayValue('LUCT-SL-2026-0101')).toBeInTheDocument();
    expect(screen.getByDisplayValue('fatmata@gmail.com')).toBeInTheDocument();
    expect(screen.getByLabelText(/Registration Code/i)).toBeInTheDocument();

    cleanup();
    renderWithRoute('/reset-password');
    expect(
      screen.getByRole('heading', { name: /Reset Your Password/i })
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^New Password/i)).toBeInTheDocument();
  });

  it('validates class list CSV parsing with mandatory Personal Email, duplicate emails, duplicate IDs, and malformed rows', async () => {
    const csvContent = [
      'Student ID,Full Name,Personal Email',
      'luct-sl-2026-0011,Mariama Conteh,mariama.conteh@gmail.com',
      'LUCT-SL-2026-0012,Ibrahim Kamara,ibrahim.kamara@outlook.com',
      'LUCT-SL-2026-0013,Missing Email Student,',
      'bad,Short,not-an-email',
      'LUCT-SL-2026-0011,Duplicate Row,unique@yahoo.com',
      'LUCT-SL-2026-0014,Duplicate Email Row,mariama.conteh@gmail.com',
    ].join('\n');

    const parsedMatrix = parseCsvText(csvContent);
    expect(parsedMatrix).toHaveLength(7);

    const file = new File([csvContent], 'bsc-se-year4.csv', { type: 'text/csv' });
    const res = await parseClassListFile(file);
    expect(res.error).toBeUndefined();
    expect(res.ok).toBe(true);
    expect(res.fileType).toBe('CSV');
    expect(res.validCount).toBe(2);
    expect(res.invalidCount).toBe(4);
    expect(res.rows[0].student_number).toBe('LUCT-SL-2026-0011');
    expect(res.rows[1].personal_email).toBe('ibrahim.kamara@outlook.com');
    expect(res.rows[2].clientValid).toBe(false);
    expect(res.rows[2].clientError).toMatch(/Missing Personal Email/i);
    expect(res.rows[3].clientValid).toBe(false);
    expect(res.rows[4].clientError).toMatch(/Duplicate Student ID/i);
    expect(res.rows[5].clientError).toMatch(/Duplicate Personal Email/i);
  });

  it('renders status badges for all workflow states', () => {
    const { container, rerender } = render(<StatusBadge status="APPROVED" />);
    expect(screen.getByText(/APPROVED/i)).toBeInTheDocument();
    expect(container.firstChild).toHaveClass('bg-emerald-50');

    rerender(<StatusBadge status="UNDER_REVIEW" />);
    expect(screen.getByText(/UNDER REVIEW/i)).toBeInTheDocument();
    expect(container.firstChild).toHaveClass('bg-blue-50');

    rerender(<StatusBadge status="CORRECTION_REQUIRED" />);
    expect(screen.getByText(/CORRECTION REQUIRED/i)).toBeInTheDocument();
    expect(container.firstChild).toHaveClass('bg-amber-50');

    rerender(<StatusBadge status="REJECTED" />);
    expect(screen.getByText(/REJECTED/i)).toBeInTheDocument();
    expect(container.firstChild).toHaveClass('bg-rose-50');
  });

  it('normalizes Career Fair 2026 structure with 5 organisation rows and 3 action plan items', () => {
    const cf = normalizeCareerFairData({});
    expect(cf.section_3_day_two.organisations_engaged).toHaveLength(5);
    expect(cf.section_3_day_two.organisations_engaged.map((r) => r.row_number)).toEqual([
      1, 2, 3, 4, 5,
    ]);
    expect(cf.section_4_action_plan.actions).toHaveLength(3);
    expect(cf.section_4_action_plan.actions.map((a) => a.action_label)).toEqual([
      'Improve CV and interview skills',
      'Develop digital/professional skills',
      'Pursue internships and networking',
    ]);
  });

  it('renders CareerFairReportForm with locked verified student metadata, official declaration, and historical deadline', () => {
    const version: ReportTemplateVersionRow = {
      id: 'ver-cf-2026',
      template_id: 'tpl-cf-2026',
      version_number: 1,
      academic_year: '2026',
      reporting_period: 'Annual Career Fair',
      event_name: 'CAREER FAIR 2026',
      event_theme: 'Preparing Talents for the Future of Work',
      instructions: 'Complete all sections.',
      default_due_at: '2026-11-11T12:00:00Z',
      is_historical_deadline: true,
      requires_declaration: true,
      declaration_text:
        'I declare that this report accurately reflects my participation and learning experiences during Career Fair 2026.',
      schema_definition: {},
      official_pdf_bucket: null,
      official_pdf_path: null,
      official_pdf_filename: 'CAREER FAIR (2026) REPORT TEMPLATE.pdf',
      published_at: '2026-10-01T00:00:00Z',
      published_by: null,
      created_at: '2026-10-01T00:00:00Z',
    };

    render(
      <CareerFairReportForm
        templateTitle="Career Fair Student Participation Report (2026)"
        version={version}
        submission={null}
        authorSnapshot={{
          student_name: 'Mariama Conteh',
          student_number: 'LUCT-SL-2026-0001',
          department_programme: 'BSc (Hons) Software Engineering with Multimedia',
          level_year: 'Year 3',
        }}
        formData={createDefaultCareerFairData()}
        declarationAccepted={false}
        electronicSignature=""
        canEdit={true}
        saving={false}
        submitting={false}
        dueAt="2026-11-11T12:00:00Z"
        onChangeData={() => {}}
        onChangeDeclaration={() => {}}
        onChangeSignature={() => {}}
        onSaveDraft={() => {}}
        onSubmit={(e) => e.preventDefault()}
        onPreview={() => {}}
        onDownloadBlankPdf={() => {}}
        onDownloadCompletedPdf={() => {}}
      />
    );

    const studentNameInput = screen.getAllByDisplayValue('Mariama Conteh')[0];
    expect(studentNameInput).toBeDisabled();
    expect(studentNameInput).toHaveAttribute('readonly');
    expect(screen.getByDisplayValue('LUCT-SL-2026-0001')).toBeDisabled();
    expect(
      screen.getByText(/I declare that this report accurately reflects my participation/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Wednesday, 11th November 2026 at 12:00 pm/i)
    ).toBeInTheDocument();
  });

  it('generates a valid A4 PDF document for a completed Career Fair submission without saving', async () => {
    const cf = createDefaultCareerFairData();
    cf.section_1_introduction = 'Career Fair 2026 bridged academic study with Sierra Leone tech employers.';
    cf.section_3_day_two.organisations_engaged[0].organisation_name = 'Orange Sierra Leone';
    cf.section_3_day_two.organisations_engaged[0].key_lesson_or_opportunity =
      'Software engineering graduate trainee track.';

    const doc = await generateOfficialReportPdf({
      template: {
        title: 'Career Fair Student Participation Report',
        category: 'CAREER_FAIR',
        code: 'career-fair-2026',
      },
      version: {
        version_number: 1,
        academic_year: '2026',
        event_name: 'CAREER FAIR 2026',
        event_theme: 'Preparing Talents for the Future of Work',
        declaration_text:
          'I declare that this report accurately reflects my participation and learning experiences during Career Fair 2026.',
        is_historical_deadline: true,
        default_due_at: '2026-11-11T12:00:00Z',
      },
      submission: {
        id: 'sub-test-1',
        template_version_id: 'ver-1',
        assignment_id: null,
        author_user_id: 'user-1',
        student_id: 'sp-1',
        supervisor_id: null,
        placement_id: null,
        academic_year: '2026',
        author_snapshot: {
          student_name: 'Mariama Conteh',
          student_number: 'LUCT-SL-2026-0001',
          department_programme: 'BSc Software Engineering',
          level_year: 'Year 3',
        },
        form_data: cf as unknown as Record<string, unknown>,
        status: 'ACCEPTED',
        version: 1,
        declaration_accepted: true,
        declaration_text_snapshot:
          'I declare that this report accurately reflects my participation and learning experiences during Career Fair 2026.',
        electronic_signature: 'Mariama Conteh',
        declared_at: '2026-11-10T10:15:00Z',
        declared_by_user_id: 'user-1',
        submitted_at: '2026-11-10T10:15:00Z',
        reviewed_at: null,
        created_at: '2026-11-10T10:00:00Z',
        updated_at: '2026-11-10T10:15:00Z',
      },
      saveFile: false,
    });

    const rawPdf = doc.output('datauristring');
    expect(rawPdf.startsWith('data:application/pdf')).toBe(true);
    const asciiPdf = doc.output();
    expect(asciiPdf).toContain('%PDF-');
    expect(asciiPdf).toContain('CAREER FAIR 2026');
  });
});
