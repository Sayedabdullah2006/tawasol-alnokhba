import { pathToFileURL } from 'node:url';

const SOURCE_REF = 'rbyglvwbojitxyazmgap';
const PUBLIC_KEYS = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SITE_URL'];

export function validateEnvironment(env, { build = false } = {}) {
  const errors = [];
  for (const key of [...PUBLIC_KEYS, ...(build ? [] : ['SUPABASE_SERVICE_ROLE_KEY', 'CRON_API_KEY'])]) {
    const value = env[key] || '';
    if (!value || /REPLACE|placeholder/i.test(value)) errors.push(`${key} is missing or still a placeholder`);
  }
  for (const key of ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SITE_URL']) {
    try {
      const url = new URL(env[key]);
      if (!['http:', 'https:'].includes(url.protocol)) throw Error();
      if (url.username || url.password || url.search || url.hash || url.pathname !== '/') errors.push(`${key} must be an origin URL`);
      if (url.hostname.endsWith('.invalid') || url.hostname.includes('example.')) errors.push(`${key} must use a configured target hostname`);
      if (url.hostname.includes(SOURCE_REF) || url.hostname.endsWith('.supabase.co')) errors.push(`${key} must point to self-hosted Supabase, never a managed project`);
      if (!build && env.MIGRATION_MODE === 'staging' && ['nukhba.media', 'www.nukhba.media'].includes(url.hostname)) errors.push(`${key} cannot use the production site during rehearsal`);
    } catch { errors.push(`${key} is not a valid URL`); }
  }
  if (!build && env.MIGRATION_MODE !== 'staging') errors.push('This preparation image only starts in MIGRATION_MODE=staging; production activation is a separate change');
  for (const key of ['NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY']) {
    const value = env[key];
    if (!value) continue;
    try {
      const payload = JSON.parse(Buffer.from(value.split('.')[1] || '', 'base64url'));
      const expected = key === 'SUPABASE_SERVICE_ROLE_KEY' ? 'service_role' : 'anon';
      if (payload.role !== expected) errors.push(`${key} has the wrong JWT role`);
      if (payload.ref === SOURCE_REF) errors.push(`${key} belongs to the production source`);
    } catch { errors.push(`${key} must be a target legacy JWT for this initial compatibility build`); }
  }
  if (!build) {
    for (const key of ['MOYASAR_SECRET_KEY', 'NEXT_PUBLIC_MOYASAR_PUBLISHABLE_KEY']) {
      if (/^(sk|pk)_live_/.test(env[key] || '')) errors.push(`${key}: live payments are forbidden in staging`);
    }
    for (const key of ['TAMARA_API_TOKEN', 'RESEND_API_KEY', 'X_CLIENT_SECRET', 'POSTPULSE_CLIENT_SECRET']) {
      if (env[key]) errors.push(`${key} must remain unset in the isolated rehearsal`);
    }
    if (env.APP_URL && env.APP_URL !== env.NEXT_PUBLIC_SITE_URL) errors.push('APP_URL must match the staging site URL');
  }
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const errors = validateEnvironment(process.env, { build: process.argv.includes('--build') });
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else console.log('Target environment checks passed (no secret values printed).');
}
