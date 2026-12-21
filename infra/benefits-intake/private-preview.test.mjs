import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {preview} from './private-preview.mjs';
const html=readFileSync(new URL('../../programs/benefits-intake/index.html',import.meta.url),'utf8');
const base='https://www.allyspan.org/programs/benefits-intake-preflight/';
const env={PREFLIGHT_PASSWORD:'x'.repeat(43),INTAKE_LIMIT:{limit:async()=>({success:true})}};
const auth='Basic '+btoa('allyspan:'+env.PREFLIGHT_PASSWORD);
function req(path='',authorization=auth,origin='https://www.allyspan.org'){
 const post=path==='submit'||path.startsWith('/api/');
 return new Request(new URL(path,base),{method:post?'POST':'GET',headers:{authorization,origin,'cf-connecting-ip':'192.0.2.1',cookie:'test','content-type':'application/json'},body:post?'{}':undefined});
}
test('preview fails closed on every path and after expiry',async()=>{
 const app=preview({},html,Date.now()+60000);
 for(const path of ['','submit','thanks/']){
   assert.equal((await app.fetch(req(path,''),env)).status,401);
   assert.equal((await app.fetch(req(path,auth.replace('B','X')),env)).status,401);
   assert.equal((await app.fetch(req(path),{})).status,404);
   assert.equal((await preview({},html,Date.now()-1).fetch(req(path),env)).status,404);
 }
 assert.equal((await app.fetch(req('/api/benefits-intake'),env)).status,404);
 assert.equal((await app.fetch(req('submit',auth,'https://example.com'),env)).status,403);
});
test('preview keeps credentials out of the intake handler and preserves scheduled delivery',async()=>{
 const app=preview({fetch:r=>{assert.equal(r.headers.has('authorization'),false);assert.equal(r.headers.has('cookie'),false);assert.equal(r.url,'https://www.allyspan.org/api/benefits-intake');return new Response(null,{status:202})},scheduled:()=>1},html,Date.now()+60000);
 const page=await app.fetch(req(),env);
 assert.match(await page.text(),/fetch\('\.\/submit'/);
 assert.match(page.headers.get('cache-control'),/no-store/);
 assert.equal((await app.fetch(req('submit'),env)).status,202);
 assert.equal(app.scheduled({},env),1);
});
