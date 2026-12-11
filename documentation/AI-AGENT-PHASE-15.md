# Phase 15 — AI Agent & Intelligent Automation (development candidate)

This release extends Phase 14's React/Vite website. No React Native or new npm packages are introduced. The workflow assistant is deliberately bounded: it is not an autonomous clinical or emergency agent.

## How to use

1. Install the existing dependencies (`npm install`, `npm run install:all`) from the repository root. Preserve the existing private backend `.env` and database encryption key. Use a synthetic-data test clinic.
2. Run `npm run dev`, sign in as a linked patient, and visit `/patient/assistant` (Health assistant).
3. Enter a routine navigation request such as `show my appointments`, `doctor directory`, `show follow-ups`, or `मेरी रिपोर्ट`, or use a shortcut. English and selected Hindi/Hinglish phrases are supported; no comprehensive language validation has been done.
4. Select **Confirm and read** to fetch the chosen read-only data. Open the full workflow for details, booking, rescheduling, cancellation, uploads or updates. These actions are not executed by the agent.
5. For unrecognized navigation requests, an optional external AI suggestion is offered. Do not enter symptoms, personal identifiers, clinical information or real patient data. Basic identifier redaction is not complete de-identification. Check the explicit consent box to submit. The organization must enable AI and configure a real existing provider (Gemini or Anthropic); mock and disabled providers cannot produce agent suggestions. Follow provider usage and privacy conditions. The server only accepts exact allowed intent labels; results are never executed automatically. Unknown results fall back to shortcuts. The existing general AI chat remains separate.
6. Report terminology can prepare a fixed general educational question in the existing chat. The user separately reviews and submits that question under the existing chat acknowledgement workflow. Personal report interpretation remains outside this scope.
7. Emergency-related keywords bypass the local routing and selected server-side emergency phrases bypass the AI provider. Call 112 / use existing emergency guidance if urgent. Keyword detection can miss emergencies; never use this feature as triage, monitoring or emergency dispatch.

## Backend tools

- `POST /api/v1/ai/agent/read` body `{ "tool": "appointments", "confirmed": true }`. Four fixed choices: appointments, doctors, followups, reports. Requires active organization, `self:ai:use` and the tool-specific patient permission. Patient identity is derived from authentication and the tenant-scoped patient lookup; no arbitrary IDs, filters or URLs are accepted. Results include as-of date and clinic timezone. Upcoming appointments and checked-in appointments are capped at 10 rows, pending follow-ups and bookable doctors at 20 rows, and reports return counts only. No clinical notes or report files are returned. Data may change; use the full workflow for current detail. Reads are audit logged with strict failure behavior, and no-store headers. Local read tools are independent of the organization external AI enablement switch.
- `POST /api/v1/ai/agent/suggest` body `{ "message": "routine navigation request", "acknowledged": true }`. Existing provider quota, metering and audit path reused. Provider sees only request text after basic redaction; no record retrieval or tool results are included. Response is a fixed intent or unknown, never a model-supplied endpoint, query, command or clinical instruction. UI checks task permission; actual read endpoint independently checks permission. No records are written except existing AI usage/audit metadata. Real provider is not verified.
- Booking, report explanation, preventive reminders, family safety and connected healthcare use existing navigation paths. No autonomous mutation or background job is introduced. Session activity is in component memory only; audit records are stored by existing backend. The existing PWA's private API no-cache policy is retained.

## Verification in this environment

- 9 focused Phase 15 unit tests pass: allowlist, permissions, identity filter, minimized follow-up projection, intent parser, local routing, emergency precedence, ambiguity, and navigation-only mutations.
- Full unit command: 189 pass, 5 failures during module loading (missing zod dependency).
- TypeScript parser syntax check on 287 JS/JSX/MJS/CJS files: no parser diagnostics; not a bundler/type/runtime check.
- Full integration command: 10 test files fail to load dependencies; new endpoint integration test is included but not run successfully. Build command: Vite not installed. No actual browser, database, external provider or clinical testing completed.
- Before a pilot, install dependencies, run `npm run test:unit`, `npm run test:integration`, `npm run build`; verify login, patient isolation, denied roles, missing consent, actual report counts, pending follow-ups, clinician workflow links, session switch, error handling, provider output rejection, mobile UI, accessibility, and emergency fallback. Use synthetic inputs only. Do not deploy to actual patients until full security, clinical and privacy validation has passed.

## Deferred

Autonomous booking/cancellation, patient-record summarization by external AI, background automation, full multilingual language validation, live dispatch, push/SMS/WhatsApp notifications and production release. Phase 16 target: notification delivery infrastructure, opt-in and provider delivery verification.
