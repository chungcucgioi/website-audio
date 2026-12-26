'use client';
import React,{useCallback,useEffect,useState} from 'react';
import {Check,KeyRound,LockKeyhole,Monitor,ShieldCheck,History,RefreshCw} from 'lucide-react';
import {requestJSON} from '../lib/request-json';
import {useCredential} from '../lib/passkey-client';
const path='/api/auth/owner/';
const send=(action:string,body:object={})=>requestJSON(path+action,{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
});
const stamp=(n:number)=>new Date(n).toLocaleString('vi-VN',{dateStyle:'short',timeStyle:'short'});
type Challenge={ticket:string,options:any,recover?:boolean};
type State={
  keys:{id:string,label:string,used:number,rp:string}[],remaining:number,
  sessions:{id:string,device:string,ip:string,started:number,active:number,current:number}[],
  events:{id:string,label:string,device:string,ip:string,created:number}[]
};

function Codes({codes,done}:{codes:string[],done:()=>void}){
  return <div className="owner-box" role="region" aria-label="Mã dự phòng">
    <h3><ShieldCheck size={20}/> Lưu 10 mã dự phòng</h3>
    <p>Mỗi mã chỉ dùng một lần cùng mật khẩu khi mất Passkey. Lưu ở nơi riêng tư, tốt nhất trên giấy. Các mã cũ đã hết hiệu lực.</p>
    <div className="owner-codes">{codes.map(code=><code key={code}>{code}</code>)}</div>
    <p>Đóng màn hình này sẽ ẩn các mã vĩnh viễn.</p>
    <button type="button" className="button" onClick={done}><Check size={16}/>Tôi đã lưu mã</button>
  </div>
}

async function createKey(start:Challenge){
  const response=await useCredential(start.options,true);
  return send('register-finish',{ticket:start.ticket,recover:start.recover,response});
}
async function confirmKey(challenge:Challenge){
  const response=await useCredential(challenge.options);
  return send('confirm',{ticket:challenge.ticket,recover:challenge.recover,response});
}

export function OwnerLogin({challenge,done,back}:{challenge:Challenge,done:()=>Promise<void>,back:()=>void}){
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [recover,setRecover]=useState(false),[pending,setPending]=useState<Challenge>(),[codes,setCodes]=useState<string[]>();
  async function run(task:()=>Promise<void>){
    setBusy(true);setError('');
    try{await task()}catch(e:any){setError(e.message)}finally{setBusy(false)}
  }
  if(codes)return <Codes codes={codes} done={()=>void done()}/>;
  return <div className="owner-box">
    <h2>{recover?'Thay Passkey bị mất':'Xác nhận chủ sở hữu'}</h2>
    {pending?<><p>Xác minh Passkey vừa tạo để thay thế các khóa cũ và đóng các phiên khác.</p>
      <button disabled={busy} className="button" onClick={()=>run(async()=>{
        const r=await confirmKey(pending);setCodes(r.codes)
      })}>Xác nhận khóa mới</button></>:
    recover?<form onSubmit={e=>{
      e.preventDefault();const code=new FormData(e.currentTarget).get('code');
      void run(async()=>setPending(await createKey(await send('login',{ticket:challenge.ticket,code}))))
    }}>
      <p>Nhập một mã đã lưu và tạo Passkey trên thiết bị mới. Khóa và mã cũ chỉ hết hiệu lực khi xác nhận thành công.</p>
      <label>Mã dự phòng<input name="code" required type="password" autoComplete="off" maxLength={48}/></label>
      <button className="button full" disabled={busy}>Tạo Passkey thay thế</button>
    </form>:<>
      <p>Dùng vân tay, nhận diện khuôn mặt, mã PIN của thiết bị hoặc khóa bảo mật đã đăng ký.</p>
      <button className="button" disabled={busy} onClick={()=>run(async()=>{
        const response=await useCredential(challenge.options);
        await send('login',{ticket:challenge.ticket,response});await done()
      })}><KeyRound size={18}/>Sử dụng Passkey</button>
      <button className="text-button" disabled={busy} onClick={()=>setRecover(true)}>Mất Passkey? Dùng mã dự phòng</button>
    </>}
    {error&&<p role="alert" className="form-error">{error} Nếu đã gửi yêu cầu, hãy đăng nhập lại.</p>}
    <button disabled={busy} className="text-button" onClick={back}>Quay lại đăng nhập</button>
  </div>
}

export function OwnerSecurity(){
  const [data,setData]=useState<State>(),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [pending,setPending]=useState<Challenge>(),[codes,setCodes]=useState<string[]>(),[message,setMessage]=useState('');
  const refresh=useCallback(async()=>setData(await requestJSON(path+'status')),[]);
  useEffect(()=>{refresh().catch(e=>setError(e.message))},[refresh]);
  async function run(task:()=>Promise<void>){
    setError('');setMessage('');setBusy(true);
    try{await task()}catch(e:any){setError(e.message)}finally{setBusy(false)}
  }
  function change(action:string,body:any,question:string){
    if(!window.confirm(question))return;
    void run(async()=>{
      const result=await send(action,body);
      if(body.all){window.location.replace('/');return}
      if(result.codes)setCodes(result.codes);
      else setMessage('Đã cập nhật bảo mật.');
      await refresh();
    });
  }
  if(codes)return <section className="panel"><Codes codes={codes} done={()=>{setCodes(undefined);void run(refresh)}}/></section>;
  return <div className="owner-security">
    {error&&<p role="alert" className="form-error">{error}</p>}
    {message&&<p role="status">{message}</p>}
    {!data?<button className="button secondary" disabled={busy} onClick={()=>run(refresh)}>{error?'Thử lại':'Đang tải bảo mật…'}</button>:<>
      <section className="panel owner-box">
        <h2><ShieldCheck size={22}/> Bảo mật chủ sở hữu</h2>
        <p className="owner-status">{data.keys.length?'Đã bật mật khẩu và Passkey':'Chưa bật Passkey'}</p>
        {data.keys.map(k=><div className="owner-row" key={k.id}>
          <KeyRound size={18}/><div><strong>{k.label}</strong><small>{k.rp} · Dùng lần cuối {stamp(k.used)}</small></div>
          {data.keys.length>1&&<button disabled={busy} className="text-button danger" onClick={()=>change('remove',{id:k.id},'Gỡ Passkey này và đóng phiên trên các thiết bị khác?')}>Gỡ khóa</button>}
        </div>)}
        {pending?<><p>Đã tạo Passkey trên thiết bị. Xác nhận thêm một lần để bật bảo vệ và đóng các phiên khác.</p>
          <div className="button-row"><button disabled={busy} className="button" onClick={()=>run(async()=>{
            const result=await confirmKey(pending);setPending(undefined);
            if(result.codes)setCodes(result.codes);
            setMessage('Passkey đã hoạt động.');await refresh()
          })}>Xác nhận Passkey</button>
          <button className="text-button" disabled={busy} onClick={()=>setPending(undefined)}>Hủy</button></div></>:
        <form onSubmit={e=>{
          e.preventDefault();const form=e.currentTarget,body=Object.fromEntries(new FormData(form));
          void run(async()=>{const options=await send('register',body);form.reset();setPending(await createKey(options))})
        }}>
          <p>Chỉ đăng ký trên thiết bị của bạn. Nên có thêm một khóa dự phòng trên thiết bị khác.</p>
          <div className="owner-fields">
            <label>Tên khóa<input name="label" maxLength={60} placeholder="Ví dụ, điện thoại cá nhân" required/></label>
            <label>Mật khẩu hiện tại<input type="password" name="password" autoComplete="current-password" maxLength={128} required/></label>
            <button disabled={busy} className="button"><KeyRound size={17}/>{data.keys.length?'Thêm Passkey':'Thiết lập Passkey'}</button>
          </div>
        </form>}
        {data.keys.length>0&&<div className="owner-row"><LockKeyhole size={18}/><div><strong>{data.remaining} mã dự phòng</strong><small>Tạo lại sẽ vô hiệu hóa toàn bộ mã cũ.</small></div>
          <button disabled={busy} className="button small secondary" onClick={()=>change('codes',{},'Thay toàn bộ mã dự phòng bằng 10 mã mới?')}>Tạo lại mã</button></div>}
      </section>
      <section className="panel owner-box">
        <h2><Monitor size={20}/>Thiết bị đang đăng nhập</h2>
        <p>Phiên quản trị kết thúc sau 15 phút không thao tác hoặc tối đa 8 giờ. Thời gian hiển thị theo thiết bị của bạn.</p>
        {data.sessions.map(s=><div className="owner-row" key={s.id}><div>
          <strong>{s.device}{!!s.current&&' · Thiết bị này'}</strong><small>{s.ip||'IP không xác định'} · Hoạt động {stamp(s.active)}</small>
        </div>{!s.current&&<button disabled={busy} className="text-button danger" onClick={()=>change('revoke',{id:s.id},'Đăng xuất thiết bị này?')}>Đăng xuất</button>}</div>)}
        <button disabled={busy} className="button secondary" onClick={()=>change('revoke',{all:true},'Đăng xuất tất cả thiết bị, kể cả thiết bị này?')}>Đăng xuất mọi thiết bị</button>
      </section>
      <section className="panel owner-box">
        <div className="button-row"><h2><History size={20}/>Hoạt động bảo mật</h2>
          <button className="text-button" disabled={busy} onClick={()=>run(refresh)}><RefreshCw size={15}/>Làm mới</button></div>
        {data.events.map(e=><div className="owner-row" key={e.id}><div>
          <strong>{e.label}</strong><small>{stamp(e.created)} · {e.device} {e.ip}</small>
        </div></div>)}
      </section>
    </>}
  </div>
}

// Passive playback, server events and automatic state refreshes do not extend a session.
export function useOwnerActivity(enabled:boolean,notify:(message:string)=>void){
  useEffect(()=>{
    if(!enabled||typeof window==='undefined'||!window.addEventListener)return;
    let sent=0,live=true,previous='';
    const touch=()=>{
      const active=Date.now();
      if(active-sent<30000)return;
      sent=active;
      send('touch').catch(e=>{
        if(sent===active)sent=0;
        if(live&&e.status===401)window.location.reload();
      });
    };
    const check=async()=>{
      if(!live||document.visibilityState==='hidden')return;
      try{
        const s:State=await requestJSON(path+'status');
        if(!live)return;
        const latest=s.sessions.find(d=>!d.current);
        if(latest&&latest.id!==previous){
          previous=latest.id;notify('Có phiên quản trị khác trên '+latest.device+'. Kiểm tra Tài khoản → Bảo mật.');
        }
      }catch(e:any){if(live&&e.status===401)window.location.reload()}
    };
    const events=['pointerdown','keydown','scroll','touchstart','input','wheel'];
    events.forEach(name=>window.addEventListener(name,touch,{passive:true,capture:true}));
    document.addEventListener('visibilitychange',check);
    const timer=setInterval(check,60000);void check();
    return ()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',check);
      events.forEach(name=>window.removeEventListener(name,touch,true))}
  },[enabled]);
}
