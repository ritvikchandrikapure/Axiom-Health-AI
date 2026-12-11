# Phase 7 — Preventive healthcare (development pilot)

This update builds on the Phase 6 ZIP. The patient portal now has a **Preventive healthcare** entry and a home-page shortcut (`/patient/preventive`). Existing clinical, emergency, AI, connected-service and billing modules remain in place. No new npm dependencies were introduced. This is a synthetic-data development pilot, not a clinically validated or production-ready system.

## Features and limits

- Medicine, vaccination, checkup and monitoring reminders: patient-entered title, date, time (IST) and recurrence. Medicine and monitoring reminders support daily or once; other reminders are one-time only. Due/overdue is calculated by India calendar day, not by exact hour. The history keeps the most recent 90 explicit logs per reminder. Daily completion records today's self-report only; missed days are not automatically marked completed or skipped. Archive and recreate to change a schedule. Follow the clinician's existing plan; the app does not prescribe, recommend catching up or change doses.
- Generic `.ics` calendar export for the next future occurrence, with no medication name or health information in the event. Users must import the file; delivery depends on the calendar app and its settings. Imported copies are not automatically updated or revoked. No background push, SMS or WhatsApp reminders.
- Manual blood pressure (mmHg), glucose (mg/dL, with measurement context), weight (kg) and steps entries with date, paginated history and deletion. Input validation only; no clinical interpretation, automated alerts, remote monitoring, wearable sync or clinician review of these readings. Use normal clinical care, not this tracker, for urgent concerns.
- Family/caregiver support: an adult patient may invite another adult patient in the **same clinic** using their verified email and a manually shared one-time 256-bit random code. Both need DOB on their clinic profile and verified active accounts. The grant expires 30 days from creation. The caregiver sees only the chosen display name, counts of due/upcoming reminders, and expiry; no names of medicines or reminders, readings, prescriptions, or medical records. Both parties can revoke; the server checks expiry, membership and owner account/record on subsequent reads. Already displayed data cannot be erased remotely. No minor/guardian accounts or dependent medical record editing. No automatic notifications or senior monitoring service.

## Setup (Windows / VS Code)

Extract the full ZIP and open `axiom-healthai` in VS Code. Use Node 22.9+ and MongoDB. Preserve your private existing backend `.env`, especially `FIELD_ENCRYPTION_KEY` and the MongoDB URI. For a fresh setup, copy `backend/.env.example` to `backend/.env` and configure it privately. Use an isolated synthetic test database; take a backup before index synchronization.

```bash
npm install
npm run install:all
npm --prefix backend run db:indexes
npm run dev
```

Frontend: http://localhost:5173. Backend: http://localhost:5000. Use the patient portal with an active linked clinic. For family sharing, use two adult patient accounts with verified emails, linked to the same clinic. Do not use real patient data yet.

## API and storage

All `/api/v1/preventive/*` endpoints require authentication, active organization, `self:records:read`, role `patient`, and an active owned patient record. Scope comes from authenticated session only; all patient queries are tenant-pinned. Mutations use server-controlled IDs and strict Zod schemas. Audit events are strict, with no medical contents or invite secrets in event metadata. Responses use `Cache-Control: no-store`.

| Method | Path (after `/api/v1/preventive`) | Purpose |
|---|---|---|
| GET / POST | `/tasks` | paginated own reminders / create |
| PATCH | `/tasks/:id/outcome` | self-report done/skipped using revision and current IST day |
| PATCH | `/tasks/:id/archive` | stop reminder, preserve logs |
| GET / POST | `/readings` | paginated per-kind readings / log measurement |
| DELETE | `/readings/:id` | delete own reading |
| GET / POST | `/shares` | active/pending outgoing shares / create invitation |
| POST | `/shares/accept` | redeem one-time code on matching verified email |
| PATCH | `/shares/:id/revoke` | owner or accepted recipient revokes |
| GET | `/caregiver` | limited counts for authorized, non-expired grants |

MongoDB models: `PreventiveTask`, `HealthReading`, `CaregiverGrant`. Free-text reminder names, readings, invitation email and display name are field-encrypted using existing AES-256-GCM key; token hashes stored instead of plaintext. Dates, task category, status and linkage metadata remain queryable. Optimistic revision checks prevent duplicate concurrent completion. Retention/erasure, backup protection, legal and security review remain required; account deactivation blocks access, but clinical-record retention is not redesigned by this phase. Grant and reminder creation are not idempotent across network retries. The active grant count check is not a transactional quota. Caregiver list caps at 50 incoming shares. No claim of complete security or regulatory compliance.

## Verification

Executed here on Node v22.16.0:

- 9/9 new dependency-free unit tests passed (7 backend rules, 2 calendar tests).
- Whole unit suite: 127 passed, 5 failed test files because `zod` was not installed. No claim that the dependency-backed assertions pass.
- 245 JavaScript/JSX/MJS files parsed successfully with TypeScript parser; static relative import targets exist. This is syntax checking, not a production build.
- `npm run build` attempted; failed because `vite` was not installed.
- New integration suite attempted; failed at startup because `mongodb-memory-server` was not installed. Added 3 integration test cases, not executed, covering ownership/concurrency, encryption and input validation, consent/recipient binding/revocation. No live MongoDB or browser was available.

After dependency installation run:

```bash
node --test tests/backend/unit/preventive.test.js tests/frontend/unit/preventive-calendar.test.js
npm run test:unit
node --test tests/backend/integration/preventive.test.js
npm run test:integration
npm run build
```

Manual acceptance: test a patient with no clinic (no preventive route access), two same-clinic verified adult patients and one different-clinic patient, unauthenticated requests, two browser tabs submitting same outcome, date rollover, invalid and future readings, calendar import, caregiver wrong email and revocation, account suspension, mobile 320px / tablet / desktop layouts, keyboard access and dark/light themes. Confirm no sensitive values in network logs or browser storage. Do not deploy until regression, clinical safety, privacy, accessibility and end-to-end tests pass. Wearable integration and clinical chronic-disease care plans require a separate authorized integration and clinical review.
