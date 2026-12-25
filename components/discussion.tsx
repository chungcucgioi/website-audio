'use client';
import React,{useState,useEffect} from 'react';
import {Star,Send,MessageCircle} from 'lucide-react';
import {api} from './shared';
import {Avatar} from './image-input';

const stars=[1,2,3,4,5];
export default function Discussion({story,data,auth,reload,notify}:any){
  const [result,setResult]=useState<any>(null),[page,setPage]=useState(0),[error,setError]=useState('');
  const [draft,write]=useState(''),[edit,setEdit]=useState(''),[busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0);
  const path='stories/'+encodeURIComponent(story.id)+'/';
  const [hover,highlight]=useState(0);
  const user=data.user;
  useEffect(()=>{
    const controller=new AbortController();
    let active=true;
    api(path+'discussion?offset='+page*20,undefined,'GET',{signal:controller.signal}).then(r=>{
      if(!active)return;
      if(page&&!r.items.length)setPage(p=>p-1);
      else setResult(r);
    }).catch(e=>{if(active)setError(e.message)});
    return ()=>{active=false;controller.abort()};
  },[path,page,refresh,story.commentCount,story.rating]);
  function reset(){setEdit('');write('')}
  async function save(endpoint:string,method:string,body:any){
    if(busy)return;
    setBusy(true);setError('');
    try{
      await api(path+endpoint,body,method);
      if(method==='POST')setPage(0);
      if(endpoint==='rating')notify('Đã lưu đánh giá '+body.stars+' sao.');
      else if(method!=='DELETE'||endpoint.endsWith('/'+edit))reset();
      setRefresh(v=>v+1);
      await reload();
    }catch(e:any){setError(e.message)}finally{setBusy(false)}
  }
  return <section className="panel discussion">
    <div className="review-head">
      <div><h2><MessageCircle size={21}/> Bình luận ({story.commentCount||0})</h2>
        <p>{result?.votes?<><b>{Number(result.average).toFixed(1)}/5</b> · {result.votes} đánh giá</>:'Chưa có đánh giá'}</p>
      </div>
      {user&&<div className="vote"><span>{result?.mine?'Bạn đã chấm '+result.mine+' sao':'Đánh giá truyện'}</span>
        <div role="group" aria-label="Đánh giá truyện" onMouseLeave={()=>highlight(0)}>
          {stars.map(n=><button key={n} aria-label={n+' sao'} aria-pressed={result?.mine===n} disabled={busy||!result}
            onMouseEnter={()=>highlight(n)} onFocus={()=>highlight(n)} onBlur={()=>highlight(0)}
            onClick={()=>save('rating','PUT',{stars:n})}>
            <Star size={23} fill={n<=(hover||result?.mine)?'currentColor':'none'}/>
          </button>)}
        </div></div>}
    </div>
    {user?<form onSubmit={ev=>{ev.preventDefault();void save('discussion'+(edit?'/'+edit:''),edit?'PUT':'POST',{body:draft.trim()})}}>
      <textarea aria-label="Bình luận của bạn" maxLength={1500} rows={3} placeholder="Chia sẻ cảm nhận về bộ truyện…" value={draft} onChange={ev=>write(ev.target.value)}/>
      <div><small>{draft.length}/1500</small>
        {edit&&<button type="button" className="text-button" onClick={reset}>Hủy</button>}
        <button className="button small" disabled={busy||!draft.trim()}><Send size={16}/>{edit?'Lưu chỉnh sửa':'Gửi bình luận'}</button>
      </div>
    </form>:<p><button className="text-button" onClick={()=>auth()}>Đăng nhập</button> để bình luận và đánh giá truyện.</p>}
    {error&&<p className="form-error" role="alert">{error} <button className="text-button" onClick={()=>{setError('');setRefresh(v=>v+1)}}>Tải lại</button></p>}
    {!result&&!error&&<p role="status">Đang tải bình luận…</p>}
    {result?.items.length===0&&<p>Hãy là người đầu tiên chia sẻ cảm nhận.</p>}
    {result?.items.map((c:any)=><article key={c.id}>
      <Avatar person={{username:c.name,avatar_url:c.avatar}}/>
      <div><header><strong>{c.name}</strong>
        <time dateTime={new Date(c.created).toISOString()}>{new Date(c.created).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}{c.updated>c.created?' · Đã sửa':''}</time>
        {c.stars&&<span aria-label={c.stars+' sao'}>{'★'.repeat(c.stars)}{'☆'.repeat(5-c.stars)}</span>}
      </header>
      <p>{c.body}</p>
      {c.mine&&<button className="text-button" disabled={busy} onClick={()=>{
        if(draft&&edit!==c.id&&!window.confirm('Thay nội dung đang soạn?'))return;
        setEdit(c.id);write(c.body);document.querySelector<HTMLTextAreaElement>('.discussion textarea')?.focus();
      }}>Sửa</button>}
      {(c.mine||user?.role==='admin')&&<button className="text-button danger" disabled={busy} onClick={()=>{
        if(window.confirm('Xóa bình luận này?'))void save('discussion/'+c.id,'DELETE',undefined);
      }}>Xóa</button>}
      </div>
    </article>)}
    {(page>0||result?.more)&&<div className="list-pagination">
      <button className="button small secondary" disabled={!page} onClick={()=>setPage(page-1)}>Trang trước</button>
      <span>Trang {page+1}</span><button className="button small secondary" disabled={!result?.more} onClick={()=>setPage(page+1)}>Trang sau</button>
    </div>}
  </section>;
}
