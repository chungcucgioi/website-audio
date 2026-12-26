// Isolated owner sessions on Miniflare. No live services.
import {Miniflare} from 'miniflare';
import {randomBytes,pbkdf2Sync} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {applyApiMigrations} from './test-api-fixtures.mjs';
mkdirSync('outputs',{recursive:true});
execFileSync('./node_modules/.bin/esbuild',['scripts/api-test-worker.ts','--bundle','--format=esm','--platform=browser','--external:cloudflare:workers','--outfile=outputs/owner-worker.mjs'],{stdio:'pipe'});
const mf=new Miniflare({modules:true,scriptPath:'outputs/owner-worker.mjs',compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],outboundService:()=>new Response(null,{status:403})});
const origin='https://owner.test';
const password=randomBytes(24).toString('hex'),salt=randomBytes(16);
const hash=salt.toString('hex')+':'+pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
const base='auth/owner/';
async function call(path,cookie,body,status=200){
  const r=await mf.dispatchFetch(origin+'/api/'+path,{method:body?'POST':'GET',headers:{Origin:origin,
    ...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined});
  const result=await r.json();
  assert.equal(r.status,status,path+' '+(result.error||''));
  return {...result,cookie:r.headers.get('set-cookie')?.split(';')[0]};
}
const login=()=>call('auth/login',null,{username:'admin',password});
const status=c=>call(base+'status',c);
try{
  const db=await mf.getD1Database('DB'),sql=(s,...args)=>db.prepare(s).bind(...args);
  await applyApiMigrations(db);
  await sql("INSERT INTO users(id,username,password,role,created) VALUES('administrator','admin',?,'admin',?)",hash,Date.now()).run();
  await assert.rejects(sql("INSERT INTO users(id,username,password,role,created) VALUES('another','another',?,'admin',?)",hash,Date.now()).run());
  await call(base+'status',null,null,401);
  await sql("INSERT INTO users(id,username,password,role,created) VALUES('listener','listener',?,'user',?)",hash,Date.now()).run();
  const listener=(await call('auth/login',null,{username:'listener',password})).cookie;
  await call(base+'status',listener,null,403);
  await call('auth/login',null,{username:'admin',password:'invalid12'},401);
  // A previously enrolled installation must be able to sign in without a challenge.
  await sql("INSERT INTO owner_keys VALUES('old','administrator','owner.test','unused',0,'old',1,1)").run();
  const {cookie:session,ownerChallenge}=await login();
  assert.ok(session&&!ownerChallenge);
  const catalog=(await call('admin/membership',session)).catalog;
  assert.equal(catalog.webhookReady,false);
  await call('admin/membership/catalog',session,{revision:catalog.revision,plans:catalog.plans,enabled:true,
    bank:'Test',account:'001122',holder:'Test',confirmed:true,reason:'Missing webhook key'},409);
  const session2=(await login()).cookie;
  const info=await status(session);
  assert.equal(info.sessions.length,2);
  assert.ok(!('keys' in info)&&!('remaining' in info));
  for(const action of ['register','register-finish','login','approve','confirm','codes','remove'])
    await call(base+action,session,{},404);
  await call('recovery/issue',session,{current:password},403);
  await call(base+'touch',session,{});
  const target=info.sessions.find(x=>!x.current).id;
  await call(base+'revoke',listener,{id:target},403);
  await call(base+'revoke',session,{id:target});
  await call(base+'status',session2,null,401);
  assert.ok((await status(session)).events.some(x=>x.label.includes('Thu hồi')));
  await call(base+'revoke',session,{all:true});
  await call(base+'status',session,null,401);
  const fresh=await login();
  await sql("UPDATE sessions SET active=? WHERE user_id='administrator'",Date.now()-901000).run();
  await call(base+'status',fresh.cookie,null,401);
  await call(base+'touch',fresh.cookie,{},401);
  assert.equal((await call('state',listener)).user.username,'listener');
  const last=(await login()).cookie;
  await call('auth/password',last,{current:'wrong',password},401);
  await call('auth/password',last,{current:password,password:randomBytes(18).toString('hex')});
  await call(base+'status',last,null,401);
  await call('auth/login',null,{username:'admin',password},401);
  console.log('Owner security passed: password login, retired endpoints, isolation, audit, session revocation, idle timeout and password change.');
}finally{await mf.dispose()}
