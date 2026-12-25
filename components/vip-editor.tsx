'use client';
import React,{useEffect,useRef,useState} from 'react';
import {Crown,CalendarDays,History,Check} from 'lucide-react';
import {api} from './shared';
import {Avatar} from './image-input';

const day=86400000;
const date=(n:number)=>new Date(n).toLocaleString('vi-VN',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Asia/Ho_Chi_Minh'});
type Plan={tier:number,days:number,visible:boolean};
type Grant={id:string,tier:number,start:number,end:number,revoked:number|null,actor:string,reason:string,created:number,revokedBy?:string,revokeReason?:string};
type Ledger={until:number,revision:string,source:string,plans:Plan[],history:Grant[]};
export function VipEditor({person,data,reload,notify,setBusy,close}:any){
  const [info,setInfo]=useState<Ledger>(),[tier,choose]=useState(0),[remove,revoke]=useState<Grant|null>(null);
  const [error,fail]=useState(''),[version,retry]=useState(0),[reason,note]=useState('');
  const [saving,save]=useState(false),[review,check]=useState(false);
  const intent=useRef(''),submitting=useRef(false);
  const path='admin/users/'+person.id+'/membership';
  useEffect(()=>{
    let current=true;
    api(path,undefined,'GET').then(d=>{if(current)setInfo(d)}).catch(e=>{if(current)fail(e.message)});
    return ()=>{current=false};
  },[path,version]);
  const target=data.people.find((p:any)=>p.id===person.id&&p.role==='user');
  if(!target)return <p>Tài khoản không còn hoạt động.</p>;
  const now=Date.now(),until=info?.until||0,active=until>now;
  const selected=info?.plans.find(p=>p.tier===tier);
  const delta=remove?-Math.max(0,remove.end-Math.max(now,remove.start)):(selected?.days||0)*day;
  const expiry=Math.max(now,until)+delta;
  const title=remove?'Thu hồi VIP':active?'Gia hạn VIP':'Cấp VIP';
  function reset(){revoke(null);check(false);choose(0);note('');fail('');intent.current=''}
  function refresh(){reset();setInfo(undefined);retry(v=>v+1)}
  async function submit(){
    if(submitting.current||!info||(!remove&&!selected))return;
    if(!review){check(true);return}
    submitting.current=true;save(true);setBusy(true);fail('');
    try{
      intent.current||=crypto.randomUUID();
      const body={confirm:person.id,source:info.source,until,reason:reason.trim()||title,
        ...(remove?{action:'revoke',id:remove.id}:{action:'grant',tier,days:selected!.days,revision:info.revision,intent:intent.current})};
      const result=await api(path,body);
      const msg=(remove?'Đã thu hồi kỳ VIP đã chọn':'Đã cộng '+selected!.days+' ngày VIP')+' cho '+person.username+'.';
      try{await reload();notify(msg+(result.until>Date.now()?' Hạn mới '+date(result.until)+'.':''))}
      catch{notify(msg+' Tải lại trang để xem thay đổi.')}
      close();
    }catch(e:any){fail(e.message)}
    finally{submitting.current=false;save(false);setBusy(false)}
  }
  return <div className="vip-manager">
    <h2>{review?'Xác nhận '+title.toLowerCase():'Quản lý hội viên'}</h2>
    <div className="vip-target"><Avatar person={target}/><div><strong>{target.admin_alias||target.full_name||target.username}</strong>
      <small>@{target.username}{target.email?' · '+target.email:''}</small></div></div>
    {error&&<div role="alert" className="form-error">{error} <button className="text-button" disabled={saving} onClick={refresh}>Tải lại</button></div>}
    {!info&&!error&&<p role="status">Đang tải thông tin hội viên…</p>}
    {info&&<>
      <div className="vip-clock"><CalendarDays size={18}/>{active?'Có hiệu lực đến '+date(until):'Chưa có VIP còn hạn'}</div>
      {!review&&!remove&&<>
        <div className="vip-pick" role="group" aria-label="Chọn thời hạn VIP">
          {info.plans.map(p=><button type="button" key={p.tier} aria-pressed={tier===p.tier}
            onClick={()=>{choose(p.tier);intent.current=''}}><b><Crown size={16}/>VIP {p.tier}</b>
            <span>{p.days} ngày</span><small>{p.visible?'Hiển thị':'Ẩn trên trang bán'}</small></button>)}
        </div>
        <p>Cả ba gói có cùng quyền nghe. VIP cấp tại đây không tính vào doanh thu.</p>
      </>}
      {(remove||selected)&&<>
        <div className="vip-summary">
          <strong>{remove?'Thu hồi phần chưa dùng của VIP '+remove.tier:'VIP '+tier+' · Cộng '+selected!.days+' ngày'}</strong>
          <span>{expiry<=now?'Hết hiệu lực ngay sau khi xác nhận':'Hạn dự kiến · '+date(expiry)}</span>
          {remove&&<small>Kỳ đã cấp lúc {date(remove.created)}. Số ngày đã mua được giữ nguyên.</small>}
        </div>
        {review?(reason.trim()&&<p>Ghi chú · {reason.trim()}</p>):
          <label>Ghi chú nội bộ<input maxLength={300} placeholder="Ví dụ, tặng VIP cho độc giả thân thiết" value={reason} onChange={e=>note(e.target.value)}/></label>}
      </>}
      <div className="vip-submit">
        <button type="button" disabled={saving} className="button secondary" onClick={review||remove?reset:close}>{review||remove?'Quay lại':'Đóng'}</button>
        <button type="button" disabled={saving||!!error||(!selected&&!remove)} className={'button'+(remove?' vip-revoke':'')} onClick={submit}>
          {review&&<Check size={16}/>}{saving?'Đang lưu…':review?remove?'Xác nhận thu hồi':'Xác nhận cấp VIP':'Tiếp tục'}</button>
      </div>
      {!review&&!remove&&<div className="vip-entries">
        <h3><History size={17}/>Lịch sử cấp thủ công</h3>
        {!info.history.length&&<p>Chưa có lần cấp VIP thủ công.</p>}
        {info.history.map(g=><article key={g.id}><div>
          <strong>VIP {g.tier} · {(g.end-g.start)/day} ngày</strong>
          <small>{g.actor||'Quản trị viên'} · {date(g.created)} · {g.reason}</small>
          <small>{g.revoked?'Đã thu hồi · '+date(g.revoked)+' · '+(g.revokedBy||'Quản trị viên')+' · '+g.revokeReason:
            (g.end<=now?'Đã hết hạn':g.start>now?'Chờ hiệu lực':'Đang hiệu lực')+' · '+date(g.start)+' – '+date(g.end)}</small>
        </div>{!g.revoked&&g.end>now&&<button type="button" className="text-button danger" onClick={()=>{reset();revoke(g)}}>Thu hồi</button>}</article>)}
      </div>}
    </>}
  </div>
}
