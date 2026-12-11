# Phase 12 — AI Voice Emergency Assistant (development only)

## Scope
Extends the Phase 11 project; no backend endpoints, models, environment secrets or dependencies added. Public `/emergency` and patient `/patient/emergency` now include optional one-shot voice command navigation. Select English, Hindi or Marathi, read the audio-processing notice, opt in, and press Listen once. Recognition selects a suggested topic from a small deterministic phrase list, not a clinical triage model. Mixed/unknown inputs require manual choice; the call link is always available. The microphone stops on result, failure, explicit stop, page hide, unmount or a 12-second timeout. Calling opens the dialer; no automatic call, dispatch, contact alert or monitoring.

The first-aid guide uses fixed hash navigation for language/topic; no patient data in URLs. Cache version changed to v2 for the updated public assets. Previously cached guide may need to be prepared again online; check offline manually. Existing voice playback uses installed local voices, not generated AI instructions. Guide and translations are still drafts and require clinical/language review. Only adult first-aid topics are included.

Optional emergency operator notes capture caller-selected observations and a manually entered landmark. Notes are rendered as plain text in React, not saved, copied, submitted, or sent to AI. Read them aloud to the operator only after calling. Clear them when finished. The page cannot verify any emergency response.

Patient `/patient/assistant` now offers optional dictation of general/synthetic questions. Recognition runs only after opt-in and a click; recognized emergency keywords prompt calling 112 rather than preparing a chat draft. Other text populates an editable draft and resets the existing AI acknowledgement. Manual Send and existing backend provider controls are still required. Voice dictation may overwrite the current draft; review before sending. No free-form real-time AI voice conversation, automatic answer playback, always-on assistant, or lock-screen voice detection is provided. Existing backend AI privacy and safety limitations remain. Speech recognition can miss or misrecognize any phrase; a non-match does not mean safe.

## Setup
Extract to a fresh folder. Preserve the private environment configuration and encryption key. Use synthetic test data. `npm install`, `npm run install:all`, `npm run dev` from root. Run `npm run test:unit`, `npm run test:integration`, `npm run build` in a correctly configured development environment.

## Observed checks
- 7 new deterministic unit tests passed (language patterns, mixed/unknown phrases, fixed guide links, safe observation formatting).
- Full unit command: 165 pass, 5 failed test files because `zod` is absent.
- Integration command: 10 test files failed to load because required packages are missing. No live MongoDB assertions verified.
- TypeScript syntax parser: 270 JavaScript/JSX/module files, zero parse diagnostics. This is not type checking or a React build.
- Frontend build blocked: `vite` not installed.
- Microphone, browser permissions, device language availability, real provider calls, offline caching and all-device layouts not verified in this environment.

## Manual acceptance gates before pilot
1. Open public and authenticated emergency pages; confirm 112 dialer link is visible even when AI is disabled. Do not place a live emergency test call.
2. Deny microphone permission; unsupported browsers and errors must leave manual controls usable. Check stop, timeout, navigation away, language change and hidden tab with browser microphone indicators.
3. With synthetic commands only, test English, Hindi, Marathi and Hinglish, background noise, ambiguous phrases and false recognition. Verify no call or alert happens automatically. Review selected topic manually.
4. Verify hashes select language/topic in the public guide and only fixed assets are cached. Save online, disconnect, reload bookmarked guide, test local speech playback. Confirm API responses/private content are never cached.
5. Prepare notes using synthetic observations; verify no requests are issued and clear resets the form. Test narrow screens and keyboard operation.
6. Dictate synthetic questions in patient AI chat. Verify draft only, acknowledgement reset, manual send required, keyword warning and permission-denied fallback. Verify role and organization switching does not carry microphone activity or drafts between accounts. Run actual integration/browser tests before pilot.
7. Obtain clinician review, language validation, privacy review and security testing before involving actual patients.

Reference for browser speech limitations: https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition . Browser recognition may send audio to a provider; it is not guaranteed offline. AXIOM does not directly capture/upload audio with this component. No claim of production readiness or medical validation.
