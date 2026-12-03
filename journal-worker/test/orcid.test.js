import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler} from '../worker.js';
const base='https://allyspan-journal-submissions.ivannestserav-msw.workers.dev';
const env={ORCID_CLIENT_ID:'APP-test',ORCID_CLIENT_SECRET:'test-only-secret'};
const nonce='12345678-1234-4234-8234-123456789abc';
const start=()=>new Request(base+'/orcid/start?origin=https%3A%2F%2Fwww.allyspan.org&nonce='+nonce);
test('optional configuration and strict return origin',async()=>{
 const handle=createHandler();
 assert.equal((await handle(start(),{})).status,503);
 assert.equal((await handle(new Request(base+'/orcid/start?origin=https://evil.example&nonce='+nonce),env)).status,400);
 const r=await handle(start(),env);assert.equal(r.status,302);
 const u=new URL(r.headers.get('Location'));assert.equal(u.origin,'https://orcid.org');assert.equal(u.searchParams.get('scope'),'/authenticate');assert.ok(u.searchParams.get('state'));assert.ok(!u.href.includes(env.ORCID_CLIENT_SECRET));
});
test('callback rejects altered state and returns signed proof only after exchange',async()=>{
 let calls=0;
 const handle=createHandler(async(url,options)=>{calls++;assert.equal(url,'https://orcid.org/oauth/token');assert.equal(options.body.get('client_secret'),env.ORCID_CLIENT_SECRET);return Response.json({orcid:'0009-0004-6822-637X',access_token:'never-expose-this'});});
 const r=await handle(start(),env),state=new URL(r.headers.get('Location')).searchParams.get('state');
 const cb=s=>new Request(base+'/orcid/callback?code=example&state='+encodeURIComponent(s));
 assert.equal((await handle(cb(state+'x'),env)).status,400);assert.equal(calls,0);
 const ok=await handle(cb(state),env);assert.equal(ok.status,200);const html=await ok.text();assert.match(html,/0009-0004-6822-637X/);assert.ok(!html.includes('never-expose-this'));assert.ok(!html.includes(env.ORCID_CLIENT_SECRET));assert.equal(calls,1);
 const denied=await handle(new Request(base+'/orcid/callback?error=access_denied&state='+encodeURIComponent(state)),env);assert.match(await denied.text(),/"proof":""/);assert.equal(calls,1);
});
