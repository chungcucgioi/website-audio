'use client';
import React,{useEffect,useRef,useState} from 'react';
import {Upload,FileText,X,CheckCircle2,Pause,Loader2} from 'lucide-react';
import {api} from './shared';
import {requestJSON} from '../lib/request-json';
import {chapterChunkBounds,chapterDigest,MAX_CHAPTER_BYTES} from '../lib/chapter-text';
type Item={id:string,file:File,title:string,number:number,status:string,loaded:number,sessionId?:string,error?:string};
export default function ChapterUploadPanel({story,nextNumber,onSaved,onBusy,replaceChapter,onCancel}:{story:any,nextNumber:number,onSaved:()=>void,onBusy:(b:boolean,owner?:string)=>void,replaceChapter?:{id:string,number:number,title:string},onCancel?:()=>void}){
 const [items,setItems]=useState<Item[]>([]),[running,setRunning]=useState(false),[message,setMessage]=useState(''),[pending,setPending]=useState<any[]>([]),[start,setStart]=useState(nextNumber||1);
 const owner=useRef('chap-upload-'+Math.random()),mounted=useRef(true),paused=useRef(false),controller=useRef<AbortController|null>(null),busy=useRef(false);
 const update=(id:string,patch:Partial<Item>)=>{if(mounted.current)setItems(old=>old.map(x=>x.id===id?{...x,...patch}:x))};
 async function refreshPending(){try{const r=await api('admin/chapter-uploads?storyId='+encodeURIComponent(story.id),undefined,'GET');if(mounted.current)setPending(r.items||[])}catch{}}
 useEffect(()=>{mounted.current=true;void refreshPending();const stop=()=>{paused.current=true;controller.current?.abort();onBusy(false,owner.current)};window.addEventListener('nghe-pause-uploads',stop);return()=>{mounted.current=false;stop();window.removeEventListener('nghe-pause-uploads',stop)}},[]);
 useEffect(()=>{if(!items.length)setStart(nextNumber||1)},[nextNumber,items.length]);
 function choose(files:FileList|null){
  const selected=Array.from(files||[]).sort((a,b)=>a.name.localeCompare(b.name,'vi',{numeric:true}));
  if(replaceChapter&&selected.length!==1){setMessage('Chọn một tệp để ghi đè Chap.');return}
  if(selected.length>100){setMessage('Chọn tối đa 100 tệp mỗi lượt.');return}
  const valid=selected.filter(f=>/\.txt$/i.test(f.name)&&f.size>0&&f.size<=MAX_CHAPTER_BYTES);
  const skipped=selected.length-valid.length;
  setItems(old=>{
   const known=new Set(old.map(x=>[x.file.name,x.file.size,x.file.lastModified].join(':'))),used=new Set(old.map(x=>x.number));let number=start;
   const added:Item[]=[];
   for(const file of valid){const fingerprint=[file.name,file.size,file.lastModified].join(':');if(known.has(fingerprint))continue;known.add(fingerprint);
    const match=/^(?:chương|chuong|chap(?:ter)?)\s*(\d+)/iu.exec(file.name.normalize('NFC'));while(used.has(number))number++;
    const n=match?Number(match[1]):number++;used.add(n);added.push({id:crypto.randomUUID(),file,title:replaceChapter?.title||file.name.replace(/\.txt$/i,'').slice(0,160),number:replaceChapter?.number||n,status:'pending',loaded:0});
   }
   return replaceChapter?added:[...old,...added];
  });setMessage(skipped?'Đã bỏ '+skipped+' tệp không phải .txt, rỗng hoặc vượt 100 MB.':'Đã thêm tệp vào hàng đợi. Kiểm tra tên và số chương trước khi tải.');
 }
 async function upload(){
  if(busy.current)return;
  if(new Set(items.map(x=>x.number)).size!==items.length){setMessage('Số chương trong hàng đợi đang trùng nhau. Sửa số trước khi tải.');return}
  busy.current=true;paused.current=false;controller.current=new AbortController();const signal=controller.current.signal;setRunning(true);onBusy(true,owner.current);setMessage('');
  const retry=async<T,>(work:()=>Promise<T>):Promise<T>=>{for(let n=0;;n++){if(signal.aborted)throw new DOMException('Paused','AbortError');try{return await work()}catch(e:any){if(signal.aborted||n>=3||(e.status&&e.status<500&&![408,429].includes(e.status)))throw e;await new Promise(resolve=>setTimeout(resolve,500*2**n))}}};
  let cursor=0,successes=0;
  const worker=async()=>{while(cursor<items.length&&!signal.aborted){const row=items[cursor++];if(row.status==='done')continue;update(row.id,{status:'uploading',error:''});let sessionId=row.sessionId;
   try{
    const session=await retry(()=>api('admin/chapter-uploads',{storyId:story.id,replaceChapterId:replaceChapter?.id,title:row.title.trim(),number:row.number,filename:row.file.name,size:row.file.size,fingerprint:[row.file.name,row.file.size,row.file.lastModified].join(':')},'POST',{signal}));sessionId=session.id;update(row.id,{sessionId});
    if(!session.completedChapterId){
     const bounds=await chapterChunkBounds(row.file,session.chunkSize),saved=new Map<number,any>(session.parts.map((p:any)=>[p.partNumber,p]));let loaded=0;
     for(let part=1;part<bounds.length;part++){
      if(signal.aborted)throw new DOMException('Paused','AbortError');
      const bytes=await row.file.slice(bounds[part-1],bounds[part]).arrayBuffer(),digest=await chapterDigest(bytes),old=saved.get(part);
      if(old&&old.sha256!==digest)throw Object.assign(new Error('File đã thay đổi. Hủy phiên tải dở rồi chọn lại file mới.'),{status:409});
      if(!old||!old.etag){const r=await retry(()=>requestJSON('/api/admin/chapter-uploads/'+session.id+'?part='+part,{method:'PUT',headers:{'X-Text-SHA256':digest},body:bytes},{signal,timeoutMs:120000}));if(r.sha256!==digest)throw new Error('Máy chủ chưa xác nhận phần text khớp file gốc.')}
      loaded+=bytes.byteLength;update(row.id,{loaded});
     }
     await retry(()=>api('admin/chapter-uploads/'+session.id,{},'POST',{signal,timeoutMs:60000}));
    }
    update(row.id,{status:'done',loaded:row.file.size,error:''});successes++;
   }catch(e:any){update(row.id,{sessionId,status:signal.aborted?'paused':'error',error:signal.aborted?'Đã giữ phần tải xong. Bấm tiếp tục hoặc chọn lại đúng file.':e.message})}
  }};
  try{await Promise.all([worker(),worker()]);if(mounted.current){setMessage(paused.current?'Đã tạm dừng. Phần tải xong được giữ trên máy chủ.':'Đã lưu '+successes+' Chap. Tệp lỗi vẫn ở hàng đợi để thử lại.');if(successes)onSaved();void refreshPending()}}
  finally{busy.current=false;if(mounted.current)setRunning(false);onBusy(false,owner.current);controller.current=null}
 }
 async function cancel(id:string){await api('admin/chapter-uploads/'+id,undefined,'DELETE');setItems(old=>old.map(x=>x.sessionId===id?{...x,sessionId:undefined,loaded:0,status:'pending',error:''}:x));await refreshPending()}
 async function remove(row:Item){if(row.sessionId&&!window.confirm("Hủy phiên và xóa phần chương đã tải lên?"))return;try{if(row.sessionId)await cancel(row.sessionId);setItems(old=>old.filter(x=>x.id!==row.id))}catch(e:any){setMessage(e.message)}}
 const total=items.reduce((n,x)=>n+x.file.size,0),loaded=items.reduce((n,x)=>n+x.loaded,0),hasStarted=items.some(x=>x.sessionId);
 return <section className="panel upload-panel chapter-bulk-upload"><div className="section-heading"><div><span className="eyebrow">THÊM VÀO BẢN THẢO</span><h2>{replaceChapter?'Ghi đè Chap '+replaceChapter.number:'Tải nhiều Chap cùng lúc'}</h2></div><span className="pill">100 MB / tệp</span></div><p className="muted">{replaceChapter?'Bản cũ chỉ chuyển vào Tệp đã xóa sau khi tải và kiểm tra xong bản mới. ' : ''}Chọn tệp .txt UTF-8. Mỗi tệp là một Chap. Tải đồng thời 2 tệp, giữ nguyên nội dung gốc. Chọn lại đúng file để nối phần tải dở.</p>
  <label className="upload-drop"><Upload size={28}/><strong>Chọn một hoặc nhiều file text</strong><span>.TXT · UTF-8 · Tối đa 100 MB mỗi file</span><input aria-label="Chọn tệp text cho Chap" type="file" multiple={!replaceChapter} accept=".txt,text/plain" disabled={running} onChange={e=>{choose(e.target.files);e.target.value=''}}/></label>
  {items.length>0&&<><div className="upload-options"><label className="number-field">Đánh số liên tiếp từ<input type="number" min={1} max={100000} aria-label="Số chương bắt đầu" value={start} disabled={running||hasStarted||!!replaceChapter} onChange={e=>{const value=Number(e.target.value);setStart(value);setItems(old=>old.map((x,i)=>({...x,number:value+i})))}}/></label><button className="text-button" disabled={running} onClick={()=>setItems(old=>old.filter(x=>x.status!=='done'))}>Ẩn tệp đã lưu</button></div>
  <div className="upload-summary"><span>{Math.round(total?loaded/total*100:0)}% · {(loaded/1024/1024).toFixed(1)} / {(total/1024/1024).toFixed(1)} MB</span><strong>{items.filter(x=>x.status==='done').length} / {items.length} Chap đã lưu</strong><progress max={total||1} value={loaded}/></div>
  <div className="upload-queue">{items.map(row=><div className="queue-item" key={row.id}><div className="queue-content"><strong><FileText size={14}/>{row.file.name}</strong><div className="queue-edit-fields"><label>Số chương<input aria-label={'Số chương cho '+row.file.name} type="number" min={1} max={100000} value={row.number} disabled={running||!!row.sessionId||!!replaceChapter} onChange={e=>update(row.id,{number:Number(e.target.value)})}/></label><label>Tên chương<input aria-label={'Tên chương cho '+row.file.name} value={row.title} maxLength={160} disabled={running||!!row.sessionId||!!replaceChapter} onChange={e=>update(row.id,{title:e.target.value})}/></label></div><small>{(row.file.size/1024/1024).toFixed(2)} MB · {row.status==='done'?'Đã lưu':row.status==='uploading'?'Đang tải '+Math.round(row.loaded/row.file.size*100)+'%':row.status==='error'?'Cần thử lại':row.status==='paused'?'Tạm dừng':'Sẵn sàng'}</small>{row.error&&<p className="form-error">{row.error}</p>}{row.status==='uploading'&&<progress max={row.file.size} value={row.loaded}/>}</div>{row.status==='done'?<CheckCircle2 size={20}/>:<button className="icon-button" aria-label={'Bỏ tệp '+row.file.name} disabled={running} onClick={()=>remove(row)}><X size={17}/></button>}</div>)}</div>
  <div className="button-row"><button className="button" disabled={running||items.every(x=>x.status==='done')||items.some(x=>!x.title.trim()||!Number.isInteger(x.number)||x.number<1||x.number>100000)} onClick={upload}>{running?<Loader2 className="spin" size={17}/>:<Upload size={17}/>} {running?'Đang tải Chap…':hasStarted?'Tiếp tục tải Chap':replaceChapter?'Tải lên & ghi đè Chap':'Tải lên & lưu các Chap'}</button>{running&&<button className="button secondary" onClick={()=>{paused.current=true;controller.current?.abort()}}><Pause size={16}/>Tạm dừng</button>}</div></>}
  {onCancel&&<button className="button secondary" disabled={running} onClick={onCancel}>Đóng ghi đè</button>}
  {message&&<p className="upload-status" role="status">{message}</p>}
  {!running&&pending.length>0&&<details><summary>Phiên tải Chap đang dở ({pending.length})</summary><p className="form-hint">Chọn lại file cũ để tiếp tục. Hủy phiên để giải phóng số chương hoặc đổi file.</p>{pending.map(row=><div className="pending-upload" key={row.id}><span>Chương {row.number} · {row.title}</span><button className="text-button danger" onClick={()=>window.confirm('Hủy phiên và xóa phần chương đã tải lên?')&&cancel(row.id).catch(e=>setMessage(e.message))}>Hủy phiên tải dở</button></div>)}</details>}
 </section>
}
