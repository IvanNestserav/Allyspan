const PATH = '/api/benefits-intake';
const DAY = 86_400;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const fields = {
  benefit_topic: ['Food (SNAP or WIC)', 'Cash assistance', 'Housing or rent', 'Health coverage', 'Social Security, SSI, or SSDI', 'Utility assistance', 'Other or not sure'],
  help_needed: ['Find a program', 'Get started with an application', 'Understand a letter or next step', 'Follow up on an application', 'Other or not sure'],
  preferred_name: 100, email: 254, phone: 40, preferred_language: 60, short_note: 500
};
const reply = (status, body) => Response.json(body, {status, headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const nowSecs = () => Math.floor(Date.now()/1000);

async function readBounded(req) {
  if (!req.body) throw Error('body');
  const reader = req.body.getReader();
  const decoder = new TextDecoder('utf-8',{fatal:true,ignoreBOM:false});
  let bytes=0, text='';
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes>8192) { await reader.cancel(); throw Error('size'); }
    text += decoder.decode(value,{stream:true});
  }
  return JSON.parse(text+decoder.decode());
}

function clean(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const result={};
  for (const [key, rule] of Object.entries(fields)) {
    const value=input[key] ?? '';
    if (typeof value!=='string') return null;
    const v=value.trim();
    if (Array.isArray(rule) ? !rule.includes(v) : v.length>rule) return null;
    result[key]=v;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email) || result.email.includes('\r') || result.email.includes('\n')) return null;
  return result;
}

export function buildWorker({verify = fetch, time = nowSecs} = {}) {
  async function receive(req, env, ctx) {
    const url=new URL(req.url);
    if (url.pathname!==PATH || url.origin!==env.SITE_ORIGIN) return reply(404,{code:'not_found'});
    if (req.method!=='POST') return reply(405,{code:'method'});
    if (req.headers.get('Origin')!==env.SITE_ORIGIN) return reply(403,{code:'origin'});
    if (!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||'')) return reply(415,{code:'format'});
    if (env.INTAKE_ENABLED!=='true' || !env.INTAKE_DB || !env.INTAKE_LIMIT || !env.TURNSTILE_SECRET || !env.INTAKE_MAIL || !env.MAIL_FROM || !env.MAIL_TO) return reply(503,{code:'unavailable'});
    try {
      const ip=req.headers.get('CF-Connecting-IP');
      if (!ip || !(await env.INTAKE_LIMIT.limit({key:ip})).success) return reply(429,{code:'limit'});
      let input;
      try {input=await readBounded(req)} catch {return reply(400,{code:'invalid'})}
      const id=input?.id, payload=clean(input?.fields);
      if (typeof id!=='string'||!ID.test(id)||!payload||input.honey) return reply(400,{code:'invalid'});
      // An existing receipt can be confirmed after the browser loses its response.
      // Never return the stored form or resend its notification from this endpoint.
      const prior=await env.INTAKE_DB.prepare('SELECT id FROM intake_outbox WHERE id=?').bind(id).first();
      if (prior) return reply(200,{received:true,reference:id});
      if (typeof input.token!=='string'||!input.token||input.token.length>2048) return reply(422,{code:'verification'});
      const verdict=await verify('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
        method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:input.token,remoteip:ip,idempotency_key:id}),
        signal:AbortSignal.timeout(6000)
      });
      if (!verdict.ok) return reply(503,{code:'unavailable'});
      const token=await verdict.json();
      if (token.success!==true||token.hostname!==url.hostname||token.action!=='benefits_intake') return reply(422,{code:'verification'});
      const now=time();
      const write=await env.INTAKE_DB.prepare('INSERT INTO intake_outbox (id,payload,created,next_attempt) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING')
        .bind(id,JSON.stringify(payload),now,now).run();
      if (write.success!==true) return reply(503,{code:'unavailable'});
      // Never delay or revoke a committed receipt because of mail trouble.
      // Cron also claims due rows, including interrupted background work.
      if (ctx?.waitUntil && write.meta?.changes !== 0) {
        try {
          ctx.waitUntil(notifyOne(env,id).catch(()=>console.warn('benefits_background_delivery_failed')));
        } catch {
          console.warn('benefits_background_delivery_unavailable');
        }
      }
      return reply(202,{received:true,reference:id});
    } catch {
      // Do not log payloads, identifiers, mail headers, or upstream errors.
      return reply(503,{code:'unavailable'});
    }
  }

  async function deliver(env) {
    if (!env.INTAKE_DB || !env.INTAKE_MAIL || !env.MAIL_FROM || !env.MAIL_TO) throw Error('benefits_mail_configuration_missing');
    const db=env.INTAKE_DB, now=time();
    // Erase old receipt IDs after the duplicate-prevention window.
    await db.prepare('DELETE FROM intake_outbox WHERE notified IS NOT NULL AND notified<?').bind(now-7*DAY).run();
    const stale=await db.prepare('SELECT COUNT(*) AS total FROM intake_outbox WHERE notified IS NULL AND created<?').bind(now-DAY).first();
    if (stale?.total) console.warn('benefits_outbox_older_than_one_day',stale.total);
    const {results}=await db.prepare('SELECT id FROM intake_outbox WHERE notified IS NULL AND next_attempt<=? AND lease_until<=? ORDER BY next_attempt,created LIMIT 20').bind(now,now).all();
    for (const {id} of results) await notifyOne(env,id);
  }

  async function notifyOne(env,id) {
    const db=env.INTAKE_DB, now=time();
    const row=await db.prepare('UPDATE intake_outbox SET lease_until=?, attempts=attempts+1 WHERE id=? AND notified IS NULL AND next_attempt<=? AND lease_until<=? RETURNING payload,attempts')
      .bind(now+600,id,now,now).first();
    if (!row) return;
    let sent=false;
    try {
      const p=JSON.parse(row.payload);
      await env.INTAKE_MAIL.send({
        from:env.MAIL_FROM,to:env.MAIL_TO,subject:'Beside You: Benefits help request',
        text:['Benefits help request', 'Reference: '+id, ...Object.entries(fields).map(([key])=>key+': '+(p[key]||'—'))].join('\n')
      });
      sent=true;
    } catch {
      console.warn('benefits_mail_retry_scheduled');
    }
    if (sent) await db.prepare('UPDATE intake_outbox SET payload=NULL,notified=?,lease_until=0 WHERE id=?').bind(time(),id).run();
    else await db.prepare('UPDATE intake_outbox SET next_attempt=?,lease_until=0 WHERE id=?')
      .bind(time()+Math.min(3600,60*2**Math.min(row.attempts,6)),id).run();
  }
  return {fetch:receive,scheduled(_event,env,ctx){ctx.waitUntil(deliver(env))},deliver};
}
const worker=buildWorker();
export default {fetch:worker.fetch,scheduled:worker.scheduled};
