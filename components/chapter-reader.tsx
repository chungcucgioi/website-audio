'use client';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,ArrowUp,BookOpen,ChevronLeft,ChevronRight,Loader2,Lock,Search,X} from 'lucide-react';
import {api} from './shared';
import {ReaderProgress} from '../lib/reader-progress';
import {capturePosition,restorePosition,type ReaderPosition} from '../lib/reader-position';
import {useReaderShortcuts} from '../hooks/use-reader-shortcuts';
import {chapterContentQuery,type ChapterSearchHit} from '../lib/chapter-reader';

type Chapter={id:string,story_id?:string,title:string,number:number,body:string,bytes:number};
type Reading={chapter:Chapter,previous:{id:string}|null,next:{id:string}|null,page:number,pages:number,start:number,end:number};
export default function ChapterReader({userId,story,chapterId,onClose,onChapter,shortcutsEnabled=true,hasMiniPlayer=false}:{userId:string,story:any,chapterId:string,onClose:()=>void,onChapter:(id:string)=>void,shortcutsEnabled?:boolean,hasMiniPlayer?:boolean}){
 const [reading,setReading]=useState<Reading|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[fontSize,setFontSize]=useState(19),[pageInput,setPageInput]=useState('1');
 const [query,setQuery]=useState(''),[term,setTerm]=useState(''),[hits,setHits]=useState<ChapterSearchHit[]>([]),[searching,setSearching]=useState(false),[searchError,setSearchError]=useState(''),[progress,setProgress]=useState(0),[paused,setPaused]=useState(false),[nextCursor,setNextCursor]=useState<number|null>(null),[batch,setBatch]=useState(0),[cursors,setCursors]=useState([0]),[selected,setSelected]=useState<ChapterSearchHit|null>(null);
 const [findFloating,setFindFloating]=useState(false);
 const [resultsOpen,setResultsOpen]=useState(false),[actionsVisible,setActionsVisible]=useState(false),[progressError,setProgressError]=useState('');
 const tracker=useRef<ReaderProgress|null>(null), currentPage=useRef<number|null>(null);
 const chapterBody=useRef<HTMLDivElement>(null), restoreTarget=useRef<ReaderPosition|null>(null);
 const currentFont=useRef(fontSize);currentFont.current=fontSize;
 const scrollTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 function flushPosition(){
  if(scrollTimer.current!==null){clearTimeout(scrollTimer.current);scrollTimer.current=null}
  if(currentPage.current!==null)tracker.current?.save({page:currentPage.current,bookmark:capturePosition(chapterBody.current,currentFont.current)});
 }
 function leavePage(){flushPosition();currentPage.current=null}
 const pointer=useRef<{x:number,y:number,moved:boolean}|null>(null);
 const findInput=useRef<HTMLInputElement>(null),findBar=useRef<HTMLElement>(null),readerTop=useRef<HTMLDivElement>(null);
 const request=useRef<AbortController|null>(null),searchRequest=useRef<AbortController|null>(null),lastRead=useRef<{page:number,at?:number}>({page:0});
 const heading=useRef<HTMLHeadingElement>(null),activeMark=useRef<HTMLElement>(null);
 async function read(page=0,at?:number,target:ReaderPosition|null=null){
  leavePage();restoreTarget.current=target;
  request.current?.abort();const controller=new AbortController();request.current=controller;lastRead.current={page,at};setLoading(true);setError('');
  try{
   const params=new URLSearchParams(at===undefined?{page:String(page)}:{at:String(at)});
   const data=await api('admin/chapters/'+encodeURIComponent(chapterId)+'?'+params,undefined,'GET',{signal:controller.signal});
   if(controller.signal.aborted)return;
   if(data.chapter.story_id&&data.chapter.story_id!==story.id)throw new Error('Chap này không thuộc truyện đang mở.');
   setReading(data);setPageInput(String(data.page+1));
  }catch(e:any){if(!controller.signal.aborted){setError(e.message);if(e.status===401||e.status===403){setReading(null);setHits([]);searchRequest.current?.abort();setSearching(false)}}}
  finally{if(!controller.signal.aborted)setLoading(false)}
 }
 async function openChapter(){
  const session=tracker.current;if(!session)return;
  leavePage();setLoading(true);setError('');
  try{
   const place=await session.open();if(tracker.current!==session)return;
   setProgressError('');setSelected(null);setFontSize(place.bookmark?.fontSize||19);
   await read(place.page,undefined,place.bookmark);
  }catch(e:any){if(tracker.current===session){setError(e.message);setLoading(false)}}
 }
 useEffect(()=>{
  const session=new ReaderProgress(userId,chapterId,msg=>{if(tracker.current===session)setProgressError(msg)});
  tracker.current=session;
  setReading(null);setActionsVisible(false);setFindFloating(false);setProgressError('');setSelected(null);setResultsOpen(false);setQuery('');setTerm('');setHits([]);setSearchError('');setSearching(false);setCursors([0]);setBatch(0);setNextCursor(null);void openChapter();
  const scroll=()=>{
   setActionsVisible(false);if(pointer.current)pointer.current.moved=true;
   if(currentPage.current!==null && scrollTimer.current===null)scrollTimer.current=setTimeout(flushPosition,450);
  };
  const hidden=()=>{if(document.hidden)flushPosition()};
  window.addEventListener('scroll',scroll,{passive:true});
  window.addEventListener('online',flushPosition);window.addEventListener('pagehide',flushPosition);
  window.addEventListener('nghe-leave-reader',leavePage);document.addEventListener('visibilitychange',hidden);
  return()=>{
   // Router transitions flush before resetting the window scroll and removing the page body.
   if(currentPage.current!==null && chapterBody.current)flushPosition();
   if(scrollTimer.current!==null)clearTimeout(scrollTimer.current);
   scrollTimer.current=null;currentPage.current=null;tracker.current=null;request.current?.abort();searchRequest.current?.abort();
   window.removeEventListener('scroll',scroll);window.removeEventListener('online',flushPosition);
   window.removeEventListener('pagehide',flushPosition);window.removeEventListener('nghe-leave-reader',leavePage);
   document.removeEventListener('visibilitychange',hidden);
  };
 },[chapterId,story.id,userId]);
 useLayoutEffect(()=>{if(!loading&&!error&&reading){
  if(selected&&activeMark.current){activeMark.current.scrollIntoView({block:'start',behavior:'instant'});activeMark.current.focus({preventScroll:true})}
  else{heading.current?.focus({preventScroll:true});restorePosition(chapterBody.current,restoreTarget.current)}
  currentPage.current=reading.page;flushPosition();
  const target=restoreTarget.current;
  if(!selected && target?.offset!=null && document.fonts?.status==='loading'){
   let active=true;
   const cancel=()=>{active=false};
   const events=['wheel','pointerdown','keydown','touchstart'];
   events.forEach(name=>window.addEventListener(name,cancel,{passive:true}));
   void document.fonts.ready.then(()=>{
    if(active && currentPage.current===reading.page){restorePosition(chapterBody.current,target);flushPosition()}
   });
   return ()=>{cancel();events.forEach(name=>window.removeEventListener(name,cancel))};
  }
 }},[reading,loading,error]);
 function focusFind(){
  setFindFloating(true);
  findInput.current?.focus({preventScroll:true});findInput.current?.select();
 }
 function backToTop(){
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({top:0,behavior:reduced?'auto':'smooth'});readerTop.current?.focus({preventScroll:true});
 }
 useReaderShortcuts({enabled:shortcutsEnabled,canTurn:!!reading&&!loading&&!error,page:reading?.page||0,pages:reading?.pages||1,turnPage,find:focusFind});
 async function searchFile(value:string,cursor=0,nextBatch=0,select:'first'|'last'='first'){
  searchRequest.current?.abort();if(!chapterContentQuery(value))return;
  const controller=new AbortController();searchRequest.current=controller;setTerm(value);setHits([]);setSelected(null);setResultsOpen(false);setSearching(true);setPaused(false);setSearchError('');setNextCursor(null);setBatch(nextBatch);setProgress(0);setNextCursor(cursor);
  if(nextBatch===0)setCursors([0]);
  const found:ChapterSearchHit[]=[];let next:number|null=cursor;
  try{
   do{
    const params=new URLSearchParams({q:value,cursor:String(next),limit:String(40-found.length)});
    const result=await api('admin/chapters/'+encodeURIComponent(chapterId)+'/search?'+params,undefined,'GET',{signal:controller.signal});
    if(controller.signal.aborted)return;
    found.push(...result.items);setHits([...found]);setProgress(Math.round(result.scannedBytes/result.totalBytes*100));next=result.nextCursor;setNextCursor(next);
   }while(next!==null&&found.length<40);
   if(found.length)jump(select==='last'?found[found.length-1]:found[0]);
  }catch(e:any){if(!controller.signal.aborted){setSearchError(e.message);if(e.status===401||e.status===403){setHits([]);setReading(null);request.current?.abort();setLoading(false);setError(e.message)}}}
  finally{if(!controller.signal.aborted)setSearching(false)}
 }
 function changeQuery(value:string){searchRequest.current?.abort();setSearching(false);setPaused(false);setQuery(value);setTerm('');setHits([]);setSelected(null);setSearchError('');setNextCursor(null);setBatch(0);setCursors([0])}
 function turnPage(page:number){setSelected(null);void read(page)}
 function jump(hit:ChapterSearchHit){setResultsOpen(false);findInput.current?.blur();setSelected(hit);void read(0,hit.offset)}
 const selectedIndex=hits.findIndex(hit=>hit.offset===selected?.offset);
 function nextResults(){if(nextCursor!==null){setCursors(old=>[...old.slice(0,batch+1),nextCursor]);void searchFile(term,nextCursor,batch+1)}}
 function moveMatch(direction:number){
  if(searching||loading||!hits.length)return;
  const index=selectedIndex<0?(direction>0?0:hits.length-1):selectedIndex+direction;
  if(index>=0&&index<hits.length)jump(hits[index]);
  else if(direction>0)nextResults();
  else if(batch>0)void searchFile(term,cursors[batch-1],batch-1,'last');
 }
 function body(){
  const text=reading?.chapter.body||'';if(!selected||!reading)return text;
  const bytes=new TextEncoder().encode(text),start=Math.max(0,selected.offset-(reading.start||0)),end=Math.min(bytes.length,selected.end-(reading.start||0));
  if(start>=end)return text;
  const decoder=new TextDecoder();return <>{decoder.decode(bytes.subarray(0,start))}<mark ref={activeMark} tabIndex={-1}>{decoder.decode(bytes.subarray(start,end))}</mark>{decoder.decode(bytes.subarray(end))}</>;
 }
 function pageControls(bottom=false){return reading&&reading.pages>1&&<nav className="chapter-page-controls" aria-label={bottom?'Chuyển phần cuối trang':'Phân trang văn bản'}><button className="button secondary small" disabled={loading||reading.page===0} aria-keyshortcuts="ArrowLeft" onClick={()=>turnPage(reading.page-1)}><ChevronLeft size={16}/>Phần trước</button>{bottom?<span>Phần {reading.page+1} / {reading.pages}</span>:<form onSubmit={e=>{e.preventDefault();const page=Number(pageInput);if(Number.isInteger(page)&&page>=1&&page<=reading.pages)turnPage(page-1)}}><label>Phần <input aria-label="Phần văn bản" type="number" min={1} max={reading.pages} value={pageInput} onChange={e=>setPageInput(e.target.value)}/> / {reading.pages}</label><button className="text-button" disabled={loading}>Đến</button></form>}<button className="button secondary small" disabled={loading||reading.page>=reading.pages-1} aria-keyshortcuts="ArrowRight" onClick={()=>turnPage(reading.page+1)}>Phần sau<ChevronRight size={16}/></button></nav>}
 return <section className={"reading-screen"+(hasMiniPlayer?" reader-with-audio":"")} aria-label="Không gian đọc Chap">
  <div className="reading-topbar" ref={readerTop} tabIndex={-1}><button className="text-button" aria-label="Đóng Chap" onClick={onClose}><ArrowLeft size={17}/>Danh sách Chap</button><button className="button secondary reader-find-open" onClick={focusFind}><Search size={17}/>Tìm trong file</button><span className="pill"><Lock size={13}/>Chỉ admin</span></div>
  <section ref={findBar} className={"reader-search panel reader-findbar"+(findFloating?" reader-find-floating":"")} onKeyDown={e=>{if(e.key==='Escape'){setFindFloating(false);findInput.current?.blur()}}} aria-label="Tìm nội dung trong file">
   <div className="reader-find-heading"><label htmlFor="chapter-content-find"><Search size={16}/>Tìm trong file</label><span className="reader-find-shortcut">Ctrl / ⌘ + F</span>{findFloating&&<button className="icon-button" aria-label="Đóng khung tìm kiếm" onClick={()=>setFindFloating(false)}><X size={18}/></button>}</div>
   <form aria-label="Tìm kiếm nội dung Chap" onSubmit={e=>{e.preventDefault();void searchFile(query.trim())}}><label className="search-box"><Search size={18}/><input ref={findInput} id="chapter-content-find" type="search" enterKeyHint="search" autoComplete="off" spellCheck={false} aria-label="Tìm kiếm toàn bộ file" placeholder="Nhập từ hoặc câu cần tìm…" value={query} maxLength={160} onChange={e=>changeQuery(e.target.value)}/>{query&&<button type="button" aria-label="Xóa tìm kiếm nội dung" onClick={()=>changeQuery('')}><X size={16}/></button>}</label><button className="button" disabled={!chapterContentQuery(query)||searching}>{searching?<Loader2 size={17} className="spin"/>:<Search size={17}/>}Tìm</button></form>
   {!term&&<p className="reader-search-hint">Tìm toàn bộ file, kể cả phần chưa mở. Nhập từ cần tìm rồi bấm Tìm.</p>}
   {hits.length>0&&<div className="reader-match-navigation" aria-label="Chuyển kết quả tìm kiếm"><span role="status">{selectedIndex>=0?selectedIndex+1:'—'} / {hits.length}{nextCursor!==null?'+':''} kết quả{batch>0?' · lượt '+(batch+1):''}</span><button type="button" className="icon-button" aria-label="Kết quả tìm kiếm trước" title="Kết quả trước" disabled={loading||searching||(selectedIndex<=0&&batch===0)} onClick={()=>moveMatch(-1)}><ChevronLeft size={20}/></button><button type="button" className="icon-button" aria-label="Kết quả tìm kiếm sau" title="Kết quả sau" disabled={loading||searching||(selectedIndex===hits.length-1&&nextCursor===null)} onClick={()=>moveMatch(1)}><ChevronRight size={20}/></button><button className="text-button" aria-expanded={resultsOpen} aria-controls="reader-search-results" onClick={()=>setResultsOpen(!resultsOpen)}>{resultsOpen?'Ẩn danh sách':'Xem kết quả'}</button></div>}
   {term&&(searching||paused||searchError||!hits.length)&&<div className="reader-search-status" role="status">{searching?<>Đang tìm… {progress}% · {hits.length} kết quả trong lượt này</>:paused?`Đã dừng tìm ở ${progress}% · ${hits.length} kết quả trong lượt này`:searchError?'Tìm kiếm chưa hoàn tất':hits.length?`${hits.length} kết quả${nextCursor!==null?' · còn nội dung để tìm tiếp':' · đã tìm đến cuối file'}`:batch?'Không còn kết quả nào.':'Không tìm thấy nội dung phù hợp.'}</div>}
   {searchError&&<p className="form-error" role="alert">{searchError} <button className="text-button" onClick={()=>searchFile(term,cursors[batch],batch)}>Thử lại</button></p>}
   {hits.length>0&&resultsOpen&&<ol id="reader-search-results" className="reader-search-results">{hits.map((hit,i)=><li key={hit.offset}><button aria-label={'Đến kết quả '+(batch*40+i+1)} aria-current={selected?.offset===hit.offset?'location':undefined} onClick={()=>jump(hit)}><span className="reader-result-number">{batch*40+i+1}</span><span>{hit.before&&'…'}{hit.before}<mark>{hit.match}</mark>{hit.after}{hit.after&&'…'}</span><ArrowRight size={16}/></button></li>)}</ol>}
   {term&&(searching||batch>0||nextCursor!==null)&&<div className="reader-search-paging"><button className="text-button" disabled={searching||batch===0} onClick={()=>searchFile(term,cursors[batch-1],batch-1)}>Kết quả trước</button>{searching?<button className="text-button" onClick={()=>{searchRequest.current?.abort();setSearching(false);setPaused(true)}}>Dừng tìm</button>:<span>Lượt {batch+1}</span>}<button className="text-button" disabled={searching||searchError!==''||nextCursor===null} onClick={nextResults}>Tìm tiếp trong file<ArrowRight size={15}/></button></div>}
  </section>
  <article className="panel chapter-reader" aria-label="Đọc Chap" aria-busy={loading}>
   <div className="chapter-reader-tools"><span className="eyebrow"><BookOpen size={15}/>KHÔNG GIAN ĐỌC</span><div className="button-row">{reading&&!loading&&<button className="text-button" onClick={()=>turnPage(0)}>Đọc từ đầu</button>}<button className="icon-button" aria-label="Giảm cỡ chữ" disabled={fontSize<=16} onClick={()=>setFontSize(n=>n-1)}>A−</button><span aria-label="Cỡ chữ">{fontSize}</span><button className="icon-button" aria-label="Tăng cỡ chữ" disabled={fontSize>=28} onClick={()=>setFontSize(n=>n+1)}>A+</button></div></div>
   {loading&&<p className="chapter-loading" role="status"><Loader2 className="spin" size={18}/>Đang mở Chap…</p>}
   {error&&<div className="chapter-error" role="alert">{error}<button className="text-button" onClick={()=>tracker.current?.ready?read(lastRead.current.page,lastRead.current.at,restoreTarget.current):openChapter()}>Thử lại</button></div>}
   {progressError&&<p className="form-error" role="status">{progressError} <button className="text-button" onClick={()=>tracker.current?.ready?flushPosition():openChapter()}>Thử lại</button></p>}
   {reading&&!loading&&!error&&<><header><span>CHƯƠNG {reading.chapter.number}</span><h1 ref={heading} tabIndex={-1}>{reading.chapter.title}</h1><p>{story.title}</p></header>{pageControls()}<p className="reader-keyboard-hint">Dùng phím <kbd>←</kbd> <kbd>→</kbd> để chuyển phần trước / sau.</p><div ref={chapterBody} className="chapter-body" style={{fontSize}} onPointerDown={e=>{pointer.current={x:e.clientX,y:e.clientY,moved:false}}} onPointerMove={e=>{const p=pointer.current;if(p&&Math.hypot(e.clientX-p.x,e.clientY-p.y)>8)p.moved=true}} onPointerCancel={()=>{pointer.current=null}} onClick={()=>{if(pointer.current&&!pointer.current.moved&&!window.getSelection?.()?.toString())setActionsVisible(v=>!v);pointer.current=null}}>{body()}</div>{pageControls(true)}<nav className="chapter-navigation" aria-label="Chuyển chương"><button className="button secondary" disabled={!reading.previous} onClick={()=>reading.previous&&onChapter(reading.previous.id)}><ArrowLeft size={16}/>Chương trước</button><button className="button secondary" disabled={!reading.next} onClick={()=>reading.next&&onChapter(reading.next.id)}>Chương sau<ArrowRight size={16}/></button></nav></>}
  </article>
  {actionsVisible&&<div className="reader-floating-actions"><button className="reader-float-find" aria-label="Tìm trong file đang đọc" title="Tìm trong file" onClick={focusFind}><Search size={21}/></button><button className="reader-back-top" aria-label="Lên đầu trang đọc" title="Lên đầu trang" onClick={backToTop}><ArrowUp size={22}/></button></div>}
 </section>
}
