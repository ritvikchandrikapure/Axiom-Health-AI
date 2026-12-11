# Phase 18 — UI/UX & Performance Optimization

Development increment on Phase 17; React + Vite website only. No React Native, new packages, database migrations or new medical/dispatch functionality.

## Changes

- Existing permission-filtered sidebar entries are grouped by workflow. Search matches labels/group names locally, ignores case and whitespace, and never creates additional permissions. Collapsed desktop navigation remains available; public Emergency help is pinned below the scrollable links.
- Mobile drawer includes the search field in its keyboard focus cycle, closes on route changes, and reports menu expanded state. Collapsed links have accessible names. Header popovers are constrained on small screens; organization switch label becomes compact, with an accessible name retained.
- Shared cards, headings and tables use tighter mobile spacing. Tables have a focusable horizontal scroll region; Enter/Space opens clickable rows, but embedded controls do not trigger row navigation. Shared buttons get larger touch targets on coarse-pointer devices. Existing theme tokens, light/dark and route-level lazy loading are retained.
- Notification inbox, family safety, appointment journey/OPD queue and read-only bed views use visibility- and online-aware polling. Polling refreshes on visibility return or online event, suppresses overlapping scheduled reads, and does not run while specified mutations are in progress. Explicit user refresh remains available; newer results supersede older results. Family safety's local countdown is isolated in a child component; local countdown and bed-age display continue to update independently of network connectivity.
- No patient record caching added. No server-side deadline or escalation logic changed. In-app alerts still require opening the website; no background push or rescue monitoring is provided.

## Verification observed in this environment

- `node --test tests/frontend/unit/phase18-ux.test.js`: 9/9 pass (navigation groups/search, visible/online polling, overlap, cleanup and recovery).
- `npm run test:unit`: 216 pass; 5 test-file failures from unavailable `zod` dependency.
- `npm run test:integration`: 12 test-file failures from missing `mongodb-memory-server` / `socket.io-client` dependencies; no integration result can be claimed.
- `npm run build`: blocked (`vite: not found`).
- Static JS/JSX syntax and relative imports checked separately. Static parsing is not a production build or type check.

## Run and verify locally before release

1. Use synthetic records only, separate test MongoDB and preserved local `.env`/encryption keys. Run `npm install`, `npm run install:all`, `npm run test:unit`, `npm run test:integration`, `npm run build` and `npm run dev`.
2. At widths 320, 375, 768, 1024, 1280, 1920 px, check header including multi-clinic switch, sidebar search/clear, mobile drawer and bottom nav, account/theme menus, tables and keyboard focus. Verify 200% zoom, coarse touch, light/dark and reduced motion.
3. For each portal and role check every previously permitted live route remains accessible; unauthorized routes remain denied by server. Test collapsed/expanded menu, no-match search and public emergency link. Verify 112 dialer only with a safe non-calling test of the link; do not place test emergency calls.
4. Use browser network panel to measure actual GET request counts on notification, family safety, OPD and bed pages for 60 seconds visible, hidden, offline, then visible/online. Simulate slow responses and mutation while polling; verify current clinic scope and explicit refresh. Verify stale bed counts become unknown even when offline. Never treat missing alert as safety confirmation.
5. Measure production bundle sizes and loading metrics after build (cold/warm cache, slow mobile network). No benchmark or speed improvement percentage was established here. Check PWA update, offline public guide and cache isolation separately.
6. Full browser, accessibility audit, actual devices, clinical safety and provider verification remain required. Not ready for live patient use.
