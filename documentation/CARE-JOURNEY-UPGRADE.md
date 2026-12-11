# Care journey upgrade — December 7, 2026

This source update extends the existing React/Vite, Express and MongoDB project. It does not replace existing authentication, scheduling, patient records, payments, AI or consultation modules.

## Windows setup

1. Extract the ZIP and open the `axiom-healthai` folder in VS Code. Install Node.js 22.9+ and MongoDB Community, or use an Atlas database.
2. In PowerShell run `npm install`, then `npm run install:all`. Dependencies are not bundled. If install fails, check network/registry access.
3. Run `Copy-Item backend/.env.example backend/.env`. If you already have a working local `.env`, copy your existing file instead (keep it private). Set your MongoDB URI, JWT secret, field encryption key and seed passwords. Preserve your existing field encryption key if using the same database. To generate new secrets for a new database use `node -e "console.log(require('crypto').randomBytes(48).toString('base64'));console.log(require('crypto').randomBytes(32).toString('hex'))"`.
4. For a fresh synthetic demo database only, set `SEED_DEMO=true` and run `npm run seed`. Do not seed a live patient database. For existing databases, back up first; new schema fields are optional and the FollowUp collection is additive. `npm --prefix backend run db:indexes` synchronizes indexes; review existing indexes and test on staging before doing so in production.
5. Run `npm run dev`; open http://localhost:5173. The API listens on port 5000. Run `npm run build` for the production frontend bundle. The original stale `dist` was removed so it cannot be mistaken for the updated app.
6. For QR testing on a phone use `npm --prefix frontend run dev -- --host 0.0.0.0` (instead of the default frontend process), with the backend running separately, and open the computer's reachable LAN IP:5173 on both devices. Configure `CLIENT_URL` and `CORS_ORIGINS` for the reachable URL, restart the backend, and allow access on your private network only. Use HTTPS for deployment. A localhost QR cannot work from another device.

## Build order and use

| Feature | Where to find it | Behavior |
|---|---|---|
| Appointment cards | Patient > Appointments, Patient > Home | Responsive cards, date/time/timezone, doctor, clinic address/contact when configured, check-in reference QR, original booking/payment controls and an optional calendar export. |
| Patient dashboard | Patient > Home | Upcoming and today's visits, own queue position, due follow-ups and reports awaiting review. Refreshes while visible. |
| Clinic QR onboarding | Hospital / Doctor > Settings | Printable via browser, copyable registration URL. Opens a clinic-code confirmation page. New patients register with prefilled code; existing patients sign in and confirm connection. |
| Reminders | Patient > Home and appointment cards | In-app next-24-hour and due follow-up indicators; calendar `.ics` includes a one-hour alarm. Import into the device calendar; update/delete imported events manually after rescheduling or cancelling. No SMS, WhatsApp, email, or background push service. |
| OPD queue | Hospital / Doctor > Live OPD queue | Reception enters QR reference (keyboard-wedge QR reader or manual paste), finds patient, verifies identity, then confirms. The queue uses today's actual check-ins, ordered per doctor; staff complete visits. Patients only see their own position. 20-second polling, no fabricated wait estimate. |
| Report review | Patient > Reports & follow-ups; Doctor > Patients > Chart > Reports | Patient can upload/download own report. Existing clinical storage validations are reused. Clinician with signing permission records one review note, visible to that patient. Review is manual, not an AI diagnosis. |
| Follow-up tracking | Doctor > Patients > Chart; Patient > Reports & follow-ups | Clinician creates dated task/instructions and confirms completion or cancellation. Patient sees pending, overdue, completed or cancelled state. |

## API additions (authenticated except frontend landing page)

All routes below are under `/api/v1`. Existing permission checks and tenant scoping are used. No QR link grants access to medical data.

- GET `/journey/me`: self appointment dashboard, clinic metadata, own queue and (if self records permission held) follow-ups/report count.
- GET `/journey/queue`: appointment-read staff; doctor built-in roles see their own queue.
- GET `/journey/check-in/:appointmentId`: appointment-manage staff; verifies same tenant, today, in-person and scheduled before returning identity/booking preview.
- POST `/journey/check-in`: `{ appointmentId }`; appointment-manage staff. Existing appointment status transition now uses a compare-and-set status update.
- GET/POST `/journey/me/documents`: self records permission, patient ownership; POST `{fileName,contentBase64,note?}`.
- GET `/journey/me/documents/:documentId/download`: ownership verified before file access.
- POST `/journey/documents/:documentId/review`: clinical signing permission; `{note}`; a single signed review.
- GET/POST `/journey/patients/:patientId/follow-ups`: clinical read/sign respectively; POST `{title,dueDate,instructions?}`.
- PATCH `/journey/follow-ups/:taskId`: clinical sign permission; `{status:"completed"|"cancelled"}`; only pending tasks can be closed.

## Verification and clinic pilot checklist

Executed in the delivery environment: syntax parsed for 192 frontend/backend source files with TypeScript's JSX/JS parser; all backend JavaScript passed `node --check`; 39 targeted Node tests passed (queue ordering, follow-up state, calendar export, original care rules and tenant-scoping helpers). Dependency installation was attempted, but the npm cache was incomplete and online npm installation failed; therefore Vite production build, live MongoDB integration, end-to-end tests and visual/device checks could not be completed. Do not treat this as a tested production release.

Run the targeted tests directly from project root (no external dependencies required):

```
node --test tests/backend/unit/care-journey.test.js tests/frontend/unit/care-calendar.test.js tests/backend/unit/tenantScope.test.js tests/backend/unit/care-logic.test.js
```

After dependencies are installed, run `npm run build`, `npm run test:unit` and `npm run test:integration`. Manual acceptance checklist (not executed here):

- At 360, 768, 1024 and 1440 px, check dashboard, card, menu, queue, settings and chart; verify keyboard focus and screen reader labels. Test dark/light themes.
- Create two synthetic patients and two clinics. Check that each patient cannot read another patient's documents, that an unrelated clinic cannot use a reference, and that role changes prevent unauthorized writes.
- Register via clinic QR, sign in as an existing patient, and book today's in-person visit. Preview/check in at reception. Confirm queue position changes after completing an earlier visit. Verify repeated check-in is rejected.
- Upload a small safe PDF, review it with a clinician, create a follow-up and complete it. Patient must see the updates. Verify invalid file types and unauthorized access are rejected.
- Import `.ics` into a calendar and verify time zone and alarm. Check reschedule/cancellation behavior manually.
- Use synthetic data only for this pilot. Production requires formal authorization/privacy/security assessment, audit durability review, data retention policy, accessibility and clinical workflow review, HTTPS, backups, notification consent and vendor agreements. Report notes are immutable in this prototype; correction/versioning needs a future workflow. Queues reset by clinic day; urgent cases must be triaged outside this administrative queue. Full Hindi/English localization, external notifications, camera scanner built into the reception page, production pilot and integrations are not delivered in this update.
