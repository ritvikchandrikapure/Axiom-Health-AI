# Phase 6 — Connected healthcare (internal clinic pilot)

This is a development upgrade to the Phase 5 archive. Use synthetic data only. It does not connect to third-party providers and is not production-ready.

## Implemented workflows

- Patient portal → Connected healthcare (`/patient/connected`): submit a lab test/collection enquiry (clinic or home), ask for assistance with an existing issued prescription, or ask the clinic billing team for coverage/cashless/reimbursement assistance. Patient can see their own request history and cancel while requested. A confirmation means the clinic has acknowledged the request, NOT that a time slot, lab order, delivery or insurance benefit is guaranteed.
- Hospital and eligible doctor portals → Laboratory (`/laboratory`), Pharmacy (`/pharmacy`), Billing & insurance (`/billing`), Bed capacity (`/beds`). Read and manage permissions differ by role. Authorized staff can confirm or decline a request, then mark confirmed requests completed or declined. No actual lab dispatch, sample pickup or medicine sale is triggered. Pharmacy staff can open the linked issued prescription; status is rechecked when confirming/completing. Staff must check current prescription and applicable pharmacy procedures before any real-world action. Lab staff arrange details directly with the patient; reports continue through existing records/report review workflow.
- Bed capacity: organization admins and clinic-owner doctors can enter ward-specific staffed/available bed counts. Revision checks prevent concurrent updates silently overwriting each other. Counts expire from display after 30 minutes; this is staff-reported information, not real-time inventory, emergency admission or reservation. Patients see only the connected clinic. Patient view refreshes every minute. Staff should update as capacity changes. Maximum 100 wards returned; no ward deletion in this release.
- Patient → Payments (`/patient/payments`): read-only, paginated consultation payment records. Billing staff can view their organization records. Existing demo online payment and offline collection infrastructure is preserved; no real payment gateway or tax invoice generation. Video/chat consultations reuse existing Phase 5 WebRTC and Socket.IO features; they have not been independently validated in this release.

## Data and access

New MongoDB models: ConnectedRequest, BedCapacity. Existing tenant middleware, role permissions, validation, strict audit writes and encryption key are reused. Request details are encrypted; the patient ID, prescription ID, request kind and status remain structured metadata. No public listing of records, no external data transfers, no insurance identity/policy data, no new external credentials. Patient consent is required per request. UUID idempotency keys avoid repeated submissions with the same payload; changed payload with the same key conflicts. Status updates use expected-state matching. Patient records and prescriptions must be owned by the authenticated patient and within the active organization. Staff requests are filtered by department permission and organization. New bed permissions: bed:read, bed:manage. Admins can manage counts; selected clinical/reception roles can read. Existing role catalogue synchronizes at server startup. Production privacy, retention, audit correctness (including distinguishing attempted vs successful mutations), permissions, prescription cancellation races, pagination and concurrency need independent review.

API base `/api/v1/connected`:
- GET `/me/prescriptions`, GET/POST `/me/requests`, PATCH `/me/requests/:id/cancel`
- GET `/staff/requests/:kind`, PATCH `/staff/requests/:id`, GET `/staff/pharmacy/:id/prescription`
- GET `/me/payments`, GET `/staff/payments`
- GET/POST `/beds`, PATCH `/beds/:id`

## Setup and verification

Use Node 22.9+ and a separate development MongoDB database. Preserve private `.env` and FIELD_ENCRYPTION_KEY from existing installation; do not commit secrets. Back up existing data before index synchronization. From project root:

```sh
npm install
npm run install:all
npm --prefix backend run db:indexes
npm run dev
npm run test:unit
npm run test:integration
npm run build
```

Create a synthetic clinic, patient, issued prescription, lab technician, pharmacist, billing staff and admin; test all flows, separate organization and patient denial cases, expired bed counts, concurrent changes, video consultation, mobile layout and accessibility. New test files: `tests/backend/unit/connected.test.js`, `tests/backend/integration/connected.test.js`.

Observed in creation environment: 7/7 new focused tests passed; full unit command reported 118 passing tests and 5 failing test files due to missing zod. 235 JS/JSX files parsed with TypeScript's JS/JSX parser, zero syntax diagnostics. This is syntax-only, not full type-check/build. npm registry DNS failed (EAI_AGAIN); Vite missing; integration test cannot load mongodb-memory-server. No live MongoDB, browser, external services or device verification was completed. Do not use real patient data until all validation and deployment prerequisites are satisfied.

## External integrations intentionally pending

- ABHA/ABDM: official sandbox and onboarding, authorized credentials, consent workflow, identity verification and applicable interoperability testing. No fake ABHA creation or verification.
- Insurers/TPAs: contracted API, coverage/claim verification, document handling, reconciliation; currently clinic enquiries only.
- Lab/pharmacy partners: provider agreements, clinical verification, catalog/pricing, appointment/collection logistics, licensed pharmacy fulfillment, result delivery and secure interoperability.
- Payments: contracted gateway, server-side verification, signed webhooks, refund/reconciliation and compliance. Existing demo payment does not move money.
- Video: actual two-device testing, TURN provisioning and network/security verification before deployment.
- Bed data: provider integrations, live feed accuracy, emergency acceptance and operational verification. Current counts are manual.
- Real pilot, notifications, translations for new pages, security and performance audits, data retention and all-device testing remain pending.
