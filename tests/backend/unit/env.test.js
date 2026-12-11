import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEnv } from '../../../backend/src/config/env.js';

const base = {
  NODE_ENV: 'development',
  MONGODB_URI: 'mongodb://localhost:27017/x',
  JWT_ACCESS_SECRET: 'z'.repeat(40),
  FIELD_ENCRYPTION_KEY: 'a1'.repeat(32),
};

test('valid development config parses with safe defaults', () => {
  const e = parseEnv(base);
  assert.equal(e.PORT, 5000);
  assert.equal(e.ACCESS_TOKEN_TTL_SECONDS, 900);
  assert.equal(e.REQUIRE_EMAIL_VERIFICATION, true, 'verification is required unless explicitly disabled');
  assert.equal(e.COOKIE_SECURE, false);
  assert.deepEqual(e.corsOrigins, ['http://localhost:5173']);
  assert.ok(Object.isFrozen(e));
});

test('missing or weak secrets fail fast with readable errors', () => {
  assert.throws(() => parseEnv({ ...base, JWT_ACCESS_SECRET: 'short' }), /JWT_ACCESS_SECRET/);
  assert.throws(() => parseEnv({ ...base, FIELD_ENCRYPTION_KEY: 'nothex' }), /FIELD_ENCRYPTION_KEY/);
  assert.throws(() => parseEnv({ ...base, MONGODB_URI: undefined }), /MONGODB_URI/);
});

test('production refuses insecure settings', () => {
  const prod = { ...base, NODE_ENV: 'production', CLIENT_URL: 'https://clinic.example.com', JWT_ACCESS_SECRET: 'test-only-unique-characters-0123456789ABC', FIELD_ENCRYPTION_KEY: '0123456789abcdef'.repeat(4), COOKIE_SECURE: 'true', REQUIRE_EMAIL_VERIFICATION: 'true', MAIL_TRANSPORT: 'smtp', SMTP_HOST: 'smtp.example.com' };
  assert.doesNotThrow(() => parseEnv(prod));
  assert.throws(() => parseEnv({ ...prod, COOKIE_SECURE: 'false' }), /COOKIE_SECURE/);
  assert.throws(() => parseEnv({ ...prod, REQUIRE_EMAIL_VERIFICATION: 'false' }), /REQUIRE_EMAIL_VERIFICATION/);
  assert.throws(() => parseEnv({ ...prod, JWT_ACCESS_SECRET: 'dev-only-replace-me-' + 'x'.repeat(30) }), /placeholder/);
  assert.throws(() => parseEnv({ ...prod, FIELD_ENCRYPTION_KEY: '0'.repeat(64) }), /all-zero/);
  assert.throws(() => parseEnv({ ...prod, MAIL_TRANSPORT: 'console' }), /MAIL_TRANSPORT/);
  assert.throws(() => parseEnv({ ...prod, SEED_DEMO: 'true' }), /SEED_DEMO/);
});

test('smtp transport requires a host', () => {
  assert.throws(() => parseEnv({ ...base, MAIL_TRANSPORT: 'smtp' }), /SMTP_HOST/);
});

test('Gemini provider requires a key and accepts the configured server-side key', () => {
  assert.throws(() => parseEnv({ ...base, AI_PROVIDER: 'gemini' }), /GEMINI_API_KEY/);
  const e = parseEnv({ ...base, AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'test-key' });
  assert.equal(e.GEMINI_MODEL, 'gemini-3.5-flash-lite');
});

test('CORS origins are split and trimmed', () => {
  const e = parseEnv({ ...base, CORS_ORIGINS: 'https://a.example , https://b.example' });
  assert.deepEqual(e.corsOrigins, ['https://a.example', 'https://b.example']);
});
