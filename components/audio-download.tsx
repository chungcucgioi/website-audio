'use client';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Download} from 'lucide-react';

type Episode={id:string,number:number,title:string,media_version:number,segments?:unknown[]};
type Selection={story:{title:string,id:string},episodes:Episode[],allSelected:boolean};
type DirectoryPicker=()=>Promise<FileSystemDirectoryHandle>;
type Entry={label:string,href:string};

function safeName(value:string){
  return Array.from(value.replace(/[\\/:*?"<>|\x00-\x1f]/g,' ').replace(/\s+/g,' ')).slice(0,52).join('').trim();
}
export function audioFiles({episodes,story}:Selection):Entry[]{
  return episodes.flatMap(e=>Array.from({length:e.segments?.length||1},(_,i)=>{
    const label='Tập '+e.number+(e.segments?.length?' · phần '+(i+1):'')+(e.title==='Tập '+e.number?'':' – '+e.title);
    const params=new URLSearchParams({part:String(i),story:story.id,version:String(e.media_version)});
    return {label,href:'/api/admin/originals/'+encodeURIComponent(e.id)+'?'+params};
  }));
}

// Native file streams keep memory bounded even for a large multipart story.
export async function saveOriginal(file:Entry,folder:FileSystemDirectoryHandle,signal:AbortSignal){
  const result=await fetch(file.href,{signal,cache:'no-store',credentials:'same-origin',redirect:'error'});
  const name=result.headers.get('Content-Disposition')||'';
  const suffix=name.match(/\.([a-z0-9]{2,5})$/i);
  if(result.status!==200||!result.body||!suffix){
    await result.body?.cancel();
    throw new Error(result.status===409?'Audio đã thay đổi. Tải lại danh sách.':'Không tải được bản gốc.');
  }
  const handle=await folder.getFileHandle(safeName(file.label)+'.'+suffix[1],{create:true});
  const output=await handle.createWritable();
  await result.body.pipeTo(output,{signal});
}

export default function AudioDownload({selection,busy,setBusy,onClose}:{
  selection:Selection,busy:boolean,setBusy:(value:boolean)=>void,onClose:()=>void
}){
  const files=useMemo(()=>audioFiles(selection),[selection]);
  const picker=typeof window!=='undefined'&&(window as Window & {showDirectoryPicker?:DirectoryPicker}).showDirectoryPicker;
  const [direct,setDirect]=useState(!picker);
  const [done,setDone]=useState(0),[error,setError]=useState('');
  const running=useRef<AbortController|null>(null);
  const folder=useRef<FileSystemDirectoryHandle|null>(null);
  useEffect(()=>()=>running.current?.abort(),[]);
  const total=files.length;
  async function run(){
    if(busy||running.current||done===total)return;
    const controller=new AbortController();
    const {signal}=controller;
    running.current=controller;
    setBusy(true);setError('');
    let i=done;
    try{
      if(!direct&&picker&&!folder.current){
        const parent=await picker.call(window);
        const name='Audio - '+safeName(selection.story.title)+' - '+crypto.randomUUID().slice(0,8);
        folder.current=await parent.getDirectoryHandle(name,{create:true});
      }
      for(;i<total;i++){
        signal.throwIfAborted();
        if(direct){
          // Browsers without directory access manage downloads and duplicate names themselves.
          const link=document.createElement('a');
          link.href=files[i].href;link.download='';
          document.body.appendChild(link);link.click();link.remove();
        }else await saveOriginal(files[i],folder.current!,signal);
        setDone(i+1);
        if(direct&&i+1<total)await new Promise(resolve=>setTimeout(resolve,1100));
      }
    }catch(e:any){
      if(e.name!=='AbortError')setError(folder.current||direct?
        'Đã dừng ở '+files[i].label+'. '+e.message:'Không thể ghi vào thư mục này. Chọn thư mục khác hoặc tải bằng trình duyệt.');
    }finally{
      setBusy(false);running.current=null;
    }
  }
  return <div className="bulk-audio-dialog audio-download">
    <span className="modal-logo"><Download size={25}/></span>
    <h2>{selection.allSelected?'Tải tất cả bản gốc':'Tải các bản gốc đã chọn'}</h2>
    <p><strong>{selection.story.title}</strong></p>
    <p>{selection.episodes.length} tập · {total} tệp{selection.allSelected?' trên mọi trang':''}. {direct?
      'Cho phép trình duyệt tải nhiều tệp. Kiểm tra các tệp đã lưu trong danh sách tải xuống.':
      'Chọn nơi lưu. Mỗi truyện sẽ có một thư mục mới, giữ nguyên chất lượng audio.'}</p>
    <progress aria-label="Tiến độ tải bản gốc" value={done} max={total}/>
    <p role="status">{direct?'Đã gửi yêu cầu tải ':'Đã lưu '}{done}/{total} tệp{busy&&done<total?' · '+files[done].label:''}</p>
    {error&&<p role="alert" className="form-error">{error}</p>}
    {direct&&<details><summary>Liên kết tải từng tệp nếu trình duyệt chặn</summary>
      <div className="original-files">{files.map(file=><a key={file.href} href={file.href} download>{file.label}</a>)}</div>
    </details>}
    {!busy&&!direct&&!done&&<button className="text-button" onClick={()=>{setError('');setDirect(true)}}>Tải bằng trình duyệt</button>}
    <div className="button-row modal-actions">
      {busy?<button className="button secondary" onClick={()=>running.current?.abort()}>Dừng tải</button>:
        <><button className="button secondary" onClick={onClose}>Đóng</button>
        {done<total&&<button className="button" onClick={run}>{done?'Tiếp tục tải':direct?'Bắt đầu tải':'Chọn thư mục và tải'}</button>}</>}
    </div>
  </div>;
}
