import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler} from '../worker.js';

const origin='https://www.allyspan.org';

function harness(verification={success:true,hostname:'www.allyspan.org',action:'newsletter-signup'}){
 const writes=[];
 const env={
  NEWSLETTER_DB:{prepare(sql){
   assert.match(sql,/ON CONFLICT\(email\) DO NOTHING/);
   return {bind(email){return {run(){writes.push(email);}};}};
  }},
  JOURNAL_RATE_LIMITER:{limit:async()=>({success:true})},
  TURNSTILE_SITE_KEY:'test-site-key',TURNSTILE_SECRET_KEY:'test-secret'
 };
 const handle=createHandler(async()=>Response.json(verification));
 const submit=(fields={},site=origin)=>handle(new Request('https://worker.test/newsletter',{
  method:'POST',headers:{Origin:site,'CF-Connecting-IP':'192.0.2.8'},
  body:new URLSearchParams({email:'TEST@example.org',consent:'on','cf-turnstile-response':'test',...fields})
 }),env);
 return {env,handle,submit,writes};
}

test('newsletter saves opted-in email after newsletter Turnstile verification',async()=>{
 const {submit,writes}=harness();
 const result=await submit();
 assert.equal(result.status,200);
 assert.deepEqual(await result.json(),{subscribed:true});
 assert.deepEqual(writes,['test@example.org']);
});

test('newsletter rejects missing consent, bad email, wrong origin, and unconfigured storage',async()=>{
 const {env,submit,writes}=harness();
 assert.equal((await submit({consent:''})).status,400);
 assert.equal((await submit({email:'invalid'})).status,400);
 assert.equal((await submit({},'https://example.org')).status,403);
 delete env.NEWSLETTER_DB;
 assert.equal((await submit()).status,503);
 assert.deepEqual(writes,[]);
});

test('newsletter rejects Turnstile responses issued for manuscript submission',async()=>{
 const {submit,writes}=harness({success:true,hostname:'www.allyspan.org',action:'journal-submit'});
 assert.equal((await submit()).status,400);
 assert.deepEqual(writes,[]);
});
