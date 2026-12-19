// Generate locally outside the public Pages tree. Never commit the output.
import {fileURLToPath} from 'node:url';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';

export function releaseConfig(destination, enabled=false) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destination || '')) throw Error('Verified MAIL_TO required');
  return {
    name:'allyspan-benefits-receipts',
    main:fileURLToPath(new URL('./worker.mjs',import.meta.url)),
    compatibility_date:'2026-12-19',
    workers_dev:false,preview_urls:false,
    routes:[{pattern:'www.allyspan.org/api/benefits-intake',zone_name:'allyspan.org'}],
    vars:{SITE_ORIGIN:'https://www.allyspan.org',MAIL_FROM:'hello@allyspan.org',INTAKE_ENABLED:enabled===true?'true':'false'},
    d1_databases:[{binding:'INTAKE_DB',database_name:'allyspan-benefits-outbox-production',database_id:'3f997528-fed7-45d1-9f28-f8d80284175a'}],
    send_email:[{name:'INTAKE_MAIL',destination_address:destination}],
    ratelimits:[{name:'INTAKE_LIMIT',namespace_id:'51080',simple:{limit:8,period:60}}],
    triggers:{crons:['*/2 * * * *']}
  };
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const config=releaseConfig(process.env.MAIL_TO,process.argv[3]==='--enable-intake');
  writeFileSync(process.argv[2],JSON.stringify(config,null,2),{mode:0o600,flag:'wx'});
}
