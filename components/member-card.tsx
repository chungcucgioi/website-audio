'use client';
import React from 'react';
import {Crown,CalendarDays,CheckCircle2} from 'lucide-react';
import {membershipScope} from '../lib/audio-access';
import {Avatar} from './image-input';

const date=(n:number)=>new Date(n).toLocaleString('vi-VN',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Asia/Ho_Chi_Minh'});
export function MemberCard({data,go,order,profile=false}:any){
  const now=Date.now(),m=order||data.membership;
  if(!m||!data.user||!m.end||m.revoked||m.end<=now)return null;
  const queued=m.start>now,expiry=m.until||m.end;
  const remaining=Math.ceil((expiry-now)/86400000);
  const percent=Math.min(100,Math.max(0,100*(expiry-now)/(expiry-m.start)));
  return <section className="member-pass" aria-label="Thẻ hội viên">
    <div className="pass-heading"><Avatar person={data.user}/><div>
      <small>{order?<><CheckCircle2 size={16}/>{queued?'Gia hạn thành công':'Thanh toán thành công'}</>:'Hội viên của tôi'}</small>
      <h2>{data.user.full_name||data.user.username}</h2>
      {profile&&<small>{data.user.email||'@'+data.user.username}</small>}
    </div><strong><Crown size={19}/>Hội viên</strong></div>
    <div className="pass-dates"><span><CalendarDays size={17}/>{queued?'Bắt đầu '+date(m.start):'Có hiệu lực đến '+date(expiry)}</span>
      <span>{queued?'Đến '+date(expiry):remaining>1?'Còn '+remaining+' ngày':'Còn '+Math.max(1,Math.ceil((expiry-now)/3600000))+' giờ'}</span>
    </div>
    {!queued&&<progress value={percent} max={100} aria-label="Thời hạn còn lại"/>}
    <p>{membershipScope}</p>
    {go&&<button type="button" onClick={()=>go('/hoi-vien')}>Xem gói và gia hạn</button>}
  </section>;
}
