# Phase 5 — AI Healthcare Assistance (development pilot)

Built on the Phase 4 ZIP; existing portal routes, emergency center, clinical review and appointments remain in place. This is educational support, not a diagnostic, prescribing, emergency triage or clinical decision system.

## Patient workflow
Open Patient → Health assistant (`/patient/assistant`) after joining a clinic. Guided tools run without an AI provider:
- Visit preparation: non-exhaustive emergency warning examples, immediate call-112 and public emergency center links. No negative/low-risk classification. The checklist is not a clinically validated assessment.
- Report terms: five bilingual glossary entries with source links, a button to prepare a general AI question and a link to the Phase 3 clinic review workflow. The optional numeric interval comparison uses only the three user-entered values and requires matching-unit confirmation. It is arithmetic, not medical interpretation. Values stay in component memory, are cleared on leaving, and are not posted to the API.
- Find specialty: user-selected department filter over the existing tenant-scoped `/doctors` directory. No symptom-to-specialty diagnosis, generated doctor names or guaranteed slots. Use Appointments to check actual availability.
- Medicine safety: questions for a pharmacist, prescriptions link and general AI question template. No medication choice, dose recommendation or interaction checker.
- English/Hindi toggle for guided tools; existing AI prompt requests the user's language (including Hinglish). The rest of the portal and acknowledgement UI have not been fully localized.

## AI configuration
Keep your private backend `.env` and MongoDB/encryption settings. Existing `AI_PROVIDER=mock` demonstrates the chat with clearly labelled canned replies; it is not real AI. `AI_PROVIDER=disabled` turns off provider calls. Organization admin must enable AI in AI settings. Existing Anthropic and Gemini connectors remain available for general/synthetic demo questions if configured with an authorized server-side key and a currently valid provider model identifier. Provider accounts, model IDs, costs, terms and data-processing agreements must be verified before enabling a real service; no provider call was tested in this upgrade. Do not enter real patient data. Do not expose a key in frontend variables. Use synthetic data for all testing.

Chat now requires `acknowledged: true` before invoking any provider (`POST /api/v1/ai/chat`). Acknowledgement is per submission; the frontend resets it when editing. Previously acknowledged provider messages alone are eligible for history; old turns and local emergency/schedule turns are not forwarded. This is an acknowledgement, not proof that the input is anonymized or regulatory consent. Existing redaction is best-effort and cannot guarantee removal of all identifiers. Existing messages are still stored by the platform; use conversation deletion where appropriate. No new database migration needed for the optional flag. Review data retention and access controls before any live deployment. Local emergency responses bypass provider acknowledgement and provider settings. The frontend emergency links do not require chat.

Emergency phrase recognition expanded for Hindi and Hinglish and output heuristics now cover some Hindi/Hinglish dosing instructions. Neither regex nor an LLM reliably catches all emergencies or unsafe output. Do not rely on chat for urgent cases or treatment decisions. Actual clinical reports are intentionally sent only to the existing clinic review flow, not to external AI. Automated PDF/image interpretation, medicine-specific safety checks and clinically validated symptom assessment are not part of this phase.

## Run & test
Node 22.9+; from project root: `npm install`, `npm run install:all`, configure backend/.env using existing private values, `npm run dev`. With a disposable MongoDB test environment run `npm --prefix backend run db:indexes`, `npm run test:unit`, `npm run test:integration`, `npm run build`.

Focused dependency-free tests: `node --test tests/backend/unit/phase5-safety.test.js tests/frontend/unit/health-guide.test.js` — 6 passed in the packaging environment. Full unit run: 111 passed, 5 test-file load failures due to missing zod. JSX/JS parser check: 228 files, 0 syntax diagnostics (see final packaging check). Vite build blocked by missing Vite/dependencies. MongoDB integration, real provider requests, clinical review of the content, responsive browser/device tests, and real clinic pilot are still pending. Added integration assertion for acknowledgement; it must be executed after dependency install.

Manual acceptance: patient switches language and tabs; verifies numeric boundaries and invalid values; changes a value and reconfirms units; checks a warning and uses emergency link; filters real clinic doctors and books via appointment screen; opens report upload and prescriptions; prepares an AI question and acknowledges before sending; checks mock label; tries a Hindi emergency message; checks doctor assistant and existing Phase 1–4 features; verifies no cross-account conversation access. Test with synthetic data only.

## Educational references
- https://medlineplus.gov/lab-tests/how-to-understand-your-lab-results/
- https://medlineplus.gov/lab-tests/complete-blood-count-cbc/
- https://medlineplus.gov/lab-tests/hemoglobin-test/
- https://medlineplus.gov/ency/patientinstructions/000535.htm
