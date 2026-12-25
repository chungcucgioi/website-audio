'use client';
import React,{useEffect,useState} from 'react';
import {BookOpen,FileText,Loader2,Lock,Search,X,Trash2,Replace,RotateCcw} from 'lucide-react';
import {api} from './shared';
import ChapterUploadPanel from './chapter-upload-panel';

type Chapter={id:string,title:string,number:number,bytes?:number,body?:string,deleted?:number};
export default function ChaptersPanel({story,revision,notify,onBusy,onRead}:{story:any,revision:number,notify:(s:string)=>void,onBusy:(b:boolean,owner?:string)=>void,onRead:(id:string)=>void}){
 const [query,setQuery]=useState(''),[search,setSearch]=useState(''),[order,setOrder]=useState('asc'),[page,setPage]=useState(0),[refresh,setRefresh]=useState(0);
 const [items,setItems]=useState<Chapter[]>([]),[total,setTotal]=useState(0),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [nextNumber,setNextNumber]=useState(1);
 const [replacement,setReplacement]=useState<Chapter|null>(null),[confirm,setConfirm]=useState<{chapter:Chapter,action:'delete'|'restore'|'purge'}|null>(null),[busy,setBusy]=useState(false),[actionError,setActionError]=useState(''),[restoreNumber,setRestoreNumber]=useState(1);
 const [showTrash,setShowTrash]=useState(false),[trash,setTrash]=useState<Chapter[]>([]),[trashPage,setTrashPage]=useState(0),[trashTotal,setTrashTotal]=useState(0),[trashError,setTrashError]=useState(''),[trashLoading,setTrashLoading]=useState(false);
 function ask(chapter:Chapter,action:'delete'|'restore'|'purge'){setActionError('');setRestoreNumber(chapter.number);setConfirm({chapter,action})}
 async function mutate(){if(!confirm||busy)return;setBusy(true);setActionError('');const {chapter,action}=confirm;try{
  await api('admin/chapters/'+chapter.id+(action==='delete'?'':'/'+action),action==='purge'?{confirm:chapter.id}:action==='restore'?{number:restoreNumber}:undefined,action==='restore'?'POST':'DELETE');
  setConfirm(null);setRefresh(n=>n+1);notify(action==='purge'?'Đã xóa vĩnh viễn Chap và dữ liệu liên quan.':action==='restore'?'Đã khôi phục Chap.':'Đã chuyển Chap vào Tệp đã xóa.');
 }catch(e:any){setActionError(e.message)}finally{setBusy(false)}}
 useEffect(()=>{if(!showTrash)return;const controller=new AbortController();setTrashLoading(true);setTrashError('');api('admin/chapters?'+new URLSearchParams({storyId:story.id,deleted:'1',page:String(trashPage),order:'desc'}),undefined,'GET',{signal:controller.signal}).then(d=>{if(!controller.signal.aborted){setTrash(d.items);setTrashTotal(d.total);setTrashPage(p=>Math.min(p,Math.max(0,Math.ceil(d.total/50)-1)))}}).catch(e=>{if(!controller.signal.aborted)setTrashError(e.message)}).finally(()=>{if(!controller.signal.aborted)setTrashLoading(false)});return()=>controller.abort()},[showTrash,story.id,trashPage,refresh,revision]);
 useEffect(()=>{const timer=setTimeout(()=>{setSearch(query);setPage(0)},250);return()=>clearTimeout(timer)},[query]);
 useEffect(()=>{
  const controller=new AbortController();setLoading(true);setError('');
  const params=new URLSearchParams({storyId:story.id,q:search,order,page:String(page)});
  api('admin/chapters?'+params,undefined,'GET',{signal:controller.signal}).then(data=>{
   if(controller.signal.aborted)return;setItems(data.items);setTotal(data.total);setNextNumber(data.nextNumber);
   const last=Math.max(0,Math.ceil(data.total/50)-1);if(page>last)setPage(last);
  }).catch(e=>{if(!controller.signal.aborted){setItems([]);setError(e.message)}}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});
  return()=>controller.abort();
 },[story.id,search,order,page,revision,refresh]);
 const pages=Math.max(1,Math.ceil(total/50));
 return <div className="chapters-workspace">
  <section className="panel chapters-panel" aria-label="Chap chỉ dành cho admin">
   <div className="section-heading"><div><span className="eyebrow">BẢN THẢO CỦA BẠN</span><h2>Danh sách chương <span className="count-chip">{total}</span></h2></div><span className="pill"><Lock size={13}/>Chỉ admin</span></div>
   <p className="chapters-note">Lưu và đọc bản text của truyện. Người dùng không thấy mục Chap hay nội dung trong này.</p>
   <div className="chapter-toolbar"><label className="search-box"><Search size={17}/><input aria-label="Tìm chương" placeholder="Tìm tên hoặc số chương…" value={query} onChange={e=>setQuery(e.target.value)} maxLength={160}/>{query&&<button aria-label="Xóa tìm chương" onClick={()=>setQuery('')}><X size={15}/></button>}</label><button className="button secondary small" onClick={()=>{setOrder(order==='asc'?'desc':'asc');setPage(0)}} aria-label="Đổi thứ tự chương">{order==='asc'?'Cũ → Mới':'Mới → Cũ'}</button></div>
   {error?<div className="chapter-error" role="alert">{error}<button className="text-button" onClick={()=>setRefresh(n=>n+1)}>Thử lại</button></div>:loading?<p className="chapter-loading" role="status"><Loader2 size={18} className="spin"/>Đang tải danh sách chương…</p>:items.length?<>
    <div className="chapter-list">{items.map(chapter=><div className="chapter-managed-row" key={chapter.id}><button type="button" className="chapter-row" key={chapter.id} onClick={()=>onRead(chapter.id)} aria-label={'Đọc chương '+chapter.number}><span className="chapter-icon"><FileText size={20}/></span><span className="row-grow"><strong>Chương {chapter.number}: {chapter.title}</strong><small>Văn bản · {Math.max(1,Math.round((chapter.bytes||0)/1024))} KB</small></span><span className="chapter-open"><BookOpen size={15}/>Đọc</span></button><div className="button-row"><button className="icon-button" aria-label={'Ghi đè Chap '+chapter.number} onClick={()=>setReplacement(chapter)}><Replace size={16}/></button><button className="icon-button danger" aria-label={'Xóa Chap '+chapter.number} onClick={()=>ask(chapter,'delete')}><Trash2 size={16}/></button></div></div>)}</div>
    {pages>1&&<div className="list-pagination"><button className="button secondary small" disabled={page===0} onClick={()=>setPage(n=>n-1)}>Trang trước</button><span>Trang {page+1} / {pages}</span><button className="button secondary small" disabled={page>=pages-1} onClick={()=>setPage(n=>n+1)}>Trang sau</button></div>}
   </>:<div className="empty-state"><BookOpen size={30}/><h3>{search?'Không tìm thấy chương phù hợp':'Chưa có Chap nào'}</h3><p>{search?'Thử tìm bằng tên hoặc số chương khác.':'Tải bản text đầu tiên trong khung bên dưới.'}</p></div>}
   <details className="chapter-trash" open={showTrash} onToggle={e=>setShowTrash(e.currentTarget.open)}><summary>Tệp đã xóa · Chap</summary>
    {trashLoading?<p role="status">Đang tải tệp đã xóa…</p>:trashError?<p role="alert">{trashError}<button className="text-button" onClick={()=>setRefresh(n=>n+1)}>Thử lại</button></p>:<>{trash.map(chapter=><div className="deleted-episode-row" key={chapter.id}><span>Chương {chapter.number}: {chapter.title}</span><div className="button-row"><button className="text-button" disabled={chapter.deleted===2} onClick={()=>ask(chapter,'restore')}><RotateCcw size={14}/>Khôi phục</button><button className="text-button danger" aria-label={'Xóa vĩnh viễn Chap '+chapter.number} onClick={()=>ask(chapter,'purge')}><Trash2 size={14}/>Xóa vĩnh viễn</button></div></div>)}{!trash.length&&<p className="muted">Chưa có Chap đã xóa.</p>}{trashTotal>50&&<div className="list-pagination"><button disabled={!trashPage} onClick={()=>setTrashPage(n=>n-1)}>Trang trước</button><span>{trashPage+1} / {Math.ceil(trashTotal/50)}</span><button disabled={(trashPage+1)*50>=trashTotal} onClick={()=>setTrashPage(n=>n+1)}>Trang sau</button></div>}</>}
   </details>
   {confirm&&<section className="chapter-confirm" role="alertdialog" aria-label="Xác nhận thay đổi Chap"><h3>{confirm.action==='purge'?'Xóa vĩnh viễn Chap?':confirm.action==='restore'?'Khôi phục Chap':'Xóa Chap khỏi danh sách?'}</h3><p>{confirm.chapter.title}</p><p>{confirm.action==='purge'?'File text và dữ liệu liên quan sẽ bị xóa vĩnh viễn, không thể khôi phục.':confirm.action==='delete'?'Bạn có thể khôi phục trong Tệp đã xóa.':'Chọn số chương chưa được sử dụng.'}</p>{confirm.action==='restore'&&<label>Số chương<input aria-label="Số chương khôi phục" type="number" min={1} max={100000} value={restoreNumber} onChange={e=>setRestoreNumber(Number(e.target.value))}/></label>}{actionError&&<p role="alert" className="form-error">{actionError}</p>}<div className="button-row"><button className="button secondary" disabled={busy} onClick={()=>setConfirm(null)}>Hủy</button><button className={'button '+(confirm.action==='purge'?'danger-button':'')} disabled={busy} onClick={mutate}>{busy?'Đang xử lý…':confirm.action==='purge'?'Xóa vĩnh viễn Chap':'Xác nhận Chap'}</button></div></section>}
  </section>
  {replacement&&<ChapterUploadPanel key={replacement.id} story={story} nextNumber={replacement.number} replaceChapter={replacement} onCancel={()=>setReplacement(null)} onBusy={onBusy} onSaved={()=>{setReplacement(null);setRefresh(n=>n+1);notify('Đã ghi đè Chap. Bản cũ nằm trong Tệp đã xóa.')}}/>}
  {!replacement&&<ChapterUploadPanel story={story} nextNumber={nextNumber} onBusy={onBusy} onSaved={()=>{setQuery('');setSearch('');setOrder('desc');setPage(0);setRefresh(n=>n+1);notify('Đã cập nhật danh sách Chap. Chỉ admin có thể đọc.')}}/>}

 </div>
}
