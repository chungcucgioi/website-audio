'use client';
import React,{useState,useRef} from 'react';
import {Download,Headphones,Flag,ShieldCheck} from 'lucide-react';
import {api,time,storyPath} from './shared';
import {Cover} from './covers';
import {isLockedEpisode} from '../lib/audio-access';
import {metric} from './realm-library';
import {money,PlanPrice} from './vip-catalog';

export function ListeningDialog({modal:m,actions:a,data,reload,notify}:any){
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[finished,end]=useState(false);
  const [measured,setMeasured]=useState(0),reported=useRef(false);
  const s=data.stories.find((x:any)=>x.id===m.story?.id),e=data.episodes.find((x:any)=>x.id===m.episode?.id);
  const [selected,setSelected]=useState('');
  const choices=(data.plan?.plans||[data.plan]).filter((t:any)=>t?.selling);
  const offer=choices.find((tier:any)=>tier.version===selected)??choices[0];
  const sale=offer&&isLockedEpisode(e)&&!e.allowed;
  async function perform(task:()=>Promise<any>,message:string){
    setBusy(true);setError('');
    try{await task();await reload();a.modal(null);notify(message)}catch(err:any){setError(err.message)}finally{setBusy(false)}
  }
  if(m.story&&!s||m.episode&&!e)return <><h2>Nội dung không còn khả dụng</h2><button className="button" onClick={()=>a.go('/hoi-vien')}>Gói của tôi</button></>;
  return <div className="cc-dialog">
    {s&&<div className="cc-mini-title"><Cover story={s} small/><div><b>{s.title}</b>{e&&<p>{e.title==='Tập '+e.number?e.title:'Tập '+e.number+' · '+e.title}</p>}</div></div>}
    {m.type==='sample'&&s.hasSample&&<>
      <h2>Nghe thử · {time(s.sample_duration)}</h2>
      <audio autoPlay controls controlsList="nodownload" src={'/api/samples/'+s.id+'?v='+s.updated} onPlaying={()=>{if(!reported.current){reported.current=true;metric('sample')}}} onEnded={()=>end(true)} onError={()=>setError('Không mở được bản mẫu. Hãy thử lại sau.')}/>
      {finished&&<p>Đã hết bản nghe thử.</p>}
      <button className="button full" onClick={()=>{if(reported.current)metric('sample-list');a.go(storyPath(s))}}>Xem danh sách tập</button>
      {!data.user&&<button className="text-button" onClick={()=>a.auth('login',{type:'story',story:s})}>Đăng nhập để nghe</button>}
      {offer?.selling&&data.episodes.some((x:any)=>x.story_id===s.id&&isLockedEpisode(x)&&!x.allowed)&&<button className="text-button" onClick={()=>a.go('/hoi-vien')}>Xem gói hội viên</button>}
    </>}
    {m.type==='locked'&&<>
      <h2>{e.allowed?'Đã có quyền nghe':e.is_public?'Mở cho tài khoản đã đăng nhập':'Tập đã khóa'}</h2>
      {e.allowed?<button className="button" onClick={()=>a.request(e)}>Nghe tập {e.number}</button>:
        e.is_public?<button className="button" onClick={()=>a.auth('login',m)}>Đăng nhập để nghe</button>:
        sale?<><p>Mọi gói hội viên đều mở được tập này.</p>{choices.length>1?<label>Chọn thời hạn hội viên
          <select value={offer.version} onChange={event=>setSelected(event.target.value)}>
            {choices.map((tier:any)=><option key={tier.version} value={tier.version}>{tier.days} ngày · {money(tier.price)}</option>)}
          </select>
        </label>:<p>Thời hạn · {offer.days} ngày</p>}<PlanPrice original={offer.listPrice??offer.price} amount={offer.price}/>
        {offer.requireCode&&<p>Nhập mã ở bước xác nhận để giảm còn {money(offer.salePrice)}.</p>}
        <p>{offer.sandbox===false?'':'Giá thử nghiệm · '}Thanh toán một lần</p><p className="vip-scope">{offer.scope}</p><p>Không tự động gia hạn. Khi gia hạn, thời gian còn lại được giữ nguyên.</p>
          <button className="button full" onClick={()=>data.user?a.modal({...m,type:'confirmPlan',version:offer.sandbox===false?offer.version:undefined}):a.auth('login',{...m,type:'confirmPlan',version:offer.sandbox===false?offer.version:undefined})}>{data.user?'Xem gói mở tập này':'Đăng nhập để xem đơn'}</button></>:
        <p>{isLockedEpisode(e)?'Tạm dừng bán gói hội viên.':'Tệp audio chưa sẵn sàng.'}</p>}
      <div className="cc-buttons">
        {s.hasSample&&<button className="text-button" onClick={()=>a.sample(s)}><Headphones size={16}/>Nghe thử</button>}
        {data.user?<button className="text-button" onClick={()=>a.go('/hoi-vien')}>Gói của tôi</button>:!e.is_public&&!sale&&<button className="text-button" onClick={()=>a.auth('login',m)}>Đăng nhập</button>}
        <button className="text-button" onClick={()=>a.report(s,e)}><Flag size={15}/>Báo lỗi</button>
        <button className="text-button" onClick={()=>a.modal(null)}>Quay lại</button>
      </div>
    </>}
    {m.type==='report'&&<>
      <h2>Gửi yêu cầu hỗ trợ</h2>
      {m.invoice&&<p>Đơn {m.invoice}</p>}{e&&<p>Mốc nghe · {time(m.position)}</p>}
      <form onSubmit={ev=>{ev.preventDefault();const body=new FormData(ev.currentTarget).get('body');void perform(()=>api('support',{body,storyId:s?.id,episodeId:e?.id,position:m.position,invoice:m.invoice}),data.user?'Đã gửi. Theo dõi tại Tài khoản → Báo lỗi của tôi.':'Đã gửi yêu cầu hỗ trợ.')}}>
        <label>Mô tả sự cố<textarea name="body" minLength={5} maxLength={1200} required rows={4} placeholder="Bạn gặp vấn đề gì?"/></label>
        <p>Hệ thống ghi loại thiết bị để kiểm tra lỗi. Không gửi mật khẩu, OTP hoặc thông tin ngân hàng.</p>
        <button className="button" disabled={busy}>Gửi hỗ trợ</button>
      </form>
    </>}
    {m.type==='release'&&data.user?.role==='admin'&&<>
      <h2>Phát hành và tệp gốc</h2>
      <form onSubmit={ev=>{ev.preventDefault();const values=new FormData(ev.currentTarget);void perform(()=>api('admin/release/'+e.id,{published:values.has('published')},'PUT'),'Đã lưu quyền phát hành.')}}>
        <label><input type="checkbox" name="published" defaultChecked={e.published!==0}/> Phát hành tập</label>
        <button className="button small" disabled={busy}><ShieldCheck size={17}/>Lưu phát hành</button>
      </form>
      {!e.segments?.length&&<>
        <p>Kiểm tra thời lượng · {e.duration?time(e.duration):'Chưa đo'}</p>
        <audio src={'/api/media/'+e.id} controls preload="metadata" onDurationChange={ev=>{if(Number.isFinite(ev.currentTarget.duration))setMeasured(ev.currentTarget.duration)}}/>
        {measured>0&&<button className="text-button" onClick={()=>perform(()=>api('admin/episodes/'+e.id,{duration:measured},'PUT'),'Đã cập nhật thời lượng.')}>Lưu thời lượng đo được · {time(measured)}</button>}
      </>}
      <h3>Tải bản gốc</h3>
      {e.segments?.length>0&&<p>Tập ghép gồm các tệp riêng, xếp theo thứ tự phát.</p>}
      {(e.segments?.length?e.segments:[e]).map((part:any,i:number)=><a className="button secondary full" key={i} href={'/api/admin/originals/'+e.id+'?part='+i} download>
        <Download size={17}/>{i+1}. {part.title} · {(part.bytes/1048576).toFixed(1)} MB</a>)}
    </>}
    {error&&<p className="form-error" role="alert">{error}</p>}
  </div>
}
