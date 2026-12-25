import assert from 'node:assert/strict';
import {migrationWriteFence,migrationTargetGate} from '../lib/migration-gate';
import {ownedCloudflareConfig} from './owned-cloudflare-config.mjs';
import {mkdirSync,writeFileSync,rmSync} from 'node:fs';
const checks:string[]=[];
for(const method of ['POST','PUT','DELETE','PATCH'])assert.equal(migrationWriteFence(new Request('https://site.test/api/admin/stories',{method}),{MIGRATION_READ_ONLY:'true'})?.status,503);
for(const method of ['GET','HEAD','OPTIONS'])assert.equal(migrationWriteFence(new Request('https://site.test/api/media/1',{method}),{MIGRATION_READ_ONLY:'true'}),null);
assert.equal(migrationWriteFence(new Request('https://site.test/api/auth/login',{method:'POST'}),{}),null);checks.push('Write fence blocks API mutations only when explicitly enabled; existing Site behavior remains unchanged');
assert.equal((await migrationTargetGate({}))?.status,503);assert.equal((await migrationTargetGate({DB:{prepare(){throw Error('missing schema')}} as any}))?.status,503);assert.equal((await migrationTargetGate({DB:{prepare(){return {first:async()=>null}}} as any}))?.status,503);
assert.equal(await migrationTargetGate({DB:{prepare(sql:string){assert.match(sql,/migration_verified/);assert.match(sql,/administrator/);return {first:async()=>({value:1})}}} as any}),null);checks.push('Standalone target fails closed without a verified migrated database and existing administrator');
mkdirSync('outputs',{recursive:true});const file='outputs/owned-config-test.json';
try{
 writeFileSync(file,JSON.stringify({accountId:'',workerName:'nghe-audio-test',databaseName:'nghe-audio-test',databaseId:'',bucketName:'nghe-audio-test',siteOrigin:'https://staging.example.test'}));assert.throws(()=>ownedCloudflareConfig(file));
 writeFileSync(file,JSON.stringify({accountId:'a'.repeat(32),workerName:'nghe-audio-test',databaseName:'nghe-audio-test',databaseId:'12345678-1234-4234-8234-123456789abc',bucketName:'nghe-audio-test',siteOrigin:'https://staging.example.test'}));const config=ownedCloudflareConfig(file);assert.equal(config.workers_dev,false);assert.equal(config.preview_urls,false);assert.equal(config.vars.MIGRATION_READ_ONLY,'true');assert.equal(config.d1_databases[0].binding,'DB');assert.equal(config.r2_buckets[0].binding,'BUCKET');checks.push('Owned deployment requires explicit account/storage IDs, starts read-only, and does not create public routes');
const opted=JSON.parse((await import('node:fs')).readFileSync(file,'utf8'));opted.workersDev=true;writeFileSync(file,JSON.stringify(opted));assert.throws(()=>ownedCloudflareConfig(file));opted.siteOrigin='https://nghe-audio-test.owner-example.workers.dev';writeFileSync(file,JSON.stringify(opted));const publicConfig=ownedCloudflareConfig(file);assert.equal(publicConfig.workers_dev,true);assert.equal(publicConfig.preview_urls,false);assert.equal(publicConfig.vars.MIGRATION_READ_ONLY,'true');opted.workersDev='false';writeFileSync(file,JSON.stringify(opted));assert.throws(()=>ownedCloudflareConfig(file));checks.push('Free workers.dev route requires explicit opt-in and a matching canonical hostname; migration protection stays enabled');
}finally{rmSync(file,{force:true})}
console.log(JSON.stringify({passed:checks.length,checks}));
