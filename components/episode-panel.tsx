'use client';
import React,{useState,useEffect,useMemo,useDeferredValue} from 'react';
import {Video,Download,Search,Play,Lock,Globe,Headphones,Replace,Pencil,Trash2,LockOpen,GripVertical,ArrowUp,ArrowDown,FileAudio,RotateCcw,X} from 'lucide-react';
import {api,matches,episodePath} from './shared';
import UploadPanel from './upload-panel';
import type {AudioAction} from '../lib/audio-trash';
import {orderedEpisodes,normalizeEpisodeSort} from '../lib/audio-utils';
export default function EpisodePanel({story,data,current,playing,requestEpisode,publicEpisode,reload,notify,setModal,onBusy,compact=false}:{onBusy:(value:boolean,owner?:string)=>void,story:any,data:any,current:any,playing:boolean,requestEpisode:(e:any)=>void,publicEpisode:(e:any)=>void,reload:()=>Promise<any>,notify:(s:string)=>void,setModal:(m:any)=>void,compact?:boolean}){
 const [query,setQuery]=useState(''),[drag,setDrag]=useState(''),[saving,setSaving]=useState(false),[showDeleted,setShowDeleted]=useState(false),[page,setPage]=useState(0);const deferredQuery=useDeferredValue(query);const isAdmin=data.user?.role==='admin';
 const mode=normalizeEpisodeSort(story.episode_sort);
 const progressById=useMemo(()=>new Map<string,any>(data.progress.map((p:any)=>[p.episode_id,p])),[data.progress]);
 const all=useMemo(()=>orderedEpisodes(data.episodes.filter((e:any)=>e.story_id===story.id),mode),[data.episodes,story.id,mode]);
 const matched=useMemo(()=>all.filter(e=>matches(deferredQuery,e.title,e.number)),[all,deferredQuery]);
 const pages=Math.max(1,Math.ceil(matched.length/100)),visible=matched.slice(Math.min(page,pages-1)*100,(Math.min(page,pages-1)+1)*100);
 useEffect(()=>setPage(0),[deferredQuery,mode,story.id]);
 // Keep the exact selection across pages and filters. Don't auto-select later uploads.
 const [checked,setChecked]=useState(()=>new Set<string>());
 const selected=useMemo(()=>checked.size?all.filter(e=>checked.has(e.id)):[],[all,checked]);
 const locked=useMemo(()=>selected.filter(e=>!e.is_public),[selected]);
 const opened=useMemo(()=>selected.filter(e=>e.is_public),[selected]);
 const allSelected=selected.length>0&&selected.length===all.length;
 useEffect(()=>{
  if(checked.size!==selected.length)setChecked(new Set(selected.map(e=>e.id)));
 },[checked,selected]);
 function select(id:string,value:boolean){
  setChecked(prev=>{
   const next=new Set(prev);
   if(value)next.add(id);else next.delete(id);
   return next;
  });
 }
 // Freeze the chosen version even when a background catalog refresh arrives.
 const [replacement,setReplacement]=useState<{episode:any,inline:boolean}|null>(null);
 const [replacing,setReplacing]=useState(false);
 const replacingId=replacement?.episode.id;
 function dismissReplacement(){setReplacement(null)}
 function savedReplacement(){setChecked(new Set());dismissReplacement()}
 function toggleReplacement(episode:any,inline:boolean){
  if(!isAdmin||saving||replacing)return;
  if(replacingId===episode.id&&replacement?.inline===inline){dismissReplacement();return}
  setReplacement({episode,inline});
 }
 const inlineTarget=replacement?.inline&&visible.some(e=>e.id===replacingId);
 const target=replacement&&all.find(e=>e.id===replacingId);
 const showForm=!!(isAdmin&&replacement&&target&&(replacement.inline?inlineTarget:selected.length===1&&selected[0].id===replacingId));
 useEffect(()=>{if(replacement&&!showForm)setReplacement(null)},[replacement,showForm]);
 const form=showForm&&replacement&&<UploadPanel key={'replace:'+replacingId}
  story={story} episodes={all} reload={reload} notify={notify}
  onBusy={(busy,owner)=>{setReplacing(busy);onBusy(busy,owner)}}
  replacement={{episode:replacement.episode, current:target, cancel:dismissReplacement, saved:savedReplacement}}/>;
 const manual=isAdmin&&mode==='manual'&&!query&&!deferredQuery&&!saving&&!replacing;
 async function labelSelection(youtube:boolean){
   if(saving||!selected.length)return;
   const visibleIds=new Set(visible.map(e=>e.id));
   const hidden=selected.filter(e=>!visibleIds.has(e.id)).length;
   const message=youtube?'Gắn nhãn YouTube':'Gỡ nhãn YouTube';
   if(hidden&&!window.confirm(message+' cho '+selected.length+' tập (gồm '+hidden+' tập không hiển thị trên trang này)?'))return;
   setSaving(true);
   try{
     await api('admin/episode-labels/'+story.id,{youtube,episodes:selected.map(e=>({id:e.id,updated:e.updated}))},'PUT');
     await reload();setChecked(new Set());notify(message+' · '+selected.length+' tập.');
   }catch(e:any){notify(e.message)}finally{setSaving(false)}
 }
 async function toggleOrder(){
  if(!isAdmin||saving)return;
  setSaving(true);
  try{
    const next=mode==='manual'?'number':'manual';
    await api('admin/stories/'+story.id+'/order',{mode:next},'PUT');
    await reload();
    notify(next==='manual'?'Kéo thả hoặc dùng các nút để đổi thứ tự tập.':'Đã trở về thứ tự số tập tăng dần.');
  }catch(e:any){notify(e.message)}finally{setSaving(false)}
 }
 async function move(id:string,to:string){if(!manual||id===to)return;const ids=all.map(e=>e.id),from=ids.indexOf(id),target=ids.indexOf(to);if(from<0||target<0)return;ids.splice(from,1);ids.splice(target,0,id);setSaving(true);setDrag('');try{await api('admin/stories/'+story.id+'/order',{mode:'manual',ids},'PUT');await reload();notify('Đã lưu thứ tự thủ công.')}catch(e:any){notify(e.message);await reload()}finally{setSaving(false)}}
 const trash=(data.deletedEpisodes||[]).filter((e:any)=>e.story_id===story.id);
 const deleted=trash.filter((e:any)=>matches(query,e.title,e.number));
 function confirmBatch(action:AudioAction){
  const permanent=action==='purge';
  const items=permanent?trash:action==='unlock'?locked:action==='lock'?opened:selected;
  if(!isAdmin||saving||!items.length)return;
  const matchingIds=new Set(matched.map(e=>e.id));
  setModal({
   type:'bulkAudio',story,action,allSelected:permanent||allSelected,
   hiddenCount:permanent?trash.length-deleted.length:items.filter((e:any)=>!matchingIds.has(e.id)).length,
   targets:items.map((e:any)=>({id:e.id,updated:e.updated}))
  });
 }
 return <section className={'panel episode-panel '+(compact?'compact':'')}><div className="section-heading"><div><span className="eyebrow">MỤC LỤC AUDIO</span><h2>Danh sách tập <span className="count-chip">{all.length}</span></h2></div><label className="search-box"><Search size={16}/><input aria-label="Tìm tập" disabled={replacing} placeholder="Tìm tên hoặc số tập…" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>{isAdmin&&all.length>0&&<div className="episode-toolbar">
  <button type="button" className="desk-order" role="switch" aria-label="Sắp xếp thủ công"
    aria-checked={mode==='manual'} disabled={saving||replacing} onClick={toggleOrder}>
    <span className="cc-switch" aria-hidden="true"/>Sắp xếp thủ công
  </button>
  <label className="checkbox-row">
   <input type="checkbox" aria-label="Chọn tất cả các tập" aria-describedby="episode-selection-scope" disabled={saving||replacing}
    ref={input=>{if(input)input.indeterminate=selected.length>0&&!allSelected}}
    checked={allSelected} onChange={e=>setChecked(new Set(e.target.checked?all.map(item=>item.id):[]))}/>
   <span>Chọn tất cả các tập<small id="episode-selection-scope">Cả {all.length} tập của truyện{pages>1||matched.length!==all.length?' · mọi trang, kể cả tập bị ẩn':''}</small></span>
  </label>
 </div>}{mode==='manual'&&isAdmin&&<p className="form-hint manual-hint">{query?'Xóa từ khóa để kéo thả thứ tự toàn bộ tập.':'Kéo tay nắm để đổi vị trí. Bạn cũng có thể dùng mũi tên lên/xuống.'}</p>}
 <div className="episode-list">
 {isAdmin&&selected.length>0&&<div className="episode-selection" role="group" aria-label="Thao tác với các tập đã chọn">
  <div className="episode-selection-count">
   <button type="button" className="icon-button" disabled={replacing} aria-label="Bỏ chọn tất cả" title="Bỏ chọn tất cả"
    onClick={()=>setChecked(new Set())}><X size={16}/></button>
   <span role="status">Đã chọn {selected.length}/{all.length} tập</span>
  </div>
  {selected.some(e=>!e.on_youtube)&&<button type="button" className="button small secondary" disabled={saving||replacing} onClick={()=>labelSelection(true)}><Video size={16}/>Gắn nhãn YouTube</button>}
  {selected.some(e=>!!e.on_youtube)&&<button type="button" className="button small secondary" disabled={saving||replacing} onClick={()=>labelSelection(false)}>Gỡ nhãn YouTube</button>}
  {locked.length>0&&<button type="button" className="button small secondary" disabled={saving||replacing}
   title={'Mở khóa '+locked.length+' tập'} onClick={()=>confirmBatch('unlock')}>
   <LockOpen size={15}/>{allSelected?'Mở khóa tất cả':'Mở khóa đã chọn'}
  </button>}
  {opened.length>0&&<button type="button" className="button small secondary" disabled={saving||replacing}
   title={'Khóa '+opened.length+' tập'} onClick={()=>confirmBatch('lock')}>
   <Lock size={15}/>{allSelected?'Khóa tất cả':'Khóa đã chọn'}
  </button>}
  <button type="button" className="button small secondary" disabled={saving||replacing}
   onClick={()=>setModal({type:'downloadAudio',story,episodes:selected,allSelected})}>
   <Download size={15}/>{allSelected?'Tải tất cả':'Tải đã chọn'}
  </button>
  {selected.length===1&&<button type="button" className="button small secondary"
   aria-expanded={!!(showForm&&!replacement?.inline)} disabled={saving||replacing}
   onClick={()=>toggleReplacement(selected[0],false)}><Replace size={16}/>Ghi đè audio</button>}
  <button type="button" className="button small bulk-audio-button" disabled={saving||replacing}
   onClick={()=>confirmBatch('trash')}>
   <Trash2 size={15}/>{allSelected?'Xóa tất cả':'Xóa các file đã chọn'}
  </button>
 </div>}
 {!replacement?.inline&&form}
 {visible.map((e:any,i:number)=>{const p:any=progressById.get(e.id);
 const available=!!e.allowed;
 const draft=isAdmin&&e.published===0,blocked=!available&&!e.is_public&&!draft;
 const status=available?'Nghe':draft?'Bản nháp':blocked?'Đã khóa':'Đăng nhập';
 const details=[draft&&available?'Bản nháp':'',p?.position>0&&(p.duration>0&&p.position>=p.duration-1?'Hoàn tất':'Nghe tiếp'),e.segments?.length?'Tập ghép':''].filter(Boolean).join(' · ');
 return <React.Fragment key={e.id}><div className={'episode-row '+(current?.id===e.id?'current ':'')+(drag===e.id?'dragging':'')} draggable={manual} onDragStart={event=>{setDrag(e.id);event.dataTransfer.setData('text/plain',e.id);event.dataTransfer.effectAllowed='move'}} onDragEnd={()=>setDrag('')} onDragOver={event=>{if(manual){event.preventDefault();event.dataTransfer.dropEffect='move'}}} onDrop={event=>{event.preventDefault();if(manual)move(event.dataTransfer.getData('text/plain')||drag,e.id)}}>
 {isAdmin&&<div className="episode-admin-leading"><label><input type="checkbox" disabled={replacing} aria-label={'Chọn '+e.title} checked={checked.has(e.id)} onChange={v=>select(e.id,v.target.checked)}/></label>{mode==='manual'&&<button className="drag-handle icon-button" aria-label={'Kéo thứ tự '+e.title} disabled={!manual}><GripVertical size={17}/></button>}</div>}
 <a draggable={false} href={episodePath(story,e)} className="episode-link" onClick={event=>{if(event.metaKey||event.ctrlKey||event.shiftKey)return;event.preventDefault();requestEpisode(e)}} aria-label={'Mở tập '+e.number+' '+e.title+' · '+status+(e.on_youtube?' · YTB':'')}
  aria-current={current?.id===e.id?'true':undefined}>
  <span className="episode-index" aria-hidden="true">{available?<Headphones size={18}/>:<Lock size={16}/>}</span>
  <span className="row-grow"><strong>{!!e.on_youtube&&<><span className="yt-mark">YTB</span>{' '}</>}{e.title||'Tập '+e.number}</strong>
   {details&&<small>{details}</small>}</span>
  <span className={'listen-state '+(available?'playable':blocked?'is-locked':'')}>{available&&<Play size={14} fill="currentColor"/>}{current?.id===e.id&&playing?'Đang nghe':status}</span>
 </a>
 {isAdmin&&<div className="episode-admin-actions"><button className="icon-button" disabled={saving||replacing} aria-label={'Tải bản gốc và phát hành '+e.title} title="Tải bản gốc, đo thời lượng và phát hành" onClick={()=>setModal({type:'release',story,episode:e})}><Download size={16}/></button>{mode==='manual'&&<><button className="icon-button" disabled={!manual||i===0} aria-label={'Đưa '+e.title+' lên trên'} onClick={()=>move(e.id,visible[i-1].id)}><ArrowUp size={14}/></button><button className="icon-button" disabled={!manual||i===visible.length-1} aria-label={'Đưa '+e.title+' xuống dưới'} onClick={()=>move(e.id,visible[i+1].id)}><ArrowDown size={14}/></button></>}<button className={'icon-button '+(e.is_public?'public-open':'')} disabled={saving||replacing} aria-label={(e.is_public?'Khóa ':'Mở cho mọi tài khoản đã đăng nhập ')+e.title} title={e.is_public?'Khóa tập':'Mọi tài khoản đã đăng nhập'} onClick={()=>publicEpisode(e)}>{e.is_public?<Globe size={15}/>:<Lock size={14}/>}</button><button type="button" className="icon-button" title="Ghi đè audio" aria-label={'Ghi đè audio '+e.title}
  disabled={saving||replacing} aria-expanded={!!(inlineTarget&&replacingId===e.id)}
  onClick={()=>toggleReplacement(e,true)}><Replace size={16}/></button><button className="icon-button" disabled={saving||replacing} aria-label={'Sửa '+e.title} title="Sửa tên và thông tin tập" onClick={()=>setModal({type:'editEpisode',episode:e})}><Pencil size={15}/></button><button className="icon-button danger" disabled={saving||replacing} aria-label={'Xóa '+e.title} title="Xóa tập" onClick={()=>setModal({type:'deleteEpisode',episode:e})}><Trash2 size={15}/></button></div>}</div>
 {inlineTarget&&replacingId===e.id&&form}
 </React.Fragment>})}
 {pages>1&&<div className="list-pagination"><button className="button secondary small" disabled={replacing||page===0} onClick={()=>setPage(n=>Math.max(0,n-1))}>Trang trước</button><span>Trang {Math.min(page,pages-1)+1} / {pages} · {matched.length} tập</span><button className="button secondary small" disabled={replacing||page>=pages-1} onClick={()=>setPage(n=>Math.min(pages-1,n+1))}>Trang sau</button></div>}
 {!visible.length&&<div className="empty-state"><FileAudio size={28}/><h3>{all.length?'Không tìm thấy tập phù hợp':'Audio đang được chuẩn bị'}</h3><p>{all.length?'Thử tìm bằng tên hoặc số tập.':isAdmin?'Tải audio của bộ truyện bên dưới.':'Quay lại sau để đón nghe các tập mới.'}</p></div>}</div>
 {isAdmin&&trash.length>0&&<details className="deleted-episodes" open={showDeleted} onToggle={e=>setShowDeleted(e.currentTarget.open)}>
 <summary>Tệp đã xóa · Audio ({trash.length})</summary>
 <div className="audio-trash-actions">
  <button type="button" className="button small bulk-audio-button" disabled={saving||replacing}
   aria-label="Xóa vĩnh viễn tất cả audio trong thùng rác" onClick={()=>confirmBatch('purge')}>
   <Trash2 size={14}/>Xóa vĩnh viễn tất cả ({trash.length})
  </button>
 </div>
 {!deleted.length&&<p>Không có tập đã xóa khớp với từ khóa.</p>}
 {deleted.map((e:any)=><div className="deleted-episode-row" key={e.id}><span>{e.title} · số {e.number}</span><button className="text-button" disabled={e.deleted===2} onClick={()=>setModal({type:'restoreEpisode',episode:e})}><RotateCcw size={14}/>Khôi phục</button><button className="text-button danger" aria-label={'Xóa vĩnh viễn '+e.title} onClick={()=>setModal({type:'purgeEpisode',episode:e})}><Trash2 size={14}/>Xóa vĩnh viễn</button></div>)}</details>}
 </section>
}
