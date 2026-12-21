import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const html=readFileSync(new URL('../../programs/benefits-intake/index.html',import.meta.url),'utf8');
const js=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('window.benefitsVerificationReady='));
async function scenario(respond){
 const el=()=>({hidden:true,focus(){},addEventListener(_e,cb){this.click=cb}});
 const send={disabled:true}, notice=el(), retry=el();
 const form={...el(),reportValidity:()=>true,reset(){this.resetDone=true}};
 const guard={dataset:{sitekey:'fictional'}};
 let redirect,calls=[];
 const ctx={document:{getElementById:id=>({form,try:send,done:notice,'retry-receipt':retry,'intake-verification':guard})[id]},
  window:{location:{replace:p=>redirect=p},turnstile:{render(_e,c){c.callback();return 0},getResponse(){return 'fictional'}}},
  FormData:class{get(k){return k==='email'?'test@example.com':''}},crypto,AbortController,setTimeout,clearTimeout,sessionStorage:{setItem(){}},
  fetch:async(path,init)=>{const body=JSON.parse(init.body);calls.push({path,body,credentials:init.credentials,redirect:init.redirect});return respond(body,calls.length)}
 };
 vm.runInNewContext(js,ctx); ctx.window.benefitsVerificationReady();
 form.click({preventDefault(){}});
 await new Promise(resolve=>setImmediate(resolve));
 return {form,notice,retry,send,calls,get redirect(){return redirect},async check(){retry.click();await new Promise(resolve=>setImmediate(resolve))}};
}
test('browser goes to thank-you only after a matching committed receipt',async()=>{
 const t=await scenario(({id})=>Response.json({received:true,reference:id},{status:202}));
 assert.equal(t.redirect,'/programs/benefits-intake/thank-you/');
 assert.equal(t.form.resetDone,true);
 assert.match(t.notice.textContent,/Allyspan received/);
});
test('missing response does not claim success; Check receipt sends the same request ID',async()=>{
 const t=await scenario(({id},n)=>{if(n===1)throw Error('lost acknowledgement');return Response.json({received:true,reference:id})});
 assert.equal(t.redirect,undefined); assert.equal(t.retry.hidden,false); assert.match(t.notice.textContent,/could not confirm/);
 await t.check();
 assert.equal(t.calls.length,2); assert.deepEqual(t.calls[0],t.calls[1]);
 assert.ok(t.redirect);
});

test('private submission and receipt retry retain same-origin Access cookies and reject redirects',async()=>{
 const t=await scenario(()=>{throw Error('Access redirect')});
 await t.check();
 assert.equal(t.calls.length,2);
 for(const call of t.calls){
  assert.equal(call.credentials,'same-origin');
  assert.equal(call.path,'/api/benefits-intake');
  assert.equal(call.redirect,'error');
 }
 assert.equal(t.redirect,undefined);
});
test('retry verification resets only Turnstile and cannot send unverified answers',()=>{
 const els={},el=id=>els[id]??={hidden:true,disabled:true,dataset:{sitekey:'fixture'},addEventListener(_,f){this.handler=f}};
 let options,resets=0;
 const turnstile={render(_,o){options=o;return 0},reset(id){assert.equal(id,0);resets++}};
 const ctx={window:{turnstile},document:{getElementById:el}};
 vm.runInNewContext(js,ctx);ctx.window.benefitsVerificationReady();
 options['error-callback']('300010');
 assert.equal(els.try.disabled,true);
 assert.equal(els['retry-verification'].hidden,false);
 els['retry-verification'].handler();
 assert.equal(resets,1);assert.equal(els.try.disabled,true);
 options.callback();assert.equal(els.try.disabled,false);
 assert.equal(els['retry-verification'].hidden,true);
});
