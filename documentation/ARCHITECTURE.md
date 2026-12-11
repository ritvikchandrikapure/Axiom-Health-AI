# Architecture (Phase 1-3: accounts, tenancy, appointments, records, prescriptions)

## Folder structure
```
backend/src
  config/        env (zod-validated, fails fast), db (connect, transactions, permission sync), logger (redacting JSON logs)
  constants/     permissions (34), roles (10 system roles), portals
  models/        11 Mongoose models; plugins/tenantPlugin.js
  middleware/    authenticate, authorize, validate, sanitizeInput, requestContext, rateLimiters, errorHandler
  utils/         pure, unit-tested: rbac, tenantScope, tokens (JWT), password, totp, crypto, lockout, sanitize, redact, pagination
  validators/    strict zod schemas per area
  services/      business logic (auth, session, mfa, member, role, patient, organization, platform, audit, mail)
  controllers/   thin HTTP adapters
  routes/        route tables with explicit per-route guards
  scripts/       seed.js, syncIndexes.js
frontend/src
  components/ui      design-system primitives          components/layout   sidebar, topbar, breadcrumbs, PortalLayout
  components/auth    route guards                      context/            AuthContext, ToastContext
  config/portals.js  nav per portal (+ "planned")      lib/                api (silent refresh), validators, format, permissions
  hooks/             useForm, useAsync, useDebounce    pages/              auth, account, shared, one folder per portal
```
Dependency direction: `routes → controllers → services → models/utils`. Utilities never import services. Security-critical logic lives in `utils/` as pure functions so it can be unit-tested without a database.

## Multi-tenancy
A **User** is a global identity. Access to an organization exists only through a **Membership** (`userId`, `organizationId`, `roleKey`, `status`). Tenant-owned collections (branches, memberships, custom roles, patients, counters, audit logs) carry `organizationId`.

Two independent layers keep tenants apart:
1. **`tenantRepo(Model, organizationId)`** is the sanctioned data-access path. Every read/write is pinned: the caller's filter is nested under `$and` beside the tenant clause (so `$or` cannot widen it); a caller filter that mentions `organizationId` anywhere, or uses `$where`/`$function`, is rejected; create payloads have server-owned fields stripped and the tenant forced; updates may not touch protected paths; invalid ids never reach the database.
2. **`tenantPlugin`** is the backstop. Any `find/update/delete/count/aggregate` on a tenant model without a *concrete* `organizationId` (an operator such as `$ne` does not count) throws `TenantIsolationError` (a 500 that is logged loudly). `organizationId` is `immutable`. The few legitimate cross-tenant reads (sign-in membership lookup, platform counts) call `unscoped()` explicitly, which is greppable and reviewed.

Where the tenant comes from: **only** the signed access token (`oid`), confirmed against an active Membership and a live Organization on every request. Headers, query strings and bodies are never read for tenant identity, and strict schemas reject an `organizationId` field outright.

Super Admin has a platform role and **no organization context**. It holds no `patient:*` or `clinical:*` permissions, platform endpoints return counts and organization metadata only, and the platform audit view excludes `phi` events.

## Authentication flow
```
login ──password ok──▶ (mfa?) ──▶ finalizeLogin
   │                      └─ mfaToken (5 min, use="mfa") ─▶ /auth/mfa/login (TOTP or backup code, single-use)
   ▼
 Session row (refresh-token SHA-256, device id, ip, expiry)  +  access JWT (15 min: sub, sid, ver, oid, mid)
   ▼
 every request: verify JWT → load Session (not revoked) → load User (active, tokenVersion matches)
                → load Membership (active, same org as session) → load Organization (trial|active)
                → resolve permissions (system role from code | custom role from this org)
```
`tokenVersion` is bumped on password change/reset to invalidate outstanding access tokens; password reset also revokes all sessions. Refresh rotation: each refresh token works once; presenting a rotated token revokes the session (with a 10-second grace window for two tabs refreshing together).

## RBAC
Permissions are `resource:action` strings. System roles are defined **in code**, so a database edit cannot widen a built-in role. Custom roles are per-organization documents; their permissions are filtered to org-grantable ones at resolution time. Assigning or editing a role is subject to anti-escalation, enforced server-side for invites, role changes and custom-role CRUD: a **delegate** (e.g. a custom role holding `member:invite`) can only hand out permissions they hold themselves, while an **Org Admin** holds the non-delegable `role:assign_any` and may staff any organization-level role (doctor, nurse, …) without holding clinical permissions itself. `role:assign_any` can never be placed in a custom role, and platform permissions are never grantable inside an organization. The UI hides what you cannot use, but that is cosmetic; every route declares `requirePermission(...)`.

## Data model (Phase 2)
| Collection | Tenant-scoped | Key indexes |
|---|---|---|
| organizations | no | `slug` unique; `status+createdAt` |
| organizationbranches | yes | `{organizationId, code}` unique |
| users | no (global identity) | `email` unique; token-hash sparse indexes |
| memberships | yes | `{organizationId, userId}` unique; `{userId, status}` |
| roles (custom) | yes | `{organizationId, key}` and `{organizationId, name}` unique |
| permissions | no | `key` unique (mirror of the code catalog, synced at start-up) |
| patients | yes | `{organizationId, mrn}` unique; `{organizationId, userId}` partial-unique; name/phone/status indexes |
| counters | yes | `{organizationId, name}` unique (atomic MRN sequence) |
| sessions | no (user-scoped) | `refreshTokenHash` unique; TTL on `expiresAt` |
| loginhistories | no (user-scoped) | `{userId, createdAt}`; TTL ~13 months |
| auditlogs | yes (null = platform event) | `{organizationId, createdAt}`, category/actor/action indexes; append-only hooks |

Multi-document writes (organization registration, clinic-linked patient registration, patient-to-clinic linking, member invite, patient create with MRN) use transactions (replica set required). Organization registration supports clinic administrators and solo doctors. A solo doctor can register a clinic and use one account for doctor and clinic-owner workflows; this built-in role is limited to the organization they created. Patients may create a standalone login without an organization; until they join a clinic from the booking directory or by its code, they have no tenant context and cannot access clinic records or appointments. Patients may join multiple hospitals/clinics; each organization gets its own patient profile and records remain tenant-isolated. When joining from booking or the patient home, DOB and gender are not required; a clinic patient record can initially omit DOB, which the patient may add later from their profile. New patient registration directly linked to a clinic still requires DOB.

Patients and doctors can deactivate their global account after password confirmation. Access and active memberships stop immediately; signing in within 30 days cancels deletion and restores memberships. After the grace period, login/profile data, sessions, login history, and doctor directory profiles are removed or anonymized. Clinic-owned patient charts (including identifying details already stored in them), appointments, memberships, and append-only audit history are retained.

All signed-in roles can edit their global account name and email. Changing email requires the current password, switches the sign-in address immediately, revokes other sessions, and sends a verification link to the new address. Patient account edits do not rewrite the clinic-owned patient chart.

## Frontend
- **Design system:** tokens in `tailwind.config.js` (the brief's palette, Inter, 8/12 px radii, one shadow scale); all pages compose `components/ui`. One expressive element (ECG trace on the sign-in brand panel); everything else is deliberately calm.
- **State:** access token held in memory only; page reload recovers via the refresh cookie. `AuthContext` holds the server-provided identity (user, role, permissions, active org, memberships, portal).
- **Routing:** route-level code splitting; `RequireAuth → RequirePortal → PortalLayout → RequirePermission`. Unbuilt modules are hidden unless `VITE_SHOW_PLANNED=true`.
- **Forms:** `useForm` + zod schemas that mirror the server's; server field errors are mapped back onto inputs.
- **Resilience:** every data view has loading skeletons, empty states and retryable error states; a root error boundary prevents blank screens.

## Care module (appointments, records, prescriptions)
- **Who is a doctor:** any active member whose role holds `clinical:sign` (built-in Doctor or a custom role with it). `DoctorProfile` stores specialty, fee, visit length and weekly hours (wall-clock times in the *organization's* time zone).
- **Slots:** `utils/slots.js` converts wall-clock hours to UTC instants with `Intl` (no date library), handling daylight saving; unit-tested against DST switch days. Booked time is subtracted by overlap.
- **Patient booking:** patients can search the active hospital/clinic directory and connect to another organization when booking. A separate clinic-scoped patient profile is created there; appointment availability is limited to that doctor's configured hours and shown in the selected clinic's time zone. Patients can edit the time and reason of their own upcoming scheduled appointments, but cannot change the doctor or clinic.
- **Booking integrity:** the service re-derives the slot list and requires an exact match, then inserts; a unique *partial* index `(organizationId, doctorUserId, start)` where `active:true` is the concurrency guard (`active` is cleared on cancel/complete/no-show). Reschedules use the same guard.
- **Status machine:** `utils/appointmentRules.js` (pure, tested). Patients can cancel only their own scheduled future appointments.
- **Records:** `Encounter` is `draft → signed`. Signed records are never updated in place: amendments use optimistic concurrency (`version` in the filter), store before/after per field and are append-only. Drafts are private to their author; patients only ever receive signed content, projected to a patient-safe shape.
- **Prescriptions:** draft → issued → cancelled. Issuing runs `findAllergyConflicts` (conservative string match; not a drug database) and requires an explicit, recorded override on conflict. RX numbers come from the atomic per-tenant counter.
- **Access:** reception/org admin schedule but have no clinical permissions; nurses write notes/allergies but cannot sign or prescribe; patients use `/me/*` endpoints that resolve their own patient record from the authenticated user id.

## Running without Docker
`npm run dev` starts the API (`node --watch`) and Vite together. MongoDB is Atlas or a local install. With a single-node local MongoDB set `ENABLE_TRANSACTIONS=false`; registration/MRN steps then run without a transaction.
