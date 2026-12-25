'use client';
import React,{useEffect,useRef,useState} from 'react';
import {api} from './shared';

let googleScript:Promise<void>|undefined;
function loadGoogle(){
  if((window as any).google?.accounts?.id)return Promise.resolve();
  if(!googleScript)googleScript=new Promise<void>((resolve,reject)=>{
    const script=document.createElement('script');
    script.async=true;
    script.src='https://accounts.google.com/gsi/client';
    script.onload=()=>resolve();
    script.onerror=()=>{googleScript=undefined;script.remove();reject(new Error('Không tải được Google. Hãy thử lại.'))};
    document.head.appendChild(script);
  });
  return googleScript;
}

export function GoogleLogin({data,done}:{data:any,done:()=>Promise<void>}){
  const [attempt,retry]=useState(0),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const container=useRef<HTMLDivElement>(null),password=useRef<HTMLInputElement>(null);
  const latest=useRef(done);
  latest.current=done;
  const user=data.user,linking=!!user;
  const [open,setOpen]=useState(!linking);
  const available=user?.role!=='admin'&&!!data.googleClientId&&!user?.googleLinked&&(!linking||!!user.email&&!!user.password_set);
  useEffect(()=>{
    const box=container.current;
    if(!available||!box||!open)return;
    let active=true;
    setError('');
    async function init(){
      const [,config]=await Promise.all([loadGoogle(),api('auth/google/challenge',{})]);
      if(!active||!box)return;
      const google=(window as any).google.accounts.id;
      google.initialize({client_id:config.clientId,nonce:config.nonce,auto_select:false,
        callback:async({credential}:{credential:string})=>{
          if(!active)return;
          setBusy(true);
          try{
            await api('auth/google/login',{credential,current:password.current?.value});
            if(active)await latest.current();
          }catch(e:any){if(active)setError(e.message)}
          finally{if(active)setBusy(false)}
        }
      });
      google.renderButton(box,{theme:'outline',size:'large',text:linking?'continue_with':'signin_with',shape:'pill',locale:'vi',width:Math.min(360,box.clientWidth||260)});
    }
    init().catch(e=>{if(active)setError(e.message||'Không tải được Google.')});
    return ()=>{active=false;box.replaceChildren()};
  },[available,open,attempt,user?.id,data.googleClientId,linking]);
  if(user?.role==='admin')return null;
  if(user?.googleLinked)return <p className="form-hint">Đã liên kết tài khoản Google.</p>;
  if(!available)return null;
  if(!open)return <button type="button" className="text-button" onClick={()=>setOpen(true)}>Liên kết Google</button>;
  return <div className="google-auth">
    {linking?<label>Mật khẩu hiện tại để liên kết {user.email}<input type="password" ref={password} autoComplete="current-password"/></label>:<span>hoặc</span>}
    <div ref={container} aria-label={linking?'Liên kết Google':'Đăng nhập bằng Google'} hidden={!!error||busy}/>
    {busy&&<p role="status">Đang xác minh tài khoản…</p>}
    {error&&<><p className="form-error" role="alert">{error}</p><button type="button" className="text-button" onClick={()=>retry(n=>n+1)}>Thử lại</button></>}
  </div>;
}

export function GoogleSettings({data,reload,notify}:any){
  const [origin,setOrigin]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>setOrigin(location.origin),[]);
  return <details open className="panel google-setup"><summary>Đăng nhập bằng Google · {data.googleClientId?'Đã cấu hình':'Chưa cấu hình'}</summary>
    <form onSubmit={async ev=>{
      ev.preventDefault();setBusy(true);
      const clientId=new FormData(ev.currentTarget).get('clientId');
      if(!clientId&&data.googleClientId&&!window.confirm('Tắt Google sẽ ngăn người chỉ dùng Google đăng nhập. Bạn vẫn muốn tắt?')){setBusy(false);return}
      try{await api('admin/google',{clientId},'PUT');await reload();notify(clientId?'Đã lưu Client ID của Google.':'Đã tắt đăng nhập Google.')}
      catch(e:any){notify(e.message)}finally{setBusy(false)}
    }}>
      <p>Trong <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noreferrer">Google Auth Platform</a>, chọn ứng dụng web và thêm <b>{origin}</b> vào Authorized JavaScript origins. Chỉ nhập Client ID công khai.</p>
      <label>Google Client ID<input name="clientId" defaultValue={data.googleClientId} readOnly={data.googleManaged} placeholder="…apps.googleusercontent.com" maxLength={256}/></label>
      {data.googleManaged?<p>Đang dùng cấu hình máy chủ.</p>:<><small>Để trống để tắt. Người chỉ đăng nhập bằng Google sẽ không vào được khi tắt.</small>
        <button className="button small" disabled={busy}>Lưu cấu hình Google</button></>}
    </form>
  </details>;
}
