# API reference (v1)

Base URL: `/api/v1`. JSON in, JSON out. Generated routes table below is derived from `backend/src/routes/*.js`.

## Conventions

**Success:** `{ "success": true, "data": …, "meta"?: { page, limit, total, totalPages } }`
**Error:** `{ "success": false, "error": { "code", "message", "details"?, "requestId" } }`
`details` (validation errors) is `[{ location, field, message }]`. Quote `requestId` when reporting a problem; it is also returned as the `X-Request-Id` header.

**Authentication**
- `POST /auth/login` returns a short-lived **access token** (default 15 min) in the body and sets an **httpOnly, SameSite=Strict refresh cookie** (`axiom_rt`, path `/api/v1/auth`). The refresh token is never in a response body.
- Send the access token as `Authorization: Bearer <token>`.
- `POST /auth/refresh` and `/auth/logout` use the cookie and **require the header `X-Axiom-Client: web`** (CSRF defence). Refresh tokens rotate on every use; replaying an old one revokes the session.
- A token carries the active organization (`oid`) and membership (`mid`). They are **re-validated against the database on every request**. No endpoint reads a tenant id from the URL, query, body or headers.

**Validation:** all request bodies use strict schemas. **Unknown fields are rejected** with `400 VALIDATION_ERROR`. This is deliberate (mass-assignment and tenant-id forgery protection).

**Pagination:** `?page=1&limit=20` (limit max 100) plus endpoint-specific `search`/filters.

## Common error codes
| HTTP | code | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_ID`, `WEAK_PASSWORD`, `INVALID_OR_EXPIRED_TOKEN`, `INVALID_MFA_CODE`, `CLIENT_HEADER_REQUIRED` | Bad input |
| 401 | `UNAUTHENTICATED`, `TOKEN_EXPIRED`, `INVALID_TOKEN`, `SESSION_REVOKED`, `INVALID_CREDENTIALS`, `INVALID_REFRESH_TOKEN`, `REFRESH_RACE`, `MFA_TOKEN_INVALID` | Not signed in / session over (`REFRESH_RACE`: another tab just rotated the cookie; retry once) |
| 403 | `FORBIDDEN`, `PERMISSION_ESCALATION`, `ORGANIZATION_CONTEXT_REQUIRED`, `ORGANIZATION_SUSPENDED`, `MEMBERSHIP_INACTIVE`, `ACCOUNT_SUSPENDED`, `EMAIL_NOT_VERIFIED`, `NO_ACTIVE_MEMBERSHIP`, `SELF_MODIFICATION` | Understood but not allowed |
| 404 | `NOT_FOUND`, `ROUTE_NOT_FOUND`, `ORGANIZATION_NOT_FOUND` | Missing **or in another tenant** (no existence leak) |
| 409 | `SLOT_UNAVAILABLE`, `SLOT_TAKEN`, `INVALID_TRANSITION`, `ENCOUNTER_SIGNED`, `VERSION_CONFLICT`, `ALLERGY_CONFLICT`, `PRESCRIPTION_LOCKED`, `ALLERGY_EXISTS`, `CANNOT_CANCEL`, `DUPLICATE`, `EMAIL_IN_USE`, `ROLE_IN_USE`, `ROLE_NAME_TAKEN`, `LAST_ORG_ADMIN`, `ROLE_NOT_INVITABLE`, `ROLE_NOT_EDITABLE`, `NO_CHANGE` | State conflict |
| 423 | `ACCOUNT_LOCKED` | Too many failed sign-ins |
| 429 | `RATE_LIMITED` | Slow down |

## Endpoints
| Method | Path | Auth | Permission |
|---|---|---|---|
| `GET` | `/api/v1/audit-logs` | Bearer + organization | `audit:read` |
| `GET` | `/api/v1/platform/stats` | Bearer | `platform:stats:read` |
| `GET` | `/api/v1/platform/organizations` | Bearer | `platform:organizations:read` |
| `PATCH` | `/api/v1/platform/organizations/:organizationId/status` | Bearer | `platform:organizations:manage` |
| `GET` | `/api/v1/platform/audit-logs` | Bearer | `platform:audit:read` |
| `POST` | `/api/v1/auth/register/organization` | Public (rate limited) | Organization setup; `ownerType: "solo_doctor"` is supported only with `organizationType: "clinic"` |
| `POST` | `/api/v1/auth/register/patient` | Public (rate limited) |  |
| `GET` | `/api/v1/auth/booking-organizations` | Bearer | Patient account |
| `POST` | `/api/v1/auth/join-organization` | Bearer | Patient account; date of birth is optional and can be added later |
| `POST` | `/api/v1/auth/login` | Public (rate limited) |  |
| `POST` | `/api/v1/auth/mfa/login` | Public (rate limited) |  |
| `POST` | `/api/v1/auth/verify-email` | Public (rate limited) |  |
| `POST` | `/api/v1/auth/resend-verification` | Public (rate limited) |  |
| `POST` | `/api/v1/auth/forgot-password` | Public (rate limited) |  |
| `POST` | `/api/v1/auth/reset-password` | Public (rate limited) |  |
| `POST` | `/api/v1/auth/refresh` | Cookie + `X-Axiom-Client` |  |
| `POST` | `/api/v1/auth/logout` | Cookie + `X-Axiom-Client` |  |
| `GET` | `/api/v1/auth/me` | Bearer | (any signed-in user) |
| `POST` | `/api/v1/auth/switch-organization` | Bearer | (any signed-in user) |
| `POST` | `/api/v1/auth/change-password` | Bearer | (any signed-in user) |
| `POST` | `/api/v1/auth/logout-all` | Bearer | (any signed-in user) |
| `GET` | `/api/v1/auth/sessions` | Bearer | (any signed-in user) |
| `DELETE` | `/api/v1/auth/sessions/:sessionId` | Bearer | (any signed-in user) |
| `GET` | `/api/v1/auth/login-history` | Bearer | (any signed-in user) |
| `POST` | `/api/v1/auth/mfa/setup` | Bearer | (any signed-in user) |
| `POST` | `/api/v1/auth/mfa/enable` | Bearer | (any signed-in user) |
| `POST` | `/api/v1/auth/mfa/disable` | Bearer | (any signed-in user) |
| `GET` | `/api/v1/doctors` | Bearer + organization | any of `appointment:read`, `self:appointments:manage` |
| `GET` | `/api/v1/doctors/:userId/profile` | Bearer + organization | `appointment:read` |
| `PUT` | `/api/v1/doctors/:userId/profile` | Bearer + organization | `appointment:manage` |
| `GET` | `/api/v1/doctors/:userId/slots` | Bearer + organization | any of `appointment:read`, `self:appointments:manage` |
| `GET` | `/api/v1/appointments` | Bearer + organization | `appointment:read` |
| `POST` | `/api/v1/appointments` | Bearer + organization | `appointment:manage` |
| `PATCH` | `/api/v1/appointments/:appointmentId/status` | Bearer + organization | any of `appointment:manage`, `clinical:write` |
| `POST` | `/api/v1/appointments/:appointmentId/reschedule` | Bearer + organization | `appointment:manage` |
| `GET` | `/api/v1/me/appointments` | Bearer + organization | `self:appointments:manage` |
| `POST` | `/api/v1/me/appointments` | Bearer + organization | `self:appointments:manage` |
| `POST` | `/api/v1/me/appointments/:appointmentId/reschedule` | Bearer + organization | `self:appointments:manage` |
| `POST` | `/api/v1/me/appointments/:appointmentId/cancel` | Bearer + organization | `self:appointments:manage` |
| `GET` | `/api/v1/me/records` | Bearer + organization | `self:records:read` |
| `GET` | `/api/v1/patients/:patientId/chart` | Bearer + organization | `clinical:read` |
| `POST` | `/api/v1/patients/:patientId/allergies` | Bearer + organization | `clinical:write` |
| `DELETE` | `/api/v1/patients/:patientId/allergies/:allergyId` | Bearer + organization | `clinical:write` |
| `POST` | `/api/v1/encounters` | Bearer + organization | `clinical:write` |
| `GET` | `/api/v1/encounters/:encounterId` | Bearer + organization | `clinical:read` |
| `PATCH` | `/api/v1/encounters/:encounterId` | Bearer + organization | `clinical:write` |
| `POST` | `/api/v1/encounters/:encounterId/sign` | Bearer + organization | `clinical:sign` |
| `POST` | `/api/v1/encounters/:encounterId/amend` | Bearer + organization | `clinical:sign` |
| `POST` | `/api/v1/prescriptions` | Bearer + organization | `clinical:sign` |
| `GET` | `/api/v1/prescriptions/:prescriptionId` | Bearer + organization | `clinical:read` |
| `PATCH` | `/api/v1/prescriptions/:prescriptionId` | Bearer + organization | `clinical:sign` |
| `POST` | `/api/v1/prescriptions/:prescriptionId/issue` | Bearer + organization | `clinical:sign` |
| `POST` | `/api/v1/prescriptions/:prescriptionId/cancel` | Bearer + organization | `clinical:sign` |
| `GET` | `/api/v1/organization` | Bearer + organization | `organization:read` |
| `PATCH` | `/api/v1/organization` | Bearer + organization | `organization:update` |
| `GET` | `/api/v1/organization/stats` | Bearer + organization | `organization:update` |
| `GET` | `/api/v1/organization/members` | Bearer + organization | `member:read` |
| `POST` | `/api/v1/organization/members` | Bearer + organization | `member:invite` |
| `PATCH` | `/api/v1/organization/members/:membershipId` | Bearer + organization | `member:update` |
| `GET` | `/api/v1/roles` | Bearer + organization | `role:read` |
| `GET` | `/api/v1/permissions` | Bearer + organization | `role:read` |
| `POST` | `/api/v1/roles` | Bearer + organization | `role:manage` |
| `PATCH` | `/api/v1/roles/:roleId` | Bearer + organization | `role:manage` |
| `DELETE` | `/api/v1/roles/:roleId` | Bearer + organization | `role:manage` |
| `GET` | `/api/v1/patients/me` | Bearer + organization | `self:profile:read` |
| `PATCH` | `/api/v1/patients/me` | Bearer + organization | `self:profile:update` |
| `GET` | `/api/v1/patients` | Bearer + organization | `patient:read` |
| `POST` | `/api/v1/patients` | Bearer + organization | `patient:create` |
| `GET` | `/api/v1/patients/:patientId` | Bearer + organization | `patient:read` |
| `PATCH` | `/api/v1/patients/:patientId` | Bearer + organization | `patient:update` |

Health (no auth): `GET /api/v1/health` (liveness), `GET /api/v1/health/ready` (503 until MongoDB is connected).

## Notable behaviours
- **Registration endpoints always answer `202` with the same message**, whether or not the email already exists (an existing owner is emailed a notice instead). This prevents account enumeration.
- **Sign-in:** wrong password and unknown email return the same `INVALID_CREDENTIALS`. Status problems (`ACCOUNT_SUSPENDED`, `EMAIL_NOT_VERIFIED`) are only revealed after a correct password. If MFA is on, `login` returns `{ mfaRequired: true, mfaToken }` (5-minute token that cannot be used as an access token); finish with `POST /auth/mfa/login`.
- **MFA:** `mfa/setup` returns `{ secret, otpauthUrl }`; `mfa/enable` (with a current code) returns 10 single-use `backupCodes` **once**.
- **Patient endpoints:** staff use `/patients`; a patient uses `/patients/me` (limited to phone, blood group, address, emergency contact). The `patient` role cannot call `/patients`, even for its own id.
- **Audit:** reading or listing patients writes a `phi` audit event; a failed write blocks the single-patient read. Super Admin's `/platform/audit-logs` never includes `phi` events.
- **Role changes:** org admins (`role:assign_any`) may assign/compose any organization-level role; everyone else may only hand out permissions they hold; platform permissions and `role:assign_any` can never be granted through an organization role; the last active `org_admin` cannot be demoted or suspended; you cannot change your own membership.

## Appointments, records and prescriptions
- **Slots are computed by the server** from the doctor's weekly hours in the *organization's* time zone (daylight saving handled), minus overlapping active appointments. A booking must match a returned slot exactly (`NOT_A_SLOT` otherwise).
- **No double booking:** a unique partial index on `(organizationId, doctorUserId, start)` where `active=true` makes concurrent bookings of the same slot succeed exactly once; the others get `409 SLOT_UNAVAILABLE` / `SLOT_TAKEN`.
- **Patients** book through `/me/appointments` (at least 60 minutes ahead), can edit the time and visit reason on their own upcoming scheduled appointments, and may cancel only their own, still-scheduled, future appointments. Rescheduled slots must be at least 60 minutes ahead and inside the doctor's schedule. Only `in_person` can be booked until the telemedicine phase.
- Patients can search active hospitals/clinics with `/auth/booking-organizations`; joining a selected organization creates a separate patient profile there. Clinic records are never shared across organizations.
- **Status flow:** `scheduled → checked_in → completed`; `scheduled → cancelled | no_show` (no-show only after the start time). Terminal states are final.
- **Visit notes:** private `draft` (author only) → `signed`. Signed records cannot be edited (`409 ENCOUNTER_SIGNED`); the author amends with a reason, which stores before/after values and bumps `version`. Only signed notes reach the patient.
- **Prescriptions:** only holders of `clinical:sign` can prescribe. Issue checks recorded allergies and returns `409 ALLERGY_CONFLICT` with `details.conflicts`; re-send with `{"acknowledgeAllergy": true}` to override (recorded). Issued prescriptions are locked; cancel requires a reason. Numbers (`RX-000001`) are allocated atomically per organization.
- All reads/writes of clinical data are audited under category `phi`; the single-record and chart reads fail closed if the audit write fails.

## AI endpoints (v0.4)
AI chat is available to signed-in organization members with the relevant permission. AI is **off by default per organization**; an organization admin controls availability. Limits: `429 AI_USER_LIMIT` / `AI_ORG_LIMIT`. Provider failures return a generic `502/503` (`AI_PROVIDER_ERROR`, `AI_UNAVAILABLE`); provider text and keys are never exposed.

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/ai/status` | `self:ai:use`, `ai:clinical:use` or `ai:org:manage` | enabled? demo provider? clinic phone? |
| POST | `/ai/chat` | `self:ai:use` or `ai:clinical:use` | `{conversationId?, message}`. Patients: emergencies get a fixed reply (112/108, Tele-MANAS 14416) and never reach the model. Replies are guarded (no "I am a doctor", no dosing). |
| GET/DELETE | `/ai/conversations[/:id/messages]` | same | own conversations only; admins cannot read content |
| — | `/ai/summary`, `/ai/note-draft`, `/ai/drafts`, `/ai/drafts/:id/review` | — | Removed; return 404 |
| POST | `/documents` | `clinical:write` | `{patientId, fileName, contentBase64, note?}`; PDF/PNG/JPEG/WebP by magic bytes, size-limited |
| GET | `/patients/:id/documents`, `/documents/:id/download` | `clinical:read` | downloads are audited and fail closed |
| — | `/documents/:id/extract` | — | Removed; report files can still be uploaded and downloaded |
| GET/PUT | `/ai/settings` | `ai:org:manage` | `{enabled:boolean}` |
| GET | `/ai/usage` | `ai:org:manage` | counters only |
| GET | `/platform/ai-usage` | `ai:platform:read` | counters only, across organizations |


## Online consultations (chat and video)

All routes are under `/api/v1`, need a bearer token and a clinic (tenant). Real-time chat and the video call use Socket.IO (below).
A consultation is an `Appointment` with `mode` of `chat` or `video`. Every doctor offers **in-person, chat and video** by default;
a doctor can narrow this in **My schedule → Visit types** (`consultationModes` on the doctor profile, at least one required).

**Payment rules (enforced on the server):** chat and video are **never free**. A doctor must have a consultation fee above 0 to offer them (saving online types with fee 0 returns `400 FEE_REQUIRED_FOR_ONLINE`; booking returns `409 ONLINE_FEE_REQUIRED`), the patient must **pay online** first, and the room, chat, call and report sharing only open for a consultation whose `paymentStatus` is `paid` (`PAYMENT_REQUIRED` otherwise). For **in-person** appointments the patient chooses `paymentMode`: `online` (pay now, slot held) or `offline` (pay at the clinic, status `offline_due`, default). Reception/doctor records money received at the clinic with `POST /appointments/:id/payment/collect { method: cash|card|upi }`.

**Lifecycle:** patient books (`POST /me/appointments` with `mode`, and `paymentMode` for in-person) → payment `pending`, slot held for `PAYMENT_WINDOW_MINUTES` →
patient pays → doctor sees a **request** → accepts (or declines, which refunds) → both enter the room inside the join window →
doctor ends the consultation (appointment `completed`, chat becomes a read-only transcript).

| Method and path | Who | What |
| --- | --- | --- |
| `POST /me/appointments` | patient | Existing endpoint. New optional `mode`: `in_person` (default), `chat`, `video`. The price is never sent: the server computes it from the doctor's fee. Response adds `paymentStatus`, `amount`, `paymentDueAt`, `requestStatus`. |
| `POST /me/appointments/:id/reschedule` | patient | Existing endpoint. Optional `mode` changes the consultation type and `paymentMode` (in-person only) changes online/at-clinic while unpaid. Unpaid: the payment is re-planned (online types force online payment). Already paid: the money stays, only the visit type changes (a new online consultation still needs the doctor's acceptance). |
| `POST /appointments/:id/payment/collect` | reception / doctor (`appointment:manage`) | Record a fee received at the clinic for an `offline_due` appointment. Issues a receipt, marks it `paid`. |
| `GET /me/appointments/:id/payment` | patient | Amount, status, receipt of one of my online consultations. |
| `POST /me/appointments/:id/pay` | patient | Demo online payment `{ method: upi\|card\|netbanking\|wallet, simulate?: 'failure' }`. Declined: `402 PAYMENT_DECLINED` (still payable). Success: payment `paid`, receipt `RCPT-000001`. Repeating is idempotent. `503` when demo payments are disabled. |
| `GET /consultations` | patient or doctor | My online consultations with payment details and message counts (`when=upcoming\|past`, `mode`, paging). |
| `GET /consultations/requests` | doctor | Paid (or free) requests waiting for an answer. |
| `POST /consultations/:id/accept` / `decline` | the booked doctor | Decline takes `{ reason? }` and refunds a paid booking. |
| `POST /consultations/:id/end` | the booked doctor | Completes the appointment and closes the room. |
| `GET /consultations/:id` | the two participants | Room state: `canJoin`, `blocked` code (`TOO_EARLY`, `PAYMENT_REQUIRED`, `AWAITING_DOCTOR`, `COMPLETED`, …), `opensAt`. |
| `GET /consultations/:id/rtc-config` | participants | ICE servers for WebRTC (video only, room must be open). |
| `GET /consultations/:id/messages` | participants | Transcript, `before` + `limit` paging. Audited (strict). |
| `POST /consultations/:id/attachments` | participants | Share a report `{ fileName, contentBase64, caption? }` (PDF/PNG/JPEG/WebP, content sniffed, `AI_MAX_DOCUMENT_MB`). Stored as a `MedicalDocument` too, so it shows in the patient chart. |
| `GET /consultations/:id/attachments/:messageId` | participants | Download. Audited (strict). |

Only the two people on the appointment can use room endpoints; everyone else (including org admins and other clinics) receives `404`.

### Socket.IO (same server and port, path `/socket.io`)
Connect with `io(url, { auth: { token: <access token> } })`. The token is re-validated against the database exactly like a REST call,
and every minute connections whose session was revoked or whose membership ended are dropped. All events take `{ appointmentId, ... }` and reply through an ack `{ ok, error? }`.

| Client → server | Meaning |
| --- | --- |
| `consult:join` / `consult:leave` | Enter or leave the chat room (only when the room is open). |
| `chat:send { text, clientId }` | Persist and broadcast a message (`clientId` makes retries idempotent). |
| `chat:typing { typing }` | Typing indicator. |
| `call:join` / `call:leave` | Enter the video call (one connection per person; an older tab gets `call:replaced`). |
| `rtc:signal { description?, candidate? }` | WebRTC offer/answer/ICE, relayed only to the other person in the call. |
| `call:media-state { audio, video }` | Mute / camera indicator. |

Server → client: `chat:message`, `chat:typing`, `presence`, `call:peer-joined`, `call:peer-left`, `call:replaced`, `rtc:signal`,
`call:media-state`, `consult:ended`, `consult:update { kind: request\|accepted\|declined\|cancelled\|expired\|completed\|message }`, `auth:expired`.
