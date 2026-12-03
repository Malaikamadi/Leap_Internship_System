import { AppRole, UserProfile } from './auth';

export type ApplicationStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'CORRECTION_REQUIRED'
  | 'APPROVED'
  | 'REJECTED';

export type PlacementStatus =
  | 'PENDING'
  | 'AWAITING_CONFIRMATION'
  | 'CONFIRMED'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'CANCELLED';

export type ReportStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'CORRECTION_REQUIRED'
  | 'ACCEPTED';

export type AssessmentStatus = 'DRAFT' | 'FINALIZED';

export type CompletionStatus = 'IN_PROGRESS' | 'COMPLETED' | 'NOT_COMPLETED';

export interface RoleRow {
  code: AppRole;
  name: string;
  description: string;
}

export interface UserRoleRow {
  user_id: string;
  role: AppRole;
  granted_by: string | null;
  granted_at: string;
}

export type EnrollmentStatus =
  | 'ENROLLED'
  | 'ON_LEAVE'
  | 'SUSPENDED'
  | 'GRADUATED'
  | 'WITHDRAWN';

export interface StudentRegistryRecord {
  id: string;
  student_number: string;
  institutional_email: string;
  full_name: string;
  faculty: string;
  programme: string;
  year_of_study: number;
  semester: number;
  gpa: number;
  credits_completed: number;
  enrollment_status: EnrollmentStatus;
  academic_year: string;
  claimed_by_user_id: string | null;
  claimed_at: string | null;
  last_email_correction_reason: string | null;
  verification_state: 'CLAIMED' | 'PENDING_EMAIL_CONFIRMATION' | 'UNCLAIMED';
}

export interface StudentRegistryCandidateResult {
  ok: boolean;
  verified_candidate?: boolean;
  student_number?: string;
  rate_limited?: boolean;
  error?: string;
}

export interface StudentProfileRow {
  id: string;
  user_id: string;
  registry_id?: string;
  registry_verified_at?: string;
  student_identity_id?: string | null;
  student_number: string;
  faculty: string;
  programme: string;
  year_of_study: number;
  semester: number;
  gpa: number | null;
  credits_completed: number;
  skills: string | null;
  emergency_contact: string | null;
  residential_address?: string | null;
  career_interests?: string | null;
  cv_storage_path?: string | null;
  cv_file_name?: string | null;
  created_at: string;
  updated_at: string;
  profile?: UserProfile;
}

export interface AcademicSupervisorRow {
  id: string;
  user_id: string;
  staff_number: string;
  title: string | null;
  faculty: string;
  department: string;
  max_students: number;
  created_at: string;
  updated_at: string;
  profile?: UserProfile;
}

export interface HostOrganizationRow {
  id: string;
  name: string;
  industry: string;
  address: string | null;
  city: string;
  contact_email: string | null;
  contact_phone: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface HostRepresentativeRow {
  id: string;
  user_id: string;
  organization_id: string;
  job_title: string | null;
  created_at: string;
  organization?: HostOrganizationRow;
  profile?: UserProfile;
}

export interface PlacementOpportunityRow {
  id: string;
  organization_id: string;
  title: string;
  department: string | null;
  description: string;
  requirements: string | null;
  location: string | null;
  capacity: number;
  start_date: string | null;
  end_date: string | null;
  status: 'OPEN' | 'CLOSED';
  created_by: string | null;
  created_at: string;
  updated_at: string;
  organization?: HostOrganizationRow;
}

export interface InternshipApplicationRow {
  id: string;
  student_id: string;
  academic_year: string;
  preferred_industry: string | null;
  preferred_organization_id: string | null;
  preferred_host_organization: string | null;
  preference_reason: string | null;
  motivation: string | null;
  relevant_skills: string | null;
  preferred_start_date: string | null;
  preferred_end_date: string | null;
  status: ApplicationStatus;
  submitted_at: string | null;
  decided_at: string | null;
  decided_by: string | null;
  created_at: string;
  updated_at: string;
  student?: StudentProfileRow;
  preferred_organization?: HostOrganizationRow | null;
}

export interface ApplicationReviewRow {
  id: string;
  application_id: string;
  actor_id: string | null;
  from_status: ApplicationStatus | null;
  to_status: ApplicationStatus;
  comment: string | null;
  created_at: string;
  actor?: UserProfile | null;
}

export interface SupervisorAssignmentRow {
  id: string;
  placement_id: string;
  supervisor_id: string;
  assigned_by: string | null;
  assigned_at: string;
  is_current: boolean;
  ended_at: string | null;
  supervisor?: AcademicSupervisorRow;
}

export interface PlacementRow {
  id: string;
  application_id: string;
  student_id: string;
  opportunity_id: string;
  organization_id: string;
  status: PlacementStatus;
  start_date: string;
  end_date: string;
  host_response_note: string | null;
  host_responded_at: string | null;
  host_responded_by: string | null;
  cancellation_reason: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  student?: StudentProfileRow;
  opportunity?: PlacementOpportunityRow;
  organization?: HostOrganizationRow;
  supervisor_assignments?: SupervisorAssignmentRow[];
}

export interface ProgressReportRow {
  id: string;
  placement_id: string;
  student_id: string;
  report_number: number;
  period_start: string;
  period_end: string;
  hours_worked: number;
  activities: string;
  learning_outcomes: string;
  challenges: string | null;
  next_steps: string | null;
  status: ReportStatus;
  version: number;
  submitted_at: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  student?: StudentProfileRow;
  placement?: PlacementRow;
  feedback?: ReportFeedbackRow[];
}

export interface ReportRevisionRow {
  id: string;
  report_id: string;
  version: number;
  snapshot: {
    period_start: string;
    period_end: string;
    hours_worked: number;
    activities: string;
    learning_outcomes: string;
    challenges: string | null;
    next_steps: string | null;
  };
  created_at: string;
}

export interface ReportFeedbackRow {
  id: string;
  report_id: string;
  reviewer_id: string | null;
  decision: ReportStatus;
  comments: string;
  created_at: string;
  reviewer?: UserProfile | null;
}

export interface HostEvaluationRow {
  id: string;
  placement_id: string;
  submitted_by: string | null;
  punctuality: number;
  professionalism: number;
  technical_skills: number;
  communication: number;
  teamwork: number;
  initiative: number;
  overall_rating: number;
  strengths: string | null;
  improvements: string | null;
  recommend_for_employment: boolean;
  submitted_at: string;
}

export interface PlacementConcernRow {
  id: string;
  placement_id: string;
  raised_by: string | null;
  message: string;
  status: 'OPEN' | 'RESOLVED';
  resolution_note: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface AssessmentRow {
  id: string;
  placement_id: string;
  recorded_by: string | null;
  supervisor_score: number;
  report_score: number;
  host_score: number | null;
  final_score: number | null;
  comments: string | null;
  status: AssessmentStatus;
  finalized_by: string | null;
  finalized_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CompletionRecordRow {
  id: string;
  placement_id: string;
  student_id: string;
  status: CompletionStatus;
  accepted_reports: number;
  total_hours: number;
  host_evaluation_received: boolean;
  final_score: number | null;
  requirements_snapshot: CompletionChecklist | null;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CompletionRequirementItem {
  requirement: string;
  required: number | boolean;
  actual: number | boolean;
  met: boolean;
}

export interface CompletionChecklist {
  requirements_met: boolean;
  items: CompletionRequirementItem[];
  pass_mark: number;
  final_score: number | null;
  assessment_status: AssessmentStatus | null;
}

export interface EligibilityCheckItem {
  rule: string;
  required: number;
  actual: number | null;
  passed: boolean;
}

export interface EligibilityResult {
  eligible: boolean;
  checks: EligibilityCheckItem[];
}

export interface SystemSettingRow {
  key: string;
  value: unknown;
  description: string;
  policy_confirmed: boolean;
  updated_by: string | null;
  updated_at: string;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  category: string;
  title: string;
  body: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

export interface AuditLogRow {
  id: number;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
  actor?: UserProfile | null;
}

export interface CoordinatorSummary {
  total_applications: number;
  pending_reviews: number;
  approved_applications: number;
  rejected_applications: number;
  correction_required: number;
  awaiting_placement: number;
  active_placements: number;
  awaiting_confirmation: number;
  completed_placements: number;
  unassigned_supervisors: number;
  outstanding_reports: number;
  open_concerns: number;
}

export interface ManagementStatistics {
  total_participating_students: number;
  total_applications: number;
  approved_applications: number;
  active_internships: number;
  completed_internships: number;
  total_placements: number;
  completion_rate: number;
  average_final_score: number | null;
  average_host_rating: number | null;
  total_verified_hours: number;
  partner_organizations: number;
  official_reports_summary?: {
    required_assignments: number;
    submitted_official_reports: number;
    awaiting_review_official: number;
    accepted_official_reports: number;
    correction_required_official: number;
    outstanding_official_reports: number;
    overdue_official_reports: number;
    career_fair_submitted: number;
    supervisor_reports_submitted: number;
  };
  by_faculty: Array<{
    faculty: string;
    students: number;
    applications: number;
    active_placements: number;
    completed_placements: number;
    avg_score: number | null;
  }>;
  by_industry: Array<{
    industry: string;
    organizations: number;
    placements: number;
    active: number;
    completed: number;
  }>;
  placement_status_breakdown: Array<{ status: string; count: number }>;
  application_status_breakdown: Array<{ status: string; count: number }>;
  assessment_summaries: Array<{
    faculty: string;
    programme: string;
    organization_name: string;
    completion_status: string;
    accepted_reports: number;
    total_hours: number;
    host_evaluation_received: boolean;
    final_score: number | null;
    decided_at: string | null;
  }>;
}

export type ReportCategory =
  | 'CAREER_FAIR'
  | 'STUDENT_INTERNSHIP'
  | 'ACADEMIC_SUPERVISOR'
  | 'INTERNSHIP_VISITATION'
  | 'HOST_EVALUATION'
  | 'CUSTOM';

export type TemplateStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type ReportAudience = 'STUDENT' | 'SUPERVISOR' | 'COORDINATOR';

export interface ReportTemplateRow {
  id: string;
  code: string;
  category: ReportCategory;
  audience: ReportAudience;
  title: string;
  description: string | null;
  is_provisional: boolean;
  status: TemplateStatus;
  current_version_id: string | null;
  created_by: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReportTemplateVersionRow {
  id: string;
  template_id: string;
  version_number: number;
  academic_year: string;
  reporting_period: string | null;
  event_name: string | null;
  event_theme: string | null;
  instructions: string | null;
  default_due_at: string | null;
  is_historical_deadline: boolean;
  requires_declaration: boolean;
  declaration_text: string | null;
  schema_definition: Record<string, unknown>;
  official_pdf_bucket: string | null;
  official_pdf_path: string | null;
  official_pdf_filename: string | null;
  published_at: string | null;
  published_by: string | null;
  created_at: string;
}

export interface ReportAssignmentRow {
  id: string;
  template_version_id: string;
  academic_year: string;
  target_role: 'student' | 'supervisor';
  student_id: string | null;
  supervisor_id: string | null;
  placement_id: string | null;
  is_required: boolean;
  due_at: string | null;
  assigned_by: string | null;
  assigned_at: string;
  status: 'ACTIVE' | 'CANCELLED';
}

export interface CareerFairOrganisationRow {
  row_number: number;
  organisation_name: string;
  key_lesson_or_opportunity: string;
}

export interface CareerFairActionPlanRow {
  action_key: string;
  action_label: string;
  plan_details?: string;
  target_date: string;
}

export interface CareerFairFormData {
  section_1_introduction: string;
  section_2_day_one: {
    cv_cover_letter: string;
    interview_skills: string;
    linkedin_networking: string;
    employability_impact: string;
  };
  section_3_day_two: {
    opening_and_panel_lessons: string;
    booth_interactions: string;
    organisations_engaged: CareerFairOrganisationRow[];
  };
  section_4_action_plan: {
    major_lessons: string;
    actions: CareerFairActionPlanRow[];
  };
  section_5_challenges_recommendations: {
    challenges: string;
    recommendations: string;
  };
  section_6_conclusion: string;
}

export interface SupervisorReportFormData {
  visit_date?: string;
  visit_location?: string;
  workplace_mentor_met?: string;
  performance_observations: string;
  challenges_concerns: string;
  recommendations: string;
  follow_up_actions: string;
}

export interface ReportSubmissionRow {
  id: string;
  template_version_id: string;
  assignment_id: string | null;
  author_user_id: string;
  student_id: string | null;
  supervisor_id: string | null;
  placement_id: string | null;
  academic_year: string;
  author_snapshot: Record<string, unknown>;
  form_data: Record<string, unknown>;
  status: ReportStatus;
  version: number;
  declaration_accepted: boolean;
  declaration_text_snapshot: string | null;
  electronic_signature: string | null;
  declared_at: string | null;
  declared_by_user_id: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReportSubmissionRevisionRow {
  id: string;
  submission_id: string;
  version: number;
  form_data: Record<string, unknown>;
  author_snapshot: Record<string, unknown>;
  declaration_accepted: boolean;
  electronic_signature: string | null;
  declared_at: string | null;
  created_at: string;
}

export interface ReportSubmissionReviewRow {
  id: string;
  submission_id: string;
  reviewer_id: string | null;
  from_status: ReportStatus | null;
  to_status: ReportStatus;
  comments: string | null;
  created_at: string;
}

export interface ReportAttachmentRow {
  id: string;
  submission_id: string | null;
  progress_report_id: string | null;
  uploaded_by: string;
  bucket_id: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

export interface ReportingDashboardMetrics {
  scope: string;
  required_reports: number;
  submitted_reports: number;
  outstanding_reports: number;
  overdue_reports: number;
  awaiting_review: number;
  accepted_reports: number;
  correction_required: number;
  career_fair_reports: number;
  supervisor_reports: number;
}

export type ActivationStatus =
  | 'NOT_ACTIVATED'
  | 'INVITATION_ISSUED'
  | 'PENDING_EMAIL_VERIFICATION'
  | 'VERIFIED'
  | 'SUSPENDED';

export type EnrolmentStatus = 'ENROLLED' | 'COMPLETED' | 'WITHDRAWN' | 'DEFERRED';

export interface AcademicClassRow {
  id: string;
  class_code: string;
  class_name: string;
  faculty: string;
  department: string | null;
  programme: string;
  academic_level: number;
  semester: number;
  academic_year: string;
  class_group: string;
  status: 'ACTIVE' | 'ARCHIVED';
  internship_eligible: boolean;
  created_by: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClassSupervisorAssignmentRow {
  id: string;
  class_id: string;
  supervisor_id: string;
  is_active: boolean;
  assigned_by: string | null;
  assigned_at: string;
  revoked_at: string | null;
}

export interface StudentIdentityRow {
  id: string;
  student_number: string;
  full_name: string;
  personal_email: string | null;
  activation_status: ActivationStatus;
  auth_user_id: string | null;
  activated_at: string | null;
  suspended_at: string | null;
  legacy_registry_id: string | null;
  identity_correction_requested: boolean;
  identity_correction_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClassListImportRow {
  id: string;
  class_id: string;
  uploaded_by: string | null;
  file_name: string;
  file_type: 'CSV' | 'XLSX' | 'MANUAL';
  total_rows: number;
  imported_count: number;
  skipped_count: number;
  error_count: number;
  status: 'COMPLETED' | 'PARTIAL' | 'FAILED';
  summary: Record<string, unknown>;
  created_at: string;
}

export interface ClassListImportErrorRow {
  id: string;
  import_id: string;
  row_number: number;
  student_number_raw: string | null;
  full_name_raw: string | null;
  email_raw: string | null;
  error_code: string;
  error_message: string;
  created_at: string;
}

export type EmailDeliveryStatus = 'PENDING' | 'SENT' | 'DELIVERED' | 'FAILED' | 'BOUNCED';

export interface ClassRosterMetrics {
  total_enrolled: number;
  activated_accounts: number;
  verified_accounts?: number;
  awaiting_activation: number;
  awaiting_email_verification: number;
  suspended_accounts: number;
  invitations_sent?: number;
  pending_invitations?: number;
  failed_emails?: number;
  expired_invitations?: number;
  activation_percentage: number;
  submitted_applications: number;
  approved_applications: number;
  assigned_placements: number;
  outstanding_reports: number;
  completed_internships: number;
}

export interface ClassRosterStudentItem {
  enrolment_id: string;
  student_identity_id: string;
  student_number: string;
  full_name: string;
  personal_email: string | null;
  activation_status: ActivationStatus;
  activated_at: string | null;
  enrolment_status: EnrolmentStatus;
  internship_eligible: boolean;
  identity_correction_requested: boolean;
  identity_correction_notes: string | null;
  latest_token_type: 'INVITATION_LINK' | 'ACTIVATION_CODE' | null;
  latest_token_expires_at: string | null;
  latest_token_expired?: boolean;
  latest_email_status?: EmailDeliveryStatus | null;
  latest_email_sent_at?: string | null;
  latest_email_error?: string | null;
  latest_email_attempts?: number | null;
  application_status: ApplicationStatus | null;
  placement_status: PlacementStatus | null;
  completion_status: CompletionStatus | null;
}

export interface InvitationHistoryItem {
  delivery_id: string;
  token_id: string;
  token_type: 'INVITATION_LINK' | 'ACTIVATION_CODE';
  channel: 'EMAIL' | 'MANUAL_CODE';
  recipient_email: string | null;
  delivery_status: EmailDeliveryStatus;
  provider: string | null;
  provider_message_id: string | null;
  error_message: string | null;
  attempt_count: number;
  created_at: string;
  sent_at: string | null;
  delivered_at: string | null;
  expires_at: string;
  revoked_at: string | null;
  revoked_reason: string | null;
  consumed_at: string | null;
}

export interface ClassRosterResponse {
  class: AcademicClassRow;
  metrics: ClassRosterMetrics;
  roster: ClassRosterStudentItem[];
}

export interface StudentAcademicContext {
  student_number: string;
  full_name: string;
  activation_status: ActivationStatus;
  faculty: string;
  department: string | null;
  programme: string;
  academic_level: number;
  semester: number;
  academic_year: string | null;
  current_class: {
    class_id: string;
    class_code: string;
    class_name: string;
    faculty: string;
    department: string | null;
    programme: string;
    academic_level: number;
    semester: number;
    academic_year: string;
    enrolment_status: EnrolmentStatus;
    internship_eligible: boolean;
  } | null;
}
