# Phase 13 — Family safety & emergency notifications (development pilot)

## Scope

React patient portal + existing Express/MongoDB. Existing AI and emergency calling unchanged; no AI is used to decide whether a check-in was missed. The server stores the deadline and determines overdue state on reads, independently of the patient's browser. The recipient dashboard polls every 15 seconds while open and connected. **No external push, SMS, WhatsApp, email, rescue dispatch, background sensing or 24/7 monitoring is implemented.** A missed check is not proof of an emergency. An acknowledgement is not proof of rescue.

## Setup / acceptance procedure

1. Use a separate development MongoDB and preserve the existing encryption key. Install dependencies, run `npm --prefix backend run db:indexes` (creates SafetyCheck indexes including TTL), then `npm run dev`.
2. Use two verified adult patient accounts with DOB and active memberships in the same clinic. In `/patient/preventive` → Family & caregiver, owner invites contact and recipient accepts using the private token. Existing grants expire after 30 days. No emergency data is shared by default.
3. Contact opens `/patient/family-safety` and enables safety alerts for the invitation. The owner refreshes the contact list. It shows contacts with at least 26 hours of grant validity remaining (covers maximum timer plus 24-hour alert window).
4. Owner selects contact, timer 5/15/30/60/120 minutes, optionally obtains a fresh position, reads and checks consent, submits. Verify the server confirms creation. Close owner tab. After deadline, contact must open or refresh dashboard to see the alert. Use immediate alert for quick testing. These are in-app records only. Use synthetic location for testing.
5. Contact acknowledges. Owner refreshes and sees acknowledgement. Owner checks in; encrypted location is unset and alert disappears from recipient inbox on next successful refresh. Late check-in is distinguished from timely check-in.
6. Check denial: unrelated account/clinic cannot list or acknowledge; owner cannot acknowledge as contact; unverified/deactivated users cannot use routes; opt-out/revocation prevents subsequent access; expiration excludes results even if MongoDB TTL deletion is delayed. Re-enabling opt-in may expose unexpired alerts again. Already viewed data cannot be recalled.
7. Test denied GPS, unavailable network, duplicate submit, multiple tabs, switching clinics, browser sleep, reload, 320px–1920px viewports. Ensure errors show unknown status, not success. Location is a snapshot attached at check creation, never live tracking; map link sends coordinates to external map provider only when clicked.
8. Verify public `/emergency` and dialer `tel:112` remain available without login. Never delay emergency calling for a check-in or acknowledgement.

## Data lifecycle

New tenant-scoped SafetyCheck model: owner and recipient user IDs, grant ID, client request ID, deadline, expiration, optional encrypted location, check-in and acknowledgement timestamps. Unique owner/request key protects retries; TTL index removes records after expiry (24 hours after deadline; physical deletion asynchronous). Account purge deletes related checks. Audit logs follow existing retention policy. Recipient eligibility and consent rechecked on reads and acknowledgement. Existing caregiver grant extended with `safetyOptIn` default false. No external notification payloads, credentials or patient data included in this ZIP. Dashboard limits and polling are pilot defaults; load test before use. Consent revocation cannot retract a previously viewed location, and simultaneous requests can race with revocation.

## API

- GET `/api/v1/family-safety/contacts`
- GET `/api/v1/family-safety/preferences`
- PATCH `/api/v1/family-safety/preferences/:id` `{enabled: boolean}`
- GET/POST `/api/v1/family-safety/checks` (POST: grantId, minutes, UUID clientRequestId, consent true, optional location `{lat,lng,accuracy}`; 0 means immediate alert)
- PATCH `/api/v1/family-safety/checks/:id/check-in`
- GET `/api/v1/family-safety/inbox`
- PATCH `/api/v1/family-safety/inbox/:id/acknowledge`

All require active same-clinic adult verified patient identity and self-records permission. No public location endpoint. No SMS or push provider selected; future integration requires consent, verified destinations, delivery callbacks, rate limits, outbox/retry, failure handling, operational monitoring and real-world validation.

## Verification

Eight pure rule tests passed; full unit run: 173 passed, 5 test files failed with missing dependencies. Integration run: 10 files failed due to missing packages. Frontend build blocked by missing Vite. No database, browser, device or delivery verification. Do not use this development pilot for actual emergency monitoring.
