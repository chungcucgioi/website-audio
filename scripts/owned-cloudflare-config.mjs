import {readFileSync} from 'node:fs';
export function ownedCloudflareConfig(file=process.env.NGHE_CF_CONFIG||'deploy/cloudflare.local.json') {
 const c=JSON.parse(readFileSync(file,'utf8'));
 if(!/^[a-f0-9]{32}$/i.test(c.accountId||''))throw new Error('A real Cloudflare accountId is required.');
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(c.databaseId||'')||/^0{8}-/.test(c.databaseId))throw new Error('A real target D1 databaseId is required.');
 if(process.env.CLOUDFLARE_ACCOUNT_ID&&process.env.CLOUDFLARE_ACCOUNT_ID!==c.accountId)throw new Error('Cloudflare account variable does not match target config.');
 if(c.readOnly!==undefined&&typeof c.readOnly!=='boolean')throw new Error('readOnly must be a boolean.');
 if(c.workersDev!==undefined&&typeof c.workersDev!=='boolean')throw new Error('workersDev must be a boolean.');
 for(const key of ['workerName','databaseName','bucketName'])if(!/^[a-z0-9][a-z0-9-]{2,62}$/.test(c[key]||''))throw new Error('Invalid '+key);
 const origin=new URL(c.siteOrigin);if(origin.protocol!=='https:'||origin.origin!==c.siteOrigin||origin.username||origin.password)throw new Error('siteOrigin must be a canonical HTTPS origin.');
 if(c.workersDev===true&&!new RegExp('^'+c.workerName+'\\.[a-z0-9][a-z0-9-]*\\.workers\\.dev$').test(origin.hostname))throw new Error('workersDev requires siteOrigin to match the worker/account workers.dev address.');
 return {name:c.workerName,account_id:c.accountId,main:c.freshSite===true?'./worker/fresh.ts':'./worker/standalone.ts',compatibility_date:'2026-05-15',compatibility_flags:['nodejs_compat'],workers_dev:c.workersDev===true,preview_urls:false,
  assets:{binding:"ASSETS",run_worker_first:c.freshSite===true?["/*","!/_next/static/*"]:true},
  d1_databases:[{binding:'DB',database_name:c.databaseName,database_id:c.databaseId,migrations_dir:'drizzle'}],
  r2_buckets:[{binding:'BUCKET',bucket_name:c.bucketName}],
  vars:{SITE_ORIGIN:c.siteOrigin,MIGRATION_READ_ONLY:String(c.readOnly!==false)},
  observability:{enabled:false}};
}
