import {env} from 'cloudflare:workers';
const db=()=>env.DB!;
const q=(sql:string,...params:any[])=>db().prepare(sql).bind(...params);
const now=()=>Date.now();
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
const uid=()=>crypto.randomUUID();
const idle=15*60_000, lifetime=8*3600_000;
const reject=(message='Xác minh đã hết hạn. Hãy thử lại.',status=401):never=>{
  throw Object.assign(new Error(message),{status});
};
type Owner={id:string,username:string,password:string};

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

export async function ownerLogin(req:Request,u:Owner,ctx:any){
  const token=random(),time=now();
  const r=await q(`INSERT INTO sessions(id,user_id,expires,device_id,device,ip,started,active)
    SELECT ?,id,?,?,?,?,?,? FROM users WHERE id=? AND role='admin' AND archived_at IS NULL AND password=?`,
    await ctx.hash(token),time+lifetime,uid(),...device(req),time,time,u.id,u.password).run();
  if(!r.meta.changes)return reject();
  await q('DELETE FROM sessions WHERE user_id=? AND (expires<=? OR active<=?)',u.id,time,time-idle).run();
  await audit(req,u.id,'Đăng nhập bằng mật khẩu');
  return ctx.json({ok:true},200,{'Set-Cookie':'__Host-nghe-session='+token+
    '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+lifetime/1000});
}

function protectedAction(req:Request){
  const path=new URL(req.url).pathname.slice(5);
  if(/^admin\/story-transfer(\/|$)/.test(path))return 'Chuyển dữ liệu truyện';
  if(['GET','HEAD'].includes(req.method))return '';
  if(path==='account'||path.startsWith('auth/password'))return 'Thay đổi tài khoản';
  if(/^auth\/owner\/revoke$/.test(path))return 'Quản lý bảo mật';
  if(path==='admin/google'||path.startsWith('admin/membership'))return 'Quản lý hội viên hoặc thanh toán';
  if(/^admin\/users\//.test(path)||/^admin\/stories\/[^/]+\/viewers/.test(path))return 'Quản lý người dùng và quyền xem';
  if(path.startsWith('admin/')&&(req.method==='DELETE'||path.includes('/purge')))return 'Xóa dữ liệu';
  return '';
}
export async function auditOwnerAction(req:Request,ctx:any){
  const label=protectedAction(req);
  if(!label||!ctx.sessionToken(req))return;
  const u=await ctx.user(req);
  if(u?.role!=='admin')return;
  if(req.headers.get('Sec-Fetch-Site')==='cross-site')return reject('Nguồn yêu cầu không hợp lệ.',403);
  await audit(req,u.id,'Yêu cầu · '+label);
}

export async function ownerRoute(req:Request,ctx:any,action:string){
  const {json,required}=ctx;
  if(req.method==='GET'&&action==='status'){
    const u=await required(req,true);
    const sid=await ctx.sessionId(req);
    const [sessions,events]=await db().batch([
      q('SELECT device_id AS id,device,ip,started,active,id=? AS current FROM sessions WHERE user_id=? AND expires>? AND active>? ORDER BY started DESC',sid,u.id,now(),now()-idle),
      q('SELECT id,label,device,ip,created FROM owner_events WHERE user_id=? ORDER BY created DESC,rowid DESC LIMIT 30',u.id)
    ]);
    return json({sessions:sessions.results,events:events.results});
  }
  if(req.method!=='POST'||!['touch','revoke'].includes(action))return reject('Không tìm thấy chức năng.',404);
  const u=await required(req,true),sid=await ctx.sessionId(req);
  if(action==='touch'){
    const r=await q('UPDATE sessions SET active=? WHERE id=? AND user_id=? AND expires>? AND active>?',
      now(),sid,u.id,now(),now()-idle).run();
    if(!r.meta.changes)return reject();
    return json({ok:true});
  }
  const b=await req.json() as any;
  if(b.all===true){
    await q('DELETE FROM sessions WHERE user_id=?',u.id).run();
    await audit(req,u.id,'Đăng xuất mọi thiết bị');
    return json({ok:true},200,{'Set-Cookie':ctx.clearCookie});
  }
  const r=await q('DELETE FROM sessions WHERE user_id=? AND device_id=? AND id<>?',u.id,ctx.str(b.id,1,64),sid).run();
  if(!r.meta.changes)return reject('Phiên đã đóng hoặc đang sử dụng.',409);
  await audit(req,u.id,'Thu hồi phiên trên thiết bị khác');
  return json({ok:true});
}
