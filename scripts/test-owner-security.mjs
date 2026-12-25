// A fresh Miniflare database and an in-memory test authenticator. No live services.
import {Miniflare} from 'miniflare';
import {generateKeyPairSync,sign,randomBytes,createHash,pbkdf2Sync} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import {isoCBOR} from '@simplewebauthn/server/helpers';
import assert from 'node:assert/strict';
import {applyApiMigrations} from './test-api-fixtures.mjs';
mkdirSync('outputs',{recursive:true});
execFileSync('./node_modules/.bin/esbuild',['scripts/api-test-worker.ts','--bundle','--format=esm','--platform=browser','--external:cloudflare:workers','--outfile=outputs/owner-worker.mjs'],{stdio:'pipe'});
const mf=new Miniflare({modules:true,scriptPath:'outputs/owner-worker.mjs',compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],outboundService:()=>new Response(null,{status:403})});
const origin='https://owner.test',sha=b=>createHash('sha256').update(b).digest(),b64=b=>Buffer.from(b).toString('base64url');
const password=randomBytes(24).toString('hex'),salt=randomBytes(16);
const hash=salt.toString('hex')+':'+pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
function testDevice(){
  const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const {x,y}=publicKey.export({format:'jwk'});
  const key=isoCBOR.encode(new Map([[1,2],[3,-7],[-1,1],[-2,new Uint8Array(Buffer.from(x,'base64url'))],[-3,new Uint8Array(Buffer.from(y,'base64url'))]]));
  const raw=randomBytes(32),id=b64(raw);
  let count=0;
  return (challenge,create=false)=>{
    const counter=Buffer.alloc(4);counter.writeUInt32BE(++count);
    const client=Buffer.from(JSON.stringify({type:create?'webauthn.create':'webauthn.get',challenge:challenge.options.challenge,origin,crossOrigin:false}));
    const auth=Buffer.concat([sha('owner.test'),Buffer.from([create?69:5]),counter]);
    const response={clientDataJSON:b64(client)};
    if(create){
      const authData=new Uint8Array(Buffer.concat([auth,Buffer.alloc(16),Buffer.from([0,32]),raw,key]));
      response.attestationObject=b64(isoCBOR.encode(new Map([['fmt','none'],['attStmt',new Map()],['authData',authData]])));
    }else{
      response.authenticatorData=b64(auth);
      response.signature=b64(sign('sha256',Buffer.concat([auth,sha(client)]),privateKey));
    }
    return {ticket:challenge.ticket,recover:challenge.recover,response:{id,rawId:id,type:'public-key',clientExtensionResults:{},response}};
  };
}
const base='auth/owner/';
async function call(path,cookie,body,status=200,permit){
  const r=await mf.dispatchFetch(origin+'/api/'+path,{method:body?'POST':'GET',headers:{Origin:origin,
    ...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{}),...(permit?{'X-Owner-Approval':permit}:{})},
    body:body?JSON.stringify(body):undefined});
  const result=await r.json();
  assert.equal(r.status,status,path+' '+(result.error||''));
  return {...result,cookie:r.headers.get('set-cookie')?.split(';')[0]};
}
const login=()=>call('auth/login',null,{username:'admin',password});
const status=c=>call(base+'status',c);
const first=testDevice(),second=testDevice();
try{
  const db=await mf.getD1Database('DB'),sql=(s,...args)=>db.prepare(s).bind(...args);
  await applyApiMigrations(db);
  await sql("INSERT INTO users(id,username,password,role,created) VALUES('administrator','admin',?,'admin',?)",hash,Date.now()).run();
  await assert.rejects(sql("INSERT INTO users(id,username,password,role,created) VALUES('another','another',?,'admin',?)",hash,Date.now()).run());
  await call(base+'status',null,null,401);
  await sql("INSERT INTO users(id,username,password,role,created) VALUES('listener','listener',?,'user',?)",hash,Date.now()).run();
  const listener=(await call('auth/login',null,{username:'listener',password})).cookie;
  await call(base+'status',listener,null,403);
  const old=(await login()).cookie;
  await call(base+'register',old,{label:'test',password:'wrong'},401);
  const start=await call(base+'register',old,{label:'Điện thoại',password});
  const created=await call(base+'register-finish',old,first(start,true));
  assert.equal((await status(old)).keys.length,0);
  const enrollment=await call(base+'confirm',old,first(created));
  const session=enrollment.cookie;
  assert.equal(new Set(enrollment.codes).size,10);
  assert.equal((await status(session)).keys.length,1);
  await call(base+'status',old,null,401);
  await call('recovery/issue',session,{current:password},403);
  const pending=await login();
  assert.ok(!pending.cookie&&pending.ownerChallenge);
  const signed=first(pending.ownerChallenge);
  const session2=(await call(base+'login',null,signed)).cookie;
  await call(base+'login',null,signed,401);
  const info=await status(session);
  assert.equal(info.sessions.length,2);
  const target=info.sessions.find(x=>!x.current).id;
  const need=await call(base+'revoke',session,{id:target},428);
  const {permit}=await call(base+'approve',session,first(need.approval));
  await call(base+'revoke',session,{id:target},200,permit);
  await call(base+'status',session2,null,401);
  await call(base+'revoke',session,{all:true},401,permit);
  const demand=await call(base+'remove',session,{id:info.keys[0].id},428);
  const proof=await call(base+'approve',session,first(demand.approval));
  await call(base+'remove',session,{id:info.keys[0].id},409,proof.permit);
  assert.equal((await status(session)).remaining,10);
  await call('admin/membership/catalog',session,{},428);
  await call('auth/password',session,{current:password,password},428);
  const renew=await call(base+'codes',session,{},428);
  const renewal=await call(base+'approve',session,first(renew.approval));
  const latest=await call(base+'codes',session,{},200,renewal.permit);
  assert.equal(latest.codes.length,10);
  const newDevice=testDevice();
  const another=await call(base+'register',session,{label:'Dự phòng',password},428);
  const granted=await call(base+'approve',session,first(another.approval));
  const request=await call(base+'register',session,{label:'Dự phòng',password},200,granted.permit);
  const verify=await call(base+'register-finish',session,newDevice(request,true));
  const added=await call(base+'confirm',session,newDevice(verify));
  assert.equal((await status(added.cookie)).keys.length,2);
  const {ownerChallenge}=await login();
  const recovery=await call(base+'login',null,{ticket:ownerChallenge.ticket,code:latest.codes[0]});
  assert.ok(!recovery.cookie&&recovery.recover);
  const pendingKey=await call(base+'register-finish',null,second(recovery,true));
  const restored=await call(base+'confirm',null,second(pendingKey));
  assert.ok(restored.cookie&&restored.codes.length===10);
  await call(base+'status',session,null,401);
  await call(base+'login',null,{ticket:(await login()).ownerChallenge.ticket,code:latest.codes[0]},401);
  const fresh=await call(base+'login',null,second((await login()).ownerChallenge));
  assert.equal((await status(fresh.cookie)).keys.length,1);
  await sql("UPDATE sessions SET active=? WHERE user_id='administrator'",Date.now()-901000).run();
  await call(base+'status',fresh.cookie,null,401);
  await call(base+'touch',fresh.cookie,{},401);
  assert.equal((await call('state',listener)).user.username,'listener');
  console.log('Owner security passed: unique owner, isolated roles, registration, confirmation, two-step login, approvals, sessions, backup recovery, idle timeout.');
}finally{await mf.dispose()}
