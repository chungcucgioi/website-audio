import {env} from 'cloudflare:workers';

const hex=(value:ArrayBuffer)=>Array.from(new Uint8Array(value),n=>n.toString(16).padStart(2,'0')).join('');
const digest=async(value:string)=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));

// Possession of a single-use code enrolled with the current password proves control.
// No email delivery or admin override. Never persist or log the plaintext code.
export async function recoveryRoute(req:Request,ctx:any){
  const path=new URL(req.url).pathname;
  if(req.method!=='POST'||!['/api/recovery/issue','/api/recovery/redeem'].includes(path))return null;
  const {required,fail,json,passwordHash,verify,clearCookie}=ctx;
  const db=env.DB!,b=await req.json() as any;
  if(path.endsWith('/issue')){
    const u=await required(req);
    if(u.role==='admin')fail('Mở Tài khoản → Bảo mật để quản lý mã dự phòng.',403);
    const stored=await db.prepare('SELECT password FROM users WHERE id=? AND password_set=1 AND archived_at IS NULL').bind(u.id).first<string>('password');
    if(!stored||typeof b.current!=='string'||b.current.length>128||!await verify(b.current,stored))
      fail('Mật khẩu hiện tại chưa đúng.',401);
    const code=hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
    const result=await db.prepare('INSERT INTO account_recovery(user_id,digest) SELECT id,? FROM users WHERE id=? AND password=? AND archived_at IS NULL ON CONFLICT(user_id) DO UPDATE SET digest=excluded.digest')
      .bind(await digest(code),u.id,stored).run();
    if(!result.meta.changes)fail('Tài khoản đã thay đổi. Hãy đăng nhập lại.',409);
    return json({code});
  }
  const code=String(b.code||'').trim().toLowerCase();
  if(typeof b.password!=='string'||b.password.length<12||b.password.length>128)fail('Mật khẩu mới cần từ 12 đến 128 ký tự.');
  if(!/^[a-f0-9]{64}$/.test(code))fail('Mã không hợp lệ hoặc đã được sử dụng.',400);
  const token=await digest(code);
  const target='(SELECT r.user_id FROM account_recovery r JOIN users u ON r.user_id=u.id WHERE r.digest=? AND u.archived_at IS NULL AND NOT EXISTS (SELECT 1 FROM owner_keys k WHERE k.user_id=u.id))';
  if(!await db.prepare('SELECT 1 FROM account_recovery WHERE digest=?').bind(token).first())fail('Mã không hợp lệ hoặc đã được sử dụng.',400);
  const [saved]=await db.batch([
    db.prepare('UPDATE users SET password=? WHERE id='+target).bind(await passwordHash(b.password),token),
    db.prepare('DELETE FROM sessions WHERE user_id='+target).bind(token),
    db.prepare('DELETE FROM account_recovery WHERE user_id='+target).bind(token)
  ]);
  if(!saved.meta.changes)fail('Mã không hợp lệ hoặc đã được sử dụng.',400);
  return json({ok:true},200,{'Set-Cookie':clearCookie});
}
