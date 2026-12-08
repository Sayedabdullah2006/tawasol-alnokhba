import assert from 'node:assert/strict';
import { validateEnvironment } from './check-environment.mjs';

const jwt = (role, extra = {}) => `e30.${Buffer.from(JSON.stringify({ role, ...extra })).toString('base64url')}.test`;
const valid = {
  MIGRATION_MODE: 'staging',
  NEXT_PUBLIC_SUPABASE_URL: 'https://api-staging.nukhba.media',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt('anon'),
  SUPABASE_SERVICE_ROLE_KEY: jwt('service_role'),
  NEXT_PUBLIC_SITE_URL: 'https://staging.nukhba.media',
  CRON_API_KEY: 'test-target-cron-key',
};
assert.deepEqual(validateEnvironment(valid), []);
for (const change of [
  { NEXT_PUBLIC_SUPABASE_URL: 'https://rbyglvwbojitxyazmgap.supabase.co' },
  { NEXT_PUBLIC_SITE_URL: 'https://nukhba.media' },
  { NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt('service_role') },
  { SUPABASE_SERVICE_ROLE_KEY: jwt('service_role', { ref: 'rbyglvwbojitxyazmgap' }) },
  { MIGRATION_MODE: 'production' },
  { MOYASAR_SECRET_KEY: 'sk_live_test' },
  { RESEND_API_KEY: 'test-value' },
  { SUPABASE_SERVICE_ROLE_KEY: '' },
]) assert.ok(validateEnvironment({ ...valid, ...change }).length, `Expected rejection for ${Object.keys(change)}`);
assert.deepEqual(validateEnvironment(valid, { build: true }), []);
console.log('Passed: target config, source-project rejection, role separation, live payment/email rejection, staging-only activation.');
