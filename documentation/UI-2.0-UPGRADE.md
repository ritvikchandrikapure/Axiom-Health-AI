# AXIOM HealthAI 2.0 — UI upgrade

Base: user's uploaded `axiom-healthai.zip`. The original backend source, dependency manifests, lockfiles, database models and existing application routes are retained. No new npm packages or third-party anatomical assets. No database migration or reseed required for this upgrade.

## What's new
- Patient home (`/patient`) is a dedicated visual dashboard: quick links, current provider, actual upcoming appointment (when linked and authorized), and an animated anatomy hero. Directory remains available separately at `/patient/hospitals`.
- `/patient/anatomy`: original schematic 3D geometry projected onto a Canvas 2D drawing surface. Select seven organ groups, rotate by drag/buttons, zoom, pause/resume heart and lung motion. Organ cards remain usable without Canvas. Animations respect reduced motion and pause while page is hidden/offscreen. Not a clinical anatomy model or symptom checker; no patient data is collected.
- Shared compact expandable navigation retains role/organization filters and search. Existing routes remain reachable. Dashboard banners and shortcuts for hospital, doctor and platform admin; refreshed shared cards/headings. AI chat guided tools moved into an expandable panel, with waiting indicator and chat entry motion. Existing safety warnings are retained.
- No new fake stats, model-dependent diagnoses or API calls from the anatomy viewer.

## Installation (Windows PowerShell)
1. Stop the old dev server. Back up MongoDB, backend/.env and any medical document storage. Extract into a new folder, not over the only original copy.
2. Copy the original local `backend/.env` into the new `backend/` folder. Keep the database URI, encryption key and Gemini key/model unchanged. The delivery excludes the private .env; .env.example is available for new development installs. Copy original document storage if used (including any custom storage path). Do not commit secrets.
3. From project root run `npm install`, `npm run install:locked`, `npm run dev`. Do not reseed existing data.
4. Open http://localhost:5173 and sign in. Visit `/patient`, `/patient/anatomy`, `/patient/hospitals`, `/patient/records`, `/patient/assistant` (when authorized and linked), and staff dashboards.
5. For a production frontend build use `npm run build`. If an old installed PWA serves stale UI, reload and update the service worker normally. Do not clear site data if you have unsaved work.

## Verification
- 112 frontend JS/JSX source files parsed with TypeScript's parser; local relative imports checked; no errors.
- 4 anatomy unit tests and 9 navigation/polling tests passed (13/13).
- Entire available unit suite: 253 passed, 5 failed to load due to missing zod dependency. No production build or authenticated browser/E2E test completed. npm registry access failed with EAI_AGAIN here. Run `npm run test:unit`, `npm run build` and integration tests after installing dependencies locally.
- Anatomy was rendered in a standalone canvas preview, not a browser screenshot of the actual React app. The 3D model is stylized procedural geometry, not a medically validated or photorealistic mesh.
- The deep redesign is focused on home, anatomy, directory, chat, dashboards and shared shell. Other modules retain their original layouts with shared styling; full individual-page redesign and clinical/security acceptance tests remain future work.
