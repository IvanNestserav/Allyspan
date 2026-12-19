import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { buildWorker } from './worker.mjs';
const origin='https://www.allyspan.org';
function setup() {
 const sql=new DatabaseSync(':memory:');
 sql.exec(readFileSync(new URL('./migrations/0001_outbox.sql',import.meta.url),'utf8'));
 let now=100000, sent=[], verifications=0, failMail=false;
 const worker=buildWorker({time:()=>now,verify:async(_url,opts)=>{
  verifications++;
  return Response.json({success:opts.body.get('response')==='fictional-valid-token',hostname:'www.allyspan.org',action:'benefits_intake'});
 }});
 const db={prepare(query){return {bind(...params){
  const stmt=sql.prepare(query);
  return {first:async()=>stmt.get(...params),run:async()=>({success:!!stmt.run(...params)}),all:async()=>({results:stmt.all(...params)})};
 }}}};
 const env={SITE_ORIGIN:origin,INTAKE_ENABLED:'true',INTAKE_DB:db,INTAKE_LIMIT:{limit:async()=>({success:true})},TURNSTILE_SECRET:'fake',INTAKE_MAIL:{send:async m=>{if(failMail)throw Error();sent.push(m)}},MAIL_FROM:'notices@example.com',MAIL_TO:'team@example.com'};
 const data={id:crypto.randomUUID(),token:'fictional-valid-token',fields:{benefit_topic:'Food (SNAP or WIC)',help_needed:'Find a program',email:'test@example.com',short_note:'Fictional only'}};
 const post=(body=data,source=origin)=>worker.fetch(new Request(origin+'/api/benefits-intake',{method:'POST',headers:{Origin:source,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify(body)}),env);
 return {worker,env,sql,data,post,sent,get verifications(){return verifications},advance:s=>now+=s,fail:()=>failMail=true,restore:()=>failMail=false};
}
test('durably records one request before mail, then removes the waiting copy',async()=>{
 const t=setup(); const res=await t.post();
 assert.equal(res.status,202); assert.deepEqual(await res.json(),{received:true,reference:t.data.id});
 assert.equal(t.sent.length,0);
 assert.equal((await t.post({...t.data,token:''})).status,200);
 assert.equal(t.verifications,1);
 await Promise.all([t.worker.deliver(t.env),t.worker.deliver(t.env)]);
 assert.equal(t.sent.length,1); assert.match(t.sent[0].text,/Fictional only/);
 const row=t.sql.prepare('SELECT * FROM intake_outbox').get();
 assert.equal(row.payload,null); assert.ok(row.notified);
 assert.equal((await t.post({...t.data,token:''})).status,200);
 await t.worker.deliver(t.env); assert.equal(t.sent.length,1);
});
test('retains waiting data and retries mail independently of the web receipt',async()=>{
 const t=setup(); t.fail(); assert.equal((await t.post()).status,202);
 await t.worker.deliver(t.env);
 assert.ok(t.sql.prepare('SELECT payload FROM intake_outbox').get().payload);
 t.restore(); await t.worker.deliver(t.env); assert.equal(t.sent.length,0);
 t.advance(121); await t.worker.deliver(t.env); assert.equal(t.sent.length,1);
});
test('invalid, off-site, oversized, and unverified requests write nothing',async()=>{
 const t=setup();
 assert.equal((await t.post(t.data,'https://example.org')).status,403);
 assert.equal((await t.post({...t.data,honey:'x'})).status,400);
 assert.equal((await t.post({...t.data,fields:{...t.data.fields,email:'not-an-email'}})).status,400);
 assert.equal((await t.post({...t.data,fields:{...t.data.fields,short_note:'x'.repeat(9000)}})).status,400);
 assert.equal((await t.post({...t.data,token:'bad'})).status,422);
 assert.equal(t.sql.prepare('SELECT COUNT(*) AS n FROM intake_outbox').get().n,0);
});
test('does not show success when storage fails or the cutover is disabled',async()=>{
 const t=setup(); t.env.INTAKE_ENABLED='false'; assert.equal((await t.post()).status,503);
 t.env.INTAKE_ENABLED='true';t.env.INTAKE_DB={prepare:()=>({bind:()=>({first:async()=>null,run:async()=>({success:false})})})};
 assert.equal((await t.post()).status,503);
});
