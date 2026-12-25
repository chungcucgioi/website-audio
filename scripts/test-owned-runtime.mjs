// Run only against an OWNED-target build. Uses isolated Miniflare; no live data.
import {Miniflare} from 'miniflare';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const config=JSON.parse(await fs.readFile('dist/server/wrangler.json','utf8'));
assert.equal(config.vars?.MIGRATION_READ_ONLY,'true','Build the owned target first');
const moduleNames=(await fs.readdir('dist/server',{recursive:true})).filter(n=>/\.m?js$/.test(n)&&n!=='index.js');
const modules=['index.js',...moduleNames].map(n=>({type:'ESModule',path:'dist/server/'+n}));
const mf=new Miniflare({modules,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{MIGRATION_READ_ONLY:'true'},serviceBindings:{ASSETS:()=>new Response('No assets in API runtime test',{status:404})}});
const checks=[];
try{
 let r=await mf.dispatchFetch('https://owned.test/api/state');assert.equal(r.status,503);checks.push('Compiled standalone Worker rejects an empty database without creating fixtures');
 const db=await mf.getD1Database('DB');for(const name of (await fs.readdir('drizzle')).filter(n=>n.endsWith('.sql')).sort())for(const stmt of (await fs.readFile('drizzle/'+name,'utf8')).split('--> statement-breakpoint'))if(stmt.trim())await db.prepare(stmt).run();
 r=await mf.dispatchFetch('https://owned.test/api/state');assert.equal(r.status,503);assert.equal((await db.prepare('SELECT count(*) AS n FROM users').first()).n,0);checks.push('Schema alone never counts as restored data and cannot auto-seed a new admin');
 await db.prepare("INSERT INTO users(id,username,password,role,created) VALUES('administrator','fixture-admin','test-only-hash','admin',1)").run();
 await db.prepare("INSERT INTO stories(id,title,author,description,genre,color,created) VALUES('fixture-story','Migrated fixture','Author','','Other','#000',1)").run();
 await db.prepare("INSERT INTO app_meta(key,value) VALUES('migration_verified',1)").run();
 r=await mf.dispatchFetch('https://owned.test/api/state');assert.equal(r.status,200,await r.clone().text());const state=await r.json();assert.equal(state.stories.length,1);assert.equal(state.stories[0].id,'fixture-story');checks.push('Compiled owned app serves restored records through original routes without adding demo stories');
 r=await mf.dispatchFetch('https://owned.test/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://owned.test'},body:JSON.stringify({username:'blocked',password:'isolated-password-123'})});assert.equal(r.status,503);assert.equal((await db.prepare('SELECT count(*) AS n FROM users').first()).n,1);checks.push('Compiled target stays read-only until cutover; registration cannot modify restored data');
 console.log(JSON.stringify({passed:checks.length,checks},null,2));
}finally{await mf.dispose()}
