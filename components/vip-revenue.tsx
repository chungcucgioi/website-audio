'use client';
import React,{useState} from 'react';
import {Download} from 'lucide-react';
import {money} from './vip-catalog';

const day=(time:number)=>new Date(time+7*3600000).toISOString().slice(0,10);
export function bankLedger(orders:any[],from:string,to:string){
  const within=(time:number)=>time&&(!from||day(time)>=from)&&(!to||day(time)<=to);
  const rows=orders.filter(o=>o.environment==='bank:v1'&&['paid','refunded'].includes(o.state))
    .flatMap(o=>[
      ...(within(o.paid_at)?[{time:o.paid_at,type:'Thu',value:o.amount,order:o}]:[]),
      ...(o.state==='refunded'&&within(o.revoked)?[{time:o.revoked,type:'Hoàn',value:-o.amount,order:o}]:[])
    ]).sort((a,b)=>b.time-a.time);
  const gross=rows.reduce((t,r)=>t+Math.max(0,r.value),0);
  const refunds=rows.reduce((t,r)=>t-Math.min(0,r.value),0);
  return {rows,gross,refunds,net:gross-refunds};
}
function download(rows:ReturnType<typeof bankLedger>['rows']){
  const cell=(value:string)=>'"'+(/^[\s=+@-]/.test(value)?"'":'')+value.replaceAll('"','""')+'"';
  const csv=['Ngày giờ (GMT+7),Loại,Mã đơn,Mã thu ngân hàng,Gói,Giá gốc,Thực thu hoặc hoàn (VND)',
    ...rows.map(({time,type,value,order:o})=>[new Date(time+7*3600000).toISOString().slice(0,19).replace('T',' '),type,o.id,o.reference||'',o.name].map(cell).join(',')+','+(o.listPrice||o.amount)+','+value)];
  const url=URL.createObjectURL(new Blob(['\ufeff'+csv.join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='doi-soat-vip-'+day(Date.now())+'.csv';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function Revenue({orders,events,busy,submit}:any){
  const [from,setFrom]=useState(''),[to,setTo]=useState('');
  const {rows,gross,refunds,net}=bankLedger(orders,from,to);
  const review=events.filter((e:any)=>e.kind==='BANK_IN'&&!e.resolved&&e.result!=='Đã xác nhận');
  return <section className="vip-revenue">
    <h3>Đối soát doanh thu</h3>
    <div className="vip-range">
      <label>Từ ngày<input type="date" max={to||undefined} value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label>Đến ngày<input type="date" min={from||undefined} value={to} onChange={e=>setTo(e.target.value)}/></label>
      <button className="text-button" onClick={()=>{setFrom('');setTo('')}}>Toàn kỳ</button>
      <button className="button secondary small" disabled={!rows.length} onClick={()=>download(rows)}><Download size={16}/>Xuất CSV</button>
    </div>
    {from&&to&&from>to?<p role="alert">Ngày bắt đầu phải trước hoặc trùng ngày kết thúc.</p>:<>
      <dl className="vip-totals">{[['Đã thu',gross],['Đã hoàn',refunds],['Thực thu',net]].map(([label,total])=>
        <div key={label}><dt>{label}</dt><dd>{money(Number(total))}</dd></div>)}</dl>
      <p>{rows.length} bút toán theo giờ Việt Nam. Tính theo ngày thu và ngày ghi nhận hoàn. Chỉ gồm đơn ngân hàng đã xác nhận, chưa trừ phí.</p>
    </>}
    <details open={!!review.length}><summary>Khoản cần đối chiếu · {review.length} chưa xử lý (mọi ngày)</summary>
      <p>Kiểm tra từng khoản trên sao kê. Đánh dấu xử lý chỉ ghi chú vào sổ, không chuyển tiền, đóng đơn hay cấp VIP.</p>
      {review.map((e:any)=><details key={e.id}><summary>{e.result} · {money(Number(e.amount))} · {e.invoice==='unknown'?'Không rõ đơn':e.invoice}</summary>
        <p>{new Date(e.received).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})} · SePay {e.txn} · Mã ngân hàng {e.reference||'Chưa có'}</p>
        <form onSubmit={ev=>submit(ev,{action:'resolve-bank',id:e.id})}>
          <label>Kết quả đối chiếu<input name="reason" required minLength={5} maxLength={500} placeholder="Cách xử lý, mã hoàn nếu có"/></label>
          <button disabled={busy} className="button small">Đánh dấu đã xử lý</button>
        </form>
      </details>)}
    </details>
  </section>
}
