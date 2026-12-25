import {env} from 'cloudflare:workers';
import {
  generateAuthenticationOptions,generateRegistrationOptions,
  verifyAuthenticationResponse,verifyRegistrationResponse
} from '@simplewebauthn/server';
import {isoBase64URL} from '@simplewebauthn/server/helpers';

const db=()=>env.DB!;
const q=(sql:string,...params:any[])=>db().prepare(sql).bind(...params);
const now=()=>Date.now();
const random=()=>isoBase64URL.fromBuffer(crypto.getRandomValues(new Uint8Array(32)));
const digest=async(s:string)=>isoBase64URL.fromBuffer(new Uint8Array(
  await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));
const uid=()=>crypto.randomUUID();
const idle=15*60_000, lifetime=8*3600_000;
const reject=(message='Xác minh đã hết hạn. Hãy thử lại.',status=401):never=>{
  throw Object.assign(new Error(message),{status});
};
type Owner={id:string,username:string,password:string};
type Key={id:string,publicKey:string,counter:number,rp:string};
type Challenge={user_id:string,challenge:string,scope:string,payload:string};
const owner=(id:string)=>q("SELECT id,username,password FROM users WHERE id=? AND role='admin' AND archived_at IS NULL",id).first<Owner>();
const hasKeys=(id:string)=>q('SELECT 1 FROM owner_keys WHERE user_id=?',id).first();
const origin=(req:Request)=>new URL(req.url).origin;
const rp=(req:Request)=>new URL(req.url).hostname;

function device(req:Request){
  const ua=req.headers.get('User-Agent')||'';
  const os=/iPhone|iPad/.test(ua)?'iOS':/Android/.test(ua)?'Android':/Windows/.test(ua)?'Windows':
    /Mac OS/.test(ua)?'macOS':/Linux/.test(ua)?'Linux':'Thiết bị khác';
  const browser=/Edg\//.test(ua)?'Edge':/Firefox|FxiOS/.test(ua)?'Firefox':/Chrome|CriOS/.test(ua)?'Chrome':
    /Safari/.test(ua)?'Safari':'Trình duyệt';
  return [browser+' · '+os,(req.headers.get('CF-Connecting-IP')||'').slice(0,48)];
}
async function audit(req:Request,id:string,label:string){
  await db().batch([
    q('INSERT INTO owner_events(id,user_id,label,device,ip,created) VALUES(?,?,?,?,?,?)',
      uid(),id,label,...device(req),now()),
    q('DELETE FROM owner_events WHERE user_id=? AND id IN (SELECT id FROM owner_events WHERE user_id=? ORDER BY created DESC,rowid DESC LIMIT -1 OFFSET 150)',id,id)
  ]);
}

// Store opaque token digests only. Every challenge is single-use, expires and is tied
// to the browser origin and a specific operation or authenticated session.
async function issue(req:Request,id:string,purpose:string,scope:string,challenge:string,payload:object={},ttl=180000){
  const ticket=random();
  await db().batch([
    q('DELETE FROM owner_challenges WHERE expires<=?',now()),
    q('INSERT INTO owner_challenges(id,user_id,purpose,scope,origin,challenge,payload,expires) VALUES(?,?,?,?,?,?,?,?)',
      await digest(ticket),id,purpose,scope,origin(req),challenge,JSON.stringify(payload),now()+ttl)
  ]);
  return ticket;
}
async function take(req:Request,ticket:unknown,purpose:string,scope:string){
  if(typeof ticket!=='string'||ticket.length!==43)return reject();
  const row=await q('DELETE FROM owner_challenges WHERE id=? AND purpose=? AND scope=? AND origin=? AND expires>? RETURNING user_id,challenge,scope,payload',
    await digest(ticket),purpose,scope,origin(req),now()).first<Challenge>();
  return row||reject();
}

async function options(req:Request,id:string,purpose:string,scope:string,payload:object){
  const keys=await q('SELECT id FROM owner_keys WHERE user_id=? AND rp=?',id,rp(req)).all<{id:string}>();
  const options=await generateAuthenticationOptions({
    rpID:rp(req),allowCredentials:keys.results,userVerification:'required',timeout:90000
  });
  return {ticket:await issue(req,id,purpose,scope,options.challenge,payload),options};
}
async function assertion(req:Request,row:Challenge,response:any,pending?:Key){
  if(typeof response?.id!=='string')return reject();
  const key=pending||await q('SELECT id,public_key AS publicKey,counter,rp FROM owner_keys WHERE id=? AND user_id=?',
    response.id,row.user_id).first<Key>();
  if(!key||key.id!==response.id||key.rp!==rp(req))return reject();
  const result=await verifyAuthenticationResponse({
    response,expectedOrigin:origin(req),expectedRPID:rp(req),expectedChallenge:row.challenge,
    credential:{id:key.id,publicKey:isoBase64URL.toBuffer(key.publicKey),counter:key.counter},
    requireUserVerification:true
  }).catch(()=>null);
  if(!result?.verified)return reject('Không xác minh được Passkey. Hãy thử lại.');
  const counter=result.authenticationInfo.newCounter;
  if(!pending){
    const r=await q('UPDATE owner_keys SET counter=?,used=? WHERE id=? AND user_id=? AND counter=?',
      counter,now(),key.id,row.user_id,key.counter).run();
    if(!r.meta.changes)return reject();
  }
  return counter;
}

async function signIn(req:Request,u:Owner,ctx:any,verifiedKey:string|null,codes?:string[]){
  const token=random(),time=now();
  const valid=verifiedKey?'EXISTS(SELECT 1 FROM owner_keys WHERE id=? AND user_id=users.id)':
    'NOT EXISTS(SELECT 1 FROM owner_keys WHERE user_id=users.id)';
  const r=await q(`INSERT INTO sessions(id,user_id,expires,device_id,device,ip,started,active,assurance)
    SELECT ?,id,?,?,?,?,?,?,? FROM users WHERE id=? AND role='admin' AND archived_at IS NULL AND password=? AND ${valid}`,
    await ctx.hash(token),time+lifetime,uid(),...device(req),time,time,verifiedKey?1:0,u.id,u.password,...(verifiedKey?[verifiedKey]:[])).run();
  if(!r.meta.changes)return reject();
  await q('DELETE FROM sessions WHERE user_id=? AND (expires<=? OR active<=?)',u.id,time,time-idle).run();
  await audit(req,u.id,verifiedKey?'Đăng nhập bằng Passkey':'Đăng nhập bằng mật khẩu');
  return ctx.json({ok:true,codes},200,{'Set-Cookie':'__Host-nghe-session='+token+
    '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+lifetime/1000});
}
export async function ownerLogin(req:Request,u:Owner,ctx:any){
  if(!await hasKeys(u.id))return signIn(req,u,ctx,null);
  return ctx.json({ownerChallenge:await options(req,u.id,'login','',{passwordTag:await digest(u.password)})});
}

async function registration(req:Request,u:Owner,scope:string,mode:'first'|'add'|'recover',label:string,extra={}){
  const keys=(await q('SELECT id FROM owner_keys WHERE user_id=? AND rp=?',u.id,rp(req)).all<{id:string}>()).results;
  if(keys.length>=8&&mode==='add')return reject('Bạn có thể lưu tối đa 8 Passkey.',409);
  const options=await generateRegistrationOptions({
    rpName:'Quản trị website audio',rpID:rp(req),userName:u.username,userID:new TextEncoder().encode(u.id),
    attestationType:'none',timeout:90000,supportedAlgorithmIDs:[-7,-257],
    authenticatorSelection:{residentKey:'preferred',userVerification:'required'},excludeCredentials:keys
  });
  const ticket=await issue(req,u.id,'register',scope,options.challenge,{
    label,mode,passwordTag:await digest(u.password),...extra
  });
  return {ticket,options,recover:mode==='recover'};
}
async function backupCodes(id:string){
  const codes=Array.from({length:10},()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),
    n=>n.toString(16).padStart(2,'0')).join('').match(/.{4}/g)!.join('-'));
  const inserts=await Promise.all(codes.map(async code=>q('INSERT INTO owner_codes(digest,user_id) VALUES(?,?)',
    await digest(code.replaceAll('-','')),id)));
  return {codes,statements:[q('DELETE FROM owner_codes WHERE user_id=?',id),...inserts]};
}

async function completeRegistration(req:Request,b:any,ctx:any,action:string){
  const scope=b.recover===true?'recover':await ctx.sessionId(req);
  const row=await take(req,b.ticket,action==='register-finish'?'register':'confirm',scope);
  const data=JSON.parse(row.payload),u=await owner(row.user_id);
  if(!u||data.passwordTag!==await digest(u.password))return reject();
  if(data.mode!=='recover'&&(await ctx.required(req,true)).id!==u.id)return reject();
  if(action==='register-finish'){
    const result=await verifyRegistrationResponse({
      response:b.response,expectedOrigin:origin(req),expectedRPID:rp(req),
      expectedChallenge:row.challenge,requireUserVerification:true,supportedAlgorithmIDs:[-7,-257]
    }).catch(()=>null);
    if(!result?.verified)return reject('Không đăng ký được Passkey. Hãy thử lại.',400);
    const {id,publicKey,counter}=result.registrationInfo.credential;
    const key={id,publicKey:isoBase64URL.fromBuffer(publicKey),counter,rp:rp(req)};
    // Prove the new key can actually sign in before changing any access.
    const options=await generateAuthenticationOptions({rpID:key.rp,allowCredentials:[{id}],userVerification:'required'});
    const ticket=await issue(req,u.id,'confirm',scope,options.challenge,{...data,key});
    return ctx.json({ticket,options,recover:b.recover===true});
  }
  const key:Key=data.key,counter=await assertion(req,row,b.response,key);
  const replace=data.mode==='recover',fresh=data.mode==='first';
  const guard=replace?'EXISTS(SELECT 1 FROM owner_codes WHERE user_id=users.id AND digest=?)':
    `EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=users.id AND expires>? AND active>?)
      AND ${fresh?'NOT ':''}EXISTS(SELECT 1 FROM owner_keys WHERE user_id=users.id)`;
  const args=replace?[data.codeDigest]:[scope,now(),now()-idle];
  const backup=(fresh||replace)?await backupCodes(u.id):null;
  // The first insert is the transaction guard. A stale or competing enrollment
  // fails its NOT NULL constraint, rolling back the entire batch.
  const mutations=[
    q(`INSERT INTO owner_keys(id,user_id,rp,public_key,counter,label,created,used)
      VALUES(?,(SELECT id FROM users WHERE id=? AND password=? AND role='admin' AND archived_at IS NULL AND ${guard}),?,?,?,?,?,?)`,
      key.id,u.id,u.password,...args,key.rp,key.publicKey,counter,data.label,now(),now()),
    ...(replace?[q('DELETE FROM owner_keys WHERE user_id=? AND id<>?',u.id,key.id)]:[]),
    ...(backup?.statements||[]),
    q('DELETE FROM account_recovery WHERE user_id=?',u.id),
    q('DELETE FROM sessions WHERE user_id=?',u.id),
    q('DELETE FROM owner_challenges WHERE user_id=?',u.id)
  ];
  await db().batch(mutations).catch(()=>reject('Phiên thiết lập đã thay đổi. Hãy đăng nhập lại.',409));
  await audit(req,u.id,replace?'Khôi phục và thay Passkey':'Đã xác nhận Passkey mới');
  return signIn(req,u,ctx,key.id,backup?.codes);
}

export function protectedAction(req:Request){
  const path=new URL(req.url).pathname.slice(5);
  if(/^admin\/story-transfer(\/|$)/.test(path))return 'Chuyển dữ liệu truyện';
  if(['GET','HEAD'].includes(req.method))return '';
  if(path==='account'||path.startsWith('auth/password'))return 'Thay đổi tài khoản';
  if(/^auth\/owner\/(register|codes|remove|revoke)$/.test(path))return 'Quản lý bảo mật';
  if(path==='admin/google'||path.startsWith('admin/membership')&&!path.endsWith('preview-qr'))return 'Quản lý hội viên hoặc thanh toán';
  if(/^admin\/users\//.test(path)||/^admin\/stories\/[^/]+\/viewers/.test(path))return 'Quản lý người dùng và quyền xem';
  if(path.startsWith('admin/')&&(req.method==='DELETE'||path.includes('/purge')))return 'Xóa dữ liệu';
  return '';
}
export async function checkApproval(req:Request,ctx:any){
  const label=protectedAction(req);
  if(!label||!ctx.sessionToken(req))return;
  const u=await ctx.user(req);
  if(u?.role!=='admin')return;
  const sid=await ctx.sessionId(req);
  if(await hasKeys(u.id)){
    const transfer=label==='Chuyển dữ liệu truyện';
    if(transfer&&await q('SELECT 1 FROM sessions WHERE id=? AND export_until>?',sid,now()).first())return;
    const action=req.method+' '+new URL(req.url).pathname;
    const ticket=req.headers.get('X-Owner-Approval');
    if(!ticket){
      if(req.headers.get('Sec-Fetch-Site')==='cross-site')return reject('Nguồn yêu cầu không hợp lệ.',403);
      const challenge=await options(req,u.id,'step',sid,{action});
      return ctx.json({error:'Cần xác nhận bằng Passkey.',approval:challenge},428);
    }
    const row=await take(req,ticket,'permit',sid);
    if(row.user_id!==u.id||JSON.parse(row.payload).action!==action)return reject();
    if(transfer)await q('UPDATE sessions SET export_until=? WHERE id=?',now()+180000,sid).run();
  }
  await audit(req,u.id,'Yêu cầu · '+label);
}

export async function ownerRoute(req:Request,ctx:any,action:string){
  const {json,required}=ctx;
  if(req.method==='GET'&&action==='status'){
    const u=await required(req,true);
    const sid=await ctx.sessionId(req);
    const [keys,codes,sessions,events]=await db().batch([
      q('SELECT id,label,created,used,rp FROM owner_keys WHERE user_id=? ORDER BY created',u.id),
      q('SELECT COUNT(*) AS n FROM owner_codes WHERE user_id=?',u.id),
      q('SELECT device_id AS id,device,ip,started,active,id=? AS current FROM sessions WHERE user_id=? AND expires>? AND active>? ORDER BY started DESC',sid,u.id,now(),now()-idle),
      q('SELECT id,label,device,ip,created FROM owner_events WHERE user_id=? ORDER BY created DESC,rowid DESC LIMIT 30',u.id)
    ]);
    return json({keys:keys.results,remaining:(codes.results[0] as {n:number}).n,sessions:sessions.results,events:events.results});
  }
  if(req.method!=='POST')return reject('Không tìm thấy chức năng.',404);
  const b=await req.json() as any;
  if(action==='login'){
    const row=await take(req,b.ticket,'login',''),u=await owner(row.user_id);
    if(!u||await digest(u.password)!==JSON.parse(row.payload).passwordTag)return reject();
    if(b.code){
      const raw=String(b.code).toLowerCase().replace(/[\s-]/g,'');
      const codeDigest=await digest(raw);
      if(!/^[a-f0-9]{32}$/.test(raw)||!await q('SELECT 1 FROM owner_codes WHERE user_id=? AND digest=?',u.id,codeDigest).first()){
        await audit(req,u.id,'Mã khôi phục không hợp lệ');
        return reject('Mã dự phòng không hợp lệ. Hãy đăng nhập lại.');
      }
      // A backup code only authorizes enrollment. The atomic replacement
      // consumes the code set and revokes all sessions and old keys.
      return json(await registration(req,u,'recover','recover','Passkey khôi phục',{codeDigest}));
    }
    await assertion(req,row,b.response).catch(async()=>{
      await audit(req,u.id,'Xác minh đăng nhập thất bại');return reject();
    });
    return signIn(req,u,ctx,b.response.id);
  }
  if(action==='register-finish'||action==='confirm')return completeRegistration(req,b,ctx,action);
  const u=await required(req,true),sid=await ctx.sessionId(req);
  if(action==='touch'){
    const r=await q('UPDATE sessions SET active=? WHERE id=? AND user_id=? AND expires>? AND active>?',
      now(),sid,u.id,now(),now()-idle).run();
    if(!r.meta.changes)return reject();
    return json({ok:true});
  }
  if(action==='approve'){
    const row=await take(req,b.ticket,'step',sid);
    if(row.user_id!==u.id)return reject();
    await assertion(req,row,b.response);
    return json({permit:await issue(req,u.id,'permit',sid,'',JSON.parse(row.payload),45000)});
  }
  if(action==='register'){
    const saved=await owner(u.id);
    if(!saved||typeof b.password!=='string'||b.password.length>128||!await ctx.verify(b.password,saved.password))
      return reject('Mật khẩu hiện tại chưa đúng.');
    const label=ctx.str(b.label,1,60);
    const existing=await hasKeys(u.id);
    if(existing&&!await q('SELECT 1 FROM sessions WHERE id=? AND assurance=1',sid).first())return reject();
    return json(await registration(req,saved,sid,existing?'add':'first',label));
  }
  if(action==='revoke'){
    if(b.all===true){
      await db().batch([q('DELETE FROM sessions WHERE user_id=?',u.id),q('DELETE FROM owner_challenges WHERE user_id=?',u.id)]);
      await audit(req,u.id,'Đăng xuất mọi thiết bị');
      return json({ok:true},200,{'Set-Cookie':ctx.clearCookie});
    }
    const r=await q('DELETE FROM sessions WHERE user_id=? AND device_id=? AND id<>?',u.id,ctx.str(b.id,1,64),sid).run();
    if(!r.meta.changes)return reject('Phiên đã đóng hoặc đang sử dụng.',409);
    await audit(req,u.id,'Thu hồi phiên trên thiết bị khác');
    return json({ok:true});
  }
  if(!await hasKeys(u.id))return reject('Bạn cần thiết lập Passkey.',403);
  if(action==='remove'){
    const r=await q('DELETE FROM owner_keys WHERE user_id=? AND id=? AND (SELECT count(*) FROM owner_keys WHERE user_id=? AND rp=? AND id<>?)>0',
      u.id,ctx.str(b.id,1,2048),u.id,rp(req),b.id).run();
    if(!r.meta.changes)return reject('Cần giữ ít nhất một Passkey dùng được trên tên miền này.',409);
    await db().batch([q('DELETE FROM sessions WHERE user_id=? AND id<>?',u.id,sid),q('DELETE FROM owner_challenges WHERE user_id=?',u.id)]);
    await audit(req,u.id,'Gỡ Passkey và đóng các phiên khác');
    return json({ok:true});
  }
  if(action==='codes'){
    const backup=await backupCodes(u.id);
    await db().batch(backup.statements);
    await audit(req,u.id,'Tạo lại 10 mã dự phòng');
    return json({codes:backup.codes});
  }
  return reject('Không tìm thấy chức năng.',404);
}
