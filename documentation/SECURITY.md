# Security notes (Phase 1-2)

> **No certification or compliance is claimed.** HIPAA, GDPR, DPDP and ABDM compliance depend on organizational controls, contracts and independent assessment that code alone cannot provide. This document lists what the code does, how well each item has been verified, and what is still open.

## Controls implemented
| Area | Control | Evidence |
|---|---|---|
| Passwords | scrypt (N=65536,r=8,p=1) with per-hash params, rehash on login, 12-128 chars policy, dummy verify for unknown users | **VERIFIED** |
| Tokens | HS256 pinned; `exp/nbf/iss/aud`; separate `use` for access vs MFA; constant-time compare | **VERIFIED** |
| Sessions | opaque refresh token stored hashed; rotation; reuse detection; httpOnly + SameSite=Strict + path-scoped cookie; custom-header CSRF check | rotation logic UNRUN |
| MFA | RFC 6238 TOTP, replay-proof steps (atomic), single-use backup codes (hashed), secrets AES-256-GCM encrypted | crypto/TOTP **VERIFIED**; flow UNRUN |
| Lockout / rate limit | per-account lockout; IP rate limits on credential endpoints | lockout **VERIFIED**; limiter UNRUN |
| Enumeration | generic registration/reset responses; identical wrong-password / unknown-email errors; equalised timing | UNRUN |
| Tenant isolation | `tenantRepo` + Mongoose backstop + token-derived tenant + per-request membership check + 404-not-403 across tenants | repo logic **VERIFIED**; hooks and HTTP UNRUN |
| Authorization | deny-by-default RBAC, anti-escalation (delegates capped; org-admin authority via non-delegable `role:assign_any`), Super Admin excluded from clinical/patient data | matrix **VERIFIED**; HTTP UNRUN |
| Input | strict schemas (unknown fields rejected), `$`/dotted/proto key stripping, id validation, pagination clamps, escaped regex search (anchored) | utils **VERIFIED** |
| Audit | append-only model, secret redaction, PHI reads fail closed if the log cannot be written, PHI events hidden from platform staff | redaction **VERIFIED**; rest UNRUN |
| Transport/headers | `helmet`, strict CORS allowlist. HTTPS and a CSP must be set at whatever web server fronts the app | UNRUN |
| Config | start-up refuses insecure production settings (placeholder secrets, non-secure cookies, console mail, demo seeds) | **VERIFIED** |
| Logging | structured JSON, automatic redaction of credential-like keys | **VERIFIED** (redactor) |

## Known gaps (not yet implemented)
- Redis-backed rate limiting and caching; per-request DB lookups are not cached.
- Field-level encryption of patient PII; key rotation for the MFA secret key; secrets-manager integration.
- Tamper-evident (hash-chained) audit logs; audit retention policy.
- Break-glass access, consent management, data-subject export/erasure workflows.
- Malware scanning and secure file uploads (no uploads exist yet).
- Global user suspension by Super Admin; device trust management beyond the session list.
- Security monitoring/alerting, backups and recovery drills, penetration test.
- No Content-Security-Policy is shipped for the static frontend (the nginx config was removed with Docker); set one at your web server.
- Allergy checking is name matching only (no drug-class knowledge): it can miss e.g. amoxicillin for a penicillin allergy. It is a safety net, not a substitute for clinical judgement.
- Dependency audit (`npm audit`) has not been run; no lockfiles yet.

## Operational guidance
- Generate unique `JWT_ACCESS_SECRET` and `FIELD_ENCRYPTION_KEY` per environment; never reuse the examples. Losing `FIELD_ENCRYPTION_KEY` makes enrolled MFA secrets unrecoverable.
- Run behind TLS; set `COOKIE_SECURE=true` and `TRUST_PROXY` to the number of proxies in front of the API so rate limiting sees real client IPs.
- Use synthetic data only until the gaps above that apply to your deployment are closed.
- Do not send real patient data to any external AI provider (Phase 7 will add the required gate).
