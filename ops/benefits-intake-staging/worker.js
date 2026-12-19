// Private test only: reads the existing pinned PR #51 HTML.
const host = "allyspan-benefits-staging.ivannestserav-msw.workers.dev";
const path = "/programs/benefits-intake/";
const source = "https://raw.githubusercontent.com/IvanNestserav/Allyspan/14b4357f53defe6d5d74fd376f6bf06b1b6746cd/programs/benefits-intake/index.html";
const headers = {"cache-control":"private, no-store","x-robots-tag":"noindex, nofollow, noarchive","x-content-type-options":"nosniff"};
export default { async fetch(req) {
  const url = new URL(req.url);
  if (url.hostname !== host || !["GET","HEAD"].includes(req.method) || !["/",path].includes(url.pathname))
    return new Response("Not found",{status:404,headers});
  if (!req.headers.get("cf-access-jwt-assertion"))
    return new Response("Access sign-in required",{status:403,headers});
  try {
    const pinned = await fetch(source,{redirect:"error"});
    if (!pinned.ok) return new Response("Staging form unavailable",{status:502,headers});
    const html = (await pinned.text())
      .replace('<header>ALLYSPAN</header>','<header>ALLYSPAN</header><p><strong>Private staging:</strong> Fictional details only. This submits a test to the Allyspan intake inbox.</p>')
      .replaceAll('href="/privacy/"','href="https://www.allyspan.org/privacy/"')
      .replaceAll('href="/programs/"','href="https://www.allyspan.org/programs/"');
    return new Response(req.method==="HEAD"?null:html,{headers:{...headers,"content-type":"text/html; charset=utf-8","referrer-policy":"strict-origin-when-cross-origin","x-allyspan-source":"pr51-14b4357"}});
  }catch {return new Response("Staging form unavailable",{status:502,headers});}
}};
