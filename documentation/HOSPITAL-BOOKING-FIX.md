# Hospital directory and appointment booking correction

Based on the patient discovery release. No new dependencies, database migration, or changes to credentials are needed.

## Correct the facility label
The directory uses `Organization.type` in MongoDB, not the name of a facility. An authorized organization administrator can open Organization settings > General > Organization type, select Hospital or Clinic as appropriate, and Save changes. This updates the existing organization, not its ID, members, appointments, or records. Do not rename or guess types from the organization's name. Complete Facility address in Settings for directory and Directions information.

## Check hospital booking eligibility
1. Sign in to the relevant hospital administrator account; open Doctors. The Bookable column uses the same server rules as the patient directory and the slot endpoint.
2. Check that the intended doctor belongs to this hospital and the membership is active with the clinical:sign permission. If the account is not active, finish the doctor's invitation/verification in Team. Invited, suspended and deleting accounts are not bookable. Development mode follows the existing REQUIRE_EMAIL_VERIFICATION policy; production still requires verification.
3. Edit schedule: save working days and hours, appointment length, Accepting new appointments, and the In-person visit type. Online chat/video require their respective modes and a positive consultation fee under existing project rules.
4. Sign in as patient and use Hospitals & clinics > Refresh providers. The hospital should show its eligible doctors. Choose Book appointment, Continue to booking, a doctor, date and an available slot. Patient appointments must start at least 60 minutes ahead. No clinic code is required. No live free slot is promised merely because the card is enabled.
5. If the card is still disabled, inspect the Bookable column and the patient browser Network responses for GET /api/v1/auth/booking-organizations and GET /api/v1/doctors after provider selection. Share only redacted errors (no tokens, passwords, private patient data or connection strings).

## Implementation
- One shared booking eligibility rule for doctor list, directory and slots; old profiles without explicitly stored acceptingAppointments/slotMinutes use their schema defaults (true/15).
- Explicitly paused doctors, accounts without eligible status, missing/invalid weekly hours and no effective consultation mode remain blocked. This does not auto-activate doctors or invent schedules.
- Admin Doctors table reports missing schedule, paused, invalid schedule, account unavailable or no effective visit mode.
- Patient directory manual refresh; clearer unavailable text; appointment link for standalone users; query-driven booking dialog reopening; clearer no-slot message.
- Organization settings expose the existing validated type field.

## Verification in this environment
- 5 new rule tests passed; full unit suite 240 passed, 5 test files failed on missing zod.
- 311 JS/JSX/MJS source files parsed with TypeScript parser; zero parse diagnostics (not a compile or type check).
- Added hospital integration regression test covering type correction, legacy defaults, permitted development account status, patient booking and invited account rejection. Attempted execution blocked by missing mongodb-memory-server.
- Production build attempted but Vite missing. npm registry lookup failed EAI_AGAIN. Real MongoDB data, actual booking, and UI behavior are not verified here.
