import {env} from 'cloudflare:workers';
import {createRemoteJWKSet,jwtVerify} from 'jose';
import {emailError} from './email';
import {commitCatalogChange} from './catalog-revision';

const keys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const q=(sql:string,...args:any[])=>env.DB!.prepare(sql).bind(...args);
const cookie='__Host-google-challenge';
const clientPattern=/^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/;
export async function googleClient(){
  const id=env.GOOGLE_CLIENT_ID||await q("SELECT value FROM app_settings WHERE key='google_web_client'").first<string>('value');
  return id&&clientPattern.test(id)?id:'';
}

export async function googleRoute(req:Request,ctx:any){
  const path=new URL(req.url).pathname;
  const {json,required,fail,uid,hash}=ctx;
  if(path==='/api/admin/google'&&req.method==='PUT'){
    await required(req,true);
    if(env.GOOGLE_CLIENT_ID)fail('Client ID được quản lý trong cấu hình máy chủ.',409);
    const id=ctx.str((await req.json() as any)?.clientId,0,256);
    if(id&&!clientPattern.test(id))fail('Cần Client ID ứng dụng web của Google.');
    await q("INSERT INTO app_settings(key,value) VALUES('google_web_client',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",id).run();
    return json({ok:true});
  }
  if(req.method!=='POST'||!['/api/auth/google/challenge','/api/auth/google/login'].includes(path))return null;
  const clientId=await googleClient();
  if(!clientId)fail('Đăng nhập Google chưa được cấu hình.',503);
  const u=await ctx.user(req);
  if(u?.role==='admin')fail('Dùng mật khẩu quản trị và Passkey để đăng nhập.',403);
  const now=Date.now(),purpose=u?'link':'login';
  if(path.endsWith('/challenge')){
    const id=uid(),nonce=uid();
    const ip=await hash('google:'+ (req.headers.get('CF-Connecting-IP')||'local'));
    const count=await q(`INSERT INTO attempts(id,count,window) VALUES(?,1,?)
      ON CONFLICT(id) DO UPDATE SET count=CASE WHEN window<? THEN 1 ELSE count+1 END,
      window=CASE WHEN window<? THEN ? ELSE window END RETURNING count`,ip,now,now-60000,now-60000,now).first<number>('count');
    if(!count||count>30)fail('Vui lòng thử lại sau một phút.',429);
    await env.DB!.batch([
      q('DELETE FROM google_challenges WHERE expires<=?',now),
      q('INSERT INTO google_challenges(id,nonce,purpose,user_id,expires) VALUES(?,?,?,?,?)',await hash(id),nonce,purpose,u?.id||null,now+600000)
    ]);
    return json({nonce,clientId},200,{'Set-Cookie':cookie+'='+id+'; Secure; HttpOnly; Path=/; SameSite=Strict; Max-Age=600'});
  }
  const token=req.headers.get('Cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1);
  if(!token||Number(req.headers.get('Content-Length'))>16384)fail('Phiên Google không hợp lệ. Hãy thử lại.',401);
  const b=await req.json() as any;
  const nonce=await q('DELETE FROM google_challenges WHERE id=? AND expires>? AND purpose=? AND user_id IS ? RETURNING nonce',
    await hash(token),now,purpose,u?.id||null).first<string>('nonce');
  if(!nonce||typeof b?.credential!=='string'||b.credential.length>12000)fail('Phiên đăng nhập đã hết hạn.',401);
  const verified=await jwtVerify(b.credential,keys,{
    algorithms:['RS256'],issuer:['accounts.google.com','https://accounts.google.com'],audience:clientId,
    requiredClaims:['sub','email','exp','iat','nonce'],maxTokenAge:'10m',clockTolerance:5
  }).catch(()=>null);
  const p=verified?.payload;
  if(!p||p.nonce!==nonce||p.email_verified!==true||typeof p.email!=='string'||!p.sub||p.sub.length>255||
    p.aud!==clientId||(p.azp&&p.azp!==clientId)||emailError(p.email))
    return fail('Không xác minh được tài khoản Google. Hãy thử lại.',401);
  const email=p.email.toLowerCase().trim();
  if(u){
    if(u.google_sub||email!==u.email||!u.password_set)fail('Chọn đúng email đã đăng ký và chưa liên kết.',409);
    const stored=await q('SELECT password FROM users WHERE id=?',u.id).first<string>('password');
    if(typeof b.current!=='string'||b.current.length>128||!stored||!await ctx.verify(b.current,stored))
      fail('Nhập đúng mật khẩu hiện tại để liên kết Google.',401);
    const [r]=await commitCatalogChange([q('UPDATE OR IGNORE users SET google_sub=? WHERE id=? AND password=? AND email=? AND google_sub IS NULL AND archived_at IS NULL',p.sub,u.id,stored,email)]);
    if(!r.meta.changes)fail('Không thể liên kết tài khoản này.',409);
    return json({ok:true});
  }
  // Local registration does not verify mailbox ownership. Never merge by email.
  const found=await q('SELECT id,archived_at,role FROM users WHERE google_sub=?',p.sub).first<any>();
  if(found){
    if(found.role==='admin')fail('Hãy đăng nhập bằng mật khẩu quản trị.',403);
    if(found.archived_at!==null)fail('Tài khoản không còn hoạt động.',403);
    return ctx.createSession(found.id);
  }
  const id=uid(),name=typeof p.name==='string'?p.name.trim().slice(0,100):'';
  const [insert]=await commitCatalogChange([q(`INSERT OR IGNORE INTO users(id,username,email,password,role,google_sub,password_set,full_name,created)
    SELECT ?,?,?,?,'user',?,0,?,? WHERE NOT EXISTS(SELECT 1 FROM users WHERE lower(trim(email))=?)`,
    id,'g_'+id.replaceAll('-','').slice(0,18),email,await ctx.passwordHash(uid()),p.sub,name,now,email)]);
  if(!insert.meta.changes)fail('Email đã có tài khoản. Đăng nhập bằng mật khẩu, rồi chọn Liên kết Google trong Tài khoản.',409);
  return ctx.createSession(id);
}
