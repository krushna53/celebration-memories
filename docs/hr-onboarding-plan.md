# HR Employee Onboarding: implementation plan

Status (2026-12-30): **phase 1 (employees) is built**. Phases 2–7 are planned.
Decisions taken: CSV only (Excel → "Save as CSV"), employees copied to the
Mailer contacts automatically, a secure link for the employee portal,
onboarding emails count toward the Mailer plan, and the data in the
Mailer's Firestore (server-only access, checks in server code). This module helps a
company's HR team run a new employee's journey, from 3 days before joining
through day 90. It is built inside the existing Event Mailer (Business Owner
dashboard), not as a separate app.

## 1. What already exists and is reused

| Need | Already in the codebase | How onboarding uses it |
|---|---|---|
| Company (tenant) | A Business Owner is an `admins` row (role `client`). The Mailer's tenant id is `admin.id` (`services/mailer/terms-gate.ts` `mailerAccount()`). | Every HR table has `company_id uuid` = that same id. No new company table. |
| HR login and access | `getCurrentAdmin()`, the client role, the terms gate, `CLIENT_ALLOWED_PATHS` (`lib/admin-roles.ts`). | Every HR Server Action starts with `mailerAccount()`. `/admin/hr` is added to the client paths. |
| Company name, address, logo, colours | Company Profile (`lib/mailer/company.ts`, `lib/mailer/brand.ts`). | `{{company_name}}`, `{{office_address}}`, logo and colours in every onboarding email. |
| Sending email | Email Settings senders (`resolveSender`, `loadTransportForConfig`), `renderEmail` (`lib/mailer/email-html.ts`), plan allowance (`reserveEmails`/`releaseEmails`), bounce and do-not-email list, delivery webhooks (`services/mailer/delivery-events.ts`). | Onboarding emails go out through the same sender, layout and allowance. No new SMTP or Resend code. |
| Email editor and preview | `campaign-editor.tsx`, `email-preview.tsx`, `html-email-editor.tsx`, the token list in `lib/mailer/tokens.ts`. | Reused for the onboarding templates, with extra employee tokens. |
| Background scheduler | Netlify Scheduled Function `netlify/functions/mailer-automations.mts`, which calls `/api/cron/mailer-automations` every 30 min, 05:30–20:00 IST (`CRON_SECRET`). | The same route also runs `runOnboardingJobs()`. No new scheduler. |
| Contacts, birthdays, anniversaries | Mailer contacts (Firestore) with `joiningDate`, `department`, `dateOfBirth`. | Employees can be copied to Mailer contacts (one way, matched by email), so birthday and anniversary emails keep working. |
| CSV import | `lib/mailer/csv-import.ts` (papaparse, header aliases, row report, Photo URL). | The same pattern for the employee import. |
| UI | `features/mailer/components/ui.tsx` (Card, Field, Modal, StatCard, EmptyState, tables), the Mailer sidebar. | Same look. An "HR Management" group goes in the Mailer sidebar. |
| Guest-style secure links | "Possession of a token is the credential" (invite and draft tokens). | Employee portal and manager feedback links: random token, stored hashed, with an expiry. |

**Where the data lives.** Mailer data is one JSON document per company in
Firestore, with a size cap. Employees, tasks, acknowledgements, survey
answers and job rows are many relational rows that need indexes, unique
keys and audit history. They were planned for Supabase Postgres, but
the team has no access to apply migrations there, so **HR data lives in the
Mailer's Firestore** instead, in subcollections under each company's own
document (`mailerTenants/{companyId}/hrEmployees`, `.../hr/settings`,
`.../hrActivity`, and later `.../hrOnboardings` and so on). Subcollections
have no 1 MB cap, and a company's data can't be reached from another
company's path. Firestore has no unique keys or foreign keys, so those rules
are checked in server code, inside transactions. The table list in section
3 still describes the data; each table becomes a subcollection.

**Access rules.** Only the server's Firebase Admin SDK reads or writes HR
data; the project's Firestore security rules deny every browser access. All
reads and writes go through Server Actions and services, which take the
company from the signed-in admin (never from the browser), or re-resolve
the employee from their token. Service-account keys never reach the
browser. The brief asks for RLS policies; with Firestore the equivalent is
"deny-all rules + server checks", so the team needs to agree to it.

## 2. Navigation

The Mailer sidebar gets an **HR Management** group: HR Dashboard ·
Employees · Onboarding · Onboarding Templates · Company Resources · Training
Schedule · Surveys & Feedback · Reports & Analytics · HR Settings. The
existing items (Campaigns, Contacts, Automations…) become **Email
Campaigns**.

The HR screens are real routes under `/admin/hr/*` (server-rendered pages,
each with its own Server Actions in `features/hr/*/actions.ts`). They use the
Mailer's shell and sidebar. Turning HR on or off per plan can be added later.

## 3. Data (one Firestore subcollection per table)

Each "table" below is a subcollection under `mailerTenants/{companyId}`.
Every document has a uuid id, `companyId`, `createdAt` and `updatedAt`.
References (manager, workflow…) are ids in the same company's
subcollections, and uniqueness rules are checked in a transaction, since
Firestore has neither. Cron jobs that look across companies use collection
group queries.

| Table | Key columns | Uniqueness / notes |
|---|---|---|
| `hr_settings` | timezone (default `Asia/Kolkata`), hr_contact_name/email, it_support_email, default_workflow_id, reporting_time | one row per company |
| `employees` | employee_id, first/last name, work_email, personal_email, phone, photo_path, department, designation, date_of_joining, employment_type, reporting_manager_id → employees, buddy_id → employees, office_location, employment_status (`active`/`inactive`/`withdrawn`), probation_end_date, emergency_contact jsonb | unique (company_id, lower(work_email)); unique (company_id, employee_id) |
| `onboarding_workflows` | name, department (nullable = everyone), is_default, is_remote | e.g. Technology, Sales, Remote |
| `onboarding_stages` | workflow_id, position, name, trigger (`before_joining`/`joining`/`after_joining`), offset_days, send_time, template_key, enabled, department_instructions jsonb | default 7 stages seeded per company |
| `onboarding_templates` | key, subject, preheader, body, html, cta | the 10 default templates, editable per company |
| `employee_onboardings` | employee_id, workflow_id, status (`scheduled`/`active`/`paused`/`completed`/`cancelled`), started_at, completed_at, completed_by, portal_token_hash, portal_token_expires_at | unique open onboarding per employee |
| `onboarding_tasks` | workflow_id, stage_id, title, kind (`read_resource`/`acknowledge`/`attend_training`/`survey`/`custom`), assignee (`employee`/`manager`/`hr`), due_offset_days, ref_id | |
| `onboarding_task_progress` | employee_onboarding_id, task_id, status, done_at, done_by | unique (onboarding, task) |
| `onboarding_resources` | category (about, history, mission, culture, org structure, HR/leave/attendance/IT policies, conduct, benefits, guidelines), title, kind (`file`/`link`/`video`), storage_path or url, version, mandatory | files in a **private** bucket `hr-resources`, opened only through short-lived signed URLs after a token or admin check |
| `onboarding_acknowledgements` | employee_id, resource_id, resource_version, acknowledged_at, ip_hash | unique (employee, resource, version); written only by the "I have read and accept" button, never by opening the file |
| `training_sessions` | title, description, trainer, starts_at, ends_at, location, meeting_link, department, mandatory, recurrence (rrule-lite: weekly/monthly × count), materials jsonb | |
| `training_assignments` | session_id, employee_id, invited_at, attendance (`unknown`/`present`/`absent`), completed_at, feedback_rating, feedback_text | unique (session, employee) |
| `onboarding_surveys` | key (`day7`/`day30`/`day90`/custom), audience (`employee`/`manager`), questions jsonb (text, rating 1–5, yes/no, choice) | defaults seeded, HR can edit |
| `onboarding_survey_responses` | survey_id, employee_onboarding_id, respondent (`employee`/`manager`), answers jsonb, submitted_at | unique (survey, onboarding, respondent); managers never see the employee's answers |
| `onboarding_automation_jobs` | employee_onboarding_id, stage_id or training_assignment_id, kind (`stage_email`/`training_invite`/`training_reminder`/`reminder`), due_at (timestamptz, from the company timezone), status (`pending`/`sending`/`sent`/`failed`/`skipped`/`cancelled`), attempts, last_error, locked_until, provider_message_id | **unique (employee_onboarding_id, kind, coalesce(stage_id, training_assignment_id), due date)**, so a retry or a second cron run can never create or send a second email |
| `onboarding_activity_logs` | actor (`hr`/`employee`/`manager`/`system`), actor_id, employee_id, action, details jsonb | audit trail for sensitive HR actions |

## 4. Scheduling engine

- **Planning.** When an onboarding is assigned (or the joining date or
  workflow changes), `planOnboardingJobs()` writes one job per enabled stage:
  `due_at = joining date + offset_days at send_time` in the company timezone,
  converted to UTC with the DST-safe helpers in `lib/timezone.ts`.
- **Changes after the start.** Changing the date or the workflow cancels the
  `pending` jobs and plans them again. Jobs already sent stay. A cancelled
  joining or a withdrawal cancels all pending jobs. Pause sets the onboarding
  to `paused` and the runner skips it. Resume plans what is still in the
  future. An employee who joins late gets a new date, so the jobs move with
  it. Stages already in the past when the onboarding is assigned are
  `skipped`, not sent late, unless HR presses "Send now".
- **Running.** `runOnboardingJobs()` is called by the existing cron route.
  It claims due jobs with `update … set status='sending', locked_until=now()+10min
  where status in ('pending','failed') and due_at<=now() and attempts<5 …
  returning`. It renders and sends through the company's Email Settings
  sender, then marks the job `sent` or `failed` (attempts+1, backoff 30 min ×
  attempts). A sending lease that expires (crash) is picked up again.
  Do-not-email and bounced addresses are `skipped`. Emails count toward the
  Mailer plan.
- **Reminders.** The same runner creates reminder jobs for pending tasks,
  unacknowledged mandatory policies, training (1 day before), missed
  training, pending surveys and pending manager feedback. At most one
  reminder per item per N days (HR setting). Notifications go through a
  small `notify(channel, …)` interface. Email is the only channel now, which
  leaves room for Slack, Teams or Google Chat later.

## 5. Employee portal and manager links

- `/onboarding/[token]`: the employee's own page with Welcome, My Checklist
  (% done), My Resources, My Training, My Feedback and Important Contacts.
  The page is noindex.
- The token is 32 random bytes. Only its SHA-256 hash is stored. It expires
  at joining + 120 days, and HR can resend or renew it, which makes the old
  link stop working. Every Server Action re-resolves the onboarding from the
  token (the project's token rule) and only ever reads that one employee's
  rows.
- `/onboarding/manager/[token]`: a per-onboarding manager link for the Day
  30 and Day 90 manager feedback. It shows the employee's checklist
  progress, not their survey answers.

## 6. Email templates and tokens

There are 10 default templates (welcome, first day, company intro, policies
and handbook, training invitation, training reminder, day 7, day 30, day 90,
completion), editable per company.

The new tokens are `{{employee_first_name}}`, `{{employee_last_name}}`,
`{{employee_full_name}}`, `{{employee_email}}`, `{{employee_id}}`,
`{{designation}}`, `{{department}}`, `{{joining_date}}`, `{{manager_name}}`,
`{{mentor_name}}`, `{{hr_contact_email}}`, `{{office_address}}` and
`{{onboarding_portal_url}}`, plus the existing `{{company_name}}`. They live
in an `ONBOARDING_TOKENS` list next to `MAILER_TOKENS`, and the same
`renderTokens` and `renderEmail` fill them.

Preview, test send, subject, sender name and enabled/disabled per stage all
reuse the campaign editor pieces.

**Tracking.** Queued, sent, failed and bounced come from the existing
webhook. Clicks work where the provider reports them (Resend click events
already map to `clicked`). Opens are not tracked anywhere in the Mailer
today, so they are shown as "not tracked" rather than faked.

## 7. Dashboard and analytics (all real counts from the tables)

- **Cards:** total employees, new this month, onboarding now, completed,
  pending tasks, overdue tasks.
- **Timeline columns:** before joining · day 1 · first week · first month ·
  first 90 days · completed.
- **Per-employee row:** stage, % checklist, last activity, pending tasks.
- **Rates:** completion, policy acknowledgement, training completion, survey
  response, average days to complete, and rating trends per survey question
  (by month).

## 8. Phases (each one ships on its own, with tests and docs)

1. **Foundation and employees.** Migration (`hr_settings`, `employees`,
   `onboarding_activity_logs`). The HR sidebar group and `/admin/hr`.
   Employee CRUD, activate/deactivate, search and filters (department,
   joining date, status), manager and buddy pickers, CSV import (duplicate
   and email checks, row report) and CSV export. Optional "copy to Mailer
   contacts". Tests: validation, duplicates, cross-company isolation.
2. **Workflows and automatic emails.** Workflows, stages, templates and
   jobs. The 7 default stages and 10 templates. The editor with preview and
   test send. The runner hooked into the existing cron. Date, cancel, pause
   and resume handling. Tests: due-date maths in IST and other zones, no
   duplicate on retry or a second run, rescheduling, failure and retry.
3. **Portal, resources and acknowledgements.** Private bucket, uploads
   (PDF, images, video, links, presentations), the portal, the checklist,
   acknowledgements with version. Tests: an employee can't open another
   employee's portal or another company's files, and opening a file is not
   an acknowledgement.
4. **Training.** Sessions (recurring), assign to an employee or a
   department, invitations and reminders, attendance, completion, feedback,
   and the training calendar in the portal.
5. **Surveys and feedback.** Day 7/30/90 default surveys (editable),
   employee and manager links, storing answers, and HR marks the onboarding
   complete. Probation or employment status is never changed automatically.
6. **Dashboard, reports and reminders.** The dashboard, analytics, the
   reminder rules, and the `notify` interface.
7. **Hardening.** Audit log review, a full `npm run build`, regression
   checks on the Mailer and events, and docs (schema, env vars, cron, email
   setup, deploy, testing).

No new environment variables are expected: the existing `CRON_SECRET`,
Firebase keys and Email Settings are reused.

## 9. Phase 1 as built

- **Data (Firestore, no migration).** `mailerTenants/{companyId}/hrEmployees/{id}`
  (one doc per employee, id = uuid), `.../hr/settings` and
  `.../hrActivity/{id}`. A save runs in a transaction that refuses a second
  employee with the same work email or employee ID, and a manager or buddy
  who isn't in the same company's collection. An import checks the same
  rules before writing, in batches of 400. Deleting a company removes this
  data with the rest of its document. Without the Firebase keys, the HR
  screens say what to set up instead of failing.
- **Code.** Rules (validation, CSV import/export, filters, counts) are in
  `lib/hr/employees.ts` and `lib/hr/settings.ts`. Data access is in
  `services/hr/employees.ts`, and copying to the Mailer contacts in
  `services/hr/contact-sync.ts` (through `upsertEmployeeContacts` in the
  Mailer repository, so the plan's contact limit applies). The Server
  Actions are in `features/hr/actions.ts`, and the screens in
  `features/hr/components/` (HR Dashboard, Employees, HR Settings), shown
  in the Mailer sidebar under **HR Management**. Deep links:
  `/admin/mailer?view=hr`, `?view=hr-employees`, `?view=hr-settings`.
- **Tests.** `node --test tests/hr-employees.cjs` covers validation, CSV
  import/export, counts, settings, company isolation, the import manager
  links, the missing-Firebase message and the contact copy (with an
  in-memory Firestore).
- **Not built yet.** These are phases 2–7: onboarding status changes and
  everything in the timeline. Until then, the employee profile says that
  onboarding progress will appear there.

## 10. Decisions (taken)

1. **Excel import.** The app has papaparse (CSV) but no Excel library.
   There are two choices: accept CSV only and say "Save as CSV" in Excel (no
   new dependency), or add `exceljs` for `.xlsx`. *Suggestion: CSV first.*
2. **Employees and Mailer contacts.** Choose one: (a) copy every employee
   into contacts automatically, so birthdays and anniversaries keep working,
   or (b) copy only when HR presses a button. *Suggestion: (a), one way, by
   work email.*
3. **Employee access.** Choose one: a secure expiring link (no account,
   like the guest invites) or an employee login. *Suggestion: the link now,
   and a login can be added later without changing the data.*
4. **Plan limits.** Should onboarding emails count toward the Mailer plan's
   monthly email allowance? *Suggestion: yes, the same sending path.*
5. **Where the data lives.** Firestore (the Mailer's project), not
   Supabase: the team can't apply Supabase migrations. Deny-all security
   rules, and checks in server code (see section 1).
