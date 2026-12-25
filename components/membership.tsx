'use client';
import React,{useEffect,useState,useRef} from 'react';
import {QrCode,ReceiptText,RotateCw} from 'lucide-react';
import {api} from './shared';
import {metric} from './realm-library';

import {isLockedEpisode} from '../lib/audio-access';
import {refundPolicy,normalizeCode} from '../lib/vip-offer';
import {MemberCard} from './member-card';
import {Revenue} from './vip-revenue';
import {planTitle,PlanPrice,money,Catalog,CatalogEditor,Transfer,checkoutPath} from './vip-catalog';
export {money};
const date=(t:number)=>new Date(t).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'short'});
const labels:Record<string,string>={pending:'Đang xác nhận',paid:'Đã thu',expired:'Hết hạn hoặc đã hủy',review:'Cần đối soát',refunded:'Đã hoàn tiền'};
const entitlement=(o:any)=>o.revoked?'Đã thu hồi':!o.end?'Chưa cấp':o.end<Date.now()?'Đã hết hạn':o.start>Date.now()?'Sắp hiệu lực':'Đã cấp';
const credentialNote='Hội viên được kích hoạt khi thanh toán được xác nhận. Không tự trừ tiền định kỳ.';
const warning='Bạn đã chuyển khoản? Hãy giữ mã đơn và chờ đối soát. Vui lòng không chuyển lần nữa.';

function Metrics({result}:any){
  const pct=(a:number,b:number)=>b?((a||0)*100/b).toLocaleString('vi-VN',{maximumFractionDigits:1})+'%':'Chưa có dữ liệu';
  const s=result.stats;
  return <details><summary>Thống kê hội viên</summary>
    {s&&<><p>Đơn đã thu / tổng đơn · {pct(s.paid,s.orders)} ({s.paid}/{s.orders})</p>
    <p>Kỳ đã phát audio VIP / kỳ đã bắt đầu · {pct(s.played,s.started)}</p>
    <p>Từ thời điểm thanh toán đến cấp quyền · {s.wait==null?'Chưa có dữ liệu':(s.wait/1000).toFixed(1)+' giây trung bình'}</p></>}
    {['catalog','sepay:sandbox'].map(environment=>{
      const rows=result.metrics.filter((r:any)=>r.environment===environment);
      const sum=(kind:string)=>rows.filter((r:any)=>r.kind===kind).reduce((n:number,r:any)=>n+r.total,0);
      return rows.length?<div key={environment}><h4>{environment==='catalog'?'Thư viện':'SePay Sandbox'} · {rows.at(-1).day} – {rows[0].day}</h4>
        <p>Nghe thử · {sum('sample')} lượt. Mở danh sách sau khi nghe thử · {pct(sum('sample-list'),sum('sample'))}</p>
        <p>Phát audio · {sum('play')} lượt. Nghe lại tập đã có tiến độ · {pct(sum('return'),sum('play'))}</p>
      </div>:null;
    })}
    <small>Lượt phát do trình duyệt báo về, không tính thao tác quản trị. Một người có thể phát nhiều lần.</small>
  </details>;
}

export function ConfirmPlan({data,actions:a,modal:m}:any){
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),intent=useRef('');
  const [code,setCode]=useState(''),[quote,setQuote]=useState<{amount:number,version:string,code:string}|null>(null);
  const p=m.version?data.plan?.plans?.find((t:any)=>t.version===m.version):data.plan,e=data.episodes.find((e:any)=>e.id===m.episode?.id);
  if(m.episode&&!e)return <h2>Tập đã được gỡ</h2>;
  if(e?.allowed)return <button className="button" onClick={()=>a.request(e)}>Nghe tập {e.number}</button>;
  if(p&&!p.selling&&m.version)return <div className="cc-dialog"><h2>{planTitle(p.name)} · {p.days} ngày</h2>
    <p>{money(p.price)} · Chưa mở bán</p><p className="vip-scope">{p.scope}</p>
    <button className="button" onClick={()=>a.modal(null)}>Đóng</button></div>;
  if(!p?.selling||e&&!isLockedEpisode(e))return <p>Gói này không còn mở bán cho lựa chọn hiện tại.</p>;
  const applied=quote&&quote.version===p.version&&quote.code===normalizeCode(code)?quote:null;
  async function apply(){
    if(busy||!code.trim())return;
    setBusy(true);setError('');
    try{
      const result=await api('plans/quote',{version:p.version,code:normalizeCode(code)});
      setQuote({amount:result.amount,version:p.version,code:normalizeCode(code)});
    }catch(err:any){setError(err.message)}finally{setBusy(false)}
  }
  async function create(){
    if(busy)return;
    setBusy(true);setError('');
    try{
      intent.current||=crypto.randomUUID();
      const r=await api('orders',{version:p.version,episodeId:e?.id,intent:intent.current,code:applied?.code,renew:!!m.renew||data.vipUntil>Date.now()});
      metric('checkout');if(p.sandbox===false)a.go(checkoutPath(r.order.id));else{a.go('/hoi-vien');a.modal({type:'receipt',invoice:r.order.id})}
    }catch(err:any){setError(err.message)}finally{setBusy(false)}
  }
  return <div className="cc-dialog"><h2>Xác nhận đăng ký</h2>
    <p>{planTitle(p.name)} · {p.days} ngày</p>
    {data.vipUntil>Date.now()&&<p className="notice">Gia hạn sẽ cộng thêm {p.days} ngày kể từ {date(data.vipUntil)}.</p>}
    <p>{data.user?.username} · {p.sandbox===false?'Chuyển khoản ngân hàng':'SePay Sandbox'}</p>
    {e&&<strong>{m.story.title} · Tập {e.number} · {e.title}</strong>}
    {p.requireCode&&<div className="vip-coupon">
      <label htmlFor="vip-coupon">Mã giảm giá</label>
      <div><input id="vip-coupon" autoComplete="off" maxLength={40} value={code} disabled={busy||!!applied} placeholder="Để trống để mua giá gốc"
        onChange={e=>{setCode(e.target.value);setQuote(null);setError('');intent.current=''}}
        onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void apply()}}}/>
        <button type="button" disabled={busy||!code.trim()} className="button secondary small"
          onClick={()=>{if(!applied)return apply();setCode('');setQuote(null);setError('');intent.current=''}}>{applied?'Bỏ mã':'Áp dụng'}</button></div>
      <small role="status">{applied?'Đã áp dụng mã. Bạn tiết kiệm '+money(p.price-applied.amount)+'.':'Nhập mã rồi chọn Áp dụng để được giảm còn '+money(p.salePrice)+'.'}</small>
    </div>}
    <div aria-live="polite"><h3>Thanh toán một lần · {p.days} ngày</h3>
      <PlanPrice original={p.listPrice??p.price} amount={applied?.amount??p.price}/></div>
    <p className="vip-scope">{p.scope}</p><p>{credentialNote}</p>
    <p>Hạn dự kiến · {date(Math.max(Date.now(),data.vipUntil||0)+p.days*86400000)} (giờ Việt Nam)</p>
    {p.sandbox===false?<p>Đơn có hiệu lực trong 15 phút. Kiểm tra thông tin trước khi chuyển khoản.</p>:<p>Giao dịch thử, không chuyển tiền thật.</p>}
    {p.sandbox===false&&<details className="vip-policy"><summary>Chính sách hoàn tiền</summary><p className="vip-scope">{data.plan.policy||refundPolicy}</p></details>}
    {error&&<p role="alert" className="form-error">{error}</p>}
    <button className="button full" disabled={busy||!!code.trim()&&!applied} onClick={create}><QrCode size={18}/>{p.sandbox===false?'Tiếp tục thanh toán':'Thanh toán bằng QR thử nghiệm'}</button>
    <button className="text-button" onClick={()=>a.go('/hoi-vien')}>Gói của tôi</button>
  </div>
}
export function Receipt({data,modal:m,actions:a,reload}:any){
  const [info,setInfo]=useState<any>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const path='orders/'+m.invoice;
  async function load(check=false){
    setBusy(true);setError('');
    try{
      const next=await api(path+(check?'/check':''),check?{}:undefined,check?'POST':'GET');
      setInfo(next);if(next.order.state!=='pending')await reload();
    }catch(e:any){setError(e.message)}finally{setBusy(false)}
  }
  useEffect(()=>{void load()},[path]);
  const o=info?.order,c=info?.checkout;
  useEffect(()=>{
    if(o?.state!=='pending')return;
    const timer=setInterval(()=>{if(!document.hidden&&!busy)void load()},12000);
    return ()=>clearInterval(timer);
  },[o?.state,busy,path]);
  const ep=o&&data.episodes.find((x:any)=>x.id===o.episode_id&&x.story_id===o.story_id);
  const paid=o?.state==='paid'&&o.end&&!o.revoked;
  if(o?.environment==='bank:v1'&&o.state==='pending')return <Transfer order={o} policy={info.policy} bank={info.transfer} actions={a} check={()=>load(true)} busy={busy} error={error}/>;
  return <div className="cc-dialog">
    {paid&&<MemberCard data={data} order={o}/>}
    <h2>{o?paid?'Biên nhận VIP':labels[o.state]:'Tra cứu đơn'}</h2>
    <strong>{m.invoice}</strong>
    {o&&<><p>{planTitle(o.name)} · {o.days} ngày · {money(o.amount)}{o.environment==='bank:v1'?'':' · Sandbox'}</p>
      {o.listPrice>o.amount&&<p>Giá gốc {money(o.listPrice)} · Đã giảm {money(o.listPrice-o.amount)}</p>}
      {o.label&&<p>{o.label}</p>}
      {o.environment==='bank:v1'&&<details className="vip-policy"><summary>Chính sách hoàn tiền</summary><p className="vip-scope">{info.policy||refundPolicy}</p></details>}
      {o.state==='review'&&<p>{warning}</p>}
      <p className="vip-scope">{o.scope}</p>
      {o.reason&&<p role="alert">{o.reason}</p>}
      {paid&&<><p>{entitlement(o)} · {date(o.start)} – {date(o.end)} (giờ Việt Nam)</p>
        <p>Đã nhận {money(o.amount)} lúc {date(o.paid_at)} · {o.reference}</p>
        {ep?.allowed?<button className="button" onClick={()=>a.request(ep)}>Nghe tập {ep.number}</button>:o.episode_id?<p>{o.start>Date.now()?'Tập sẽ mở khi kỳ mới bắt đầu.':'Tập đã gỡ hoặc quyền không còn hiệu lực. Biên nhận vẫn được lưu.'}</p>:<button className="button" onClick={()=>a.go('/thu-vien')}>Mở thư viện</button>}</>}
      {o.state==='pending'&&<><p>Hạn của đơn · {date(o.expires)} (giờ Việt Nam)</p>
        <p>{warning}</p>
        {c&&o.expires>Date.now()&&!o.reason?<form action={c.action} method="post">
          {Object.entries(c.fields).map(([key,value])=><input key={key} type="hidden" name={key} value={String(value)}/>)}
          <p>Mở trang SePay Sandbox để xem QR. Trên điện thoại, dùng tùy chọn lưu QR nếu có. Chỉ dùng công cụ mô phỏng.</p>
          <button className="button"><QrCode size={17}/>Mở QR thử nghiệm</button></form>:<p>Hãy kiểm tra trạng thái trước khi tạo đơn khác.</p>}</>}
    </>}
    {error&&<p role="alert">{error}</p>}
    <div className="cc-buttons">
      {m.page&&<button className="button secondary" onClick={()=>a.go('/hoi-vien')}>Quay lại Hội viên</button>}
      {!paid&&<button disabled={busy} className="button secondary" onClick={()=>load(true)}><RotateCw size={16}/>Kiểm tra lại</button>}
      <button className="text-button" onClick={()=>a.report(null,null,m.invoice)}>Liên hệ hỗ trợ</button>
    </div>
  </div>
}
function Probe({data,result}:any){
  const [selection,select]=useState(''),[who,setWho]=useState('guest');
  const e=data.episodes.find((x:any)=>x.id===selection),s=data.stories.find((s:any)=>s.id===e?.story_id),person=data.people.find((p:any)=>p.id===who);
  const admin=person?.role==='admin',vip=person?.isMember||who==='member';
  const view=admin||s?.visibility==='public'||data.storyViewers.some((v:any)=>v.story_id===s?.id&&v.user_id===who);
  const grant=person?.all_access||data.allGrants.some((g:any)=>g.user_id===who&&g.story_id===s?.id&&(!g.episode_id||g.episode_id===selection));
  return <details><summary>Kiểm tra quyền nghe</summary>
    <div className="vip-probe">
    <select value={selection} onChange={ev=>select(ev.target.value)} aria-label="Chọn tập để kiểm tra"><option value="">Chọn tập</option>{data.episodes.map((e:any)=><option key={e.id} value={e.id}>{data.stories.find((s:any)=>s.id===e.story_id)?.title} · {e.number} · {e.title}</option>)}</select>
    <select value={who} onChange={ev=>setWho(ev.target.value)} aria-label="Xem với tư cách"><option value="guest">Khách</option><option value="free">Miễn phí</option><option value="member">Hội viên</option>{data.people.map((p:any)=><option key={p.id} value={p.id}>{p.username}</option>)}</select>
    </div>
    {e&&<p>{!view?'Ẩn bộ riêng tư':admin?'Quản trị viên':!e.published?'Chưa phát hành':!e.bytes?'Tệp chưa sẵn sàng':who==='guest'?s.hasSample?'Chỉ nghe thử':'Cần đăng nhập':grant?'Quyền nghe đã cấp trước đây':e.is_public?'Tập miễn phí':vip?'VIP còn hiệu lực':'Chưa có quyền nghe tập'}</p>}
  </details>
}

export function Membership({data,actions:a,reload,notify,admin=false,supportOnly=false}:any){
  const [result,setResult]=useState<any>(),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [query,setQuery]=useState(''),[state,setState]=useState(''),[right,setRight]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState('');
  const path=admin?'admin/membership':'orders',p=data.plan;
  async function refresh(){if(data.user)setResult(await api(path,undefined,'GET'))}
  useEffect(()=>{refresh().catch(err=>setError(err.message))},[data.user?.id,data.revision,admin]);
  async function submit(ev:React.FormEvent<HTMLFormElement>,params:any){
    ev.preventDefault();const form=ev.currentTarget,f=new FormData(form);setBusy(true);setError('');
    try{
      if(params.action==='check')await api('orders/'+params.invoice+'/check',{});
      else{
        if(params.action==='refund'&&!window.confirm('Bạn đã hoàn tiền bên ngoài website? Ghi sổ sẽ thu hồi thời gian VIP còn lại của đơn '+params.invoice+'.'))return;
        if(params.action==='approve'&&!window.confirm('Xác nhận đã nhận đúng tiền trên sao kê và cấp VIP cho đơn '+params.invoice+'?'))return;
        await api(path,{...params,reason:f.get('reason'),reference:f.get('reference'),amount:Number(f.get('amount')),confirm:f.has('confirmed')?params.invoice:undefined});
      }
      await reload();await refresh();notify('Đã ghi nhận.');form.reset();
    }catch(err:any){setError(err.message)}finally{setBusy(false)}
  }
  const name=(id:string)=>data.people.find((p:any)=>p.id===id)?.username||id||'Khách';
  const orders=(result?.orders||[]).filter((o:any)=>[o.id,name(o.user_id),o.name,o.version,o.reference].join(' ').toLowerCase().includes(query.toLowerCase())&&(!state||state===o.state)&&(!right||right===entitlement(o))&&(!from||o.created>=Date.parse(from+'T00:00:00+07:00'))&&(!to||o.created<Date.parse(to+'T00:00:00+07:00')+86400000));
  const pending=result?.orders.find((o:any)=>(p?.sandbox?o.environment==='sepay:sandbox':o.environment==='bank:v1')&&(o.state==='review'||o.state==='pending'&&o.expires>Date.now()));
  useEffect(()=>{
    if(pending?.state!=='pending'||pending.environment!=='bank:v1')return;
    const timer=setTimeout(()=>refresh().catch(err=>setError(err.message)),Math.max(0,pending.expires-Date.now())+100);
    return ()=>clearTimeout(timer);
  },[pending?.id,pending?.state,pending?.expires]);
  const renew=!!(data.vipUntil>Date.now());
  return <>
    {!admin&&<MemberCard data={data}/>}
    {!admin&&<Catalog data={data} actions={a} pending={pending} renew={renew}/>}
    <section className="cc-members panel">
    {!admin&&<h2>Gói của tôi</h2>}
    {error&&<p className="form-error" role="alert">{error}</p>}
    {!admin&&<>
      <p>{data.user?renew?'Đã thanh toán đến '+date(data.vipUntil)+' (giờ Việt Nam)':'Tài khoản miễn phí · Lưu tiến độ và nghe các tập miễn phí.':'Đăng nhập để lưu tiến độ, nhận thông báo và xem giao dịch.'}</p>
      <div className="member-actions">
        {!data.user&&<button className="button" onClick={()=>a.auth()}>Đăng nhập</button>}
        <button className="button secondary" onClick={()=>a.report()}>Liên hệ hỗ trợ</button>
      </div>
      {pending&&<p>{warning}</p>}
    </>}
    {admin&&!supportOnly&&result&&<>
      {result.catalog&&<CatalogEditor key={result.catalog.revision} config={result.catalog} available={p.available}
        onSave={async()=>{await reload();await refresh();notify('Đã lưu cấu hình hội viên.')}}/>}
      <button type="button" className="text-button" onClick={()=>refresh().catch(err=>setError(err.message))}><RotateCw size={16}/>Làm mới giao dịch</button>
      <Revenue orders={result.orders} events={result.events||[]} busy={busy} submit={submit}/>
      <Probe data={data} result={result}/>
      <div className="cc-filters"><input placeholder="Mã đơn, giao dịch, gói, tài khoản" value={query} onChange={e=>setQuery(e.target.value)}/>
        <input type="date" aria-label="Từ ngày" value={from} onChange={e=>setFrom(e.target.value)}/><input type="date" aria-label="Đến ngày" value={to} onChange={e=>setTo(e.target.value)}/>
        <select aria-label="Trạng thái đơn" value={state} onChange={e=>setState(e.target.value)}><option value="">Mọi trạng thái</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
        <select aria-label="Quyền đã cấp" value={right} onChange={e=>setRight(e.target.value)}><option value="">Mọi quyền</option>{['Đã cấp','Chưa cấp','Đã thu hồi','Sắp hiệu lực','Đã hết hạn'].map(k=><option key={k}>{k}</option>)}</select>
      </div>
    </>}
    {result&&<>{!supportOnly&&<><h3>Giao dịch và biên nhận</h3>
      {!orders.length&&<p>Chưa có giao dịch phù hợp.</p>}
      {orders.map((o:any)=><details key={o.id}>
        <summary>{admin&&name(o.user_id)+' · '}{o.id} · {labels[o.state]} · {entitlement(o)} {o.reason&&' · '+o.reason}</summary>
        <p>{planTitle(o.name)} · {o.days} ngày · {money(o.amount)} · {date(o.created)} · {o.label} {o.end&&' · Hạn '+date(o.end)}</p>
        {!admin?<button className="text-button" onClick={()=>o.environment==='bank:v1'?a.go(checkoutPath(o.id)):a.modal({type:'receipt',invoice:o.id})}><ReceiptText size={17}/>Xem đơn và trở lại tập</button>:<>
          {o.environment==='bank:v1'?<>
            <p>Chuyển khoản ngân hàng · {o.reference||'Chưa xác nhận'} · {o.days} ngày</p>
            {['pending','review','expired'].includes(o.state)&&<form onSubmit={ev=>submit(ev,{action:'approve',invoice:o.id})}>
              <label>Mã giao dịch trên sao kê<input name="reference" required minLength={4} maxLength={100}/></label>
              <label>Số tiền thực nhận (đồng)<input type="number" name="amount" min={1} required/></label>
              <label>Ghi chú đối soát<input name="reason" required minLength={5} maxLength={500}/></label>
              <label><input name="confirmed" type="checkbox" required/> Tôi đã đối chiếu sao kê, đúng tài khoản nhận, số tiền và mã đơn.</label>
              <button className="button" disabled={busy}>Xác nhận đã nhận tiền và cấp VIP</button>
            </form>}</>:<form onSubmit={ev=>submit(ev,{action:'check',invoice:o.id})}><button className="text-button" disabled={busy}>Đối soát lại</button></form>}
          {(o.state==='paid'||o.state==='review'&&o.environment==='bank:v1'||o.environment!=='bank:v1'&&(o.reason||o.state==='review')||['pending','review'].includes(o.state)&&o.expires<Date.now())&&<form onSubmit={ev=>submit(ev,{invoice:o.id,action:new FormData(ev.currentTarget).get('action')})}>
            <select name="action" required defaultValue=""><option value="">Chọn xử lý</option>
              {o.state==='paid'&&<option value={o.end?'refund':'restore'}>{o.end?'Ghi nhận đã hoàn tiền và thu hồi kỳ này':'Cấp bù kỳ đã thu'}</option>}
              {o.environment==='bank:v1'&&o.state==='review'&&<option value="return-unmatched">Đã giải quyết khoản chuyển sai, đóng đơn không cấp VIP</option>}
              {['pending','review'].includes(o.state)&&o.expires<Date.now()&&<option value="close">Đã xác minh chưa thu tiền, đóng đơn quá hạn</option>}
              {o.environment!=='bank:v1'&&(o.reason||o.state==='review')&&<option value="recheck">Mở lại kiểm tra sau xác minh</option>}
            </select>
            <input name="reason" required minLength={5} placeholder="Lý do và căn cứ xác minh"/>
            <label><input name="confirmed" type="checkbox" required/> Tôi đã đối chiếu sao kê và hoàn tiền thực tế nếu ghi nhận hoàn. Thao tác chỉ cập nhật sổ nội bộ.</label>
            <button disabled={busy} className="button small">Xác nhận xử lý</button>
          </form>}</>}
      </details>)}
      </>}
      {(!admin||supportOnly)&&<>
      {!admin&&<h3>Báo lỗi của tôi</h3>}
      {!result.cases.length&&<p>Chưa có yêu cầu hỗ trợ.</p>}
      {result.cases.map((c:any)=><details key={c.id}><summary>{c.resolved?'Đã xử lý':'Đã nhận'} · {date(c.created)} · {c.body.slice(0,60)}</summary>
        <p>{c.body}</p><p>{c.invoice} {c.resolution}</p>
        {admin&&<p>{name(c.user_id)} · {c.device} · {c.story_id} · {c.episode_id} · {c.position} giây</p>}
        {admin&&!c.resolved&&<form onSubmit={ev=>submit(ev,{action:'resolve',id:c.id})}>
          <textarea required minLength={5} name="reason" placeholder="Phản hồi cho người nghe"/><button disabled={busy} className="button small">Trả lời và đóng</button>
        </form>}
      </details>)}
      </>}
      {admin&&!supportOnly&&<>
        <details><summary>Nhật ký hỗ trợ và đối soát</summary>{result.logs.map((l:any)=><p key={l.id}>{date(l.created)} · {name(l.actor)} · {l.target} · {l.previous} / {l.action} · {l.reason}</p>)}</details>
        <details><summary>Sự kiện nhận tiền và sai lệch</summary>{result.events.map((e:any)=><p key={e.id}>{date(e.received)} · {e.invoice} · {e.txn} · {e.reference} · {e.amount} · {e.result}{e.resolved?' · Đã xử lý':''}</p>)}</details>
        <Metrics result={result}/>
      </>}
    </>}
  </section></>
}
