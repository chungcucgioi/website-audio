'use client';
import {inspectAudio,type AudioCheck} from '../lib/audio-inspection';
import {requestJSON} from '../lib/request-json';
import React,{useState,useRef,useEffect} from 'react';
import {Upload,FileAudio,X,CheckCircle2,Loader2,Search,Pause,Play,RefreshCw} from 'lucide-react';
import {api,matches} from './shared';
import {cleanEpisodeTitle,numberFromTitle,nextEpisodeNumber} from '../lib/audio-utils';
type Item={id:string,file:File,title:string,number:number,status:string,loaded:number,error?:string,sessionId?:string,verified?:boolean,check?:AudioCheck};
type Replacement={episode:any,current:any,cancel:()=>void,saved:()=>void};
export default function UploadPanel({story,episodes,reload,notify,onBusy,pending=[],replacement}:{story:any,episodes:any[],reload:()=>Promise<any>,notify:(s:string)=>void,onBusy:(b:boolean,owner?:string)=>void,pending?:any[],replacement?:Replacement}){
 const target=replacement?.episode;
 const stale=!!target&&['id','number','updated','media_version'].some(k=>target[k]!==replacement?.current?.[k]);
 const [items,setItems]=useState<Item[]>([]),[start,setStart]=useState(nextEpisodeNumber(episodes)),[query,setQuery]=useState(''),[running,setRunning]=useState(false),[infer,setInfer]=useState(true),[status,setStatus]=useState(''),[speed,setSpeed]=useState(0);const owner=useRef('upload-'+Math.random());const mounted=useRef(true);const pause=useRef(false),controller=useRef<AbortController|null>(null),started=useRef(0),bytesDone=useRef(0);
 useEffect(()=>{mounted.current=true;const stop=()=>{pause.current=true;controller.current?.abort();onBusy(false,owner.current)};window.addEventListener('nghe-pause-uploads',stop);return()=>{mounted.current=false;stop();window.removeEventListener('nghe-pause-uploads',stop)}},[]);
 const scan=useRef(0),durations=useRef(new WeakMap<File,Promise<number>>());
 function durationOf(file:File){
  let pending=durations.current.get(file);
  if(!pending){
   pending=probe(file).catch(()=>0);
   durations.current.set(file,pending);
  }
  return pending;
 }
 async function inspectQueue(rows:Item[],generation:number){
  for(const row of rows){
   if(!mounted.current||scan.current!==generation)return;
   try {
    const check=await inspectAudio(row.file,durationOf(row.file));
    if(scan.current===generation)update(row.id,{check});
   } catch { /* Quality hints never block uploading the original. */ }
  }
 }
 const update=(id:string,patch:Partial<Item>)=>mounted.current&&setItems(old=>old.map(x=>x.id===id?{...x,...patch}:x));
 const storageKey=(row:Item)=>'nghe-upload-v4:'+story.id+(target?':replace:'+target.id+':'+target.media_version+':'+target.updated+':':':new:')+row.number+':'+row.file.name+':'+row.file.size+':'+row.file.lastModified;
 function choose(files:FileList|null){const all=Array.from(files||[]).sort((a,b)=>a.name.localeCompare(b.name,'vi',{numeric:true}));if(target){
   if(!all.length)return;
   if(all.length!==1||!all[0].size||all[0].size>1024**3||!/[.](mp3|m4a|mp4|wav|ogg|opus|aac|flac|webm)$/i.test(all[0].name)){
    setItems([]);setStatus('Chọn một tệp audio hợp lệ, tối đa 1 GB.');return;
   }
  }
  const max=nextEpisodeNumber(episodes);setStart(max);const rows=all.map((file,i)=>({id:crypto.randomUUID(),file,title:target?.title??cleanEpisodeTitle(file.name),number:target?.number??((infer?numberFromTitle(file.name):null)||max+i),status:'pending',loaded:0}));setItems(rows);setStatus('');void inspectQueue(rows,++scan.current)}
 const probe=(file:File)=>new Promise<number>(resolve=>{const url=URL.createObjectURL(file),a=new Audio();let done=false;const finish=(n:number)=>{if(done)return;done=true;clearTimeout(timer);a.removeAttribute('src');a.load();URL.revokeObjectURL(url);resolve(n)};const timer=setTimeout(()=>finish(0),15000);a.onloadedmetadata=()=>finish(Number.isFinite(a.duration)?a.duration:0);a.onerror=()=>finish(0);a.preload='metadata';a.src=url});
 async function upload(){
  if(running||stale||!items.length)return;
  setStatus('');
  if(new Set(items.map(x=>x.number)).size!==items.length){setStatus('Số tập trong hàng đợi đang trùng nhau. Sửa lại trước khi tải.');return}
  setRunning(true);onBusy(true,owner.current);pause.current=false;controller.current=new AbortController();started.current=Date.now();bytesDone.current=0;let successes=0;
  // Share upload bandwidth with the player, especially on metered/mobile connections.
  let active=0;const waiters:(()=>void)[]=[];
  function pump(){
   const network=(navigator as Navigator & {connection?:{saveData?:boolean,effectiveType?:string}}).connection;
   const player=document.querySelector<HTMLAudioElement>('audio');
   const limit=(player && !player.paused) || network?.saveData || ['slow-2g','2g','3g'].includes(network?.effectiveType||'') ? 1 : 4;
   while(active<limit && waiters.length){active++;waiters.shift()!()}
  }
  async function slot<T>(work:()=>Promise<T>){
   await new Promise<void>(resolve=>{waiters.push(resolve);pump()});
   try{if(pause.current)throw new Error('Đã tạm dừng.');return await work()}finally{active--;pump()}
  }
  async function retry<T>(work:()=>Promise<T>):Promise<T>{
   for(let attempt=0;;attempt++){
    if(pause.current)throw new Error('Đã tạm dừng.');
    try{return await work()}catch(e:any){
     if(pause.current || attempt>=3 || (e.status>0 && e.status<500 && ![408,429].includes(e.status)))throw e;
     await new Promise(r=>setTimeout(r,500*2**attempt));
    }
   }
  }
  let cursor=0;
  const worker=async()=>{while(cursor<items.length&&!pause.current){const row=items[cursor++];if(row.status==='done')continue;update(row.id,{status:'uploading',error:''});let sessionId=row.sessionId||'';try{
   const durationPromise=durationOf(row.file),fingerprint=[row.file.name,row.file.size,row.file.lastModified].join(':');let resumeId='';try{resumeId=localStorage.getItem(storageKey(row))||''}catch{}
   if(target&&(await durationPromise)<=0)throw new Error('Không đọc được thời lượng. Hãy kiểm tra tệp audio hoặc chọn tệp khác.');
   const session=await retry(()=>api('admin/uploads',{storyId:story.id,
    ...(target?{replaceEpisodeId:target.id,mediaVersion:target.media_version,updated:target.updated}:{}),
    title:row.title.trim()||cleanEpisodeTitle(row.file.name),number:row.number,filename:row.file.name,size:row.file.size,fingerprint,resumeId:sessionId||resumeId},'POST',{signal:controller.current?.signal}));sessionId=session.id;update(row.id,{sessionId});try{localStorage.setItem(storageKey(row),session.id)}catch{}
   if(session.completedEpisodeId){try{localStorage.removeItem(storageKey(row))}catch{}update(row.id,{status:'done',loaded:row.file.size});successes++;continue}
   const parts=new Map<number,any>((session.parts||[]).map((p:any)=>[p.partNumber,p]));
   let loaded=0,next=1;const count=Math.ceil(row.file.size/session.chunkSize);
   update(row.id,{loaded});
   async function sendPart(){
    while(next<=count&&!pause.current){
     const part=next++,offset=(part-1)*session.chunkSize,blob=row.file.slice(offset,offset+session.chunkSize);
     await slot(async()=>{
      const original=await blob.arrayBuffer();
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',original)),v=>v.toString(16).padStart(2,'0')).join('');
      const saved=parts.get(part);
      // A reselected file can have identical metadata yet different bytes.
      if(!saved?.verified || saved.sha256!==digest){
       const result=await retry(()=>requestJSON('/api/admin/uploads/'+session.id+'?part='+part,{
        method:'PUT',headers:{'X-Audio-SHA256':digest},body:original
       },{signal:controller.current?.signal,timeoutMs:120000}));
       if(result.sha256!==digest)throw new Error('Máy chủ chưa xác nhận phần audio khớp file gốc.');
       parts.set(part,result);bytesDone.current+=blob.size;
       if(mounted.current)setSpeed(bytesDone.current/Math.max(1,(Date.now()-started.current)/1000));
      }
      loaded+=blob.size;update(row.id,{loaded});
     });
    }
   }
   const results=await Promise.allSettled([sendPart(),sendPart(),sendPart()]);const failed=results.find(x=>x.status==='rejected');if(failed?.status==='rejected')throw failed.reason;if(pause.current)throw new Error('Đã tạm dừng.');const duration=await durationPromise;const completed=await retry(()=>api('admin/uploads/'+session.id,{parts:[...parts.values()].sort((a,b)=>a.partNumber-b.partNumber),title:row.title.trim()||cleanEpisodeTitle(row.file.name),duration},'POST',{signal:controller.current?.signal,timeoutMs:60000}));try{localStorage.removeItem(storageKey(row))}catch{}update(row.id,{status:'done',loaded:row.file.size,verified:!!completed.integrityVerified});successes++;
  }catch(e:any){update(row.id,{sessionId,status:pause.current?'paused':'error',error:pause.current?'Đã giữ các phần đã tải. Bấm tiếp tục hoặc chọn lại đúng tệp này.':e.message})}}};
  try{await Promise.all([worker(),worker()]);await reload();
   if(replacement){
    if(successes){notify('Đã ghi đè audio của Tập '+target.number+'.');if(mounted.current)replacement.saved()}
    return;
   }
   if(mounted.current)setStatus(pause.current?'Đã tạm dừng. Các phần hoàn tất được giữ để tải tiếp.':'Đã hoàn tất hàng đợi.');if(successes){notify('Đã lưu '+successes+' tập audio.');}}catch(e:any){if(mounted.current)setStatus(e.message)}finally{if(mounted.current)setRunning(false);onBusy(false,owner.current);controller.current=null}
 }
 async function abandon(row:Item){if(row.sessionId&&!window.confirm('Hủy phiên tải và xóa các phần đã tải lên của “'+row.title+'”?'))return;if(row.sessionId)await api('admin/uploads/'+row.sessionId,undefined,'DELETE').catch(()=>{});try{localStorage.removeItem(storageKey(row))}catch{}setItems(old=>old.filter(x=>x.id!==row.id));await reload()}
 const total=items.reduce((n,x)=>n+x.file.size,0),loaded=items.reduce((n,x)=>n+x.loaded,0),hasStarted=items.some(x=>x.sessionId||x.status==='done');
 if(replacement){
  const row=items[0],done=row?.status==='done';
  async function cancel(){
   if(running)return;
   if(row?.sessionId&&!done){
    if(!window.confirm('Hủy phiên ghi đè và bỏ các phần đã tải lên?'))return;
    setRunning(true);
    try{
     await api('admin/uploads/'+row.sessionId,undefined,'DELETE');
     try{localStorage.removeItem(storageKey(row))}catch{}
    }catch(e:any){setStatus(e.message);return}
    finally{if(mounted.current)setRunning(false)}
   }
   replacement?.cancel();
  }
  return <section className="audio-replace" aria-label={'Ghi đè audio Tập '+target.number}>
   <strong>Ghi đè audio · {target.title||'Tập '+target.number}</strong>
   <p>Chỉ thay tệp âm thanh. Giữ nguyên số tập, tên, vị trí, nhãn và quyền nghe.</p>
   {!stale&&!done&&<label className="upload-drop">
    <Upload size={20}/><strong>{row?row.file.name:'Chọn tệp audio thay thế'}</strong>
    <span>{row?(row.file.size/1024/1024).toFixed(2)+' MB':'MP3 · M4A · WAV · OGG · AAC · FLAC · WebM · Tối đa 1 GB'}</span>
    <input aria-label={'Tệp thay thế cho Tập '+target.number} type="file" accept=".mp3,.m4a,.mp4,.wav,.ogg,.opus,.aac,.flac,.webm,audio/*"
     disabled={running||hasStarted} onChange={e=>{choose(e.target.files);e.target.value=''}}/>
   </label>}
   {row?.check?.warning&&<p className="source-warning">{row.check.warning}</p>}
   {row&&(running||hasStarted)&&<progress aria-label="Tiến độ ghi đè" max={total||1} value={loaded}/>}
   {row?.error&&<p className="form-error" role="alert">{row.error}</p>}
   {status&&<p role="status">{status}</p>}
   {done&&!running?<p role="status">Đã lưu tệp. Hãy tải lại trang để cập nhật danh sách.</p>:
    stale&&!running&&<p role="alert">Tập đã thay đổi. Hãy chọn lại tập trước khi ghi đè.</p>}
   <div className="button-row">
    {!done&&!stale&&<button type="button" className="button small" disabled={running||!row} onClick={upload}>
     {running?<Loader2 size={16} className="spin"/>:<Upload size={16}/>}
     {running?'Đang tải '+Math.round(100*loaded/(total||1))+'%':hasStarted?'Tiếp tục ghi đè':'Xác nhận ghi đè'}
    </button>}
    {running?<button type="button" className="button small secondary" onClick={()=>{pause.current=true;controller.current?.abort()}}><Pause size={15}/>Tạm dừng</button>:
     <button type="button" className="button small secondary" onClick={cancel}>{done?'Đóng':'Hủy ghi đè'}</button>}
   </div>
  </section>
 }
 return <section className="upload-panel panel" id="audio-upload"><div className="section-heading"><div><span className="eyebrow">TẢI AUDIO NHANH HƠN</span><h2>Tải nhiều tập cùng lúc</h2></div><span className="pill">Tối đa 1 GB / tệp</span></div><p className="muted">Tệp được lưu nguyên bản. Khi chọn MP3 hoặc WAV, trình duyệt sẽ kiểm tra vài đoạn ngắn nếu hỗ trợ. Nếu có cảnh báo, hãy nghe thử và ưu tiên xuất lại từ bản thu gốc. Khi mất kết nối, chọn lại đúng tệp để tải tiếp.</p>
 <label className="upload-drop"><Upload size={28}/><strong>Chọn một hoặc nhiều tệp audio</strong><span>MP3 · M4A · WAV · OGG · AAC · FLAC · WebM</span><input type="file" multiple accept=".mp3,.m4a,.mp4,.wav,.ogg,.opus,.aac,.flac,.webm,audio/*" disabled={running} onChange={e=>choose(e.target.files)}/></label>
 {items.length>0&&<><div className="upload-options"><label className="checkbox-row"><input type="checkbox" checked={infer} disabled={running||hasStarted} onChange={e=>{const value=e.target.checked;setInfer(value);setItems(old=>old.map((x,i)=>({...x,number:(value?numberFromTitle(x.file.name):null)||start+i})))}}/>Lấy số tập từ tên tệp nếu có</label><label className="number-field">Số bắt đầu dự phòng<input type="number" min={1} max={100000} value={start} disabled={running||hasStarted} onChange={e=>{const value=Number(e.target.value);setStart(value);setItems(old=>old.map((x,i)=>({...x,number:(infer?numberFromTitle(x.file.name):null)||value+i})))}}/></label><label className="search-box"><Search size={16}/><input aria-label="Tìm tệp tải lên" placeholder="Tìm trong hàng đợi…" value={query} onChange={e=>setQuery(e.target.value)}/></label></div><div className="upload-summary"><span>{Math.round(total?loaded/total*100:0)}% · {(loaded/1024/1024).toFixed(1)} / {(total/1024/1024).toFixed(1)} MB</span><strong>{running?(speed/1024/1024).toFixed(2)+' MB/s':items.filter(x=>x.status==='done').length+' / '+items.length+' tập đã lưu'}</strong><progress max={total||1} value={loaded}/></div>
 <div className="upload-queue">{items.map(row=>matches(query,row.file.name,row.title,row.number)?<div className="queue-item" key={row.id}><div className="queue-content"><strong><FileAudio size={14}/>{row.file.name}</strong>
 {row.check?.info&&<small className="source-info">{row.check.info}</small>}
 {row.check?.warning&&<p className="source-warning" role="status">{row.check.warning}</p>}
 <div className="queue-edit-fields"><label>Số tập<input aria-label={'Số tập cho '+row.file.name} type="number" min={1} max={100000} value={row.number} disabled={running||!!row.sessionId} onChange={e=>update(row.id,{number:Number(e.target.value)})}/></label><label>Tên tập<input aria-label={'Tên tập cho '+row.file.name} placeholder="Để trống để dùng tên tệp" value={row.title} maxLength={255} disabled={running||row.status==='done'} onChange={e=>update(row.id,{title:e.target.value})}/></label></div><small>{(row.file.size/1024/1024).toFixed(1)} MB · {row.status==='done'?(row.verified?'Đã lưu · Đã đối chiếu file gốc':'Đã lưu'):row.status==='uploading'?'Đang tải':row.status==='error'?'Cần thử lại':row.status==='paused'?'Tạm dừng':'Sẵn sàng'}</small>{row.error&&<p className="form-error">{row.error}</p>}{row.status==='uploading'&&<progress max={row.file.size} value={row.loaded}/>}</div>{row.status==='done'?<CheckCircle2 size={20}/>:<button aria-label={'Bỏ tệp '+row.file.name} className="icon-button" disabled={running} onClick={()=>abandon(row)}><X size={17}/></button>}</div>:null)}</div><div className="button-row"><button className="button" disabled={running||items.every(x=>x.status==='done')||items.some(x=>!Number.isInteger(x.number)||x.number<1||x.number>100000)} onClick={upload}>{running?<Loader2 size={17} className="spin"/>:<Upload size={17}/>} {running?'Đang tải song song…':hasStarted?'Tiếp tục tải':'Tải lên & lưu các tập'}</button>{running&&<button className="button secondary" onClick={()=>{pause.current=true;controller.current?.abort()}}><Pause size={16}/>Tạm dừng</button>}</div><p className="form-hint">Tên “Tập 1 (2820 - 2828)” tự rút gọn thành “Tập 1”. Có thể sửa tên và số tập trước khi tải.</p></>}
 {status&&<p className="upload-status" role="status">{status}</p>}{!running&&pending.filter(x=>x.story_id===story.id&&!items.some(i=>i.sessionId===x.id)).length>0&&<details><summary>Phiên tải đang dở</summary>{pending.filter(x=>x.story_id===story.id&&!items.some(i=>i.sessionId===x.id)).map(x=><div className="pending-upload" key={x.id}><span>{x.title} · số {x.number}</span><button className="text-button danger" onClick={async()=>{if(!window.confirm('Hủy phiên này và xóa các phần audio đã tải lên?'))return;await api('admin/uploads/'+x.id,undefined,'DELETE');await reload();notify('Đã hủy phiên tải dở.')}}>Hủy phiên</button></div>)}</details>}</section>
}
