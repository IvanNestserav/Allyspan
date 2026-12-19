// Manual, isolated integration test. Uses an in-memory database and a local
// mail capture; does not deploy a Worker, submit to a site, or send email.
// Supply pass.json and fail.json in the working directory from the official
// Turnstile dummy-key Siteverify responses (never use real tokens or secrets).
// See https://developers.cloudflare.com/turnstile/troubleshooting/testing/
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { buildWorker } from './worker.mjs';
const pass=JSON.parse(readFileSync('pass.json','utf8')), fail=JSON.parse(readFileSync('fail.json','utf8'));
assert.equal(pass.success,true);assert.equal(pass.hostname,'example.com');assert.equal(pass.action,undefined);assert.equal(fail.success,false);
const html=readFileSync(new URL('../../programs/benefits-intake/index.html',import.meta.url),'utf8');
const js=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(x=>x.includes('window.benefitsVerificationReady='));
assert.ok(js);
const origin='https://isolated-intake.test';
const sql=new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('./migrations/0001_outbox.sql',import.meta.url),'utf8'));
const db={prepare(query){return {bind(...p){const s=sql.prepare(query);return {first:async()=>s.get(...p),run:async()=>({success:!!s.run(...p)}),all:async()=>({results:s.all(...p)})}}}}};
let mails=[], attempts=[], clock=12345678, offline=false;
const env={SITE_ORIGIN:origin,INTAKE_ENABLED:'true',INTAKE_DB:db,INTAKE_LIMIT:{limit:async()=>({success:true})},TURNSTILE_SECRET:'public-official-test-key-not-a-secret',MAIL_FROM:'notice@example.test',MAIL_TO:'capture@example.test',INTAKE_MAIL:{send:async m=>{attempts.push(m);if(offline)throw Error('simulated mail outage');mails.push(m)}}};
function workerFor(v){return buildWorker({verify:async()=>Response.json(v),time:()=>clock});}
const makeRequest=(data)=>new Request(origin+'/api/benefits-intake',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.6'},body:JSON.stringify(data)});
const fake={benefit_topic:'Food (SNAP or WIC)',help_needed:'Find a program',email:'fixture@example.test',short_note:'Fictional only: BY-ISOLATED'};
const init={id:crypto.randomUUID(),token:'XXXX.DUMMY.TOKEN.XXXX',fields:fake};
const unchanged=await workerFor(pass).fetch(makeRequest(init),env);
assert.equal(unchanged.status,422);
assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM intake_outbox').get().n,0);
console.log('PASS: genuine Cloudflare dummy success cannot pass the real hostname/action gate.');
const rejected=await workerFor(fail).fetch(makeRequest(init),env);
assert.equal(rejected.status,422);
assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM intake_outbox').get().n,0);
console.log('PASS: provider rejection does not store anything or send mail.');
// This mapping exists only inside this process; it models a validated real hostname and action.
const worker=workerFor({...pass,hostname:'isolated-intake.test',action:'benefits_intake'});
function browser(loseResponse){
 const el=()=>({hidden:true,focus(){},addEventListener(_event,f){this.handler=f}});
 const send={disabled:true},notice=el(),retry=el(),verification=el();
 const form={...el(),reportValidity:()=>true,reset(){this.wasReset=true}};
 const fields={form,try:send,done:notice,'retry-receipt':retry,'intake-verification':{dataset:{sitekey:'local-test-key'}},'intake-verification-status':verification};
 const requests=[];let redirect=null, widgetConfig;
 const context={crypto,AbortController,setTimeout,clearTimeout,sessionStorage:{setItem(){}}, document:{getElementById:k=>fields[k]},
  window:{location:{replace:path=>redirect=path},turnstile:{render(_el,opts){widgetConfig=opts;return 0},getResponse(){return 'XXXX.DUMMY.TOKEN.XXXX'}}},
  FormData:class{get(k){return fake[k]??''}},
  fetch:async(path,opts)=>{
   assert.equal(path,'/api/benefits-intake');
   const input=JSON.parse(opts.body);requests.push(input);
   const r=await worker.fetch(makeRequest(input),env);
   if(loseResponse&&requests.length===1)throw Error('simulated loss after commit');
   return r;
  }
 };
 vm.runInNewContext(js,context);context.window.benefitsVerificationReady();
 return {form,send,notice,retry,verification,widgetConfig,requests,get redirect(){return redirect},
  async submit(){form.handler({preventDefault(){}});await new Promise(r=>setImmediate(r))},
  async check(){retry.handler();await new Promise(r=>setImmediate(r))}};
}
let b=browser(true);
b.widgetConfig['error-callback']('300010');assert.equal(b.send.disabled,true);assert.match(b.verification.textContent,/300010/);
await b.submit();assert.equal(b.requests.length,0);
b.widgetConfig.callback();
await b.submit();
assert.equal(b.requests.length,1);assert.equal(b.redirect,null);assert.match(b.notice.textContent,/could not confirm/i);
assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM intake_outbox').get().n,1);
assert.equal(mails.length,0);
await b.check();
assert.equal(b.requests.length,2);assert.equal(b.requests[0].id,b.requests[1].id);
assert.equal(b.redirect,'/programs/benefits-intake/thank-you/');
assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM intake_outbox').get().n,1);
assert.equal(mails.length,0);
console.log('PASS: real page script + Worker + SQLite recover a lost response, show thank-you, and create only one record before email.');
offline=true;await worker.deliver(env);
assert.equal(attempts.length,1);assert.equal(mails.length,0);
assert.match(sql.prepare('SELECT payload FROM intake_outbox').get().payload,/BY-ISOLATED/);
offline=false;clock+=121;await Promise.all([worker.deliver(env),worker.deliver(env)]);
assert.equal(attempts.length,2);assert.equal(mails.length,1);
assert.match(mails[0].text,/BY-ISOLATED/);
assert.equal(sql.prepare('SELECT payload FROM intake_outbox').get().payload,null);
console.log('PASS: simulated staff mail failure preserves the request; retry delivers one message to local capture, then clears the saved payload.');
