# AXIOM HealthAI 2.1 — focused premium UI upgrade

Based on `axiom-healthai-2.0-ui-updated.zip`. No backend source or dependency manifest/lockfile changes. No new npm dependencies. Existing local `.env` and document storage must be preserved separately; no database migration or seed required.

## Implemented
- Anatomy Studio: internal organs, skeletal, muscular, nervous, circulatory and digestive layers. Original procedural geometry with rotation, zoom, heart/lung/digestive motion and illustrative moving particles; no external models or patient data. It is schematic, not medically validated or photorealistic. Pause/reduced motion, visibility-aware rendering and touch/keyboard controls retained. Animation is capped at about 20 frames/sec; this is not a measured performance benchmark.
- Medical Records: timeline merges seven categories on the current API page, sorted by event date. Each event opens its category (prescriptions open the existing detail modal). All existing records tabs, download, print, historical provider selection and read-only access are retained. Because each category is independently paginated server-side, the timeline is **not globally chronological across pages**. Unknown dates sort last. No backend history changes.
- Booking: care selection, real date/time slots and review/fee/payment. Back from review clears slot to force a fresh selection; booking rejection returns to time step. Existing booking endpoints, patient consent, staff restrictions and payment handling retained. Updated optional browser test selectors for new flow. Payments remain demo where configured; UI upgrade does not create real payment integration.
- Shared responsive focus styling, larger anatomy controls and responsive wizard/timeline.

## Checks and limitations
11 focused anatomy/timeline unit tests passed; 115 frontend JS/JSX files parsed and local imports checked. Optional E2E script syntax checked, not executed. Dependency install could not complete in this environment, so Vite production build, real authenticated booking and browser accessibility/performance checks were not run. All remaining module layouts are preserved; complete page-by-page redesign and licensed anatomically realistic 3D meshes remain future work. Existing dependency security warnings are not addressed by this release.

## Local validation
1. Extract to a separate directory; keep previous copy. Copy `backend/.env` and original medical document storage, preserving the same DB URI and encryption key. Do not run seed or delete DB. Run `npm install`, `npm run install:locked`, `npm run build`, `npm run test:unit`, and `npm run dev`.
2. Log in with test patient. In `/patient/anatomy`, switch all six systems, rotate, zoom, pause; check reduced motion and 320/375/768/1280px widths, keyboard and touch.
3. In `/patient/records`, switch active/closed providers, inspect timeline and category records, download a test report, check pagination and ownership. Use synthetic data only.
4. In `/patient/hospitals`, choose a provider and visit type, select doctor, date and slot, review fee, go back and reselect; test booking, conflict and demo payment. Test staff booking as well. Check keyboard focus in dialog and screen-reader progress announcements.
5. Run `npm audit --prefix backend`, `npm audit --prefix frontend`, `npm audit --prefix tests`; review advisories before deployment. Avoid forced updates without regression tests.
