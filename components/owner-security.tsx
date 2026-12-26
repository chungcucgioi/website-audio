'use client';
import React,{useCallback,useEffect,useState} from 'react';
import {Monitor,ShieldCheck,History,RefreshCw} from 'lucide-react';
import {requestJSON} from '../lib/request-json';
const path='/api/auth/owner/';
const send=(action:string,body:object={})=>requestJSON(path+action,{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
});
const stamp=(n:number)=>new Date(n).toLocaleString('vi-VN',{dateStyle:'short',timeStyle:'short'});
type State={
  sessions:{id:string,device:string,ip:string,started:number,active:number,current:number}[],
  events:{id:string,label:string,device:string,ip:string,created:number}[]
};

export function OwnerSecurity(){
  const [data,setData]=useState<State>(),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const refresh=useCallback(async()=>setData(await requestJSON(path+'status')),[]);
  useEffect(()=>{refresh().catch(e=>setError(e.message))},[refresh]);
  async function run(task:()=>Promise<void>){
    setError('');setBusy(true);
    try{await task()}catch(e:any){setError(e.message)}finally{setBusy(false)}
  }
  function change(action:string,body:{id?:string,all?:boolean},question:string){
    if(!window.confirm(question))return;
    void run(async()=>{
      await send(action,body);
      if(body.all){window.location.assign('/');return}
      await refresh();
    });
  }
  return <div className="owner-security">
    {error&&<p role="alert" className="form-error">{error}</p>}
    {!data?<button className="button secondary" disabled={busy} onClick={()=>run(refresh)}>{error?'Thử lại':'Đang tải bảo mật…'}</button>:<>
      <section className="panel owner-box">
        <h2><ShieldCheck size={22}/> Bảo mật chủ sở hữu</h2>
        <p>Đăng nhập bằng tên tài khoản và mật khẩu. Nếu bạn thấy thiết bị lạ, hãy đăng xuất thiết bị đó và đổi mật khẩu.</p>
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
