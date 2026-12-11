# Phase 10 — System testing and real-world validation

**Release status: development validation candidate; production launch blocked.**

Base: `axiom-healthai-phase9-updated.zip`. Existing features retained. No external service was connected, no real patient records used, and no live clinic pilot performed. This is a focused review and regression pass, not an exhaustive security or clinical audit.

## Changes

| Finding | Change | Evidence |
|---|---|---|
| Array IDs and dotted protected keys could pass helper checks; deep filter inspection stopped early | Reject array IDs, strip dotted protected fields, reject dotted tenant references and fail closed on excessive nesting | Pure unit tests |
| Live consultation media-state and leave events did not verify room membership; typing and signaling did not recheck room status | Require joined room and current consultation access for relevant events; reject unsolicited leave/media events | Pure access-rule tests; added integration assertions, unrun |
| Socket handshake authority could remain stale after role, user or clinic changes | Recheck server-owned session/user/role/tenant authority on each event; revalidate idle connections and room status every minute | Pure authority comparison tests; full DB/socket verification pending |
| Old request could retry with a different clinic's access token after refresh | Track request context revision, reject stale results and avoid cross-session/clinic retries; clear local identity if refresh changes scope | Pure scope tests; Axios/browser integration pending |
| Shared data loading and modal focus | Ignore superseded/unmounted data responses; filter hidden/disabled focus targets, focus fallback, dynamic viewport sizing and smaller mobile padding | Static inspection; browser testing pending |
| Browser test could drop the configured database | Restrict test URI to local dedicated MongoDB with `axiom_e2e` base name; generate a unique test DB and storage directory, clean only those on normal completion | Static inspection; execution pending |
| Responsive acceptance | Extend existing real browser suite to check patient and doctor dashboard horizontal overflow at 320/375/768/1280/1920px | Test code added; not run |

Socket validation adds database work per inbound event; load-test this before rollout. Idle recipients are revalidated periodically, not continuously; in-flight operations and already connected peer-to-peer media cannot be guaranteed to stop instantly on revocation. Validate revocation, room closure, event ordering, reconnects and actual media termination before clinical use. Client scope checks are UX/consistency controls, not a substitute for server authorization. Test multi-tab refresh/logout races, including cookie rotation. No medical advice quality or clinical safety validation was performed.

## Checks actually run

- Focused regression suite: 9 passed of 9 (`node --test tests/backend/unit/phase10-regression.test.js tests/frontend/unit/session-scope.test.js`).
- `npm run test:unit`: 151 passed; 5 test files failed to load because `zod` was missing (156 Node test runner entries in all; failed entries are file failures, not assertion failures).
- `npm run test:integration`: all 10 files failed to load because `mongodb-memory-server` was unavailable. No database-backed test executed successfully.
- `npm run build`: blocked, `vite: not found`.
- `npm ci --prefix backend --offline --no-audit --no-fund`: failed `ENOTCACHED`; no registry DNS resolution and missing cached packages.
- TypeScript parser syntax check of all 260 JS/JSX/MJS/CJS sources and existence check for 934 relative module references: zero errors. This does not prove package exports, types, bundling or runtime behavior.
- Chromium is present but no built frontend or working test MongoDB/backend dependencies; browser suite not run.

## Local verification (Node 22.9+, synthetic data only)

1. Extract into a fresh folder; preserve existing private `.env` and encryption key separately. Do not overwrite real DB configuration. Use an isolated test database.
2. Run `npm install` at root, then `npm ci --prefix backend`, `npm ci --prefix frontend`, `npm ci --prefix tests` (committed lockfiles). Use `npm run test:unit`, `npm run test:integration`, `npm run build`.
3. Run `npm --prefix backend run preflight`. Review `documentation/PRODUCTION-READINESS-PHASE-9.md` for configuration and backup prerequisites; then run `npm --prefix backend run db:indexes` and `npm run dev` against the isolated DB. Do not seed or sync a live database as a test.
4. See `tests/e2e/README.md` for Chromium + local replica-set browser testing. Use synthetic data, never production. The browser harness creates a disposable DB and local file directory. If aborted during setup, clean up only the explicitly generated test artifacts.
5. Run dependency audits and review high-risk findings; run CI and record the actual results. A passing build is necessary but not sufficient.

## Acceptance matrix — all pending until witnessed on staging

| Role/workflow | Acceptance criteria |
|---|---|
| Anonymous | Emergency page accessible without login; emergency number action tested without calling real emergency services; no false dispatch message; login, registration, password reset errors readable |
| Patient | QR clinic join, booking, digital card, check-in and correct queue position; reschedule/cancel; reports and follow-up; preventive reminders; wrong-clinic access denied |
| Reception | Verify correct patient, no duplicate queue check-in; queue updates accurately; no unnecessary clinical data exposed |
| Doctor | Correct patient chart, encounter, prescription; report review; appointment state; video/chat room only for authorized participants; revoked/changed role cannot continue messaging |
| Lab/pharmacy/billing | Own department access only; ownership checks; confirmed requests not duplicated; demo payments never counted as real receipts |
| Hospital admin | Analytics reconcile against synthetic transactions; complaint resolution, resource and branch permissions; no cross-tenant records |
| Super admin | Organization lifecycle, platform dashboards; no default clinical-record access; suspended organization denied |
| Caregiver | Invitation, expiry and revocation; shared reminder counts only; no patient record leakage |
| Privacy/security | MFA, session logout, cross-tab clinic switch, stale request rejection, unauthorized direct URL/API calls, file download access, log inspection, retention/deletion policies |
| Responsive/accessibility | 320, 375, 768, 1024, 1280, 1920 px; Android Chrome, iOS Safari, desktop Chrome/Firefox/Edge; keyboard, modal focus, touch, screen reader, 200% zoom; tables scroll within their containers |
| Reliability | No duplicate submissions after delay; offline warning; server/database restart; backup restore; queue freshness; concurrent booking; load test consultation changes |
| Clinical safety | Clinician-led test of AI warnings and limitations, report review, emergency ID and escalation; no diagnosis or dispatch claims from unsupported functionality |

## Release gates

- All unit, integration and browser tests pass, and each role's manual checklist is signed off.
- Independent security, dependency and privacy assessment; threat model, authorization audit and actual backup/restore exercise.
- Clinic pilot with trained personnel and approved synthetic or appropriately governed patient data; incident escalation, ownership, staffing, support and rollback plan.
- Real external provider contracts and verified integrations before offering live dispatch, ABHA/ABDM, insurance, live payments, SMS/WhatsApp or connected devices. No new integration in this phase.
- Clinical and applicable privacy/regulatory review before real patient deployment. Obtain documented approval from responsible stakeholders.

Only after these gates pass should the release be described as production-ready.
