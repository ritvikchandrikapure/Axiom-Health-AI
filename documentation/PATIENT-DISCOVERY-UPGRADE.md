# Patient discovery and code-free booking upgrade (after Phase 20)

## What changed
- Patient home (`/patient`) and provider directory (`/patient/hospitals`) work with a standalone signed-in patient account. The old clinic-code form is optional at `/patient/my-care`; QR onboarding is unchanged.
- Directory lists active/trial registered hospitals and clinics from MongoDB; search by facility name/address, city and type; pagination; address and Maps link; configured doctor specialties and visit modes. No fabricated reviews, distance, hours, or live availability. Unlisted facilities cannot be booked through this system. Organization contact fields are not published because existing records may contain private administrator details.
- A patient chooses a provider and mode, then explicitly agrees to use/create a clinic-specific profile before entering the existing booking form. New `POST /auth/booking-context` takes `{ organizationId, consent: true }` and returns a new scoped session. No clinical records are copied from another organization. Viewing directory does not create memberships or patients. This deliberately preserves the existing tenant architecture; profile creation can happen before the final appointment confirmation and persists if the patient cancels the booking form.
- Only bookable configured modes are shown as enabled. The actual doctor, fee and slot are checked via the existing appointment APIs. Existing payments and video/chat room workflows are unchanged (the payment gateway is still a demo; real payment, WebRTC deployment and clinical testing are not verified).
- Appointments, consultation history, records and profile remain scoped to the selected provider, with an empty state before selecting one. Switch provider using the header's existing organization selector. There is no merged cross-provider medical chart or appointments list.
- Responsive cards, quick actions, sidebar and mobile navigation. Existing linked-patient dashboard remains under My clinic care. Other portal functionality preserved.

## Run / test
Use the same backend `.env` and encryption key as Phase 20. Do not overwrite working database configuration. Install dependencies in the root if needed: `npm install` and `npm run install:locked`. Run `npm run dev`. No schema migration or new dependencies are required.

Manual staging tests (synthetic data only):
1. Create two hospital/clinic organizations, each with a distinct address in organization settings. Add a doctor with configured weekly schedule, consultation fee and in-person/video/chat visit modes. Check that providers without bookable doctors show disabled booking options.
2. Register a new patient without a clinic code. Sign in and confirm directory loads; verify browsing has not created any memberships or patient records.
3. Search name, city and type, paginate, view details and directions. Verify addresses are from the database.
4. Select first facility and in-person visit; continue after consent; choose doctor/date/slot, confirm booking. Check appointment on both patient and first provider portals.
5. Return to directory; choose second provider's video or chat mode. Verify booking dialog opens at second provider and only doctors offering the mode are listed. Verify fee, payment and doctor acceptance workflow using demo environment. Verify consultation room access as both authorized users.
6. Switch back to first provider via top bar; verify first appointment still exists and records do not appear in second provider. Repeat selection and verify no duplicate patient membership or patient record. Check suspended/non-patient roles cannot use the new endpoint. Ensure emergency remains accessible without selecting a clinic.
7. Test 320, 375, 768, 1024, 1440px viewports, keyboard navigation, dark theme, loading/empty/error states and browser back/forward.

## Verification performed in this environment
- 4 new focused unit tests passed; entire unit run 235 passed, 5 test-file failures due to missing zod.
- 312 JS/JSX/MJS files parsed with TypeScript parser, no syntax diagnostics.
- Full integration suite attempted; all 12 test files blocked by missing dependencies (including mongodb-memory-server). Production build attempted, Vite not installed. npm registry DNS failed (EAI_AGAIN). Actual UI rendering, MongoDB flow, consultation and browser tests remain pending. Do not use with real patient data until verification, independent security and clinical validation are completed.
