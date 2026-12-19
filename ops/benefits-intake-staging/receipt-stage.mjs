
const stageHost='allyspan-benefits-staging.ivannestserav-msw.workers.dev';
const stageOrigin='https://'+stageHost;
const fixtureId='6ed589b5-dc24-4370-8487-36f2368d34d1';
const formHtml='__FORM_HTML__';
const thanksHtml='__THANKS_HTML__';
const marker='BY-STAGE-RCPT-01';
const restricted={'cache-control':'private, no-store','x-robots-tag':'noindex, nofollow, noarchive','x-content-type-options':'nosniff','referrer-policy':'same-origin'};
const fixture={benefit_topic:'Food (SNAP or WIC)',help_needed:'Find a program',preferred_name:'Fictional staging test',email:'test@example.com',phone:'',preferred_language:'',short_note:marker};
export default {async fetch(request,env,ctx){
 const u=new URL(request.url);
 if(u.host!==stageHost||!request.headers.get('cf-access-jwt-assertion'))return new Response('Private staging only',{status:403,headers:restricted});
 if((request.method==='GET'||request.method==='HEAD')&&['/','/programs/benefits-intake/','/programs/benefits-intake/thank-you/'].includes(u.pathname)){
  const html=u.pathname.endsWith('/thank-you/')?thanksHtml:formHtml;
  return new Response(request.method==='HEAD'?null:html,{headers:{...restricted,'content-type':'text/html; charset=utf-8','x-allyspan-stage':'pr80-one-fictional-intake'}});
 }
 if(request.method!=='POST'||u.pathname!==PATH||request.headers.get('Origin')!==stageOrigin)return new Response('Not found',{status:404,headers:restricted});
 let input;
 try{ input=await readBounded(request) }catch{ return reply(400,{code:'invalid'}) }
 if(!input||typeof input.id!=='string'||!ID.test(input.id)||input.honey||!input.fields||Object.entries(fixture).some(([k,v])=>String(input.fields[k]||'').trim()!==v)||Object.keys(input.fields).length!==7)
  return reply(400,{code:'invalid'});
 const passed=new Request(request.url,{method:'POST',headers:request.headers,body:JSON.stringify({id:fixtureId,token:input.token,fields:fixture})});
 const settings={...env,SITE_ORIGIN:stageOrigin,INTAKE_ENABLED:'true',MAIL_FROM:'hello@allyspan.org'};
 const result=await worker.fetch(passed,settings);
 if(result.status===202)ctx.waitUntil(worker.deliver(settings));
 if(result.ok) {
   const value=await result.json();
   if(value.received===true&&value.reference===fixtureId)return reply(result.status,{received:true,reference:input.id});
 }
 return result;
}};
