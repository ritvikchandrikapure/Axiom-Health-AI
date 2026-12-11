# Phase 9 — Production readiness preparation

This release preserves the Phase 8 application and adds production hardening. It is **not approved for live patient data or emergency reliance**. A production configuration passing validation is not proof of security, compliance, clinical safety or uptime.

## Changes
- HTTPS-only client and CORS origins in production; requires transactions, non-placeholder/randomly generated secrets, real SMTP with TLS, no mock AI or demo payments; production API binds to loopback by default. A single trusted reverse proxy is assumed.
- All API responses receive no-store and no-referrer headers, including errors. Production logs allowlist stable operational metadata rather than arbitrary errors, paths or patient identifiers; API 5xx messages are generic. Audit records are separate and still need access controls and retention review.
- MongoDB readiness performs a bounded ping, with brief caching/coalescing; liveness does not depend on DB. Readiness does not check storage, indexes or every external provider.
- Background sweep overlap prevented within one instance; shutdown stops timers, closes realtime/HTTP and waits for active sweep jobs with a 15-second deadline. Multi-instance workers/rate limiting are not implemented.
- Production index script adds indexes instead of dropping unrelated indexes. Index conflict or duplicates require manual review. Development retains syncIndexes behavior.
- Mobile navigation supports Escape, focus cycling, body scroll lock and reset when switching to desktop; small-screen baseline CSS and an offline warning. Offline mode does not queue or persist medical data. No full browser or accessibility verification.
- CI workflow uses lockfiles, unit/integration tests, build and dependency audits. It must be run on a network-enabled runner; not executed here.
- Nginx/systemd configuration examples, preflight command and operating checklist.

## Local setup (Windows PowerShell / VS Code)
Use Node 22.9+ and MongoDB. Extract into a new directory, not over your old copy. Keep a backup of your development DB and original private .env and storage. Never change the FIELD_ENCRYPTION_KEY for an existing DB; doing so may make existing encrypted records unreadable.

```powershell
npm install
npm ci --prefix backend
npm ci --prefix frontend
npm ci --prefix tests
# Only for a fresh setup, not if you already have a private backend/.env:
# Copy-Item backend/.env.example backend/.env
npm --prefix backend run preflight
npm --prefix backend run db:indexes
npm run test:unit
npm run test:integration
npm run build
npm run dev
```

Local web http://localhost:5173; backend http://localhost:5000/api/v1/health. Integration tests require MongoDB binary download. Use synthetic data only. See infrastructure/mongo/README.md. For LAN development testing, explicitly configure BIND_HOST and Vite host and firewall; do not expose the dev server to the public internet.

## Single-host staging deployment (Linux, example only)
1. Provision a supported patched Linux host, private authenticated MongoDB replica set, encrypted disk/volume and SMTP account. Use a dedicated non-root service account and restrict network ingress to HTTPS. Do not expose MongoDB or port 5000 publicly.
2. Install Node, nginx and dependencies from lockfiles. Build frontend with empty VITE_API_URL (same-origin). Install code at /opt/axiom-healthai; keep it read-only to the service account. Confirm /usr/bin/node or adjust unit path.
3. Copy infrastructure/production/backend.env.example to a protected environment file, fill actual HTTPS origin and secrets. Generate independent random secrets using node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))" and node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))" for NEW databases only. Store in secret management, never commit. Existing data must retain its original key. Keep demo payments and AI disabled until validated. Configure real SMTP and test using synthetic addresses.
4. Create the persistent storage directory owned by service account, mode 0700. Run preflight and db:indexes using the same environment and account (not the sample dev .env). Review index changes on staging first; backup before migration. Never seed demos in production. Provision admin using existing documented seed procedure only after verifying it does not seed demo accounts.
5. Install and customize systemd service and nginx template. Set valid certificates/domain and confirm nginx -t before reload. Confirm service account can read code and write only the designated storage. Start service; use curl against /api/v1/health and /api/v1/health/ready; verify TLS and API no-store headers. Test WebSockets and video with actual network restrictions. Configure TURN only after provider/security review.
6. Monitor uptime, latency, DB/storage usage, errors and certificate expiry with restricted operational logs; review nginx error logs for accidental private content. Set alert owners. Keep access logging disabled or privacy-reviewed. Add CSP after browser/WebRTC compatibility validation. Do not treat this template as audited infrastructure. No deployment was performed.

## Backup and recovery runbook
- Decide and document RPO/RTO with clinic; schedule encrypted DB backups and document storage backups as a consistent recovery point. Use provider snapshots or controlled maintenance window; copying live Mongo files is not a safe backup.
- Back up DB, document storage, encryption key and infrastructure configuration; keys in separate protected secret storage. Encrypt backups, restrict access, log retrieval and verify retention/expiry. Never send backups to personal email or public cloud links.
- Restore to an isolated staging replica set and isolated storage, not production. Disable external mail/AI/notifications and public access. Verify record counts, representative encrypted fields, document hashes/availability, appointment and audit integrity, login and tenant isolation using authorized test accounts. Record recovery duration and compare with RTO. Do not overwrite production until an approved incident recovery plan exists.
- Test restore before pilot and periodically thereafter. No backup/restore has been executed in this environment. File storage is local; encryption-at-rest requires infrastructure configuration.

## Release gates (all required before live data)
- [ ] npm ci on all packages; all unit and integration tests green; CI and high/critical dependency review (do not ignore audit failures).
- [ ] Browser testing at 320, 375, 768, 1024 and 1440px, Android/iOS, keyboard, screen reader, light/dark, zoom 200%. Check no clipped dialogs/forms/tables. Test offline/slow network and reload.
- [ ] Independent security review: tenant isolation, IDOR, session revocation, MFA, rate limiting, file upload scanning, authorization on every route/socket, secret management, logs, consent, deletion, backups, incident response. Load test only synthetic data.
- [ ] Clinical review of AI, reminders, emergency copy, reports, queue, referrals and actual provider workflows. SOS is not dispatch; bed availability is staff-reported. Do not promise emergency care or diagnosis. All external integrations need actual authorization and verification.
- [ ] Privacy/consent/retention/legal review by qualified local experts; no legal compliance claim. Review data processor agreements, access, patient rights, translations, and health data sharing.
- [ ] Real SMTP, SMS and WhatsApp require approved provider, consent, opt-out, minimal content, retry/idempotency, delivery receipts and secure templates. Existing email transport retained/hardened; no SMS or WhatsApp sending added. Do not send report content or diagnoses by notification.
- [ ] Full Hindi/Marathi/English localization and clinician-approved translations; only existing partial language support remains.
- [ ] Single clinic synthetic pilot, then approved limited real-data pilot only after signoff. Named clinical, technical and privacy owners; rollback plan; staff training; support escalation. Verify all Phase 1–8 workflows, not only new screens.
- [ ] External ambulance, ABHA/ABDM, payment, insurer, lab/pharmacy, wearables and clinical remote monitoring remain pending. Multi-instance deployment requires distributed rate limit store, shared secure storage, Socket.IO adapter and distributed job coordination.

## Verification on this release
8 focused Phase 9 pure-unit tests passed. Full unit run: 142 passing, 5 test-file failures (missing zod). Integration run: 10 test files blocked by missing mongodb-memory-server/socket.io-client. Vite build blocked by missing vite. npm registry DNS EAI_AGAIN prevented dependency installation. JavaScript/JSX/MJS parser check performed with TypeScript parser (not type checking, import resolution or bundling); see final verification note. No dependency audit, deployment, database, real provider, responsive device or clinical test was completed. A full security audit and production signoff remain outstanding.

Final parser check: 256 JavaScript/JSX/MJS source and test files, zero parser diagnostics. The full unit suite is not green (five files could not load). Do not interpret the 142 passing tests as end-to-end coverage.
