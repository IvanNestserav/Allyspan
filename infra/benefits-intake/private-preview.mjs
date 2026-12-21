// Temporary www smoke test only. The public entry point remains worker.mjs.
import {timingSafeEqual} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root='/programs/benefits-intake-preflight/';
const origin='https://www.allyspan.org';
const api='/api/benefits-intake';

export function preview(worker,html,expires) {
 const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff'};
 const reject=status=>new Response(null,{status,headers});
 const page=html.replace('<h1 id="form-title">','<p class="notice">Private test. Use fictional information only. A test notification will go to Allyspan.</p><h1 id="form-title">')
   .replace("fetch('/api/benefits-intake'", "fetch('./submit'")
   .replace("window.location.replace('/programs/benefits-intake/thank-you/')","window.location.replace('./thanks/')");
 if(!page.includes("fetch('./submit'")||!page.includes("replace('./thanks/')")||!page.includes('Private test.')) throw Error('Preview markup mismatch');
 const config=env=>({...env,MAIL_FROM:'hello@allyspan.org',SITE_ORIGIN:origin,INTAKE_ENABLED:'true'});
 return {
   scheduled(event,env,ctx){return worker.scheduled(event,config(env),ctx)},
   async fetch(req,env,ctx){
     const u=new URL(req.url), path=u.pathname,now=Date.now();
     if(u.origin!==origin||!Number.isSafeInteger(expires)||expires<=now||expires-now>3600000||
       !/^[A-Za-z0-9_-]{43,64}$/.test(env.PREFLIGHT_PASSWORD??'')||
       ![root,root+'submit',root+'thanks/'].includes(path))return reject(404);
     if(path===root+'submit' ? req.method!=='POST' : req.method!=='GET')return reject(405);
     if(req.method==='POST'&&req.headers.get('Origin')!==origin)return reject(403);
     const auth=req.headers.get('Authorization')||'';
     const expected='Basic '+btoa('allyspan:'+env.PREFLIGHT_PASSWORD);
     const encode=new TextEncoder();
     if(auth.length!==expected.length||!/^Basic [A-Za-z0-9+/]+=*$/.test(auth)||
        !timingSafeEqual(encode.encode(auth),encode.encode(expected))){
       const ip=req.headers.get('CF-Connecting-IP');
       if(!ip||!env.INTAKE_LIMIT||!(await env.INTAKE_LIMIT.limit({key:'preview:'+ip})).success)return reject(429);
       return new Response(null,{status:401,headers:{...headers,'WWW-Authenticate':'Basic realm="Allyspan private test"'}});
     }
     if(req.method==='GET')return new Response(path===root?page:'<!doctype html><html lang="en"><title>Private test</title><h1>Test request received</h1><p>Check the staff inbox separately.</p></html>',{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
     const safe=new Headers();
     for(const h of ['Origin','Content-Type','CF-Connecting-IP'])if(req.headers.has(h))safe.set(h,req.headers.get(h));
     return worker.fetch(new Request(origin+api,{method:'POST',headers:safe,body:req.body,duplex:'half'}),config(env),ctx);
   }
 };
}

// Build one self-contained dashboard script without bundling a password or Node APIs.
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
 const source=read('./worker.mjs').split('export default')[0].replace('export function buildWorker','function buildWorker');
 const html=read('../../programs/benefits-intake/index.html');
 const deadline=Date.now()+3600000;
 preview({},html,deadline);
 const fn=preview.toString().replace('!timingSafeEqual(','!crypto.subtle.timingSafeEqual(');
 if(!fn.includes('crypto.subtle.timingSafeEqual'))throw Error('Missing comparison');
 const constants='const root='+JSON.stringify(root)+',origin='+JSON.stringify(origin)+',api='+JSON.stringify(api)+';';
 writeFileSync(process.argv[2],[source,constants,fn,'export default preview(worker,'+JSON.stringify(html)+','+deadline+');'].join('\n'),{flag:'wx',mode:0o600});
}
