# Phase 8 — Advanced administration (development pilot)

Built on the supplied Phase 7 ZIP, preserving the previous modules. This release adds organization-scoped operations dashboards, service feedback and administrative resources. It is not a production-ready hospital ERP.

## Setup

Node 22.9+ and the project's existing MongoDB configuration are required. Extract into a new folder, preserve the original private backend `.env` and field encryption key (never commit either), and use a backed-up development database first.

```sh
npm install
npm run install:all
npm --prefix backend run db:indexes
npm run dev
```

Review index changes against a backup before syncing indexes; do not run against production without approval. No new environment variables or npm dependencies are required for Phase 8.

## Screens

- Hospital / clinic owner-doctor: `/hospital/operations` or `/doctor/operations` (operations analytics), `/hospital/resources` or `/doctor/resources` (asset register and branches), `/hospital/feedback` or `/doctor/feedback` (ticket review).
- Patient with an active clinic connection: `/patient/feedback` (submit and track private feedback/complaints).
- Existing staff management, role management, organization settings and super-admin organization management are retained, not rebuilt.

## Analytics definitions

7/30/90 days are rolling elapsed time windows. Appointment counts use scheduled start and current status, not historical status events. No-show rate = no_show / (completed + no_show); undefined when the denominator is zero. Departments are the currently recorded doctor specialties, not historical department assignments. Named workloads only include currently active doctors with tenant memberships and visits in the window. These are workload counts, not measures of clinical quality, doctor effectiveness or outcomes. Staff counts are active memberships, not attendance. Open requests, assets, branches, and ward reports are snapshots, not period totals. Bed counts older than 30 minutes at fetch time are unknown; refresh before using. Ratings are voluntary submissions, not unique respondents or representative surveys.

Payment records with current paid status are grouped by paidAt; currently refunded records by refundedAt. Offline and demo amounts are strictly separated. Demo does not move money. Neither these records nor their sum are audited revenue, net cash flow or a tax report. Payment aggregates require billing:read in addition to operations:read. CSV contains fixed summary metric labels and numerical values only; amounts are in INR minor units (paise). It excludes individual patient messages and identities.

## APIs and access

All paths use `/api/v1/administration`. The authenticated organization is server-derived; no client tenant override. `operations:read` grants overview, resources and branches reads, `operations:manage` grants asset writes and (with organization:update) branch creation, `operations:feedback` grants staff ticket read/update. Built-in organization admins and clinic-owner doctors get these permissions; ordinary doctors, other staff, patients and platform admins do not by default. Custom permissions can be delegated under the existing role policies. A resource manager should also be granted operations:read for UI access.

- GET `/overview?days=30`
- GET/POST `/me/feedback` (patient self-service, active patient record required; request consent and UUID required)
- GET `/feedback`, PATCH `/feedback/:id` (staff; expected status + revision; submitted -> in_review -> resolved, resolution requires a reply)
- GET/POST `/branches` (create named branches, unique code within organization)
- GET/POST `/resources`, PATCH `/resources/:id` (unique asset codes; optional active branch; expected status + revision; retired is terminal)

Lists are paginated, 25 records per page. Resource status is an administrative register only, not a clinical safety/maintenance inspection or real-time availability. Branch directory is organization-wide and does not introduce branch-specific clinical authorization, branch appointment routing or a parent hospital network. Existing platform super-admin organization management remains aggregate-only.

`ServiceFeedback` stores encrypted messages and replies using existing AES-GCM field encryption, patient ownership and submitter IDs; API responses do not expose these IDs. Tickets are not anonymous, and authorized staff can see content. Do not put health records, identity numbers or payment credentials in a ticket. Audit events for ticket access and overview are categorized as PHI and excluded from platform audit views. Optional service feedback is purged on final account deletion; clinical record retention is unchanged. Audit logs are not deleted. Clinic retention and escalation policy must be agreed before live use. Feedback is not an emergency channel. `OperationalResource` stores nonclinical asset identifiers and administrative states. No external notification or dispatch is performed.

## Verification (this release)

- 7/7 new focused rule/permission unit tests passed.
- Full unit suite: 134 passed, 5 failed to load missing `zod` dependency (139 reported tests/subtests).
- TypeScript parser inspected 252 JS/JSX source/test/config files: zero parse diagnostics. This is not type-checking, dependency resolution or a build.
- `npm run build` failed because Vite is not installed.
- Phase 8 integration suite is included but could not start because `mongodb-memory-server` is absent. No MongoDB-backed endpoint, UI or device behavior is claimed verified.

After dependencies install, run `npm run test:unit`, `npm run test:integration`, `npm run build`, then exercise both organization admin and patient portals in a real browser. Confirm two organizations cannot read each other's feedback or change resources, staff permission changes take effect, stale revisions fail, demo vs offline amounts remain distinct, branch selection works, keyboard navigation and mobile layouts work, and backup/restore works. No real patient data during pilot validation.

## Remaining work

Phase 9 must address production security/privacy assessment, dependency and integration tests, accessible all-device UI validation, backup/restore, monitoring, deployment and clinic pilot. External provider integrations, actual notification delivery, ABHA, insurance claims, wearable sync and clinical validation from previous phases remain pending. Advanced staff scheduling, stock levels, maintenance schedules, branch-level permissions, automatic admin notifications and audited finance are not implemented by this release.
