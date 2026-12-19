
const origin='https://www.allyspan.org';
const uiPath='/programs/benefits-intake-preflight/';
const receiptId='741f0254-c8cb-42b5-8db4-fadb5c2762c3';
const HTML='__HTML_PROD_SMOKE__';
const THANKS='__HTML_PROD_THANKS__';
const hs={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'};
const expected={benefit_topic:'Food (SNAP or WIC)',help_needed:'Find a program',preferred_name:'Fictional production preflight',email:'test@example.com',phone:'',preferred_language:'',short_note:'BY-PROD-SMOKE-01'};
export default {
 async fetch(req,env){
  const url=new URL(req.url);
  if(url.origin!==origin||!req.headers.get('cf-access-jwt-assertion'))return new Response('Private preview only',{status:403,headers:hs});
  if((req.method==='GET'||req.method==='HEAD')&&[uiPath,uiPath+'thank-you/'].includes(url.pathname)){
   return new Response(req.method==='HEAD'?null:(url.pathname.endsWith('/thank-you/')?THANKS:HTML),{headers:{...hs,'Content-Type':'text/html; charset=utf-8','X-Allyspan-Mode':'authorized-fixed-fixture-only'}});
  }
  if(req.method!=='POST'||url.pathname!==PATH||req.headers.get('Origin')!==origin)return reply(404,{code:'not_found'});
  let input;try{input=await readBounded(req)}catch{return reply(400,{code:'invalid'})}
  if(!input||typeof input.id!=='string'||!ID.test(input.id)||input.honey||!input.fields||Object.keys(input.fields).length!==7||Object.entries(expected).some(([k,v])=>input.fields[k]!==v))return reply(400,{code:'invalid'});
  const verifiedReq=new Request(req.url,{method:'POST',headers:req.headers,body:JSON.stringify({id:receiptId,token:input.token,fields:expected})});
  const res=await worker.fetch(verifiedReq,{...env,SITE_ORIGIN:origin,INTAKE_ENABLED:'true',MAIL_FROM:'hello@allyspan.org'});
  if(res.ok){const v=await res.json();if(v.received===true&&v.reference===receiptId)return reply(res.status,{received:true,reference:input.id});}
  return res;
 },
 scheduled(event,env,ctx){return worker.scheduled(event,{...env,MAIL_FROM:'hello@allyspan.org'},ctx)}
};
