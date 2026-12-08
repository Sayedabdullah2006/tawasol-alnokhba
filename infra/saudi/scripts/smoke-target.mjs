// Read-only public checks. Never logs in, sends emails, or submits payments.
import { validateEnvironment } from './check-environment.mjs';

const errors = validateEnvironment(process.env);
if (errors.length) throw Error(errors.join('\n'));
const checks = [
  ['app', new URL('/api/health', process.env.NEXT_PUBLIC_SITE_URL), {}],
  ['auth', new URL('/auth/v1/health', process.env.NEXT_PUBLIC_SUPABASE_URL), { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY }],
  ['rest', new URL('/rest/v1/', process.env.NEXT_PUBLIC_SUPABASE_URL), { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY }],
];
let failed = false;
for (const [name, url, headers] of checks) {
  try {
    const response = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(10000) });
    console.log(`${name}: HTTP ${response.status}`);
    if (!response.ok) failed = true;
  } catch { console.error(`${name}: connection failed`); failed = true; }
}
if (failed) process.exitCode = 1;
