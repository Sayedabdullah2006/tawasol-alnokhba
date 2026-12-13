// Development only: the real migrations in an in-memory PGlite, seeded with fixture accounts, serving the
// incentive read model and commands through the same core code the API route uses. Never touches production.
// Run: node --experimental-transform-types --import ./tests/helpers/register-ts.mjs scripts/incentive-preview-server.mjs
import http from 'node:http';
import {ids,setTime} from '../tests/helpers/incentive-db.mjs';
import {cycle,closeMonth,coreDeps,statement,MONTH,NEXT} from '../tests/helpers/incentive-cycle.mjs';
import {buildView,buildPreview,runCommand} from '../src/lib/workforce/incentive-core.ts';

const port=Number(process.env.PORT||3124);
const {db}=await cycle();
await closeMonth(db);
await setTime(db,`${NEXT}-02T09:00:00+03:00`);
const actor=as=>as==='employee'?ids.noor:ids.admin;
const send=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type'});res.end(JSON.stringify(body));};
http.createServer(async(req,res)=>{
 try{
  if(req.method==='OPTIONS')return send(res,204,{});
  const url=new URL(req.url,'http://localhost');const as=url.searchParams.get('as')??'admin';
  if(url.pathname==='/payroll')return send(res,200,{statement:await statement(db,url.searchParams.get('employee_id')??ids.en,url.searchParams.get('month')??NEXT)});
  if(url.pathname!=='/incentives')return send(res,404,{error:'غير موجود'});
  const deps=coreDeps(db,actor(as));
  if(req.method==='GET')return send(res,200,await buildView(deps,url.searchParams.get('employee_id')??ids.en,url.searchParams.get('month')??MONTH));
  let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw||'{}');
  if(body.command==='preview')return send(res,200,await buildPreview(deps,body.payload.employee_id,body.payload.month,body.payload.config));
  return send(res,200,await runCommand(deps,body.command,body.payload,body.request_key));
 }catch(e){send(res,400,{error:e.message});}
}).listen(port,()=>console.log(`incentive preview database on http://127.0.0.1:${port} · earning month ${MONTH}, clock ${NEXT}-02`));
