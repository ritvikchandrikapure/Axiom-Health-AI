# Phase 11 — Advanced Emergency & Life-Saving Assistance

Development draft only. This release is not a rescue service or a clinically validated first-aid product. Do not use with real patients before medical, translation, privacy and integration acceptance.

## Changes
- Existing React emergency center (`/emergency` and `/patient/emergency`) gains a public action card for crowds, a single helper and a conscious person alone. 112 dialer remains above the guide. Existing GPS/map/manual sharing, QR and incident APIs are preserved.
- Standalone public page `/emergency-offline/index.html` provides adult unresponsiveness, possible heart attack and accident/heavy bleeding guidance in English, Hindi and Marathi. The separate plain HTML/CSS/JS page deliberately has no React/AI/API runtime dependency. Existing patient AI remains linked for non-emergency questions only; the urgent path never waits for an AI response. No new AI model, medical classifier or automatic diagnosis is added.
- Optional speech playback uses matching local device voices only; lack of a voice leaves the text accessible. No microphone or voice recognition is used.
- Explicit offline preparation installs a module service worker scoped only to `/emergency-offline/`. Its fixed allowlist contains five public assets; it does not cache APIs, private screens or query strings, and downloads with credentials omitted. Nginx template prevents missing guide assets from falling through to the SPA. Bump the cache name when publishing reviewed content. Offline storage may be cleared; HTTPS or localhost required. Keep the exact guide URL bookmarked and test offline in advance. Telephone service and emergency dispatch are independent of cached content.

## Setup (Node 22.9+)
From project root: `npm install`, `npm run install:all`, configure the existing backend `.env` privately using the existing encryption key and a separate test MongoDB, then `npm run dev`. Visit `http://localhost:5173/emergency`. Click the first-aid guide link. For static guide-only development use `python -m http.server 8765 --directory frontend/public` and visit `http://localhost:8765/emergency-offline/index.html`. On a phone use a properly configured HTTPS test deployment, not plain LAN HTTP.

## Checks executed in the delivery environment
- `node --test tests/frontend/unit/emergency-guide.test.js`: 7 passing tests (language/topic coverage, emergency-call-first invariant, local voice selection, strict offline allowlist).
- `npm run test:unit`: 158 passed, 5 test files failed because `zod` is not installed.
- `npm ping --fetch-retries=0 --fetch-timeout=5000`: DNS EAI_AGAIN. `npm run build`: Vite missing. Full React build, DB integration and end-to-end role workflows not verified.
- Chromium launched but localhost navigation was blocked by environment policy (`ERR_BLOCKED_BY_ADMINISTRATOR`). Browser layout, speech and offline service worker behavior therefore remain unverified. Do not interpret the unit tests as proof of clinical safety or actual offline functionality.

## Acceptance checklist (pending)
1. Run all unit/integration tests and production build with dependencies installed. Verify the public and patient emergency routes; ensure staff QR/incident workflows are unaffected.
2. On a staging origin, open guide online, select each language and topic, check first action is 112. Test 320/375/768/1280px and keyboard navigation. Verify adult-only scope and review translations with clinical professionals. Never dial live emergency services for a test.
3. Save offline guide; check scope and cache keys in devtools. Disconnect internet and reload bookmarked exact URL; switch topics/languages. Confirm private pages, API responses and token-bearing URLs are never stored by this worker. Simulate missing assets, blocked storage, cache eviction and an update with a new cache version.
4. Test with matching local voice, only remote voices, no voices, no speech support; stop playback on topic/language change and when calling.
5. Check existing location permission denied, accuracy display, manual share/copy and actual emergency calling on appropriate devices with approved test protocol. Do not assume dialer opening means help is dispatched.
6. Clinical review with local emergency professionals, native Hindi/Marathi reviewers, accessibility testing and real clinic pilot are launch gates.

## Pending integrations and limitations
No automatic emergency-contact message, ambulance dispatch, hospital pre-alert, tracking, background monitoring, automatic fall/heart-attack detection, native app or wearable integration. The web app cannot detect an unconscious person alone. No actual service-provider credentials or real patient data included. Next phase: native-capability planning and voice assistant, then provider-backed contact delivery with consent and acknowledgement/failure states. Existing Phase 1–10 outstanding tests and integrations remain outstanding.

## Reference basis (draft paraphrases, not medical approval)
- India ERSS: https://112.gov.in/
- Red Cross adult CPR: https://www.redcross.org/take-a-class/cpr/performing-cpr/cpr-steps
- Red Cross unresponsive person: https://www.redcross.org/take-a-class/resources/learn-first-aid/unresponsive-and-breathing-person
- NHS first aid: https://111.wales.nhs.uk/encyclopaedia/f/article/firstaid/
- NHS heart attack: https://www.nhs.uk/conditions/heart-attack/
