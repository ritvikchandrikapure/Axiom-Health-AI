# UI 3.0 – premium theme and working-flow fixes

**Design:** deep-teal palette with champagne-gold accent, Fraunces (headings) + Manrope (body), refined shadows, dark mode retuned. Orgs still using the old default blue follow the new teal; custom brand colours still work.
**Navigation:** four groups (Care, Health & safety, Clinic services, Administration); Care opens by default.
**Fixes:** booking jumps to the next date with a free slot; staff Appointments default to "All upcoming"; hospital/billing payment records show who paid (patient name + MRN); long disclaimers replaced with one-line notes (emergency 112 guidance kept).
**Demo data:** `npm run seed` then, with the API running, `npm run seed:sample --prefix backend` adds bookings, paid consultations and an accepted chat.
**Local testing tips:** put every dev origin in `CORS_ORIGINS`; seed passwords must not contain `#` or the word "demo"; set `CONSULT_ENFORCE_JOIN_WINDOW=false` locally to enter a room before its time.
**Verified here (real MongoDB, headless Chromium):** unit 343/343; integration run on connected/consultation/care/rbac 58/61 (the 3 failures are the known pre-existing ones); browser: login for 3 roles, ~50 pages with no errors, book → pay → doctor accept → live chat both ways, and WebRTC video with frames on both sides.
**Not verified:** real Gemini/Anthropic AI, real payments (demo only), mobile devices, clinical use.
