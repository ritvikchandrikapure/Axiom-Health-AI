# Organization lifecycle and patient history upgrade

Base: `axiom-healthai-hospital-booking-fixed.zip`. React/Vite, Node/Express and MongoDB remain unchanged; no additional npm packages.

## Upgrade safely

1. Stop the old application. Back up the MongoDB database, medical document storage (`DOCUMENT_STORAGE_DIR`, normally `backend/storage`), and the private `backend/.env` / original encryption key. Keep a copy of the old source. Do not use real patients in this unvalidated development build.
2. Extract the new project. Copy your existing `backend/.env` and existing medical document directory into the new deployment (or retain its absolute configured path). Keep the same `MONGODB_URI`, `FIELD_ENCRYPTION_KEY` and storage configuration. Set `SEED_DEMO=false` if you do not want synthetic data. Do not drop or reseed the database.
3. At the root run `npm install`, `npm run install:locked`, `npm run dev`.
4. Startup idempotently marks the original synthetic Axiom Demo Hospital closed when its exact seed slug, name and contact email match. Its reserved slug (`axiom-demo-hospital`) is excluded from the directory, new connections, session contexts and reactivation even if its metadata was edited. No patient charts, user accounts or medical files are deleted. The seed script no longer creates this facility. Riverside Demo Clinic is not automatically retired; if it exists, suspend it via Super Admin or close it through its own settings. The default example config now disables demo seeding.

## Provider controls

Hospital admin: `/hospital/settings`. Clinic owner-doctor: `/doctor/settings`. The Organization lifecycle card is available only to built-in `org_admin` or `clinic_owner_doctor` roles. Reason (5–500 characters) and exact organization name confirmation are required.

- Deactivate facility: `deactivated`; hide from public discovery, block new booking/context and normal staff access. Platform admin can reactivate on request.
- Delete listing: `closed`; terminal soft closure, not a physical database or file deletion. No restore through normal UI.
- Voluntary closure/deactivation is refused while scheduled or checked-in appointments exist, including past unresolved ones. Complete/cancel/reschedule as appropriate and coordinate patient handover/refunds first. Ensure all clinical documents and visit summaries intended for patients are signed/released. Affected administrator signs out after the action.
- Super Admin `/super-admin/organizations`: suspend an active/trial/deactivated provider, give a reason, and reactivate a suspended/deactivated provider. A closed listing cannot be restored by the normal UI. Immediate suspension may interrupt ongoing care; do not use this instead of arranging clinical handover and notifying affected patients. Existing unresolved appointments are not automatically cancelled or refunded. Existing historical records remain.
- The lifecycle API validates exact organization and role. Status compare-and-set rejects concurrent conflicting changes. Normal requests revalidate organization status; the booking creation path rechecks status and serializes with lifecycle changes in a single API process. Local Socket.IO connections are disconnected on closure/suspension. Existing browser sessions may require a reload/sign-in to select another provider. Distributed concurrency and peer-to-peer video interruption have not been validated; do not deploy multiple backend instances without reviewing coordination.

## Patient history

`/patient/records` is now independent of the selected active facility. A patient can choose a previously linked provider and read their own signed visits, issued/cancelled prescriptions, allergies, reports and document downloads, appointment history, consultation text/chat history, payment records and follow-ups. Each category is paginated in groups of 20. Archived scheduled appointments are historical information, not confirmed care. The facility is not in the booking directory. The historical name/status is visible only in the relevant patient's own history. No organization-wide access is granted by these read-only endpoints. Server verifies the authenticated patient role or standalone account, active patient membership, and linked patient ID for the selected organization. Other patients, platform admins and unrelated clinic staff are denied. Existing linked legacy patient accounts can retain standalone portal login after closure. No automatic sharing with another provider. Unlinked charts and revoked patient memberships are not silently linked or restored.

Existing application retention and account deletion policies still apply, and this is not a guarantee of indefinite retention. Storage backups and original encryption keys are necessary for reading files/records; a MongoDB connection alone does not restore document bytes. Archive access is not a legal compliance certification or a patient data export/erasure workflow.

## Verify on a synthetic staging database

- Run `npm run test:unit`, `npm run test:integration`, `npm run build`. The new integration suite is `tests/backend/integration/organization-lifecycle.test.js`.
- Sign in as facility administrator, attempt closure with unresolved appointment, resolve it, then deactivate. Check directory after refresh with another patient login. Attempt to book the inactive provider by API. Confirm blocked staff access.
- Sign in as previous patient (reload if context is stale), check `/patient/records`, browse and download own reports. Test a second patient in the same facility and another organization; check no cross-patient data or document exposure.
- Super Admin: reactivate, suspend, reactivate; verify listing and API availability. Close as facility owner, verify permanent closure. Check demo listing disappears and seed cannot recreate it. Review audit logs.
- Validate actual MongoDB, clinical handover, browser and mobile layout, notification and refund behavior, concurrent requests, and storage restoration. No automated emergency/provider notification or refund delivery was added in this upgrade.

## Verification in authoring environment

- 9 focused unit checks; full suite 249 passing and 5 dependency-related failing test files (missing `zod`).
- 321 JavaScript/JSX/MJS/CJS sources parsed, no parser errors.
- New integration test blocked by missing `mongodb-memory-server`. Production frontend build blocked by missing `vite`. npm registry DNS unavailable; complete runtime verification not performed.
