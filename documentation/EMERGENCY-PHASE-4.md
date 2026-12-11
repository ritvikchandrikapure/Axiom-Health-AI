# Phase 4 — Emergency healthcare (development pilot)

This is an additive upgrade to the supplied Phase 1–3 care journey ZIP. It is a source-code development version, **not a medical emergency dispatch service, monitored emergency inbox or production-ready healthcare system**. Use synthetic data only until security, operational, clinical and legal review is complete. Do not delay emergency calls while using the app.

## Features and entry points

- `/emergency`: public emergency center, including `tel:112`, explicit browser geolocation, manual landmark, external Google Maps hospital search, and user-initiated native share / clipboard. No registration needed; no background tracking or automatic notifications. 112 is the national emergency number in India ([MHA ERSS](https://www.mha.gov.in/emergency-response-support-system-erss)). The site opens a dialer where supported; the user must place the call. External hospital results are not a verified emergency-capacity directory.
- `/patient/emergency`: patient center available even without a linked clinic. Linked patient accounts can create a consent-based QR medical ID, save its image and rotate/revoke it. Incident reports require a linked active patient, explicit consent and landmark or GPS. An incident can describe self or someone else, without collecting third-party identity. Reports show actual clinic record status only.
- `/emergency/identify`: scan a saved QR with a phone camera to open the page, or paste the manual code. Sign in first as clinical staff in the issuing clinic. If the staff member was signed out at scan time, sign in and scan again. The QR is an opaque random token in a URL fragment (not patient data); the server stores a SHA-256 hash. Code is returned only at creation, and expires after 90 days. A replacement invalidates the previous code. Verify patient identity and facts independently; blood group is not for transfusion decisions. The ID is inaccessible to other clinics, members of the public and nonclinical administrators.
- `/hospital/emergency` and `/doctor/emergency`: authorized staff review internal reports (up to 100 open reports; oldest first); report lifecycle is Recorded → Acknowledged → Closed. Acknowledged means the clinic staff reviewed a record, not that an ambulance is on the way. Closed does not mean the patient received care. Patient and staff lists refresh every 20 seconds while the page is open and show errors on failure. Patients see up to 50 of their own reports.

## Safety and privacy design decisions

- No actual ERSS/ambulance API, GPS vehicle tracking, automatic dispatch, SMS/WhatsApp delivery, face recognition, national identity lookup or verified hospital capacity. No third-party patient identification via photograph. Public users can call/share/search, but cannot submit anonymous clinical records. Only authorized same-clinic personnel can retrieve emergency IDs with a deliberate emergency-purpose confirmation.
- QR reveals recorded name, blood group, documented allergies, emergency contact and record update time only. Staff access is audit-logged. A lost QR can be rotated/revoked. An expired QR does not reveal data. Normal patient reads exclude the token hash and expiry. A deactivated patient record/account or suspended patient membership blocks ID lookup.
- Incident landmark, observations and GPS are encrypted with the existing AES-256-GCM field encryption key. Location is requested only on user action. External maps and share recipients receive information only upon explicit action. Report consent is required by the API. Clinic admins, doctors, clinic-owner doctors and nurses have `emergency:review`; an org admin may explicitly delegate this permission to a custom role. No clinical ID access is added to administrative roles. Tenant scoping and PHI audit logs are enforced. Do not grant emergency permissions to untrained users.
- Incident retention is 30 days in application queries and via MongoDB TTL index; TTL deletion is asynchronous and backups/audit retention are separate. This is a development default, not a regulatory retention policy. Idempotency uses a per-reporter UUID, a unique index and retry with the same payload in the same browser session. Production deployments must create indexes before enabling the module. Acknowledgement/closure is a conditional update that prevents stale concurrent transitions. Audit records deliberately avoid location, notes and code. Audit writes are not transactionally coupled to these mutations; full audit consistency and rollback behavior need integration testing.
- GPS requires browser permission and a secure context (HTTPS or localhost). The public map link is an external search, not a routing/dispatch integration. A QR generated on localhost cannot work on another person's device: generate on a reachable HTTPS deployment before printing. Patient registration/account workflows and the existing environment configuration remain unchanged. No automatic notification of contacts, clinic staff or responders is implied by saving a report.

## API routes (all require signed-in tenant access)

| Method | Path under `/api/v1` | Access |
|---|---|---|
| GET | `/emergency/me/id` | Own active patient |
| POST | `/emergency/me/id` | Own active patient; consent=true |
| DELETE | `/emergency/me/id` | Own active patient |
| POST | `/emergency/identify` | clinical:read; code + emergencyPurpose=true |
| GET/POST | `/emergency/me/incidents` | Own active patient; consent on POST |
| GET | `/emergency/incidents` | emergency:review |
| PATCH | `/emergency/incidents/:incidentId/status` | emergency:review |

## Setup on Windows

Extract this ZIP to a new folder. Preserve your working original project and MongoDB backup. Open the `axiom-healthai` folder. Use Node >=22.9.0 and your existing MongoDB connection. Do not replace the existing encryption key if reusing the database.

```powershell
npm install
npm run install:all
# For a fresh database configuration only:
Copy-Item backend/.env.example backend/.env
# Edit backend/.env: MongoDB URI, secrets, existing encryption key if using existing DB
npm --prefix backend run db:indexes
npm run dev
```

For an existing production database, review the index synchronization script and back up before running it because `syncIndexes()` may remove indexes absent from the schema. Do not run against real data until reviewed. For a new local test database, optionally use `npm run seed` for synthetic users. The frontend is normally `http://localhost:5173`, API `http://localhost:5000`. If credentials were created before the new permission, sign out and sign in again to refresh the frontend identity.

## Verification performed in this delivery

- All 224 JS/JSX files parsed with TypeScript's syntax parser, zero syntax diagnostics. Syntax parsing is not a dependency build or runtime test.
- All 5 new emergency unit tests passed (random and hashed code, expiry, transitions, location validation, encryption and role policy).
- Full unit command: 105 passing tests, 5 test-file failures caused by missing npm dependencies (Zod). This is NOT a full test pass.
- Integration tests authored for consent, unauthenticated access, tenant isolation, role isolation, QR rotation/revocation, encrypted reports, idempotency and status transitions. Attempted execution blocked by missing mongodb-memory-server dependency.
- npm cache lacks required packages, registry DNS failed (EAI_AGAIN), so dependency install, Vite build (`vite` unavailable), database runtime, browser/device and emergency service testing could not be completed. No real calls were made, no external data was submitted, no emergency was simulated with emergency services.

## Local acceptance checklist before any pilot

1. `npm run test:unit`, `npm run test:integration`, and `npm run build` with dependencies installed; fix failures before proceeding.
2. Test public access signed out and with phone/screen-reader/keyboard, including denied GPS, offline/network failures, small screens and dark mode. Do not actually call emergency services for tests; verify dialer launch with a test stub or controlled test procedure.
3. With synthetic accounts in two clinics, test QR rotation, expiry, revocation, suspended membership and unauthorized access. Scan using a reachable test deployment, not localhost. Verify no PHI in URLs/logs, audit coverage, user session changes and API errors.
4. Test incident reports with consent, manual landmark, location, retries, duplicate submission, and concurrent staff acknowledgement. Check that report status never claims dispatch, and staff cannot read other tenants. Confirm TTL and unique indexes in the database.
5. Pilot with a designated clinic, trained staff and explicit response hours; provide clear emergency call instructions, privacy notice, security review, response ownership and escalation SOP. Contract/validate real responder API before adding automated dispatch and delivery receipts. Complete Phase 1–3 acceptance tests as well.
