# Phase 16 — Advanced Notification System (development increment)

Existing Phase 15 React/Vite + Express + MongoDB application retained; no React Native and no new npm dependency. Patient notification inbox: `/patient/notifications`, sidebar and top-bar bell shortcut. The page refreshes every 30 seconds only while visible and offers manual retry. Counts reflect the bounded current inbox, not a guarantee that there are no pending tasks.

## Source-backed notification rules
- Scheduled active appointments within the next 24 hours with eligible payment and online acceptance status.
- Due medicine and other preventive tasks, pending follow-ups and recorded report reviews within 30 days (India time for date-based schedules). No medical dosing advice.
- Overdue/immediate safety checks addressed to the signed-in recipient, while the existing grant, opt-in, verified adult accounts and expiration checks remain valid. No contact alias or coordinates are duplicated into notification payloads. The existing family safety page is the only place to acknowledge or view an authorized location snapshot. Marking a notification read is not acknowledgement or rescue confirmation.
- Per-source bounded queries: 30 appointment/follow-up/report records, 50 medicine/other preventive records each, 50 safety checks. Actual list may be smaller after rule and consent filtering. Items are derived from current records and disappear when resolved/expired/ineligible. This is not an immutable delivery ledger.
- Stable SHA-256 occurrence IDs, unique tenant/user/event receipts (32-day TTL) and tenant/user preferences. Routine categories may be hidden; family safety cannot be muted by inbox preferences. No changes to actual care schedules.
- Optional generic Notification API alerts for newly retrieved items, after explicit user permission while this inbox is open and visible. No patient data in system notification text. Browser/OS support varies; no background push, no lock-screen monitoring, no service worker push subscription.

## APIs (existing signed-in patient + active tenant + self:records:read)
GET /api/v1/notifications — rows, unread count, preferences, server time, delivery=in_app_only.
PATCH /api/v1/notifications/preferences — {"muted":["medicine"]} (allowed routine categories only).
PATCH /api/v1/notifications/:id/read — idempotent receipt only for a currently visible authorized event. All endpoints no-store; existing audit service used. Receipts and preferences are purged during account deletion. Shared family access helper preserves existing eligibility rules. Existing PWA cache must not cache private API responses.

## Run and validate
`npm install`, `npm run install:all`, preserve existing private .env and encryption key. Back up development DB, then `npm --prefix backend run db:indexes`. `npm run test:unit`, `npm run test:integration`, `npm run build`, `npm run dev`. Use a separate test database. Verify the new page with two unrelated patients, two clinics, a trusted contact, and a doctor; repeat with clinic switch, revoked grant, closed/expired check, browser denied notifications, browser closed, offline and reconnect. Validate read receipts, preferences and no-store behavior. The new integration test file contains fixtures for tenant isolation, consent and mark-read semantics but has not been executed successfully.

## Limitations and release gates
No SMS/email/WhatsApp, Web Push, provider outbox, delivery receipts, automatic retry scheduler, doctor/hospital notification inbox or ambulance integration. Family safety alerts require someone to open the website and are not guaranteed to be noticed. Optional page notifications do not provide reliable emergency delivery. No external delivery is claimed. Existing pending clinical, security and runtime validation remains. Not for real emergency monitoring or production clinical use.

Observed test run: 9 new rule tests pass; full unit command 198 pass and 5 test-file failures (missing zod); npm registry DNS EAI_AGAIN; build blocked by missing Vite; integration suite blocked by missing mongodb-memory-server. Browser permissions, live UI and MongoDB persistence remain unverified.
