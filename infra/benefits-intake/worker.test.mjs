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
 const post=(body=data,source=origin,ctx)=>worker.fetch(new Request(origin+'/api/benefits-intake',{method:'POST',headers:{Origin:source,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify(body)}),env,ctx);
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

function background(){
 const tasks=[];
 return {waitUntil(p){tasks.push(p)},done:()=>Promise.all(tasks),tasks};
}
test('receipt returns while mail is pending and cron cannot claim the same row', {timeout:2000},async()=>{
 const t=setup(), ctx=background(), cron=background();
 const gate=Promise.withResolvers();
 const send=t.env.INTAKE_MAIL.send;
 t.env.INTAKE_MAIL.send=async msg=>{await gate.promise;await send(msg)};
 const response=await t.post(t.data,origin,ctx);
 assert.equal(response.status,202);
 assert.equal(ctx.tasks.length,1);
 assert.equal(t.sent.length,0);
 t.worker.scheduled({},t.env,cron);
 await cron.done();
 gate.resolve();
 await ctx.done();
 assert.equal(t.sent.length,1);
 assert.ok(t.sent[0].text.includes(t.data.id));
 assert.equal(t.sql.prepare('SELECT payload FROM intake_outbox').get().payload,null);
 await t.post(t.data,origin,ctx);
 assert.equal(ctx.tasks.length,1);
});
test('scheduled job retries a failed immediate attempt after backoff even while intake is paused',async()=>{
 const t=setup(),ctx=background();
 t.fail();
 assert.equal((await t.post(t.data,origin,ctx)).status,202);
 await ctx.done();
 t.restore(); t.env.INTAKE_ENABLED='false';
 const cron=background();
 t.worker.scheduled({},t.env,cron); await cron.done();
 assert.equal(t.sent.length,0);
 t.advance(121);
 t.worker.scheduled({},t.env,cron); await cron.done();
 assert.equal(t.sent.length,1);
 assert.equal(t.sql.prepare('SELECT attempts FROM intake_outbox').get().attempts,2);
});
test('unverified requests never schedule background mail',async()=>{
 const t=setup(),ctx=background();
 assert.equal((await t.post({...t.data,token:'bad'},origin,ctx)).status,422);
 assert.equal(ctx.tasks.length,0);
});
test('missing mail configuration makes a scheduled run visibly fail',async()=>{
 const t=setup(),ctx=background();
 delete t.env.MAIL_TO;
 t.worker.scheduled({},t.env,ctx);
 await assert.rejects(ctx.done(),/configuration_missing/);
});

test('independent requests get distinct staff mail, while a receipt retry stays idempotent',async()=>{
 const t=setup(), jobs=[],ctx={waitUntil:p=>jobs.push(p)};
 const second={...t.data,id:crypto.randomUUID(),fields:{...t.data.fields,benefit_topic:'Housing or rent',help_needed:'Understand a letter or next step'}};
 for(const data of [t.data,second]){
   const response=await t.post(data,origin,ctx);
   assert.equal(response.status,202);
   assert.equal((await response.json()).reference,data.id);
 }
 assert.equal((await t.post(second,origin,ctx)).status,200);
 await Promise.all(jobs);
 await t.worker.deliver(t.env);
 assert.equal(t.sent.length,2);
 for(const data of [t.data,second]){
   assert.ok(t.sent.some(m=>m.text.includes(data.id)&&m.text.includes(data.fields.benefit_topic)));
 }
 assert.equal(t.sql.prepare('SELECT count(*) AS n FROM intake_outbox WHERE notified IS NOT NULL AND payload IS NULL').get().n,2);
});

test('production configuration starts closed, targets only the intake API and schedules retries',async()=>{
 const {releaseConfig}=await import('./production-config.mjs');
 assert.throws(()=>releaseConfig(''));
 const cfg=releaseConfig('team@example.com');
 assert.equal(cfg.vars.INTAKE_ENABLED,'false');
 assert.equal(cfg.vars.SITE_ORIGIN,origin);
 assert.equal(cfg.workers_dev||cfg.preview_urls,false);
 assert.deepEqual(cfg.routes.map(r=>r.pattern),['www.allyspan.org/api/benefits-intake']);
 assert.deepEqual(cfg.triggers.crons,['*/2 * * * *']);
 assert.equal(cfg.send_email[0].destination_address,'team@example.com');
 assert.equal(cfg.vars.MAIL_TO,undefined);
 assert.equal(releaseConfig('team@example.com',true).vars.INTAKE_ENABLED,'true');
 const html=readFileSync(new URL('../../programs/benefits-intake/index.html',import.meta.url),'utf8');
 assert.ok(html.includes('data-sitekey="0x4AAAAAAG4BvXUqYpHboRu7"'));
});
