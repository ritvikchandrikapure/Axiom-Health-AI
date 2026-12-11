# Phase 14 — Advanced PWA Healthcare Website

Development upgrade of Phase 13. React/Vite website only; no React Native and no new npm dependencies. Existing backend, AI and authentication remain in place.

## Changes
- Install page `/install`, linked from sign-in, emergency center and account menu. Supports browser install prompt where available, with manual browser instructions otherwise. Standalone manifest, PNG icons (192/512, maskable, Apple icon) and supported emergency shortcuts.
- Patient quick navigation below 1024px: Home, permission-filtered Appointments and AI help, SOS, More (existing navigation drawer). Safe-area bottom padding, connectivity notice spacing and print hiding.
- Production-only root service worker `pwa-sw.js`: explicit public allowlist, credential-free precache, no runtime cache writes, no authenticated/API/socket caching. Network-only navigation with a static offline page on network failure (not on HTTP errors). Offline page links to phone dialer and the existing public guide. The Phase 11 narrower guide worker and its separate cache remain intact; root precache does not mark that separate guide's Save button as verified.
- Install page displays cache presence and service worker control, with explicit update/reload action; old tabs are not forcibly reloaded. Cache presence does not guarantee offline functionality. Browser storage can be evicted. Bump `CACHE_NAME` version in `public/pwa/policy.js` whenever precached content changes. Deploy the same-origin site at `/` and use HTTPS.
- Browser push capability detection only. No notification permission requested, no service subscriptions and no push delivery. Phase 16 will require consent, backend provider, delivery and retry testing.

## Run and test
From project root, `npm install` then `npm run install:all`. Configure existing backend `.env` and preserve encryption keys; use a disposable test database. `npm run dev` for normal development (root service worker deliberately disabled in development). Run `npm run build`, then `npm --prefix frontend run preview` in another terminal with the backend running (`npm --prefix backend run dev`). Visit `http://localhost:4173/install`. For a physical phone use a trusted HTTPS staging deployment, not a plain LAN HTTP address. Nginx template adds explicit static locations so missing PWA assets return 404 instead of SPA fallback. Ensure JavaScript/CSS/manifest MIME types are correct.

## Acceptance checks (pending browser/device tests)
1. In clean Chromium profile, verify manifest/icons and install prompt or browser installation menu; installed app opens `/` and shows valid login/dashboard. Test Android and iOS Safari home-screen behavior; shortcuts vary by OS/browser.
2. Open `/install` online; check service worker and cache in DevTools. Verify only seven public files in `axiom-pwa-public-v1`. Check existing separate public emergency cache if guide was saved explicitly.
3. Sign in with synthetic patient data, visit records/appointments/AI pages; verify no patient/API data enters Cache Storage. Disconnect internet and reload a private route: static offline screen only. Open saved guide, switch languages; check mobile width. Never place a real emergency call during tests. Confirm no pending changes are silently saved.
4. Check GET/POST API, WebSocket, file download and cross-origin requests bypass service worker caching. Online 401/403/404 errors must not show offline fallback. Verify login/logout and multi-tenant switch.
5. Check widths 320, 375, 768, 1024, 1280 and 1920; permissions, safe areas, keyboard/focus, drawer, dialog and consultation overlap, dark mode and print. Test browser refresh while offline and after clearing storage. Test service worker update using a bumped cache version and explicit update button after saving work.
6. Test actual emergency calling capability with a non-emergency controlled dialer test, not a real call; first aid needs clinical and language validation before rollout. PWA is not background monitoring, ambulance dispatch or heart attack detection.

## Verification performed in this environment
- 7 Phase 14 policy/manifest/asset tests pass; entire unit suite: 180 pass, 5 fail due to absent zod package. 280 JS/JSX files parsed with TypeScript parser: zero parse diagnostics. This is syntax checking, not bundling or type checking.
- Frontend build attempted: `vite: not found`. Integration tests not executed here; dependencies not installed. Chromium smoke test attempted with static server: navigation blocked by administrator policy, before service worker registration. Actual installation, offline browser behavior, mobile responsiveness, push support, end-to-end and clinical validation not verified.
