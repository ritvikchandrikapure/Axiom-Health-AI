# Phase 20 — Complete Testing & Deployment (staging candidate)

**Release decision: NO-GO for real patient data or operational emergency use.** This increment prepares a reproducible staging validation process, not a live deployment. React/Vite, Node/Express, MongoDB, AI and the existing PWA are retained. No React Native or SQL database has been added.

## Changes
- `npm run smoke:deployment -- <origin>` checks 17 local HTTP or 18 HTTPS deployment conditions: API liveness/readiness, anonymous access denial, JSON 404, duplicate query rejection, React and emergency route shell, manifest, worker and all public offline assets, plus edge security headers on HTTPS. Read-only GET requests, no login, no patient data, no real emergency actions. Nonzero exit on failure; never sends credentials, follows redirects, or prints response bodies. Checks shell presence rather than React rendering; it is not E2E or clinical validation.
- Integration fixture helper creates unique temporary document storage, forces test-only mail and payment modes, defaults AI to disabled (explicit mock for AI tests), and attempts cleanup even on startup failure. Integration MongoDB continues to use an in-memory replica set. The modified harness has not run against MongoDB in this environment.
- Nginx template returns 404 for absent hashed build assets rather than the React HTML shell; removes duplicate upstream security headers for the API. Configuration is a template and has not been tested with `nginx -t`.
- `npm run install:locked` uses the existing backend, frontend and tests lockfiles with `npm ci`. The root tooling package has no lockfile; use `npm install` at root for `concurrently` and commit the resulting lockfile in your own repository. Do not use `npm audit fix --force` blindly.

## Observed verification on Node 22.16.0
| Check | Result |
|---|---|
| Phase 20 focused tests (simulated HTTP responses) | 5 passed, 0 failed |
| Entire unit command | 231 passed, 5 failed to load because zod is missing |
| Integration command | 12 test files failed to load (mongodb-memory-server or socket.io-client missing); no integration assertions ran |
| Node syntax checks (.js/.mjs/.cjs) | 232 checked, 0 errors; 77 JSX files not covered |
| Package manifest/lock root dependency declarations | backend, frontend, tests match |
| Vite production build | blocked: vite not installed |
| Backend npm audit | blocked: registry DNS EAI_AGAIN |
| Live HTTPS smoke checks, browser E2E, database restore, clinical validation | not run |

Registry ping also failed with EAI_AGAIN. These results are from this environment only. Earlier project status entries are historical; do not interpret them as current runtime verification.

## Local validation (Windows PowerShell or terminal)
From the extracted project root with Node 22.9+ and registry access:

```sh
npm install
npm run install:locked
npm run test:unit
npm run test:integration
npm run build
```

Use a separate synthetic development database, preferably a replica set. If no local config exists, copy `backend/.env.example` to `backend/.env` and set your own test-only secrets. Preserve the original encryption key for existing encrypted records; do not reuse production database credentials in tests. Use `npm --prefix backend run preflight` to validate configuration/storage, then `npm --prefix backend run db:indexes` only against the intended development database after backup. Run `npm run dev` in one terminal. For built preview run `npm --prefix frontend run preview` in another terminal, then:

```sh
npm run smoke:deployment -- http://localhost:4173
npm audit --prefix backend --omit=dev --audit-level=high
npm audit --prefix frontend --audit-level=high
npm audit --prefix tests --audit-level=high
```

A failed test/build/audit is a release blocker until investigated. Audit results need triage; even zero known vulnerabilities do not establish security. Browser E2E setup: `tests/e2e/README.md`; use synthetic accounts and a dedicated local replica set. Never use actual emergency numbers to test calls.

## Staging deployment sequence (manual; no hosting provisioned)
1. Choose a private staging hostname, Linux host, Node 22, authenticated MongoDB replica set and dedicated synthetic DB; restrict access at the network layer. Use a separate SMTP test service. Keep `AI_PROVIDER=disabled` until approved provider/privacy evaluation. No demo payments or demo seed in production mode.
2. Build from reviewed source with the lockfiles. Copy the backend and frontend dist to the documented `/opt/axiom-healthai` paths. Create the non-login service user and restricted storage, configure private `/etc/axiom-healthai/backend.env` using the template. Protect keys and backup copies. Do not commit secrets. Install MongoDB indexes using the production environment, after backup and index review; do not drop existing indexes.
3. Review `infrastructure/production/axiom-healthai.service` and `nginx.conf.example` with an administrator. Set real domain and trusted certificate paths, confirm MIME types, run `nginx -t`, start service under systemd, confirm API readiness. Restrict direct backend port to loopback.
4. Run `npm run smoke:deployment -- https://YOUR-STAGING-HOST` from a trusted machine. Check service status and private logs without copying PHI. Verify UI, socket connection, PWA installation and offline reload in supported browsers. Validate TURN separately before remote consultations.
5. Take encrypted database and document backups as a consistent pair; save keys independently. Restore to isolated staging and prove records decrypt and indexes exist. For rollback retain prior application/configuration artifacts; verify backward compatibility and migration impact before reverting. Never restore over live data without an approved recovery plan.

## Acceptance checklist (all pending until witnessed)
| Area | Required evidence |
|---|---|
| Authentication and roles | Sign-in, logout, MFA, revocation, patient/doctor/reception/admin/platform roles, denied cross-hospital access |
| Care journey | Booking concurrency, check-in, OPD queue, prescription, report upload/review and follow-up |
| AI | Consent, approved provider data handling, invalid outputs, rate limits and emergency fallback; no autonomous diagnosis |
| Emergency | Public access, first-aid clinical and language review, no AI dependency for SOS, device offline behavior, no actual emergency test call |
| Family safety | Opt-in, revocation, missed deadline, location privacy, clear in-app-only delivery behavior |
| Notifications | Unread state, preference changes, stale data, browser permissions; external delivery remains unimplemented |
| Transport | Manual non-urgent confirmation, cancellation and handover; no claimed dispatch |
| PWA/UI | 320/375/768/1024/1280/1920 px, keyboard and screen reader, dark/light, safe offline cache and install/update |
| Security/privacy | Independent penetration test, upload validation, encryption at rest, retention, consent, applicable regulatory review |
| Reliability | Dependency audit, load and latency benchmarks, database outage, restart, backups and restore, operational response plan |
| Real clinic | Clinical owner signoff, trained staff, supervised synthetic pilot before any approved real-data pilot |

## Remaining external integrations
Real SMS/WhatsApp/background push, automatic ambulance dispatch, provider live tracking, ABHA/ABDM, actual payment gateway and clinical safety validation are not completed. A website cannot reliably detect an unconscious isolated patient in the background. Do not present any prototype workflow as guaranteed emergency rescue. No cloud domain, hosting account, production credentials or authorized provider partnership was supplied or provisioned.
