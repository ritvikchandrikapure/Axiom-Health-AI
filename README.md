# AXIOM HealthAI

**Intelligent Healthcare. Connected Future.**
Multi-tenant healthcare SaaS by Axiom TechGuru Pvt. Ltd.  **React + a small Node/Express API + MongoDB. No Docker needed.**

Current release: Phase 20 staging validation candidate, **not production-ready**. See [`documentation/COMPLETE-TESTING-DEPLOYMENT-PHASE-20.md`](documentation/COMPLETE-TESTING-DEPLOYMENT-PHASE-20.md) for the latest verification, fixes and release blockers. Earlier results in [`PROJECT-STATUS.md`](PROJECT-STATUS.md) are historical.

## Care journey upgrade

See [`documentation/CARE-JOURNEY-UPGRADE.md`](documentation/CARE-JOURNEY-UPGRADE.md) for the newly integrated appointment cards, QR onboarding, in-app reminders, polling OPD queue, clinician report review and follow-up tracking, Windows setup and current verification limits.

## Phase 4 — Emergency healthcare

Open **Patient dashboard → SOS & emergency help**. Save up to five consenting contacts with Indian mobile numbers, then activate Family SOS. **Call 112** opens the device dialer. Tell the 112 operator what happened and where you are. Dispatch is coordinated by [India’s Emergency Response Support System](https://www.mha.gov.in/emergency-response-support-system-erss).

- **Family alerts:** Configure `SOS_TWILIO_ACCOUNT_SID`, `SOS_TWILIO_AUTH_TOKEN`, `SOS_TWILIO_MESSAGING_SERVICE_SID` and `SOS_TWILIO_VOICE_FROM` in the backend environment to enable both channels for verified patient accounts. Use the public frontend HTTPS origin for `CLIENT_URL`. Use a provider-approved India messaging route and a supported international voice caller ID. Follow [Twilio’s India SMS requirements](https://www.twilio.com/en-us/guidelines/in/sms) and [voice requirements](https://help.twilio.com/articles/57566259695003). Confirm that the SMS route can deliver the exact alert template with its dynamic link before enabling real alerts. With no provider configured, copy or share the link and use the contact call links.
- **Location:** An SOS generates a location-only link that expires after 60 minutes and can be revoked earlier. Recipients can open it without an account. Access follows the link, so send it only to trusted contacts. The sender must grant location permission and keep the SOS page open and online for fresh updates. The recipient sees the last fix time and accuracy. SOS requests have a two-minute cooldown and a cap of three starts per UTC day per account. Production deployments should run `npm --prefix backend run db:indexes` to enable expiry cleanup and indexed token lookup.
- **Medical handoff:** The existing Emergency Medical ID can include a saved clinic record number, date of birth, phone and address with explicit patient consent at QR issuance. Authorized staff at the issuing clinic can retrieve these values from the existing patient record. Cross-hospital intake and automatic GPS or medical record transfer to 112 or an ambulance require a separate authorized integration.

See [the emergency module guide](documentation/EMERGENCY-PHASE-4.md) for the original public emergency tools and clinic incident reporting.

## Bundled anatomy edition

The two supplied BodyParts3D source files are included in the project root. All 13 configured reference groups, the part index, and both raw and gzip mesh files are pre-generated in `frontend/public/anatomy/`. No separate anatomy download or setup is needed for normal use. See [bundled anatomy instructions](documentation/ANATOMY-BUNDLED.md).

## Run it
```bash
npm install                       # root dev tools
npm run install:all               # installs backend, frontend and tests
cp backend/.env.example backend/.env     # then edit: 2 secrets + seed passwords (see backend/.env.example)
npm run seed                      # synthetic demo data
npm run dev                       # API on :5000, web on http://localhost:5173
```
You need Node 22.9+ and a MongoDB: a free Atlas cluster or a local install ([`infrastructure/mongo/README.md`](infrastructure/mongo/README.md)).
Full steps: [`documentation/SETUP.md`](documentation/SETUP.md).
For a Super Admin sign-in failure, see [password recovery](documentation/SETUP.md#recover-the-super-admin-login).

## What works now
| Area | Features |
|---|---|
| Accounts | organization + standalone or clinic-linked patient registration, sign-in, MFA (authenticator app), editable account name/email, sessions, password reset, roles & permissions, multi-organization switching, 30-day patient/doctor account deletion |
| **Appointments** | hospital/clinic directory for patient booking, separate patient records per clinic, doctor weekly schedules and time-zone-safe slots, patient appointment editing, reception booking, reschedule, cancel, check-in, complete, no-show, no double booking |
| **Visit records (EHR)** | vitals, diagnoses, notes, plan; draft → sign → amend-with-reason (full history); allergies |
| **Prescriptions** | multi-medicine, allergy-conflict warning with recorded override, atomic RX numbers, printable, cancel with reason |
| **AI (mock demo, Anthropic, or Gemini)** | patient/doctor chat with clinic doctor-hours lookup, organization availability settings, usage dashboards |
| Admin | patients, team, custom roles, audit log, organization settings; Super Admin: organizations, platform audit |

AI remains disabled by default for registered organizations. New synthetic demo organizations are enabled when `AI_PROVIDER=mock`; an organization admin must enable AI before assistants can be used. The chart keeps ordinary report upload/download, and now supports manual clinician review notes. AI chart summaries, note drafts, automated report extraction and the AI review queue remain removed.

## Tests
```bash
npm run test:unit          # unit tests, no database needed
npm run test:integration   # in-memory MongoDB integration tests (downloads a binary on first run)
```

AI provider adapters are tested offline using fake HTTP responses; no real Gemini or Anthropic API call has been made. **Gemini's terms prohibit clinical-practice or medical-advice use**, and its unpaid tier may use prompts to improve Google products and have them reviewed by people. This prototype blocks sending chart records/reports to Gemini. Use synthetic data only; the free tier is not suitable for a real patient-facing or clinician-facing deployment. See [`documentation/SETUP.md`](documentation/SETUP.md) for key setup and privacy limits. Medical accuracy, report accuracy and Hindi quality have not been tested.

## Layout
`backend/` Express API · `frontend/` React app · `tests/` · `documentation/` (ARCHITECTURE, API, SETUP, SECURITY) · `ai-services/` (not started)

### Phase 5: AI Healthcare Assistance (development pilot)
Patient → Health assistant includes bilingual guided tools, report glossary and printed-range comparison, specialty directory, medication safety questions, and emergency links. Chat uses the existing configured provider with per-message acknowledgement. See [Phase 5 setup, scope and testing](documentation/AI-HEALTHCARE-PHASE-5.md). Not for clinical decisions or live patient data; full integration and build verification remain pending.

### Phase 6: Connected Healthcare (internal clinic pilot)
Patient service requests (lab/home collection, issued-prescription pharmacy assistance, insurance assistance), authorized staff workspaces, staff-reported ward capacity with stale-data protection, and consultation payment history. Existing video consultation and demo payments are retained. No external lab, pharmacy, ABHA/ABDM, insurance or real payment provider is connected. See [Phase 6 scope, setup and verification](documentation/CONNECTED-HEALTHCARE-PHASE-6.md).

### Phase 7: Preventive Healthcare (development pilot)
Patient → Preventive healthcare: self-managed reminders, adherence logs, generic calendar export, manual health readings and consent-based adult caregiver summaries. No automatic notifications, wearable sync or clinician monitoring. See [Phase 7 scope, setup and verification](documentation/PREVENTIVE-HEALTHCARE-PHASE-7.md).

### Phase 8: Advanced administration (development pilot)
Operations analytics, CSV summary, private feedback/complaint workflows, administrative resource and branch register. See [Phase 8 scope and verification](documentation/ADVANCED-ADMINISTRATION-PHASE-8.md).

## Phase 9 — Production readiness preparation

See [Production readiness runbook](documentation/PRODUCTION-READINESS-PHASE-9.md) for configuration, staging, backup/restore and release gates. The supplied nginx/systemd files are examples, not a deployed environment. Run `npm --prefix backend run preflight` to validate local configuration and storage access. Do not use real patient data until all release gates are signed off.

### Phase 18 — UI/UX & Performance Optimization
See [Phase 18 scope and verification checklist](documentation/UI-UX-PERFORMANCE-PHASE-18.md). React website only; no new dependencies. Production build, browser and performance benchmarks remain unverified.

### Optional reference anatomy setup (2.2)
Reference meshes are already installed in this bundled edition. To regenerate, run `npm run anatomy:setup` from the root (uses bundled source files first), then `npm run anatomy:optimize`, and restart Vite. See [ANATOMY-2.2](documentation/ANATOMY-2.2.md) for setup, manual download fallback, attribution, and limitations.

## Anatomy Atlas 2.3

See [UI 2.3 Anatomy Atlas](documentation/UI-2.3-ANATOMY-ATLAS.md) for local model reuse, structure selection and graphics quality controls.

### UI 2.4 — Anatomy interaction and performance

See [upgrade and migration instructions](documentation/UI-2.4-ANATOMY-PERFORMANCE.md). This bundled edition already includes the local meshes and gzip assets; no copy, download or optimization command is required before starting Vite. Existing backend and database are unchanged.
