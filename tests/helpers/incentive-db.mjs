// Isolated PGlite with the real payroll chain (settlements, insurance, overtime, expenses),
// the shipped sales CRM migrations and the incentive migration. No network, mail or production.
import {readFile} from 'node:fs/promises';
import {createSettlementDB,ids,setTime} from './settlement-db.mjs';
export {ids,setTime};
const sql=name=>readFile(new URL(`../../supabase/migrations/${name}.sql`,import.meta.url),'utf8');
export const SALES=['20261103212605_monthly_sales_crm','20261103220643_sales_opportunity_files_pipeline','20261103220911_sales_file_evidence_integrity','20261103222721_overall_sales_task_performance','20261104075134_monthly_minimum_performance_tasks'];
export const INCENTIVES='20261213100000_workforce_sales_incentives';
export async function createIncentiveDB({incentives=true}={}){
 const db=await createSettlementDB();await db.exec('reset role');
 // The payroll fixture has a reduced task table; give it the columns the sales CRM reads and a minimal task command.
 await db.exec(`alter table public.wf_tasks add column if not exists deleted_at timestamptz,add column if not exists starts_at timestamptz,add column if not exists requires_approval boolean not null default false;
 create or replace function public.wf_task_command(actor uuid,id uuid,version integer,command text,payload jsonb,key uuid) returns jsonb language plpgsql set search_path='' as $$begin
  insert into public.wf_tasks(id,title,due_at,assignee_id,column_id,starts_at,requires_approval) values(id,payload->>'title',(payload->>'due_at')::timestamptz,(payload->>'assignee_id')::uuid,(select c.id from public.wf_task_columns c limit 1),(payload->>'starts_at')::timestamptz,true) on conflict do nothing;return jsonb_build_object('id',id);end$$;`);
 await db.exec('alter table public.wf_compensation_versions add column if not exists id uuid not null default gen_random_uuid()');
 await db.exec('create schema if not exists storage;create table if not exists storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint);');
 for(const name of SALES)await db.exec(await sql(name));
 if(incentives){try{await db.exec(await sql(INCENTIVES));}catch(e){throw Error(`${INCENTIVES}: ${e.message} at ${e.position}`);}}
 await db.exec('set role service_role');return db;
}
export async function command(db,cmd,payload,actor=ids.admin,key=crypto.randomUUID()){
 return(await db.query('select wf_incentive_command($1,$2,$3,$4) r',[actor,cmd,payload,key])).rows[0].r;
}
export async function facts(db,employee,month,actor=ids.admin){
 return(await db.query('select wf_incentive_facts($1,$2,$3) f',[actor,employee,month+'-01'])).rows[0].f;
}
