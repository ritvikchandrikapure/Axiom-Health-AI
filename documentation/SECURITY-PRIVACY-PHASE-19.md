# Phase 19 — Security & Privacy Validation (partial development increment)

Base: Phase 18 source archive. Existing React/Vite PWA, Node/Express and MongoDB/Mongoose remain; no SQL database, React Native or new npm dependency. This is not an independent security certification, clinical validation or production approval.

## Implemented changes

| Area | Change |
| --- | --- |
| NoSQL request boundary | JSON keys beginning with `$`, dotted/bracketed keys, prototype-related keys, empty keys and control characters are rejected with generic HTTP 400 `UNSAFE_INPUT`. Reject excessive nesting (12 levels) and structural size (20,000 nodes). Ordinary text values, arrays and numeric values are not modified. This supplements route-specific Zod validation; it does not replace authorization. |
| Query parsing | Explicit simple Express query parser; reject nested/encoded unsafe keys and duplicate scalar parameters from original URL. Existing client uses scalar query parameters. Maximum query length 16,384 characters, maximum 100 distinct fields. |
| Tenant filters | No arbitrary object-to-string coercion for IDs; bounded `$and` recursion; reject `$accumulator` along with existing server-side JS operator restrictions. Reject mixed plain and operator update documents instead of silently overwriting `$set`. |
| Aggregations | Tenant-pinned first `$match` remains mandatory. Explicit allowed stages, including nested `$facet` branches. Block cross-collection stages and output/write stages. Sole approved join is membership-to-global-user identity lookup, immediately after the initial match; existing member list relies on it. New stages/joins require review. Explicit internal `unscoped`/raw driver paths remain and need separate audit. |
| JWT | Require canonical base64url encoding, JSON object claims, valid integer iat/nbf/exp, consistent times and valid positive TTL; retain HS256, signature, issuer, audience, token-use and clock-skew checks. Existing normally issued tokens are compatible. |
| Document storage | Validate storage key format and enforce active organization prefix for both medical-document and consultation attachment downloads, even if metadata is incorrect. Newly created directories request mode 0700 and files retain mode 0600. Files already present are not migrated or chmod-ed. |

## Intentional compatibility decisions

- Unsafe requests now fail instead of being silently sanitized; duplicate/nested URL parameters are unsupported by this scalar API. The older `sanitizeInput` utility remains for compatibility with its existing unit tests, but the HTTP middleware no longer uses it.
- Do not globally enable Mongoose `sanitizeFilter` without auditing trusted server-created operators: current workflows rely on `$in`, `$and`, `$gte` and other server-authored operators. Use strict boundary validation and scoped query builders instead.
- No changes to MongoDB credentials, field-encryption keys, clinical records, existing database schemas or data retention periods. No migration required for these source changes; take a backup before deployment.
- Existing PWA intentionally caches public guides only; no new offline patient-data storage. Existing auth, CORS/custom header CSRF protection, Helmet, rate limiting, field encryption and consent flows remain; they were not fully penetration-tested.
- Document bytes still use existing local storage without application-level encryption at rest. Configure encrypted volumes/backups and restricted ownership before any real patient data. Existing directories and symlink/host filesystem access require deployment review.

## Observed tests (this environment)

- `node --test tests/backend/unit/phase19-security.test.js`: 10 passed.
- Focused Phase 19 + tenantScope + auth-primitives tests: 46 passed (before the final extra assertion in the same test; focused Phase 19 rerun passed).
- `npm run test:unit`: 226 passed, 5 test files failed to load due to missing packages (zod).
- `npm run test:integration`: all 12 test files failed to load due to missing dependencies. Added actual HTTP injection rejection and aggregation guard regression coverage to tenant-isolation test file; not executed successfully.
- `npm run build`: blocked, vite not found.
- `npm --prefix backend ci --offline --ignore-scripts --no-audit --no-fund`: failed, missing cached zod package; `npm ping` failed with EAI_AGAIN DNS resolution.
- JS/JSX/MJS/CJS syntax parser: 307 files, zero parse diagnostics (not a build or type check).

## Staging acceptance gates (must be completed before release)

Use synthetic records in at least two organizations; no real patient data. Install dependencies and run `npm run test:unit`, `npm run test:integration`, `npm run build`. Confirm normal appointments, doctor directory/member list, analytics, patient reports, consultation file downloads, emergency QR, consent revoke, family safety, notification and AI workflow behavior. Verify actual Mongoose ObjectId casting, aggregation middleware and existing legitimate operator queries. Verify unauthorized cross-tenant reads and updates and corrupted storage metadata are denied. Verify valid login/refresh/logout, organization switch, session expiry/revocation, MFA, and CORS/CSRF behavior. Run real browser testing (desktop/mobile), CSP/XSS assessment and inspect network/cache storage. Run dependency vulnerability scans for all three package directories, independent penetration test, audit log review, production rate-limit/proxy checks, storage encryption and key management review, deletion/backup retention and restore drills, AI provider privacy review, and legal/clinical review for intended jurisdiction. No production approval until findings are resolved. Live emergency dispatch, automatic external notifications and external healthcare integrations remain pending.
