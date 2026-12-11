# Phase 17 — Ambulance & Hospital Connectivity (internal pilot)

## Scope and safety
This release adds **non-urgent clinic-managed transport coordination**, not emergency ambulance dispatch. Call 112 immediately for urgent situations; never wait for a website reply. The existing public SOS, GPS/manual sharing, hospital map search, medical ID, family safety, AI and PWA features remain in place. No React Native, new npm packages, third-party dispatch service, automated provider notification, live GPS/ETA, verified bed reservation or inter-hospital medical record sharing is included. A provider's registration and updates are manually attested by clinic staff, not independently verified. All progress statuses describe manually recorded confirmations, not telemetry. Staff must independently contact and verify with the patient, provider and receiving facility; no guarantee of pickup or handover. Existing family alerts still require opening the website.

## Setup
Use Node.js as specified in package.json, a separate development MongoDB database, and the existing private configuration/encryption key. Never use real patient data for development. From project root:

```
npm install
npm run install:all
npm --prefix backend run preflight
npm --prefix backend run db:indexes
npm run dev
```

Back up the test database before index changes. Production setup and validation requirements remain in prior phase documentation.

## Web routes and workflow
- `/patient/transport`: active patient with self records permission. Record own non-urgent pickup and destination, explicitly consent to clinic sharing, view manual history, cancel requested/reviewed requests. Contact clinic directly to arrange transport.
- `/hospital/transport` and `/doctor/transport`: staff with `emergency:review`. Review records; record provider confirmation after direct contact; verify pickup, then receiving facility handover. Decline before confirmation, or record verified cancellation after confirmation. Staff with `operations:manage` in addition to emergency review can register providers, deactivate/reactivate, and update availability. Provider contact reference is administrative only; do not include private patient details.
- Provider availability expires to unknown 15 minutes after last update on API retrieval; UI is a snapshot and must be refreshed. Availability is not a booking or live capacity. The roster displays the latest 100 provider records. Requests are paged 25 per page, with explicit refresh. The patient can view the recorded provider contact after confirmation, not the full roster. No actual message is sent when a request is created or status changes.
- Medical ID and clinical record access remain governed by the existing module, not expanded to external ambulance operators.

## API (under `/api/v1`)
All endpoints authenticate, require tenant context, apply role permissions, and return no-store responses.

| Method | Path | Access |
|---|---|---|
| GET | /transport/me?page=1 | active patient, own records |
| POST | /transport/me | active patient, explicit consent + nonUrgent=true |
| PATCH | /transport/me/:id/cancel | owner, current revision, requested/reviewed |
| GET | /transport/staff?page=1 | emergency:review |
| PATCH | /transport/staff/:id/status | emergency:review, allowed transition, confirmed=true, current revision |
| GET | /transport/providers | emergency:review |
| POST | /transport/providers | emergency:review + operations:manage, attested=true |
| PATCH | /transport/providers/:id | emergency:review + operations:manage, current revision |

Request body: UUID clientRequestId, pickup and destination (3–200 chars each), consent=true, nonUrgent=true. Same request ID with changed details returns conflict. Provider registration requires name, business phone, clinic verification reference and attestation. Status update requires status, revision, confirmed=true and providerId only for provider_confirmed. Availability update requires active, availability and revision.

`TransportRequest` and `TransportProvider` are organization-scoped. Pickup/destination and recorded provider snapshot are field-encrypted. The request owner and tenant are immutable. Transition updates use compare-and-set revision/state and append status history. Audit events record actions, not request contents. Patient request records expire after 30 days (application filter plus Mongo TTL; TTL deletion is asynchronous) and are removed when account deletion is finalized. This is a development retention policy and must be reviewed before deployment. Provider registration itself does not implement duplicate submission protection; verify the roster before retrying a failed creation. Audit records follow existing retention. The system does not share a patient clinical summary with external providers.

## Verification in this environment
- Nine dependency-free transport rule tests passed.
- Complete unit command: 207 passed, five test-file failures caused by missing dependencies (zod). Not a full green suite.
- TypeScript parser checked 300 JS/JSX/MJS/CJS files with no parse diagnostics. This is syntax parsing, not type checking, bundling or runtime validation.
- Added transport integration test for tenant isolation, permission checks, consent, idempotency, stale revisions and manual lifecycle. Execution blocked by missing mongodb-memory-server. Other integration suites have not been rerun in this phase.
- Production frontend build attempted; blocked by missing vite. No actual browser, database, provider or hospital pilot was performed.

## Acceptance before deployment
Use synthetic test users in two organizations. Run unit, integration and production build. Verify all patient and staff routes on mobile, tablet and desktop. Confirm patient cannot list staff providers or other patients' requests; unrelated organization cannot access records; only appropriate admin can register providers. Confirm stale updates fail, expiry and account deletion work, sensitive payloads are encrypted, and no private responses are cached. Check failure/retry behavior, manual contact and provider availability expiration. Confirm every screen communicates that no ambulance was dispatched by the application. Do not use the system for actual emergency transport until approved provider partnerships, operational staffing, applicable privacy/security review, and clinical/operational testing are completed.
