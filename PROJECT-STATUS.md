# Phase 15 — AI workflow assistant (development candidate)

See [AI Agent Phase 15](documentation/AI-AGENT-PHASE-15.md). 9 focused tests pass; 189 total unit tests pass, 5 fail to load. 287 JS/JSX-family source files parsed without errors. Integration tests and build blocked by missing dependencies. Real provider, browser, clinic and clinical validation pending. Previous status sections are historical.

# Phase 10 — System validation candidate (7 December 2026)

Phase 9 source preserved. See [current verification and release checklist](documentation/SYSTEM-VALIDATION-PHASE-10.md). 151 unit tests passed, 5 unit files blocked by missing dependencies; 10 integration files blocked; build and browser checks not verified. No real clinic pilot or production release approved. All earlier status sections below are historical.

# Advanced administration Phase 8 update

Phase 8 development code integrated on Phase 7. See [ADVANCED-ADMINISTRATION-PHASE-8.md](documentation/ADVANCED-ADMINISTRATION-PHASE-8.md). 7 focused tests and 134 total unit tests passed; 5 test files failed to load missing dependencies. 252 JS/JSX files parsed without errors. Build, database-backed integration and browser/device verification remain pending. Earlier status sections are historical.

# Preventive healthcare Phase 7 update

Phase 7 development code is integrated on top of Phase 6. See [PREVENTIVE-HEALTHCARE-PHASE-7.md](documentation/PREVENTIVE-HEALTHCARE-PHASE-7.md) for scope, privacy and verification limits. Nine new unit tests pass; 127 total unit tests passed, 5 test files could not load missing dependencies. Build, MongoDB integration and device testing remain pending. Prior status reports below are historical, not verification of this release.

# Emergency healthcare Phase 4 update (December 7, 2026)

Phase 4 pilot source code is integrated on top of the care journey upgrade. See [EMERGENCY-PHASE-4.md](documentation/EMERGENCY-PHASE-4.md) for scope and verification limits. Five new emergency unit tests passed; dependency-backed tests, production build, browser testing and clinic/dispatch validation remain pending. The emergency features are NOT a live dispatch service.

# Care journey update (December 7, 2026)

The additional care journey features and their limited verification are documented in [CARE-JOURNEY-UPGRADE.md](documentation/CARE-JOURNEY-UPGRADE.md). The original project status below is historical and does not establish end-to-end verification of this upgrade.

# AXIOM HealthAI: Project Status

> ## v0.4 (IN PROGRESS): AI module
> AI APIs and user-facing screens are connected. Mock was used for database-backed integration tests; Gemini and Anthropic adapters have only been tested with fake HTTP responses—**neither real API has been called**.
>
> | AI piece | Status | Evidence |
> |---|---|---|
> | Safety layer: emergency detection (English + Hinglish) that bypasses the model, contact/ID redaction, prompt-injection wrapping, patient-reply guards (never claims to be a doctor, blocks dosing instructions), chart de-identification | Implemented | **VERIFIED** (unit tests) |
> | Upload validation (magic bytes, size before decode, active-PDF refusal, file-name sanitising), tenant-prefixed storage adapter with traversal protection | Implemented | **VERIFIED** |
> | Structured-output parsing utilities (notes, document extraction) | Retained but not exposed | Legacy unit tests remain; the related AI workflows are removed |
> | Provider adapter: Gemini (`AI_PROVIDER=gemini`), Anthropic and labelled `mock`; retries, timeout, no key/provider text ever leaked | Implemented | **VERIFIED** against fake `fetch`; neither real API has been called |
> | Gemini privacy/terms safeguards | Implemented | Gemini UI warns against clinical/advice use and free-tier data handling; only chat remains available |
> | Quotas (per user/day, per organization tokens/day), usage counters, audit of every call (metadata only, no content) | Implemented | unit + AI integration tests **PASS** |
> | Organization gate: AI off by default; admin controls assistant availability; usage endpoints | Implemented | AI integration tests **PASS**, including enable/disable and PUT preflight |
> | Patient assistant chat, clinician reference chat (private conversations), patient doctor-hours lookup from tenant clinic schedules | Implemented (API + UI) | AI integration tests **PASS**; schedule response tested against stored doctor hours without calling the provider |
> | Doctor tools: chart summary, note draft, report extraction and human review queue | Removed | UI and API routes are removed; existing stored draft/document records are not deleted |
> | AI Operations usage dashboard (counters only) | Implemented (API + UI) | AI integration tests **PASS** |
> | AI screens: patient/doctor chat, admin settings, AI Operations dashboard | Implemented | frontend production build |
> | Reports | Upload/download only | Existing report storage remains; extraction and review are removed |
> | AI integration tests | Added | **5 pass** using in-memory MongoDB and mock provider; doctor-hours lookup and removed-route responses verified without live provider calls |
> | Seed: enable AI for new demo organizations only when `AI_PROVIDER=mock` | Implemented | Not run against a real clinic database |
> | Voice (speech-to-text / text-to-speech), appointment/follow-up/billing agents, multilingual tuning | PENDING | |
>
> Earlier evidence: **133/133 unit tests pass**, frontend production build passes, and all **5 AI integration tests pass**. This queue-removal update is pending focused validation. The full integration suite previously ran **77/80 passing**; three unrelated care/RBAC assertions fail (expected 404 vs actual 403, expected 403 vs actual 404, and expected 409 vs actual 400).
> Also fixed: `tests/package.json` had a self-referencing `"axiom-healthai": "file:.."` dependency.
> Real AI quality (medical accuracy, extraction accuracy on real reports, Hindi quality) has **not been evaluated**. Mock output is demonstrative only; no clinical decisions should be made from it. Gemini's terms prohibit use in clinical practice or to provide medical advice; unpaid-tier content may be used to improve Google products and reviewed by people. Use synthetic data only.

## Changes you made in v0.3 (reviewed, not by me originally)
Clinic Owner & Doctor role; standalone patient accounts that can join clinics; account deletion with a 30-day grace period and purge; profile and email change with re-verification; patient edit/reschedule of own appointments; per-organization brand colour theming; Modal focus fix. Reviewed: unit tests pass, backend/frontend compile. Not run: the app itself.

---

**This delivery:** Phase 1-2 foundation (accounts, tenancy) **plus** the Doctor + Patient care module: appointments, visit records (EHR) and prescriptions. Docker has been removed; the stack is React + Node/Express + MongoDB (Atlas or local).
**Date:** 1 Dec 2026. **Not started:** lab, pharmacy, billing/subscriptions, telemedicine, remote monitoring, AI agents.

## How to read this report
Nothing is marked "works" unless it was executed. Evidence levels:

| Level | Meaning |
|---|---|
| **VERIFIED** | Executed in the build sandbox and passing (`node:test`). |
| **SMOKE** | Syntax-checked and import graph loaded (backend: against stub packages; frontend: esbuild bundle). Proves files parse and cross-module imports resolve. **Not** runtime behaviour. |
| **UNRUN** | Written, but needs MongoDB / a browser, which the sandbox did not have (no network, no `npm install`). **Treat as untested until you run it.** |
| **PENDING** | Not built. |

## Evidence summary
| Check | Result |
|---|---|
| Unit tests | **133 / 133 pass** (`npm run test:unit`) |
| AI integration tests | **5 / 5 pass** using in-memory MongoDB and the mock provider |
| Frontend production build | **Pass** (`npm --prefix frontend run build`) |
| Full integration suite | Previously **77 / 80 pass**; three care/RBAC expectation mismatches remain and were not part of this update |
| Real provider calls / medical accuracy | **Not evaluated**; provider calls in testing use mocks/fake fetches |

### Defects found and fixed by the tests that did run
1. `resolvePermissions` accepted any role in the `platformRole` slot. 2. `tenantRepo.updateById` threw synchronously. 3. `queryHasTenant` accepted `{organizationId:{$ne:X}}`. 4. Router-level guard blocked `/platform/*`. 5. Frontend accepted `1990-02-31`. 6. Org Admin could not onboard doctors (fixed with non-delegable `role:assign_any`). 7. `forbidden()` dropped its `details` argument (escalation errors lost their list).
8. Care module: a wrong test expectation (slot lead-time) and a wrong integration assertion (403 vs 404 for a non-author amending a signed note) were corrected; behaviour was right.

## Care module
| Capability | Status | Evidence |
|---|---|---|
| Doctor profile: specialty, fee, visit length, weekly hours (multiple sessions/day), accepting toggle; validated server and client | Implemented | validation **VERIFIED** (+parity); API/UI UNRUN |
| Slot generation in the clinic time zone incl. daylight saving; overlap, past and lead-time rules | Implemented | **VERIFIED** (slot, time-zone and DST-switch-day tests) |
| Patient self-booking, reception booking, reschedule, cancel (patients: own, future, scheduled only), check-in, complete, no-show rules | Implemented | rules **VERIFIED**; flows UNRUN |
| No double booking (unique partial index + service re-check), concurrent booking test | Implemented | UNRUN |
| Appointment lists with day / upcoming / past / doctor / status filters, pagination | Implemented | UNRUN |
| Visit notes: vitals (range-checked), diagnoses, notes, plan; private drafts → sign | Implemented | UNRUN |
| Signed notes immutable; amendment with reason, before/after history, version, optimistic concurrency | Implemented | diff logic **VERIFIED**; flow UNRUN |
| Allergies (record/remove); prescription allergy-conflict warning + recorded override | Implemented | matching **VERIFIED**; flow UNRUN |
| Prescriptions: multi-item, draft → issue → cancel, atomic RX numbers, locked after issue, printable | Implemented | UNRUN |
| Patient portal: appointments, medical records (signed notes + issued prescriptions only), print prescription | Implemented | UNRUN |
| Doctor portal: today's schedule, appointments, patient chart, My schedule; Hospital: appointments, doctors/schedules | Implemented | SMOKE |
| PHI access audited (strict on single reads); Super Admin excluded | Implemented | UNRUN |
| Video/audio consultations | PENDING | bookable mode is `in_person` only (API rejects `video`) |
| Appointment reminders (email/SMS/WhatsApp), waiting list, walk-ins | PENDING | |
| Lab orders/results, imaging, immunizations, care plans, referrals, discharge summaries | PENDING | |
| Document upload (PDF/image) + OCR | PENDING | |
| Drug-interaction database | PENDING | allergy check is name matching only |
| AI assistants (health assistant, doctor assistant, report reader) | PENDING | requires the server-side AI proxy; next phase |

## Foundation (Phase 1-2), unchanged: summary
Auth (scrypt, JWT, rotating refresh cookie, TOTP MFA, lockout, sessions, reset/verify/invite), 34 permissions / 10 system roles / custom roles with anti-escalation, tenant isolation (`tenantRepo` + Mongoose backstop), audit log, design system and five portal layouts. Details and evidence in the earlier sections of this file's history, `documentation/SECURITY.md` and `documentation/ARCHITECTURE.md`.

## Models (15)
Organization, OrganizationBranch, User, Membership, Role, Permission, Counter, Patient (+allergies), Session, LoginHistory, AuditLog, **DoctorProfile, Appointment, Encounter, Prescription**.

## Portals
| Portal | Implemented | Pending |
|---|---|---|
| Super Admin | dashboard, organizations, platform audit | subscriptions, analytics, tickets, integrations, system health |
| Hospital Admin / Reception | dashboard, patients, **appointments, doctors & schedules**, team, roles, audit, settings | billing, lab, pharmacy, beds, departments, reports |
| Doctor | dashboard (today), **appointments, patient chart (notes, prescriptions, allergies), my schedule**, patients | AI assistant, telemedicine, lab orders |
| Patient | home (next appointment), **appointments, medical records**, profile | messaging, payments, reminders, telemedicine |
| AI Operations | layout + empty state | everything |

## Known limitations and risks (please read)
1. **First-run failures are likely.** 68 integration tests and all Express/Mongoose/React runtime paths have never executed. Most likely trouble spots: Mongoose hook options, the member `$lookup` aggregation, partial unique indexes (`active:true`, `rxNumber` string) on your MongoDB version, transaction handling on a local single node (set `ENABLE_TRANSACTIONS=false`).
2. Dependency versions were chosen from memory and not resolved against the registry; no lockfiles. Run `npm run install:all` and commit them. Lucide icon names were not verified.
3. The concurrent-booking guarantee rests on the unique partial index. It exists only if MongoDB builds indexes; run `npm run db:indexes` in production. If a doctor's visit length is changed after bookings exist, old bookings keep their old length (the service re-checks overlap, but an exact race across different lengths is possible).
4. Allergy checking is conservative name matching (misses drug classes, e.g. amoxicillin vs a penicillin allergy). It is a safety net, not clinical decision support.
5. Amendments are author-only (no co-signing / addendum by another clinician yet).
6. Rate limiting is in-memory; each request does several DB lookups (no Redis cache yet).
7. Inviting an email that already has an account is refused (cross-organization acceptance flow pending).
8. Accessibility designed in (labels, roles, focus handling, reduced motion) but **not audited**; layouts not viewed on real devices.
9. Real patient data must not be used: field-level encryption, break-glass, consent management, backups and a penetration test are not done. No compliance (HIPAA/GDPR/DPDP/ABDM) is claimed.

## Suggested next step
Run it (`documentation/SETUP.md`), try the walkthrough, run the integration tests and send me anything that breaks. After that, the **AI module** (health assistant, doctor assistant, report reading) via a small server-side proxy so the API key never reaches the browser.


## Online consultation module (chat, video, booking, demo payment)

**Built and verified.** Evidence (run on MongoDB 8.0):
- Unit: 145/145 (`consultation-rules.test.js` adds fee arithmetic, join window, room gating).
- Integration: `consultation.test.js` (21 tests, real Socket.IO clients) covers booking rules, server-computed fee, declined and successful demo payment,
  idempotent pay, request accept/decline, participant-only access (other patient, other doctor, org admin and other clinic all get 404),
  join window, chat both ways, idempotent resend, report upload/download + audit, WebRTC signaling relay and size limits, end consultation,
  history, refund on cancel/decline, unpaid-booking expiry and unanswered-request refund. The access gate was mutation-tested.
  Whole suite: 99/102 pass; the 3 failures are the same 3 pre-existing ones listed in this file (not caused by this work).
- Browser E2E (`tests/e2e`, headless Chromium, fake camera): 30/30, including video frames advancing on both sides of a real WebRTC connection.

**Changed existing behavior (intentional):** `video` and `chat` are now bookable (previously refused as a placeholder). All doctors offer in-person, chat and video by default; a doctor may narrow it. The booking form always shows all three types, with unavailable ones disabled and explained. Patients can change the type of an upcoming appointment from Edit (payment/refund handled automatically). The old assertion in `care.test.js` now sets an in-person-only doctor and expects `409 MODE_NOT_OFFERED`. `authenticate` was refactored into `buildAuthContext` (same logic, shared with sockets).
`tests/package.json` no longer lists the self-referencing `axiom-healthai` dependency that broke `npm install` there.

**Payment rules (added after review):** online consultations cannot be used without a successful online payment, and cannot exist without a doctor fee (the earlier build let a doctor with fee 0 create "free" consultations, which let patients connect without paying; fixed and covered by tests). Appointments carry a payment mode: in-person = pay online or at the clinic, collected by reception/doctor with a receipt. Older "free" online consultations created by the first build are locked and repaired into a real pending payment when the patient opens Pay.

**Not verified / limits:** media was tested on loopback only (no TURN, no real NAT); the payment gateway is a demo seam (`payment.service.js`);
no mobile-device testing was done; unread-message badges and push notifications are not implemented; Socket.IO needs a Redis adapter to scale beyond one instance.

## Phase 5 upgrade — educational AI healthcare assistance
Implemented in source: guided health tools (English/Hindi), report glossary and local arithmetic range comparison, clinic specialty directory, visit preparation, medication-safety prompts, expanded Hindi/Hinglish emergency phrase and dosing guards, AI data-sharing acknowledgement and history filtering. Reused existing patient/doctor chat and provider settings. No validated triage, clinical report interpretation, medical prescribing or real provider validation. See `documentation/AI-HEALTHCARE-PHASE-5.md` for limitations and tests. Phase 1–5 integration/pilot and production readiness remain pending.

## Phase 6 — Connected Healthcare (development pilot)
Internal service-request workflows, department-scoped staff queues, prescription-linked pharmacy assistance, manual ward capacity and read-only payment records implemented. External provider integrations, actual appointments/dispatch/fulfillment, ABHA/ABDM, insurer claims, real payments, browser/device and database validation pending. See `documentation/CONNECTED-HEALTHCARE-PHASE-6.md` for exact scope and observed test results.

## Phase 9 — Production readiness preparation

Implemented configuration hardening, private API headers, production log minimization, readiness ping, controlled shutdown, non-destructive production index preparation, mobile navigation accessibility improvements, offline notice, CI and example deployment configuration. Phase 9 is partial: full dependency installation, build, integration/security/device tests, localization, external messaging/healthcare providers, backup restore, clinical validation and pilot are pending. See `documentation/PRODUCTION-READINESS-PHASE-9.md` for release gates. Not approved for real patient data.

## Phase 12 — Voice assistance development increment
Optional, consent-gated browser speech navigation and manual operator notes on emergency screens; general-question voice dictation into the existing patient AI chat (manual send only). Existing fixed public first-aid playback retained, guide language/topic hash navigation added. No real-time generative voice session, automatic dispatch or detection, and no new backend dependency. See `documentation/AI-VOICE-PHASE-12.md` for actual test results, limitations and acceptance gates. Full runtime and clinical validation remain pending.

## Phase 13 — Family Safety (development pilot)

Added consent-based in-app safety checks and immediate alerts, server deadline, recipient opt-in, encrypted optional location snapshot, acknowledgement and check-in. Existing caregiver invitations reused; external notifications and actual rescue are not implemented. See `documentation/FAMILY-SAFETY-PHASE-13.md` for acceptance tests and limitations. Eight new rule tests passed; full build and integration remain blocked by missing dependencies.

### Phase 14 — Advanced PWA Healthcare Website
Manifest, public-only service worker/offline fallback, installation page, patient mobile quick navigation and browser push capability check added. React Native deferred. See `documentation/ADVANCED-PWA-PHASE-14.md`. Seven new tests pass; 180 unit tests pass overall, five blocked by missing dependencies. Build and browser validation remain pending.

### Phase 16 — Advanced Notifications (development increment)
Patient notification inbox, derived reminders and eligible family safety alerts, persistent read receipts and category preferences, optional generic visible-page browser alerts. No external delivery, background push, provider retries or staff inbox. See `documentation/ADVANCED-NOTIFICATIONS-PHASE-16.md`. Full runtime validation remains pending.

### Phase 18 — UI/UX & Performance Optimization (development increment)
Grouped searchable permission-filtered navigation, pinned public emergency link, mobile header/table/card refinements, accessible row activation and touch controls, and visibility-aware non-overlapping scheduled reads for selected dashboards. Existing route lazy loading, PWA privacy and clinical workflows retained. Nine new tests passed; 216 unit tests passed overall; full build/integration and actual browser/performance measurement remain blocked or pending. See `documentation/UI-UX-PERFORMANCE-PHASE-18.md` for scope and verification gates.

### Phase 19 — Security & Privacy Validation (partial development increment)
Fail-closed NoSQL input and scalar query guard, bounded tenant identifiers and update rules, scoped aggregation stage allowlist with restricted membership identity join, stricter JWT validation, and tenant-bound medical document downloads implemented. Ten new tests passed, 226 unit tests passed overall; 5 unit files and 12 integration files blocked by missing dependencies. Production build and independent security/privacy/clinical validation remain pending. No database or React Native change. See `documentation/SECURITY-PRIVACY-PHASE-19.md`.

### Phase 20 — Complete Testing & Deployment (staging candidate)
Added read-only deployment smoke checks and five simulated-response regression tests, improved integration fixture storage isolation and mock-only provider configuration, and fixed the Nginx template's missing-bundle fallback and duplicate API security headers. Latest run: 231 unit tests pass, five fail to load; 12 integration files fail to load; Vite build and npm audit blocked. No live deployment or clinical approval. See `documentation/COMPLETE-TESTING-DEPLOYMENT-PHASE-20.md` for the release decision and validation checklist.

## Post-Phase-20 patient discovery upgrade
Code-free facility browsing and booking context selection added; prior clinic dashboard available under My clinic care. See `documentation/PATIENT-DISCOVERY-UPGRADE.md` for scope, testing and pending verification. This is a development update, not a production release.
