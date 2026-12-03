import { describe, it, expect, beforeAll } from 'vitest';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
// @ts-expect-error -- ESM seed helper
import { seedDatabase, DEMO_PASSWORD } from '../../scripts/seed-demo.mjs';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY =
  process.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

let clientSeq = 0;

/**
 * Creates a fresh, isolated Supabase client using ONLY the public anon key
 * (never the service_role key) so every query and RPC runs under real PostgreSQL RLS.
 */
function createRoleClient(): SupabaseClient {
  clientSeq += 1;
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: `sb-test-role-client-${clientSeq}`,
    },
  });
}

const serviceAdmin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function signInAs(email: string, password = DEMO_PASSWORD): Promise<SupabaseClient> {
  const client = createRoleClient();
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) {
    throw new Error(`Failed to sign in as ${email}: ${error.message}`);
  }
  return client;
}

describe('Digital LEAP System — Class Management, Student Activation, RLS & 12-Step Workflow', () => {
  let seedContext: Awaited<ReturnType<typeof seedDatabase>>;

  beforeAll(async () => {
    seedContext = await seedDatabase({ resetPrimaryStudent: true });
  }, 30000);

  it('verifies end-to-end Class Management, Excel/CSV Import, Option A Invite Link, Option B Code, Recovery & RLS (Scenarios 1–11)', async () => {
    const anon = createRoleClient();
    const coordinatorClient = await signInAs('coordinator@limkokwing.edu.sl');
    const sup1Client = await signInAs('supervisor@limkokwing.edu.sl');
    const sup2Client = await signInAs('supervisor2@limkokwing.edu.sl');
    const uniqueSuffix = Date.now().toString().slice(-5);

    const { count: initialPlacementSupCount } = await serviceAdmin
      .from('supervisor_assignments')
      .select('id', { count: 'exact', head: true });

    // -------------------------------------------------------------------------
    // SCENARIO 1: Coordinator Creates Academic Class & Assigns Class Supervisor
    // (Must NOT create fake internship placement supervisor_assignments)
    // -------------------------------------------------------------------------
    const classCodeA = `BSE-TEST-${uniqueSuffix}`;
    const { data: classAId, error: classAErr } = await coordinatorClient.rpc(
      'coordinator_upsert_academic_class',
      {
        p_class_id: null,
        p_class_code: classCodeA,
        p_class_name: `BSc Software Engineering — Cohort ${uniqueSuffix}`,
        p_faculty: 'Faculty of Information & Communication Technology',
        p_department: 'Software Engineering & IT',
        p_programme: 'BSc (Hons) in Software Engineering with Multimedia',
        p_academic_level: 4,
        p_semester: 8,
        p_academic_year: '2025/2026',
        p_class_group: `Group-${uniqueSuffix}`,
        p_internship_eligible: true,
        p_status: 'ACTIVE',
      }
    );
    expect(classAErr).toBeNull();
    expect(classAId).toBeTruthy();

    // Duplicate class_code blocked cleanly
    const { error: dupClassErr } = await coordinatorClient.rpc(
      'coordinator_upsert_academic_class',
      {
        p_class_id: null,
        p_class_code: classCodeA,
        p_class_name: 'Duplicate Code Attempt',
        p_faculty: 'Faculty of ICT',
        p_department: 'SE',
        p_programme: 'BSc SE',
        p_academic_level: 4,
        p_semester: 8,
        p_academic_year: '2025/2026',
      }
    );
    expect(dupClassErr).toBeTruthy();

    // Assign sup1 to classA
    const { error: assignErr } = await coordinatorClient.rpc(
      'coordinator_assign_class_supervisor',
      {
        p_class_id: classAId,
        p_supervisor_id: seedContext.supervisors.sup1.id,
        p_replace_existing: true,
      }
    );
    expect(assignErr).toBeNull();

    // Verify class supervisor assignment did NOT create internship supervisor_assignments
    const { count: afterPlacementSupCount } = await serviceAdmin
      .from('supervisor_assignments')
      .select('id', { count: 'exact', head: true });
    expect(afterPlacementSupCount).toBe(initialPlacementSupCount);

    // Unassigned supervisor (sup2) cannot import class list into sup1's class
    const { error: unauthImportErr } = await sup2Client.rpc('supervisor_import_class_list', {
      p_class_id: classAId,
      p_file_name: 'unauth.csv',
      p_file_type: 'CSV',
      p_rows: [{ student_number: `LUCT-UNAUTH-${uniqueSuffix}`, full_name: 'Bad Actor' }],
    });
    expect(unauthImportErr).toBeTruthy();

    // -------------------------------------------------------------------------
    // SCENARIO 2: Supervisor Imports Class List (With + Without Personal Emails + Validation)
    // -------------------------------------------------------------------------
    const optAStudentId = `LUCT-A-${uniqueSuffix}`;
    const optAEmail = `mariama.conteh.${uniqueSuffix}@gmail.com`;
    const optBStudentId = `LUCT-B-${uniqueSuffix}`;
    const optBPersonalEmail = `ibrahim.kamara.${uniqueSuffix}@outlook.com`;
    const concurrentId = `LUCT-C-${uniqueSuffix}`;
    const concurrentEmail = `fatmata.sesay.${uniqueSuffix}@yahoo.com`;
    const stage1Id = `LUCT-P-${uniqueSuffix}`;
    const stage1Email = `pending.student.${uniqueSuffix}@gmail.com`;

    const { data: importRes, error: importErr } = await sup1Client.rpc(
      'supervisor_import_class_list',
      {
        p_class_id: classAId,
        p_file_name: `cohort-${uniqueSuffix}.xlsx`,
        p_file_type: 'XLSX',
        p_rows: [
          {
            row_number: 2,
            student_number: optAStudentId,
            full_name: 'Mariama K. Conteh',
            personal_email: optAEmail,
          },
          {
            row_number: 3,
            student_number: optBStudentId,
            full_name: 'Ibrahim S. Kamara',
            personal_email: '',
          },
          {
            row_number: 4,
            student_number: concurrentId,
            full_name: 'Fatmata J. Sesay',
            personal_email: concurrentEmail,
          },
          {
            row_number: 5,
            student_number: stage1Id,
            full_name: 'Mohamed L. Bangura',
            personal_email: stage1Email,
          },
          {
            row_number: 6,
            student_number: 'X',
            full_name: 'A',
            personal_email: 'invalid-email',
          },
        ],
      }
    );
    expect(importErr).toBeNull();
    const impSummary = importRes as {
      imported_count: number;
      error_count: number;
      skipped_count: number;
      status: string;
    };
    expect(impSummary.imported_count).toBe(4);
    expect(impSummary.error_count).toBe(1);
    expect(impSummary.status).toBe('PARTIAL');

    // Canonical identity reuse across academic years/classes without duplicate student_identities
    const classCodeB = `BSE-NEXT-${uniqueSuffix}`;
    const { data: classBId } = await coordinatorClient.rpc('coordinator_upsert_academic_class', {
      p_class_id: null,
      p_class_code: classCodeB,
      p_class_name: `BSc SE Semester Rollover ${uniqueSuffix}`,
      p_faculty: 'Faculty of Information & Communication Technology',
      p_department: 'Software Engineering & IT',
      p_programme: 'BSc (Hons) in Software Engineering with Multimedia',
      p_academic_level: 4,
      p_semester: 8,
      p_academic_year: '2026/2027',
      p_class_group: `GroupB-${uniqueSuffix}`,
    });
    await coordinatorClient.rpc('coordinator_assign_class_supervisor', {
      p_class_id: classBId,
      p_supervisor_id: seedContext.supervisors.sup1.id,
      p_replace_existing: true,
    });
    const { data: rolloverRes, error: rolloverErr } = await sup1Client.rpc(
      'supervisor_import_class_list',
      {
        p_class_id: classBId,
        p_file_name: 'rollover.csv',
        p_file_type: 'CSV',
        p_rows: [
          {
            row_number: 2,
            student_number: optAStudentId,
            full_name: 'Mariama K. Conteh',
            personal_email: optAEmail,
          },
        ],
      }
    );
    expect(rolloverErr).toBeNull();
    expect((rolloverRes as { imported_count: number }).imported_count).toBe(1);

    const { data: rosterA } = await sup1Client.rpc('get_class_roster_and_metrics', {
      p_class_id: classAId,
    });
    const rosterList = (rosterA as { roster: Array<{ student_identity_id: string; student_number: string }> }).roster;

    // Direct table SELECT queries under PostgreSQL RLS (verifies GRANT EXECUTE on private.is_class_supervisor & can_access_student_identity)
    const { data: sup1VisibleClasses, error: sup1ClsErr } = await sup1Client
      .from('academic_classes')
      .select('id, class_code')
      .eq('id', classAId);
    expect(sup1ClsErr).toBeNull();
    expect(sup1VisibleClasses?.length).toBe(1);

    const { data: sup2VisibleClasses, error: sup2ClsErr } = await sup2Client
      .from('academic_classes')
      .select('id')
      .eq('id', classAId);
    expect(sup2ClsErr).toBeNull();
    expect(sup2VisibleClasses || []).toHaveLength(0);

    const { data: sup1VisibleIdentities, error: sup1IdErr } = await sup1Client
      .from('student_identities')
      .select('id, student_number')
      .in(
        'student_number',
        [optAStudentId, optBStudentId]
      );
    expect(sup1IdErr).toBeNull();
    expect(sup1VisibleIdentities?.length).toBe(2);

    const { data: sup1VisibleImports, error: sup1ImpErr } = await sup1Client
      .from('class_list_imports')
      .select('id')
      .eq('class_id', classAId);
    expect(sup1ImpErr).toBeNull();
    expect(sup1VisibleImports?.length).toBe(1);
    const identityOptA = rosterList.find((r) => r.student_number === optAStudentId)!;
    const identityOptB = rosterList.find((r) => r.student_number === optBStudentId)!;
    const identityConc = rosterList.find((r) => r.student_number === concurrentId)!;
    const identityStage1 = rosterList.find((r) => r.student_number === stage1Id)!;

    // -------------------------------------------------------------------------
    // SCENARIO 3 & 4: Option A (Invite Link with Personal Gmail) & Negative Security Checks
    // -------------------------------------------------------------------------
    const { data: invitePayload, error: inviteErr } = await sup1Client.rpc(
      'supervisor_issue_student_activation',
      {
        p_student_identity_id: identityOptA.student_identity_id,
        p_class_id: classAId,
        p_mode: 'INVITATION_LINK',
        p_expiry_hours: 168,
      }
    );
    expect(inviteErr).toBeNull();
    const inviteSecret = (invitePayload as { secret_once: string }).secret_once;
    expect(inviteSecret).toBeTruthy();

    // Generic error when Student ID, Email, or Secret are invalid (no enumeration)
    const { data: badIdCheck } = await anon.rpc('verify_student_activation_candidate', {
      p_student_number: 'LUCT-NOPE-9999',
      p_email: 'nobody@gmail.com',
      p_activation_secret: inviteSecret,
    });
    const { data: badEmailCheck } = await anon.rpc('verify_student_activation_candidate', {
      p_student_number: optAStudentId,
      p_email: 'wrong.person@gmail.com',
      p_activation_secret: inviteSecret,
    });
    const { data: badCodeCheck } = await anon.rpc('verify_student_activation_candidate', {
      p_student_number: optAStudentId,
      p_email: optAEmail,
      p_activation_secret: 'WRONG-SECRET-0000',
    });
    expect((badIdCheck as { ok: boolean; error: string }).ok).toBe(false);
    expect((badEmailCheck as { ok: boolean; error: string }).ok).toBe(false);
    expect((badCodeCheck as { ok: boolean; error: string }).ok).toBe(false);
    expect((badIdCheck as { error: string }).error).toBe((badEmailCheck as { error: string }).error);

    // Rate limiting lockout after 5 consecutive failures for the same Student ID
    const rlStudentId = `LUCT-RL-${uniqueSuffix}`;
    for (let i = 0; i < 6; i += 1) {
      const { data: rlRes } = await anon.rpc('verify_student_activation_candidate', {
        p_student_number: rlStudentId,
        p_email: 'ratelimit@gmail.com',
        p_activation_secret: 'BAD-CODE',
      });
      if (i === 5) {
        expect((rlRes as { rate_limited?: boolean }).rate_limited).toBe(true);
      }
    }

    // Valid Option A verification & account activation (spoofing role/gpa blocked!)
    const { data: validOptACheck } = await anon.rpc('verify_student_activation_candidate', {
      p_student_number: optAStudentId,
      p_email: optAEmail,
      p_activation_secret: inviteSecret,
    });
    expect((validOptACheck as { ok: boolean }).ok).toBe(true);

    const { data: signUpAData, error: signUpAErr } = await anon.auth.signUp({
      email: optAEmail,
      password: 'StudentSelfReg!2026',
      options: {
        data: {
          full_name: 'Client Spoofed Name',
          student_number: optAStudentId,
          activation_secret: inviteSecret,
          role: 'admin',
          faculty: 'Spoofed Faculty',
          gpa: 4.0,
        },
      },
    });
    expect(signUpAErr).toBeNull();
    expect(signUpAData.user).toBeTruthy();

    const newStudentClient = await signInAs(optAEmail, 'StudentSelfReg!2026');
    const { data: roleRows } = await newStudentClient
      .from('user_roles')
      .select('role')
      .eq('user_id', signUpAData.user!.id);
    expect(roleRows).toEqual([{ role: 'student' }]);

    // Verify authoritative class data & personal fields; verify student cannot mutate academic fields
    const { data: ctxData } = await newStudentClient.rpc('get_my_student_academic_context');
    const academicCtx = ctxData as {
      student_number: string;
      full_name: string;
      activation_status: string;
      faculty: string;
      programme: string;
    };
    expect(academicCtx.student_number).toBe(optAStudentId);
    expect(academicCtx.full_name).toBe('Mariama K. Conteh');
    expect(academicCtx.activation_status).toBe('VERIFIED');
    expect(academicCtx.programme).toBe('BSc (Hons) in Software Engineering with Multimedia');

    const { data: spRow } = await newStudentClient
      .from('student_profiles')
      .select('*')
      .eq('user_id', signUpAData.user!.id)
      .single();
    expect(spRow?.student_identity_id).toBe(identityOptA.student_identity_id);

    const { error: tamperErr } = await newStudentClient
      .from('student_profiles')
      .update({ gpa: 4.0 })
      .eq('id', spRow!.id);
    expect(tamperErr).toBeTruthy();

    // Update personal profile (residential address + career interests) and CV metadata
    const { error: profUpdateErr } = await newStudentClient.rpc('update_my_profile', {
      p_full_name: 'Mariama K. Conteh',
      p_phone: '+232 76 778899',
      p_skills: 'SQL, TypeScript, Business Process Modelling, ERP Systems',
      p_emergency_contact: 'Alhaji Conteh (+232 76 998877)',
      p_residential_address: '14 Wilkinson Road, Freetown',
      p_career_interests: 'FinTech Systems & Software Engineering',
    });
    expect(profUpdateErr).toBeNull();

    const { error: cvRpcErr } = await newStudentClient.rpc('update_my_student_cv', {
      p_storage_path: `${signUpAData.user!.id}/cv-test.pdf`,
      p_file_name: 'Mariama-Conteh-CV.pdf',
    });
    expect(cvRpcErr).toBeNull();

    // Reusing consumed invite secret or claiming same Student ID must fail!
    const { data: reuseCheck } = await anon.rpc('verify_student_activation_candidate', {
      p_student_number: optAStudentId,
      p_email: optAEmail,
      p_activation_secret: inviteSecret,
    });
    expect((reuseCheck as { ok: boolean }).ok).toBe(false);

    // -------------------------------------------------------------------------
    // SCENARIO 5 & 6: Option B (One-Time Code When Class List Email Was Blank -> Personal Outlook)
    // Plus Concurrent SignUp Protection
    // -------------------------------------------------------------------------
    const { data: codePayload, error: codeErr } = await sup1Client.rpc(
      'supervisor_issue_student_activation',
      {
        p_student_identity_id: identityOptB.student_identity_id,
        p_class_id: classAId,
        p_mode: 'ACTIVATION_CODE',
        p_expiry_hours: 168,
      }
    );
    expect(codeErr).toBeNull();
    const oneTimeCode = (codePayload as { secret_once: string }).secret_once;
    expect(oneTimeCode.startsWith('LEAP-')).toBe(true);

    const { data: optBCheck } = await anon.rpc('verify_student_activation_candidate', {
      p_student_number: optBStudentId,
      p_email: optBPersonalEmail,
      p_activation_secret: oneTimeCode,
    });
    expect((optBCheck as { ok: boolean }).ok).toBe(true);

    const { error: signUpBErr } = await anon.auth.signUp({
      email: optBPersonalEmail,
      password: 'OutlookStudent!2026',
      options: {
        data: {
          student_number: optBStudentId,
          activation_secret: oneTimeCode,
        },
      },
    });
    expect(signUpBErr).toBeNull();

    // Verify Option B student can reset password via updateUser and sign in again
    const optBClient = await signInAs(optBPersonalEmail, 'OutlookStudent!2026');
    const { error: pwResetErr } = await optBClient.auth.updateUser({
      password: 'RecoveredPassword!2026',
    });
    expect(pwResetErr).toBeNull();
    const recoveredClient = await signInAs(optBPersonalEmail, 'RecoveredPassword!2026');
    const { data: recoveredCtx } = await recoveredClient.rpc('get_my_student_academic_context');
    expect((recoveredCtx as { student_number: string }).student_number).toBe(optBStudentId);

    // Concurrent signup protection on single-use Option B code
    const { data: concCodeRes } = await sup1Client.rpc('supervisor_issue_student_activation', {
      p_student_identity_id: identityConc.student_identity_id,
      p_class_id: classAId,
      p_mode: 'ACTIVATION_CODE',
    });
    const concSecret = (concCodeRes as { secret_once: string }).secret_once;
    const [conc1, conc2] = await Promise.all([
      anon.auth.signUp({
        email: concurrentEmail,
        password: 'Concurrent!2026',
        options: { data: { student_number: concurrentId, activation_secret: concSecret } },
      }),
      anon.auth.signUp({
        email: concurrentEmail,
        password: 'Concurrent!2026',
        options: { data: { student_number: concurrentId, activation_secret: concSecret } },
      }),
    ]);
    expect([conc1, conc2].filter((r) => !r.error && r.data?.user).length).toBeGreaterThanOrEqual(1);
    const { data: concProfiles } = await serviceAdmin
      .from('student_profiles')
      .select('*')
      .eq('student_number', concurrentId);
    expect(concProfiles).toHaveLength(1);

    // -------------------------------------------------------------------------
    // SCENARIO 7 & 8: Pending Email Verification -> Confirmed Activation & Email Change Sync
    // -------------------------------------------------------------------------
    const { data: st1CodeRes } = await sup1Client.rpc('supervisor_issue_student_activation', {
      p_student_identity_id: identityStage1.student_identity_id,
      p_class_id: classAId,
      p_mode: 'INVITATION_LINK',
    });
    const st1Secret = (st1CodeRes as { secret_once: string }).secret_once;

    const { data: pendingAuthData, error: pendingAuthErr } =
      await serviceAdmin.auth.admin.createUser({
        email: stage1Email,
        password: 'PendingStudent!2026',
        email_confirm: false,
        user_metadata: {
          student_number: stage1Id,
          activation_secret: st1Secret,
        },
      });
    expect(pendingAuthErr).toBeNull();
    const pendingUserId = pendingAuthData.user!.id;

    const { data: pendingProf } = await serviceAdmin
      .from('profiles')
      .select('is_active')
      .eq('id', pendingUserId)
      .single();
    expect(pendingProf?.is_active).toBe(false);

    const { data: pendingSp } = await serviceAdmin
      .from('student_profiles')
      .select('*')
      .eq('user_id', pendingUserId);
    expect(pendingSp || []).toHaveLength(0);

    // Confirm email -> fires on_auth_user_email_confirmed -> activates account
    const { error: confirmErr } = await serviceAdmin.auth.admin.updateUserById(pendingUserId, {
      email_confirm: true,
    });
    expect(confirmErr).toBeNull();

    const confirmedStudentClient = await signInAs(stage1Email, 'PendingStudent!2026');
    const { data: confirmedSp } = await confirmedStudentClient
      .from('student_profiles')
      .select('student_number, student_identity_id')
      .eq('user_id', pendingUserId)
      .single();
    expect(confirmedSp?.student_number).toBe(stage1Id);
    expect(confirmedSp?.student_identity_id).toBe(identityStage1.student_identity_id);

    // Email change synchronization trigger (on_auth_user_email_updated)
    const updatedPersonalEmail = `mohamed.updated.${uniqueSuffix}@gmail.com`;
    await serviceAdmin.auth.admin.updateUserById(pendingUserId, {
      email: updatedPersonalEmail,
    });
    const { data: syncedProf } = await serviceAdmin
      .from('profiles')
      .select('email')
      .eq('id', pendingUserId)
      .single();
    const { data: syncedIdentity } = await serviceAdmin
      .from('student_identities')
      .select('personal_email')
      .eq('id', identityStage1.student_identity_id)
      .single();
    expect(syncedProf?.email).toBe(updatedPersonalEmail);
    expect(syncedIdentity?.personal_email).toBe(updatedPersonalEmail);

    // -------------------------------------------------------------------------
    // SCENARIO 10 & 11: Newly Registered Student Submits Application (DRAFT -> SUBMITTED)
    // and ONLY Coordinator Can Review and Approve (UNDER_REVIEW -> APPROVED)
    // -------------------------------------------------------------------------
    const { data: initialApps } = await newStudentClient
      .from('internship_applications')
      .select('*');
    expect(initialApps || []).toHaveLength(0);

    const { data: newAppId, error: newAppDraftErr } = await newStudentClient.rpc(
      'student_save_application',
      {
        p_application_id: null,
        p_academic_year: '2025/2026',
        p_preferred_industry: 'Financial Information Systems',
        p_preferred_organization_id: null,
        p_motivation:
          'I am applying for the Digital LEAP internship to apply my Software Engineering, SQL analytics, and enterprise systems coursework to live operations in Freetown.',
        p_relevant_skills: 'SQL, TypeScript, Business Process Modelling, ERP Systems',
        p_preferred_start_date: '2026-12-01',
        p_preferred_end_date: '2027-02-28',
        p_preferred_host_organization: 'Sierra Leone Commercial Bank (SLCB)',
        p_preference_reason: 'Interest in enterprise banking systems.',
      }
    );
    expect(newAppDraftErr).toBeNull();
    expect(newAppId).toBeTruthy();

    const { error: newAppSubmitErr } = await newStudentClient.rpc('student_submit_application', {
      p_application_id: newAppId,
    });
    expect(newAppSubmitErr).toBeNull();

    const { error: studentApproveAttempt } = await newStudentClient.rpc(
      'coordinator_decide_application',
      {
        p_application_id: newAppId,
        p_decision: 'APPROVED',
        p_comment: 'Trying to self-approve',
      }
    );
    expect(studentApproveAttempt).toBeTruthy();

    const { error: coordStartErr } = await coordinatorClient.rpc('coordinator_start_review', {
      p_application_id: newAppId,
    });
    expect(coordStartErr).toBeNull();

    const { error: coordDecideErr } = await coordinatorClient.rpc(
      'coordinator_decide_application',
      {
        p_application_id: newAppId,
        p_decision: 'APPROVED',
        p_comment: 'Verified class list enrolment & academic standing. Approved.',
      }
    );
    expect(coordDecideErr).toBeNull();
  }, 45000);

  it('allows System Administrator to provision staff accounts with one-time password setup links and staff can log in', async () => {
    const adminClient = await signInAs('admin@limkokwing.edu.sl');
    const uniqueSuffix = Date.now();
    const staffEmail = `coord.prov.${uniqueSuffix}@limkokwing.edu.sl`;

    // 1. Provision new LEAP Coordinator account (no plaintext password passed)
    const { data: provData, error: provErr } = await adminClient.rpc(
      'admin_provision_staff_account',
      {
        p_email: staffEmail,
        p_full_name: 'Dr. Zainab Mansaray',
        p_role: 'coordinator',
        p_phone: '+232 76 800900',
      }
    );
    expect(provErr).toBeNull();
    const result = provData as {
      user_id: string;
      email: string;
      role: string;
      invitation_token: string;
      setup_path: string;
    };
    expect(result.email).toBe(staffEmail);
    expect(result.role).toBe('coordinator');
    expect(result.invitation_token).toBeTruthy();

    // 2. Staff completes password setup using one-time invitation token
    const anon = createRoleClient();
    const { error: setupErr } = await anon.rpc('complete_staff_password_setup', {
      p_token: result.invitation_token,
      p_password: 'ProvisionedStaff!2026',
    });
    expect(setupErr).toBeNull();

    // Reusing the one-time token must fail
    const { error: reuseErr } = await anon.rpc('complete_staff_password_setup', {
      p_token: result.invitation_token,
      p_password: 'AnotherPassword!2026',
    });
    expect(reuseErr).toBeTruthy();

    // 3. Provisioned staff logs in through the normal login process and has the coordinator role
    const staffClient = await signInAs(staffEmail, 'ProvisionedStaff!2026');
    const { data: hasCoord } = await staffClient.rpc('current_user_has_role', {
      p_role: 'coordinator',
    });
    expect(hasCoord).toBe(true);
  });

  it('rejects invalid credentials, preserves existing student accounts (Scenario 9), and prevents privilege self-escalation', async () => {
    const anon = createRoleClient();
    const { error: badLogin } = await anon.auth.signInWithPassword({
      email: 'student@limkokwing.edu.sl',
      password: 'WrongPassword123!',
    });
    expect(badLogin).toBeTruthy();

    const studentClient = await signInAs('student@limkokwing.edu.sl');
    const student2Client = await signInAs('kadiatu.bangura@student.limkokwing.edu.sl');
    const student3Client = await signInAs('samuel.koroma@student.limkokwing.edu.sl');
    const student4Client = await signInAs('aminata.jalloh@student.limkokwing.edu.sl');

    // Scenario 9: Verify all 4 existing seeded students remain active with verified student_identity_id & class enrolments
    for (const client of [studentClient, student2Client, student3Client, student4Client]) {
      const { data: sp } = await client
        .from('student_profiles')
        .select('student_number, year_of_study, semester, student_identity_id')
        .single();
      expect(sp?.year_of_study).toBe(4);
      expect(sp?.semester).toBe(8);
      expect(sp?.student_identity_id).toBeTruthy();

      const { data: ctx } = await client.rpc('get_my_student_academic_context');
      expect((ctx as { activation_status: string; current_class: unknown }).activation_status).toBe(
        'VERIFIED'
      );
      expect((ctx as { current_class: unknown }).current_class).toBeTruthy();
    }

    // Student cannot grant themselves admin role via table insert or admin RPC
    const { error: directRoleErr } = await studentClient.from('user_roles').insert({
      user_id: seedContext.users.studentUser.id,
      role: 'admin',
    });
    expect(directRoleErr).toBeTruthy();

    const { error: rpcRoleErr } = await studentClient.rpc('admin_grant_role', {
      p_user_id: seedContext.users.studentUser.id,
      p_role: 'admin',
    });
    expect(rpcRoleErr).toBeTruthy();

    // Student cannot read audit_logs (RLS returns empty set)
    const { data: studentAuditRows } = await studentClient.from('audit_logs').select('*');
    expect(studentAuditRows || []).toHaveLength(0);
  });

  it('enforces cross-role RLS isolation for Academic Supervisors, Host Organizations, and Management', async () => {
    const sup1Client = await signInAs('supervisor@limkokwing.edu.sl');
    const { data: sup1Placements } = await sup1Client.from('placements').select('*');
    const seesSamuel = (sup1Placements || []).some(
      (p) => p.student_id === seedContext.students.sp3.id
    );
    expect(seesSamuel).toBe(false);

    const host1Client = await signInAs('host@slcb.sl');
    const { data: host1Placements } = await host1Client.from('placements').select('*');
    const seesOtherOrg = (host1Placements || []).some(
      (p) => p.organization_id !== seedContext.orgs.slcb.id
    );
    expect(seesOtherOrg).toBe(false);

    const mgmtClient = await signInAs('management@limkokwing.edu.sl');
    const { error: mgmtAdminErr } = await mgmtClient.rpc('admin_set_user_active', {
      p_user_id: seedContext.users.studentUser.id,
      p_is_active: false,
    });
    expect(mgmtAdminErr).toBeTruthy();
  });

  it('executes the complete 12-step end-to-end demonstration workflow with free-text preferred host organization and independent placement assignment', async () => {
    const studentClient = await signInAs('student@limkokwing.edu.sl');
    const coordinatorClient = await signInAs('coordinator@limkokwing.edu.sl');
    const supervisorClient = await signInAs('supervisor@limkokwing.edu.sl');
    const hostClient = await signInAs('host@slcb.sl');
    const managementClient = await signInAs('management@limkokwing.edu.sl');
    const adminClient = await signInAs('admin@limkokwing.edu.sl');

    const { data: statsBefore } = await managementClient.rpc('get_management_statistics');
    const completedBefore = (statsBefore as { completed_internships: number })
      .completed_internships;

    // -------------------------------------------------------------------------
    // STEP 1: Student logs in, enters free-text preferred host organization + reason, and submits
    // -------------------------------------------------------------------------
    const { data: appId, error: saveDraftErr } = await studentClient.rpc(
      'student_save_application',
      {
        p_application_id: null,
        p_academic_year: '2026/2027',
        p_preferred_industry: 'Public Health Informatics & FinTech',
        p_preferred_organization_id: null,
        p_motivation:
          'I am applying for the LEAP internship to apply my software engineering and PostgreSQL database skills to enterprise digital systems in Freetown.',
        p_relevant_skills: 'React, TypeScript, PostgreSQL, REST APIs, Git',
        p_preferred_start_date: '2026-12-01',
        p_preferred_end_date: '2027-02-28',
        p_preferred_host_organization: 'Ministry of Health & Sanitation, Sierra Leone',
        p_preference_reason:
          'I want to gain experience building national health information portals and digital payment integrations.',
      }
    );
    expect(saveDraftErr).toBeNull();
    expect(appId).toBeTruthy();

    // Verify preferred_host_organization and preference_reason are stored in applications view
    const { data: savedAppRow } = await studentClient
      .from('applications')
      .select('preferred_host_organization, preference_reason')
      .eq('id', appId)
      .single();
    expect(savedAppRow?.preferred_host_organization).toBe(
      'Ministry of Health & Sanitation, Sierra Leone'
    );
    expect(savedAppRow?.preference_reason).toContain('national health information portals');

    const { error: submitAppErr } = await studentClient.rpc('student_submit_application', {
      p_application_id: appId,
    });
    expect(submitAppErr).toBeNull();

    // -------------------------------------------------------------------------
    // STEP 2: Coordinator reviews student's preference and approves application
    // -------------------------------------------------------------------------
    const { data: coordViewApp } = await coordinatorClient
      .from('internship_applications')
      .select('preferred_host_organization, preference_reason')
      .eq('id', appId)
      .single();
    expect(coordViewApp?.preferred_host_organization).toBe(
      'Ministry of Health & Sanitation, Sierra Leone'
    );

    await coordinatorClient.rpc('coordinator_start_review', { p_application_id: appId });
    const { error: approveErr } = await coordinatorClient.rpc(
      'coordinator_decide_application',
      {
        p_application_id: appId,
        p_decision: 'APPROVED',
        p_comment: 'Academic eligibility verified (Year 4 Sem 8, GPA 3.65). Approved.',
      }
    );
    expect(approveErr).toBeNull();

    // -------------------------------------------------------------------------
    // STEP 3: Coordinator assigns actual placement independently (SLCB)
    // -------------------------------------------------------------------------
    const { data: placementId, error: createPlErr } = await coordinatorClient.rpc(
      'coordinator_create_placement',
      {
        p_application_id: appId,
        p_opportunity_id: seedContext.opportunities.oppSlcb.id,
        p_start_date: '2026-12-01',
        p_end_date: '2027-02-28',
      }
    );
    expect(createPlErr).toBeNull();
    expect(placementId).toBeTruthy();

    // -------------------------------------------------------------------------
    // STEP 4: Coordinator assigns Academic Supervisor; Host confirms; Coordinator activates
    // -------------------------------------------------------------------------
    const { error: assignSupErr } = await coordinatorClient.rpc(
      'coordinator_assign_supervisor',
      {
        p_placement_id: placementId,
        p_supervisor_id: seedContext.supervisors.sup1.id,
      }
    );
    expect(assignSupErr).toBeNull();

    const { error: hostConfirmErr } = await hostClient.rpc('host_respond_placement', {
      p_placement_id: placementId,
      p_accept: true,
      p_note: 'Confirmed by SLCB Digital Banking team under Amadu Mansaray.',
    });
    expect(hostConfirmErr).toBeNull();

    const { error: activateErr } = await coordinatorClient.rpc(
      'coordinator_activate_placement',
      {
        p_placement_id: placementId,
      }
    );
    expect(activateErr).toBeNull();

    // -------------------------------------------------------------------------
    // STEP 5: Student views active placement and submits a progress report
    // -------------------------------------------------------------------------
    const { data: reportId, error: saveRepErr } = await studentClient.rpc(
      'student_save_report',
      {
        p_report_id: null,
        p_period_start: '2026-12-01',
        p_period_end: '2026-12-15',
        p_hours_worked: 80,
        p_activities:
          'Completed SLCB engineering onboarding, configured local PostgreSQL test schemas, and built customer self-service transaction filter components.',
        p_learning_outcomes:
          'Learned banking security compliance, PostgreSQL indexing, and React Hook Form validation.',
        p_challenges: 'Aligning test dataset timestamps with local Leone currency formatting.',
        p_next_steps: 'Implement automated integration tests for the self-service portal.',
      }
    );
    expect(saveRepErr).toBeNull();

    const { error: subRepErr } = await studentClient.rpc('student_submit_report', {
      p_report_id: reportId,
    });
    expect(subRepErr).toBeNull();

    // -------------------------------------------------------------------------
    // STEP 6: Supervisor reviews the report and provides feedback
    // -------------------------------------------------------------------------
    await supervisorClient.rpc('supervisor_start_report_review', { p_report_id: reportId });
    const { error: acceptRepErr } = await supervisorClient.rpc('supervisor_review_report', {
      p_report_id: reportId,
      p_decision: 'ACCEPTED',
      p_comments: 'Well-documented engineering activities and clear learning outcomes.',
    });
    expect(acceptRepErr).toBeNull();

    // -------------------------------------------------------------------------
    // STEP 7: Host organization submits an evaluation
    // -------------------------------------------------------------------------
    const { error: evalErr } = await hostClient.rpc('host_submit_evaluation', {
      p_placement_id: placementId,
      p_punctuality: 5,
      p_professionalism: 5,
      p_technical_skills: 5,
      p_communication: 4,
      p_teamwork: 5,
      p_initiative: 5,
      p_strengths: 'Strong software engineering discipline and proactive problem-solving.',
      p_improvements: 'Continue expanding domain knowledge in core banking settlements.',
      p_recommend: true,
    });
    expect(evalErr).toBeNull();

    // -------------------------------------------------------------------------
    // STEP 8 & 9: Academic staff record and finalize assessment
    // -------------------------------------------------------------------------
    const { error: recAssErr } = await supervisorClient.rpc('staff_record_assessment', {
      p_placement_id: placementId,
      p_supervisor_score: 90,
      p_report_score: 92,
      p_comments: 'Excellent logbook documentation, workplace conduct, and technical delivery.',
    });
    expect(recAssErr).toBeNull();

    const { data: finData, error: finErr } = await supervisorClient.rpc(
      'staff_finalize_assessment',
      {
        p_placement_id: placementId,
      }
    );
    expect(finErr).toBeNull();
    expect((finData as { outcome: string }).outcome).toBe('COMPLETED');

    // -------------------------------------------------------------------------
    // STEP 10, 11 & 12: Student completion, Management stats, Admin audit logs
    // -------------------------------------------------------------------------
    const { data: studentComp } = await studentClient
      .from('completion_records')
      .select('*')
      .eq('placement_id', placementId)
      .single();
    expect(studentComp?.status).toBe('COMPLETED');

    const { data: statsAfter } = await managementClient.rpc('get_management_statistics');
    const completedAfter = (statsAfter as { completed_internships: number })
      .completed_internships;
    expect(completedAfter).toBe(completedBefore + 1);

    const { data: auditRows } = await adminClient
      .from('audit_logs')
      .select('action')
      .order('created_at', { ascending: false })
      .limit(80);
    const actions = new Set((auditRows || []).map((r) => r.action));
    expect(actions.has('STUDENT_ACCOUNT_ACTIVATED')).toBe(true);
    expect(actions.has('CLASS_LIST_IMPORTED')).toBe(true);
    expect(actions.has('STUDENT_ACTIVATION_ISSUED')).toBe(true);
    expect(actions.has('ACADEMIC_CLASS_CREATED')).toBe(true);
    expect(actions.has('STAFF_ACCOUNT_PROVISIONED')).toBe(true);
    expect(actions.has('STAFF_PASSWORD_SETUP_COMPLETED')).toBe(true);
    expect(actions.has('COMPLETION_COMPLETED')).toBe(true);
  }, 30000);

  it('verifies Official Report Templates, Career Fair 2026, Supervisor Reports, Versioning, and Cross-Role RLS', async () => {
    const studentClient = await signInAs('student@limkokwing.edu.sl');
    const student2Client = await signInAs('kadiatu.bangura@student.limkokwing.edu.sl');
    const coordinatorClient = await signInAs('coordinator@limkokwing.edu.sl');
    const supervisorClient = await signInAs('supervisor@limkokwing.edu.sl');
    const supervisor2Client = await signInAs('supervisor2@limkokwing.edu.sl');
    const hostClient = await signInAs('host@slcb.sl');
    const managementClient = await signInAs('management@limkokwing.edu.sl');

    // 1. Fetch seeded Career Fair 2026 template & assignment (historical deadline non-blocking)
    const { data: cfTemplate, error: cfTplErr } = await studentClient
      .from('report_templates')
      .select('id, current_version_id, status, category')
      .eq('category', 'CAREER_FAIR')
      .single();
    expect(cfTplErr).toBeNull();
    expect(cfTemplate?.status).toBe('PUBLISHED');
    expect(cfTemplate?.current_version_id).toBeTruthy();

    const { data: cfAssign } = await studentClient
      .from('report_assignments')
      .select('id, template_version_id, due_at')
      .eq('template_version_id', cfTemplate!.current_version_id!)
      .maybeSingle();
    expect(cfAssign).toBeTruthy();

    // 2. Save incomplete Career Fair draft -> validation must block premature submission
    const { data: draftSubId, error: draftErr } = await studentClient.rpc(
      'student_save_report_submission',
      {
        p_submission_id: null,
        p_template_version_id: cfTemplate!.current_version_id,
        p_assignment_id: cfAssign?.id || null,
        p_placement_id: null,
        p_form_data: {
          section_1_introduction: 'Draft only',
        },
        p_declaration_accepted: false,
        p_electronic_signature: null,
      }
    );
    expect(draftErr).toBeNull();
    expect(draftSubId).toBeTruthy();

    const { error: badSubmitErr } = await studentClient.rpc(
      'student_submit_report_submission',
      {
        p_submission_id: draftSubId,
        p_declaration_accepted: false,
        p_electronic_signature: '',
      }
    );
    expect(badSubmitErr).not.toBeNull();

    // 3. Complete valid Career Fair 2026 payload + declaration + signature + submit
    const fullCfPayload = {
      section_1_introduction:
        'Career Fair 2026 introduced industry expectations and graduate internship pipelines across Sierra Leone.',
      section_2_day_one: {
        cv_cover_letter: 'Refined my technical CV around verifiable software project outcomes.',
        interview_skills: 'Practiced STAR behavioural framing and whiteboard system design.',
        linkedin_networking: 'Updated headline, summary, and industry connection outreach.',
        employability_impact: 'Increased confidence for structured technical recruitment.',
      },
      section_3_day_two: {
        opening_and_panel_lessons:
          'Industry leaders emphasized reliability, ethical AI practices, and practical communication.',
        booth_interactions:
          'Spoke with engineering leads at Orange SL, Africell, and Rokel Commercial Bank.',
        organisations_engaged: [
          {
            row_number: 1,
            organisation_name: 'Orange Sierra Leone',
            key_lesson_or_opportunity: 'Graduate engineering internship cohort and cloud training.',
          },
          {
            row_number: 2,
            organisation_name: 'Rokel Commercial Bank',
            key_lesson_or_opportunity: 'FinTech API integration and QA compliance roles.',
          },
          { row_number: 3, organisation_name: '', key_lesson_or_opportunity: '' },
          { row_number: 4, organisation_name: '', key_lesson_or_opportunity: '' },
          { row_number: 5, organisation_name: '', key_lesson_or_opportunity: '' },
        ],
      },
      section_4_action_plan: {
        major_lessons: 'Continuous portfolio iteration and domain networking determine readiness.',
        actions: [
          {
            action_key: 'improve_cv_interview',
            action_label: 'Improve CV and interview skills',
            target_date: '2026-11-25',
          },
          {
            action_key: 'develop_digital_skills',
            action_label: 'Develop digital/professional skills',
            target_date: '2026-12-10',
          },
          {
            action_key: 'pursue_internships',
            action_label: 'Pursue internships and networking',
            target_date: '2027-01-15',
          },
        ],
      },
      section_5_challenges_recommendations: {
        challenges: 'High queue volume at employer booths during peak midday hours.',
        recommendations: 'Introduce scheduled digital booth Q&A slots.',
      },
      section_6_conclusion:
        'Career Fair 2026 clarified my goal to pursue full-stack cloud engineering.',
    };

    const { error: saveFullErr } = await studentClient.rpc('student_save_report_submission', {
      p_submission_id: draftSubId,
      p_template_version_id: cfTemplate!.current_version_id,
      p_assignment_id: cfAssign?.id || null,
      p_placement_id: null,
      p_form_data: fullCfPayload,
      p_declaration_accepted: true,
      p_electronic_signature: 'Mohamed Kamara',
    });
    expect(saveFullErr).toBeNull();

    const { error: submitOkErr } = await studentClient.rpc(
      'student_submit_report_submission',
      {
        p_submission_id: draftSubId,
        p_declaration_accepted: true,
        p_electronic_signature: 'Mohamed Kamara',
      }
    );
    expect(submitOkErr).toBeNull();

    const { data: submittedRow } = await studentClient
      .from('report_submissions')
      .select('*')
      .eq('id', draftSubId)
      .single();
    expect(submittedRow?.status).toBe('SUBMITTED');
    expect(submittedRow?.declaration_accepted).toBe(true);
    expect(submittedRow?.declared_at).toBeTruthy();
    expect(
      (submittedRow?.author_snapshot as Record<string, unknown>)?.student_number
    ).toBeTruthy();

    // 4. Cross-role RLS verification
    const { data: s2Read } = await student2Client
      .from('report_submissions')
      .select('id')
      .eq('id', draftSubId);
    expect(s2Read).toEqual([]);

    const { data: hostRead } = await hostClient
      .from('report_submissions')
      .select('id')
      .eq('id', draftSubId);
    expect(hostRead).toEqual([]);

    const { error: studentCreateTplErr } = await studentClient.rpc(
      'coordinator_upsert_report_template',
      {
        p_template_id: null,
        p_code: 'unauthorized-stu-tpl',
        p_category: 'CUSTOM',
        p_audience: 'STUDENT',
        p_title: 'Blocked',
        p_publish: true,
      }
    );
    expect(studentCreateTplErr).not.toBeNull();

    // 5. Coordinator Review -> Correction Required -> Resubmit -> Accept & Lock
    const { error: startRevErr } = await coordinatorClient.rpc(
      'reviewer_start_report_submission_review',
      { p_submission_id: draftSubId }
    );
    expect(startRevErr).toBeNull();

    const { error: reqCorrErr } = await coordinatorClient.rpc(
      'reviewer_decide_report_submission',
      {
        p_submission_id: draftSubId,
        p_decision: 'CORRECTION_REQUIRED',
        p_comments: 'Add a third employer interaction entry in Section 3.0.',
      }
    );
    expect(reqCorrErr).toBeNull();

    fullCfPayload.section_3_day_two.organisations_engaged[2] = {
      row_number: 3,
      organisation_name: 'Africell Sierra Leone',
      key_lesson_or_opportunity: 'Telecom network monitoring internship.',
    };
    const { error: resubmitSaveErr } = await studentClient.rpc(
      'student_save_report_submission',
      {
        p_submission_id: draftSubId,
        p_template_version_id: cfTemplate!.current_version_id,
        p_assignment_id: cfAssign?.id || null,
        p_placement_id: null,
        p_form_data: fullCfPayload,
        p_declaration_accepted: true,
        p_electronic_signature: 'Mohamed Kamara',
      }
    );
    expect(resubmitSaveErr).toBeNull();

    const { error: resubmitErr } = await studentClient.rpc(
      'student_submit_report_submission',
      {
        p_submission_id: draftSubId,
        p_declaration_accepted: true,
        p_electronic_signature: 'Mohamed Kamara',
      }
    );
    expect(resubmitErr).toBeNull();

    const { error: acceptErr } = await coordinatorClient.rpc(
      'reviewer_decide_report_submission',
      {
        p_submission_id: draftSubId,
        p_decision: 'ACCEPTED',
        p_comments: 'Comprehensive Career Fair 2026 submission accepted.',
      }
    );
    expect(acceptErr).toBeNull();

    // Accepted lock prevents further student edits
    const { error: lockedEditErr } = await studentClient.rpc(
      'student_save_report_submission',
      {
        p_submission_id: draftSubId,
        p_template_version_id: cfTemplate!.current_version_id,
        p_assignment_id: cfAssign?.id || null,
        p_placement_id: null,
        p_form_data: fullCfPayload,
        p_declaration_accepted: true,
        p_electronic_signature: 'Mohamed Kamara',
      }
    );
    expect(lockedEditErr).not.toBeNull();

    // 6. Template Versioning Isolation & Archiving (isolated versioned template)
    const { data: verTplV1, error: verTplV1Err } = await coordinatorClient.rpc(
      'coordinator_upsert_report_template',
      {
        p_template_id: null,
        p_code: `version-test-${Date.now()}`,
        p_category: 'STUDENT_INTERNSHIP',
        p_audience: 'STUDENT',
        p_title: 'Version Isolation Test Template v1',
        p_academic_year: '2026/2027',
        p_requires_declaration: true,
        p_declaration_text: 'I confirm version v1.',
        p_publish: true,
      }
    );
    expect(verTplV1Err).toBeNull();
    const vtId = (verTplV1 as { template_id: string }).template_id;
    const vtV1Id = (verTplV1 as { version_id: string }).version_id;

    const { data: v1SubId, error: v1SubErr } = await studentClient.rpc(
      'student_save_report_submission',
      {
        p_submission_id: null,
        p_template_version_id: vtV1Id,
        p_assignment_id: null,
        p_placement_id: null,
        p_form_data: {
          executive_summary: 'Summary v1',
          projects_and_skills: 'Skills v1',
          conclusion_and_recommendations: 'Conclusion v1',
        },
        p_declaration_accepted: true,
        p_electronic_signature: 'Madi A. Sesay',
      }
    );
    expect(v1SubErr).toBeNull();
    const { error: v1SubmitErr } = await studentClient.rpc(
      'student_submit_report_submission',
      {
        p_submission_id: v1SubId,
        p_declaration_accepted: true,
        p_electronic_signature: 'Madi A. Sesay',
      }
    );
    expect(v1SubmitErr).toBeNull();

    const { data: v2Result, error: v2Err } = await coordinatorClient.rpc(
      'coordinator_upsert_report_template',
      {
        p_template_id: vtId,
        p_title: 'Version Isolation Test Template v2',
        p_academic_year: '2026/2027',
        p_requires_declaration: true,
        p_declaration_text: 'I confirm version v2.',
        p_publish: true,
      }
    );
    expect(v2Err).toBeNull();
    expect((v2Result as { version_number: number }).version_number).toBe(2);

    // Existing submission remains bound to original version v1
    const { data: stillBoundSub } = await studentClient
      .from('report_submissions')
      .select('template_version_id, declaration_text_snapshot')
      .eq('id', v1SubId)
      .single();
    expect(stillBoundSub?.template_version_id).toBe(vtV1Id);
    expect(stillBoundSub?.declaration_text_snapshot).toBe('I confirm version v1.');

    // Archive custom template safely
    const { error: archiveErr } = await coordinatorClient.rpc(
      'coordinator_archive_report_template',
      { p_template_id: vtId }
    );
    expect(archiveErr).toBeNull();

    // 7. Supervisor Provisional Visitation Report authoring + non-assigned supervisor rejection
    const { data: visTpl } = await supervisorClient
      .from('report_templates')
      .select('id, current_version_id')
      .eq('category', 'INTERNSHIP_VISITATION')
      .single();
    expect(visTpl?.current_version_id).toBeTruthy();

    const { data: supAuth } = await supervisorClient.auth.getUser();
    const { data: supRec } = await supervisorClient
      .from('academic_supervisors')
      .select('id')
      .eq('user_id', supAuth.user!.id)
      .single();
    expect(supRec?.id).toBeTruthy();

    const { data: assignedLinks } = await supervisorClient
      .from('supervisor_assignments')
      .select('placement_id')
      .eq('supervisor_id', supRec!.id)
      .eq('is_current', true)
      .limit(1);
    expect(assignedLinks?.length).toBeGreaterThan(0);
    const supPlacementId = assignedLinks![0].placement_id;

    // Ensure idempotent clean slate for this placement's visitation report across test re-runs
    await serviceAdmin
      .from('report_submissions')
      .delete()
      .eq('placement_id', supPlacementId)
      .eq('template_version_id', visTpl!.current_version_id);

    // Supervisor 2 is NOT assigned to supPlacementId -> must be rejected
    const { error: unauthSupErr } = await supervisor2Client.rpc(
      'supervisor_save_report_submission',
      {
        p_submission_id: null,
        p_template_version_id: visTpl!.current_version_id,
        p_placement_id: supPlacementId,
        p_assignment_id: null,
        p_form_data: {
          visit_date: '2026-12-03',
          visit_location: 'Unauthorized attempt',
          performance_observations: 'Blocked',
          recommendations: 'Blocked',
        },
        p_declaration_accepted: false,
        p_electronic_signature: null,
      }
    );
    expect(unauthSupErr).not.toBeNull();

    const { data: supDraftId, error: supDraftErr } = await supervisorClient.rpc(
      'supervisor_save_report_submission',
      {
        p_submission_id: null,
        p_template_version_id: visTpl!.current_version_id,
        p_placement_id: supPlacementId,
        p_assignment_id: null,
        p_form_data: {
          visit_date: '2026-12-03',
          visit_location: 'Orange SL HQ, Freetown',
          workplace_mentor_met: 'Hannah Bangura',
          performance_observations: 'Student is integrating well with the software team.',
          challenges_concerns: 'None reported.',
          recommendations: 'Continue weekly architecture logbook entries.',
          follow_up_actions: 'Follow up at end-of-placement assessment.',
        },
        p_declaration_accepted: true,
        p_electronic_signature: 'Dr. Aminata Koroma',
      }
    );
    expect(supDraftErr).toBeNull();

    const { error: supSubmitErr } = await supervisorClient.rpc(
      'supervisor_submit_report_submission',
      {
        p_submission_id: supDraftId,
        p_declaration_accepted: true,
        p_electronic_signature: 'Dr. Aminata Koroma',
      }
    );
    expect(supSubmitErr).toBeNull();

    // 8. Live Dashboard Reporting Metrics & Management Summary
    const { data: stuMetrics } = await studentClient.rpc('get_reporting_dashboard_metrics');
    expect((stuMetrics as { career_fair_reports: number }).career_fair_reports).toBeGreaterThanOrEqual(
      1
    );

    const { data: mgmtStats } = await managementClient.rpc('get_management_statistics');
    const offSummary = (mgmtStats as { official_reports_summary: Record<string, number> })
      .official_reports_summary;
    expect(offSummary.career_fair_submitted).toBeGreaterThanOrEqual(1);
    expect(offSummary.supervisor_reports_submitted).toBeGreaterThanOrEqual(1);
  }, 30000);
});
