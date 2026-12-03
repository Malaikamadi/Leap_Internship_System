# Digital LEAP Internship Management System

**Limkokwing University of Creative Technology — Sierra Leone**  
**COMP 217: System Analysis and Design**

> A role-based web platform designed to manage the internship lifecycle, from student registration and application review through placement, supervision, assessment, and completion.
>
> **Project status:** In development. This README documents the intended architecture and workflows. Features are not marked as implemented until verified against the application and database.

## Contents

1. [Overview](#overview)
2. [Objectives](#objectives)
3. [Technology stack](#technology-stack)
4. [System architecture](#system-architecture)
5. [User roles](#user-roles)
6. [Main features](#main-features)
7. [Core workflows](#core-workflows)
8. [Pages and navigation](#pages-and-navigation)
9. [Database design](#database-design)
10. [Authentication and authorization](#authentication-and-authorization)
11. [Getting started](#getting-started)
12. [Environment configuration](#environment-configuration)
13. [Database migrations and seed data](#database-migrations-and-seed-data)
14. [Testing](#testing)
15. [Security](#security)
16. [Project structure](#project-structure)
17. [Development roadmap](#development-roadmap)
18. [Documentation and diagrams](#documentation-and-diagrams)
19. [Deployment](#deployment)
20. [Known decisions and limitations](#known-decisions-and-limitations)

## Overview

The **Digital LEAP Internship Management System** is designed to replace fragmented, paper-based or manually coordinated internship administration with a centralized, auditable platform. It supports students, internship coordinators, academic supervisors, host organizations, university management, and system administrators.

The platform covers student onboarding, internship applications, eligibility review, host preferences, actual placement assignment, supervisor allocation, progress reports, feedback, host evaluations, academic assessments, notifications, and management reporting.

The system is designed for **Limkokwing University of Creative Technology, Sierra Leone** as part of the COMP 217 academic project. University policies for eligibility, grading, deadlines, and completion must be confirmed before production use.

## Objectives

- Provide one source of truth for internship applications and placements.
- Let students create accounts and track their own internship progress.
- Enable coordinators to review applications and manage placement decisions.
- Give supervisors access only to students assigned to them.
- Support controlled host organization confirmations and evaluations.
- Provide university management with authorized aggregate reporting.
- Maintain a traceable history of important decisions and actions.
- Enforce data access at the database and server-side operation levels.

## Technology stack

| Layer | Technology | Purpose |
| --- | --- | --- |
| Frontend | React, TypeScript, Vite | Web application |
| UI | Tailwind CSS, shadcn/ui, Lucide React | Responsive interface and components |
| Routing | React Router | Public and protected routes |
| Forms | React Hook Form, Zod | Form handling and validation |
| Data fetching | TanStack Query | Server-state management |
| Charts | Recharts | Dashboard visualizations |
| Authentication | Supabase Auth | User identity and sessions |
| Database | Supabase PostgreSQL | Relational records and constraints |
| Authorization | PostgreSQL Row Level Security (RLS) | Record-level access control |
| Privileged operations | Supabase Edge Functions / protected PostgreSQL functions | Trusted workflow and administrative actions |
| File storage | Supabase Storage | Private supporting documents, if enabled |
| Hosting (proposed) | Vercel + Supabase | Frontend and backend services |

**No Java or Spring Boot backend is required.** PostgreSQL is the database; Supabase provides authentication, APIs, and server-side execution capabilities.

## System architecture

```mermaid
flowchart TD
    A[Public Landing Page] --> B[Student Registration / Shared Login]
    B --> C[Supabase Auth]
    C --> D[Role-Aware React Application]
    D --> E[Supabase APIs]
    D --> F[Privileged Edge Functions]
    E --> G[PostgreSQL + RLS]
    F --> G
    G --> H[Applications / Placements / Reports / Assessments]
```

The frontend does not hold privileged database credentials. Access checks must be enforced by RLS and trusted operations, not merely by hiding navigation links.

## User roles

| Role | Responsibilities | Account creation |
| --- | --- | --- |
| Student | Profile, applications, preferred host, status tracking, reports, feedback | Class-list verified activation (personal email + single-use invite/code) |
| LEAP Coordinator | Class setup & supervisor allocation, eligibility review, application decisions, placement and supervisor assignment | Administrator-provisioned |
| Academic Supervisor | Class list upload & student activation issuance, assigned interns, progress review, feedback, authorized assessments | Administrator-provisioned |
| Host Organization Representative | Placement confirmation, workplace evaluation and relevant concerns, if enabled | Administrator-provisioned |
| University Management | Authorized aggregate statistics and reports | Administrator-provisioned |
| System Administrator | User accounts, roles, settings, audit review | Protected initial provisioning and administration |

All roles use **one shared login page**. After authentication, users are directed to their authorized dashboard. If multiple roles are supported for a user, role switching must be based on verified assignments.

## Main features

### Public website
- Landing page introducing LEAP and its process.
- About and how-it-works sections.
- Shared login and student account creation links.
- No public demo credentials or one-click impersonation controls.

### Student portal
- Self-registration and profile management.
- Internship application drafts and submission.
- **Preferred Host Organization** as a free-text field (not a dropdown).
- Application status and correction requests.
- Placement and supervisor details.
- Progress report submission and supervisor feedback.
- Assessment and completion tracking, subject to access rules.

### Coordinator portal
- Application review, approval, rejection, and correction requests.
- Host organization and opportunity management.
- Actual placement assignment and supervisor allocation.
- Monitoring of pending reports and placement status.
- Operational reporting.

### Supervisor portal
- Assigned-student list and placement details.
- Progress report review and feedback.
- Authorized assessment recording.

### Host portal (conditional)
- View assigned interns.
- Confirm placements when required.
- Submit host evaluations and placement concerns.

### Management portal
- Aggregated application, placement, participation, and completion indicators.
- Charts and authorized exports.

### Administrator portal
- Provision and deactivate staff accounts.
- Manage authorized roles and permissions.
- Review audit events and operational settings.

**Functional standard:** Every visible navigation link, button, form, and action should either work end-to-end or be explicitly marked unavailable. No fake statistics or hardcoded success responses.

## Core workflows

### 1. Registration and application

1. LEAP Coordinator creates academic classes and assigns Academic Supervisors to each class.
2. Assigned Academic Supervisor uploads/verifies official class lists (Excel `.xlsx` or CSV `.csv`) and issues Option A invitation links or Option B one-time activation codes.
3. Student activates their account using any valid personal email address, their Student ID, and their single-use activation credential, verifying email ownership where configured.
4. Student completes their personal profile (residential address, phone, career interests, skills, CV upload) and submits an internship application.
5. The student may enter any preferred host organization by name.
6. Coordinator reviews eligibility and application details, approves, rejects, or requests corrections, and records the decision with notifications.

**Application states:** `DRAFT`, `SUBMITTED`, `UNDER_REVIEW`, `CORRECTION_REQUIRED`, `APPROVED`, `REJECTED`.

A preferred host is a **request**, not a confirmed placement. Student identity and internship eligibility should be verified against authorized university records or approved procedures.

### 2. Placement and supervision

1. Coordinator selects an approved application.
2. Coordinator reviews suitable host opportunities and capacity.
3. Coordinator assigns an actual placement.
4. Host confirms where the workflow requires confirmation.
5. Coordinator assigns an academic supervisor.
6. Authorized participants receive updates.

**Placement states:** `PENDING`, `AWAITING_CONFIRMATION`, `CONFIRMED`, `ACTIVE`, `COMPLETED`, `CANCELLED`.

The database must prevent unauthorized assignments, capacity overbooking, and conflicting active placements.

### 3. Progress reporting

1. Student with an active placement creates a report.
2. Student saves a draft or submits it.
3. Assigned supervisor reviews the submission.
4. Supervisor accepts it or requests corrections with feedback.
5. Student sees the result and any requested changes.

**Report states:** `DRAFT`, `SUBMITTED`, `UNDER_REVIEW`, `CORRECTION_REQUIRED`, `ACCEPTED`.

Report revisions and decision history should be retained.

### 4. Evaluation and completion

1. Authorized host representative submits an evaluation.
2. Authorized academic staff record assessment outcomes.
3. The system checks configured completion conditions.
4. Authorized staff finalize completion.
5. The student sees the updated status and management reports reflect the result.

Grading weights, passing thresholds, and mandatory report requirements are **not yet confirmed** and must not be invented.

## Pages and navigation

| Route (proposed) | Access | Purpose |
| --- | --- | --- |
| `/` | Public | Landing page |
| `/login` | Public | Shared login |
| `/register` | Public | Student account activation (personal email + invitation/code) |
| `/reset-password` | Public (recovery session) | Password recovery & reset |
| `/setup-password` | Public (invite token) | Staff invitation password setup |
| `/app/student/*` | Student | Dashboard, profile, applications, placement, reports, completion |
| `/app/coordinator/*` | Coordinator | Academic classes, reviews, placements, supervisors, reporting, templates |
| `/app/supervisor/*` | Supervisor | My classes & class lists, assigned students, reports, visitation, assessments |
| `/app/host/*` | Host representative | Placements, confirmations, evaluations |
| `/app/management/*` | Management | Aggregate dashboards and institutional reports |
| `/app/admin/*` | Administrator | Accounts & roles, settings, audit logs |

Actual route names should be reconciled with the repository before treating this table as an implementation reference.

## Database design

The proposed normalized PostgreSQL schema contains these core entities:

| Area | Tables |
| --- | --- |
| Identity and access | `profiles`, `roles`, `permissions`, `user_roles`, `role_permissions` |
| Classes and verification | `academic_classes`, `class_supervisor_assignments`, `student_identities`, `class_enrolments`, `class_list_imports`, `class_list_import_errors`, `private.student_activation_tokens`, `private.student_activation_attempts` |
| People and hosts | `student_profiles`, `academic_supervisors`, `host_organizations`, `host_representatives` |
| Applications | `applications`, `application_reviews` |
| Placements | `opportunities`, `placements`, `supervisor_assignments` |
| Progress | `progress_reports`, `report_feedback` |
| Evaluation | `host_evaluations`, `assessments`, `completion_records` |
| Operations | `notifications`, `audit_logs` |

Supabase's managed `auth.users` stores authentication identities. `profiles.id` references `auth.users.id`. Application tables must **never** store plaintext passwords.

### Important relationships

- One authenticated user has one application profile.
- Users and roles have a many-to-many relationship.
- Roles and permissions have a many-to-many relationship.
- One student can submit multiple applications over time.
- One application can receive multiple reviews.
- One host organization can offer multiple opportunities.
- One approved application can result in at most one placement under the proposed model.
- One placement can have multiple supervisor assignment history records.
- One placement can have multiple progress reports and assessments.
- One placement can have at most one final completion record.

### Preferred host organization

The application form uses:

```sql
preferred_host_organization VARCHAR(200),
preference_reason TEXT
```

These fields record student preferences. They **do not** reference or create the final placement automatically. Actual placement records reference approved opportunities and host organizations.

### Future schema refinements

- `internship_cycles` to configure periods, deadlines, and eligibility.
- Report revision history.
- Configurable assessment criteria and scoring rules.
- Private attachment metadata and document retention policies.

See the project's editable ERD and data dictionary for full columns, constraints, and cardinalities. The data dictionary should be synchronized with migration scripts before database deployment.

## Authentication and authorization

- Students can create their own accounts.
- Staff and host representative accounts are assigned by authorized administrators.
- One shared login supports all roles.
- Supabase Auth manages identity, sessions, password recovery, and invitations.
- Roles are assigned by trusted server-side operations, not client-submitted registration values.
- RLS must be enabled on exposed application tables with default-deny access.
- Sensitive transitions (approval, assignment, finalization, role changes) must use authorized, transactional server-side operations.
- Account deactivation must be checked by protected application operations.

Development/demo accounts may be seeded privately but **must not appear on public login pages**, and their passwords must not be committed to source control.

## Getting started

### Prerequisites

- Node.js and npm (use the versions supported by the repository's `package.json` and lockfile).
- Git.
- A Supabase project, or Supabase CLI and Docker for a local backend.

### Frontend setup

```bash
git clone <REPOSITORY_URL>
cd <PROJECT_DIRECTORY>
npm install
cp .env.example .env.local
npm run dev
```

On Windows PowerShell, replace the copy command with:

```powershell
Copy-Item .env.example .env.local
```

**Before running these commands:** replace the placeholders and verify that the repository actually contains the expected Vite scripts and environment template. The project URL, repository name, and exact scripts have not been verified here.

## Environment configuration

Typical browser-safe variables for a Vite/Supabase application:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_OR_PUBLISHABLE_KEY
```

Depending on the installed Supabase SDK, the project may use a publishable-key variable with a different name. Match the actual source code and `.env.example`.

**Never expose** `service_role` or other secret keys through `VITE_` variables, browser code, or committed files. Privileged keys belong only in trusted server-side environments.

## Database migrations and seed data

Store database changes as versioned SQL migrations. A recommended layout is:

```text
supabase/
  migrations/
  seed.sql
```

If the project is configured with Supabase CLI, the usual local workflow is:

```bash
supabase start
supabase db reset
```

`supabase db reset` is destructive to the **local** database and should only be used when resetting local development data is intentional. Do not run destructive operations against a shared or production database.

### Demo users

For demonstrations, provision one account for each of the six roles through an authorized setup script or admin process. Use securely managed credentials and realistic but non-sensitive sample data. Avoid public credential listings and role impersonation shortcuts.

## Testing

Recommended tools:

- **Vitest + React Testing Library:** frontend component and form tests.
- **Playwright:** browser end-to-end tests.
- **Supabase/PostgreSQL integration tests:** constraints, RLS policies, functions, and workflow transitions.

### Required acceptance scenarios

- Student can register, sign in, and access only student records.
- Student can submit an application with a free-text preferred host.
- Coordinator can review and decide the application.
- Coordinator can assign a real placement and supervisor.
- Supervisor can review only assigned students' reports.
- Host representative can access only permitted organization placements.
- Authorized staff can assess and finalize completion.
- Management statistics update from database records.
- Administrator can manage authorized accounts and roles.
- Unauthorized API requests and invalid state transitions are rejected.
- Logout, password recovery, empty states, and error states behave correctly.

**Testing status:** Not verified in this README. Add executed test commands, results, and evidence after running the application.

## Security

- Enforce RLS and resource ownership in PostgreSQL.
- Validate inputs on the client **and** trusted backend operations.
- Keep privileged secrets out of frontend bundles.
- Use secure password recovery and invitation flows.
- Prevent students from self-assigning privileged roles.
- Record critical actions in audit logs.
- Restrict access to private documents through storage policies.
- Do not expose personal student information through public reporting.
- Apply least-privilege access to coordinators, supervisors, hosts, and management.
- Use transactions and constraints to protect placement and assessment consistency.

## Project structure

**Proposed structure — adapt to the actual repository:**

```text
leap-management-system/
├── public/
├── src/
│   ├── components/
│   ├── layouts/
│   ├── pages/
│   │   ├── public/
│   │   ├── student/
│   │   ├── coordinator/
│   │   ├── supervisor/
│   │   ├── host/
│   │   ├── management/
│   │   └── admin/
│   ├── features/
│   ├── hooks/
│   ├── lib/
│   ├── routes/
│   └── types/
├── supabase/
│   ├── functions/
│   ├── migrations/
│   └── seed.sql
├── docs/
│   ├── diagrams/
│   ├── data-dictionary/
│   └── testing/
├── .env.example
├── package.json
└── README.md
```

## Development roadmap

| Phase | Deliverable | Verification status |
| --- | --- | --- |
| 1 | Project foundation and Supabase configuration | Not verified |
| 2 | Landing page, student registration, shared login, staff provisioning | Not verified |
| 3 | Six role-based dashboards and protected navigation | Not verified |
| 4 | Student profiles and applications | Not verified |
| 5 | Coordinator review and placement management | Not verified |
| 6 | Supervisor review and host evaluations | Not verified |
| 7 | Assessment and completion | Not verified |
| 8 | Notifications and management reporting | Not verified |
| 9 | Security, integration, and end-to-end tests | Not verified |
| 10 | Academic documentation and final demonstration | Not verified |

Update this table using evidence from the actual repository and test runs.

## Documentation and diagrams

The academic documentation should cover:

- Context diagram.
- Level 0 and Level 1 Data Flow Diagrams (DFDs).
- Use case diagram and descriptions.
- Activity diagrams and process flowcharts.
- Entity Relationship Diagram (ERD).
- Relationships and cardinalities.
- Data dictionary.
- System architecture.
- Security design.
- Requirements traceability matrix.
- Testing evidence and screenshots.

The project is aligned with the COMP 217 System Analysis and Design coursework. The final report's requirements should be checked against the latest assignment brief.

## Deployment

**Proposed deployment:** Vercel for the React frontend and Supabase for authentication, database, storage, and privileged functions.

Before deploying:

1. Apply reviewed database migrations.
2. Configure production environment variables and allowed authentication redirect URLs.
3. Verify RLS and privileged function permissions.
4. Remove or disable public demo helpers and development-only data.
5. Run automated tests and manual cross-role acceptance checks.
6. Configure backups, monitoring, and recovery procedures appropriate to the deployment.

No live production deployment is claimed here.

## Known decisions and limitations

- University eligibility requirements need formal confirmation.
- Student ID verification requires an authorized university data source or process.
- Host portal access is conditional on university approval.
- Placement confirmation rules require confirmation.
- Internship cycles, reporting deadlines, grading weights, and completion criteria require confirmation.
- The actual repository structure, environment variable names, scripts, and deployed feature status must be verified.
- The ERD and data dictionary are design artifacts and should be updated alongside migrations.

## Academic use

Developed as a COMP 217 System Analysis and Design project for **Limkokwing University of Creative Technology, Sierra Leone**.

Project contributors, supervisor/lecturer details, repository URL, and license can be added once confirmed.
