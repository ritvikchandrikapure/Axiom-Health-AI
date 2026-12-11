import { z } from 'zod';
import { productionIssues } from '../utils/productionRules.js';

const bool = (def) => z.enum(['true', 'false']).default(def).transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  BIND_HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().positive().default(5000),
  TRUST_PROXY: z.string().default('false'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  ENABLE_TRANSACTIONS: bool('true'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  FIELD_ENCRYPTION_KEY: z.string().regex(/^[a-fA-F0-9]{64}$/, 'FIELD_ENCRYPTION_KEY must be 64 hex characters'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(14),
  CLIENT_URL: z.string().url().default('http://localhost:5173'),
  CORS_ORIGINS: z.string().optional(),
  COOKIE_SECURE: bool('false'),
  REQUIRE_EMAIL_VERIFICATION: bool('true'),
  MAX_FAILED_LOGINS: z.coerce.number().int().min(3).max(20).default(5),
  LOCKOUT_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  RATE_LIMIT_AUTH_MAX: z.coerce.number().int().min(1).default(30),
  RATE_LIMIT_API_MAX: z.coerce.number().int().min(1).default(600),
  MAIL_TRANSPORT: z.enum(['console', 'smtp']).default('console'),
  MAIL_FROM: z.string().default('AXIOM HealthAI <no-reply@axiomtechguru.example>'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_SECURE: bool('false'),
  SUPER_ADMIN_EMAIL: z.string().email().optional(),
  SUPER_ADMIN_PASSWORD: z.string().optional(),
  SOS_TWILIO_ACCOUNT_SID: z.string().regex(/^AC[a-f0-9]{32}$/i).optional(),
  SOS_TWILIO_AUTH_TOKEN: z.string().min(1).optional(),
  SOS_TWILIO_MESSAGING_SERVICE_SID: z.string().regex(/^MG[a-f0-9]{32}$/i).optional(),
  SOS_TWILIO_VOICE_FROM: z.string().regex(/^\+(?!91)[1-9][0-9]{7,14}$/).optional(),
  // --- AI (server-side only: the API key never reaches the browser) ---
  AI_PROVIDER: z.enum(['disabled', 'mock', 'anthropic', 'gemini']).default('disabled'),
  ANTHROPIC_API_KEY: z.string().optional(),
  AI_MODEL: z.string().default('claude-sonnet-5-5'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(100).max(4000).default(1000),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(5000).max(120000).default(45000),
  AI_DAILY_MESSAGES_PER_USER: z.coerce.number().int().min(1).default(60),
  AI_DAILY_TOKENS_PER_ORG: z.coerce.number().int().min(1000).default(500000),
  AI_MAX_DOCUMENT_MB: z.coerce.number().min(0.1).max(15).default(5),
  DOCUMENT_STORAGE_DIR: z.string().default('./storage'),
  SEED_DEMO: bool('false'),
  SEED_DEMO_PASSWORD: z.string().optional(),
  // --- Online consultation (chat / video) ---
  // Demo payments move no money. Unset: ON in development/test, OFF in production (opt in explicitly if you want a public demo).
  DEMO_PAYMENTS_ENABLED: z.enum(['true', 'false']).optional(),
  // Unpaid online bookings release the doctor's slot after this many minutes (0 = never expire).
  PAYMENT_WINDOW_MINUTES: z.coerce.number().int().min(0).max(1440).default(15),
  // The room opens this long before the appointment and closes this long after its scheduled end.
  CONSULT_ENFORCE_JOIN_WINDOW: bool('true'),
  CONSULT_JOIN_EARLY_MINUTES: z.coerce.number().int().min(0).max(240).default(10),
  CONSULT_JOIN_GRACE_MINUTES: z.coerce.number().int().min(0).max(720).default(30),
  // WebRTC ICE servers handed to the two participants. STUN alone works for most networks; add TURN for strict NATs/firewalls.
  WEBRTC_STUN_URLS: z.string().default('stun:stun.l.google.com:19302'),
  WEBRTC_TURN_URLS: z.string().optional(),
  WEBRTC_TURN_USERNAME: z.string().optional(),
  WEBRTC_TURN_CREDENTIAL: z.string().optional(),
}).superRefine((e, ctx) => {
  const add = (path, message) => ctx.addIssue({ code: 'custom', path: [path], message });
  const placeholder = /change-?me|replace-?me|dev-only/i;
  if (e.NODE_ENV === 'production') {
    if (!e.COOKIE_SECURE) add('COOKIE_SECURE', 'must be true in production');
    if (!e.REQUIRE_EMAIL_VERIFICATION) add('REQUIRE_EMAIL_VERIFICATION', 'must be true in production');
    if (placeholder.test(e.JWT_ACCESS_SECRET)) add('JWT_ACCESS_SECRET', 'placeholder secret is not allowed in production');
    if (/^0+$/.test(e.FIELD_ENCRYPTION_KEY)) add('FIELD_ENCRYPTION_KEY', 'all-zero key is not allowed in production');
    if (e.MAIL_TRANSPORT === 'console') add('MAIL_TRANSPORT', 'console transport logs secret links; use smtp in production');
    if (e.SEED_DEMO) add('SEED_DEMO', 'demo data must not be seeded in production');
  }
  for (const { path, message } of productionIssues(e)) add(path, message);
  if (e.AI_PROVIDER === 'anthropic' && !e.ANTHROPIC_API_KEY) add('ANTHROPIC_API_KEY', 'required when AI_PROVIDER=anthropic');
  if (e.AI_PROVIDER === 'gemini' && !e.GEMINI_API_KEY) add('GEMINI_API_KEY', 'required when AI_PROVIDER=gemini');
  if (e.NODE_ENV === 'production' && e.AI_PROVIDER === 'mock') add('AI_PROVIDER', 'the mock AI provider is not allowed in production');
  if (e.MAIL_TRANSPORT === 'smtp' && !e.SMTP_HOST) add('SMTP_HOST', 'required when MAIL_TRANSPORT=smtp');
  if (e.WEBRTC_TURN_URLS && (!e.WEBRTC_TURN_USERNAME || !e.WEBRTC_TURN_CREDENTIAL)) add('WEBRTC_TURN_URLS', 'TURN needs WEBRTC_TURN_USERNAME and WEBRTC_TURN_CREDENTIAL');
  if (e.NODE_ENV === 'production' && !e.CONSULT_ENFORCE_JOIN_WINDOW) add('CONSULT_ENFORCE_JOIN_WINDOW', 'must be true in production (otherwise any paid consultation can be entered at any time)');
});

export function parseEnv(raw) {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  const e = result.data;
  const csv = (v) => (v || '').split(',').map((x) => x.trim()).filter(Boolean);
  return Object.freeze({
    ...e,
    DEMO_PAYMENTS_ENABLED: e.DEMO_PAYMENTS_ENABLED === undefined ? e.NODE_ENV !== 'production' : e.DEMO_PAYMENTS_ENABLED === 'true',
    stunUrls: csv(e.WEBRTC_STUN_URLS),
    turnUrls: csv(e.WEBRTC_TURN_URLS),
    isProd: e.NODE_ENV === 'production',
    isTest: e.NODE_ENV === 'test',
    corsOrigins: (e.CORS_ORIGINS || e.CLIENT_URL).split(',').map((s) => s.trim()).filter(Boolean),
  });
}

let cached;
/** Lazily parsed so pure modules and unit tests can import without a full environment. */
export const getEnv = () => (cached ??= parseEnv(process.env));
export const resetEnvCache = () => { cached = undefined; };
