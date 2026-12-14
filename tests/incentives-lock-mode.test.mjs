import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createIncentiveDB, facts, ids } from './helpers/incentive-db.mjs';

test('incentive RPC can take actor locks under PostgREST transaction settings', async () => {
  const db = await createIncentiveDB();
  try {
    const signature = 'public.wf_incentive_facts(uuid,uuid,date)';
    const metadata = async () => (await db.query(
      'select provolatile, proacl::text as grants, prosecdef from pg_proc where oid=$1::regprocedure',
      [signature])).rows[0];
    const before = await metadata();
    const read = async () => {
      const mode = (await metadata()).provolatile === 'v' ? 'read write' : 'read only';
      await db.exec('begin ' + mode);
      try { return await facts(db, ids.en, '2026-12'); }
      finally { await db.exec('rollback'); }
    };
    await assert.rejects(read(), {code:'25006'});
    await db.exec('reset role');
    await db.exec(await readFile(new URL('../supabase/migrations/20261214092439_workforce_incentive_facts_lock_mode.sql', import.meta.url), 'utf8'));
    await db.exec('set role service_role');
    assert.deepEqual(await metadata(), {...before, provolatile:'v'});
    assert.equal((await read()).employee.id, ids.en);
    assert.equal((await facts(db,ids.en,'2026-12',ids.noor)).employee.id, ids.en);
    await assert.rejects(facts(db,ids.en,'2026-12',ids.monwa), {code:'42501'});
  } finally { await db.close(); }
});
