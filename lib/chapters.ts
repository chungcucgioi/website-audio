import {validPosition} from './reader-position';
import {env} from 'cloudflare:workers';
import {CHAPTER_PAGE_BYTES,previousUtf8Boundary} from './chapter-text';
import {CHAPTER_LINE_LOOKBACK,CHAPTER_SEARCH_BYTES,CHAPTER_SEARCH_OVERLAP,chapterPageBoundary,chapterContentQuery,chapterSearchHits} from './chapter-reader';

// Retain the small single-request API for older open tabs. The new uploader uses 8 MB parts.
const LEGACY_UPLOAD_BYTES=2*1024*1024;
const searchKey=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase().trim();

/** Chap has no public route. Every request is authorized before looking up metadata or R2. */
export async function chapterRoute(req:Request,ctx:any):Promise<Response|null>{
 const url=new URL(req.url),path=url.pathname.split('/').filter(Boolean);
 if(path[0]!=='api'||path[1]!=='admin'||path[2]!=='chapters')return null;
 const {required,json,str,uid}=ctx;
 const fail:(message:string,status?:number)=>never=ctx.fail;
 const user=await required(req,true);
 const db=env.DB!,bucket=env.BUCKET!;
 const headers={'Cache-Control':'private, no-store','Vary':'Cookie','Cross-Origin-Resource-Policy':'same-origin'};

 if(path.length===5&&path[4]==='progress'){
  const chapter=await db.prepare('SELECT c.bytes FROM chapters c JOIN stories s ON s.id=c.story_id WHERE c.id=? AND c.deleted=0 AND s.archived=0').bind(path[3]).first<any>();
  if(!chapter)fail('Không tìm thấy Chap.',404);
  if(req.method==='GET'){
   const row=await db.prepare('SELECT page,bookmark,revision,updated FROM reading_progress WHERE user_id=? AND chapter_id=?').bind(user.id,path[3]).first<any>();
   return json({progress:row?{...row,bookmark:row.bookmark?JSON.parse(row.bookmark):null}:null},200,headers);
  }
  if(req.method!=='PUT')fail('Phương thức không được hỗ trợ.',405);
  const b=await req.json() as any;
  if(!Number.isSafeInteger(b.page)||b.page<0||b.page>=Math.max(1,Math.ceil(chapter.bytes/CHAPTER_PAGE_BYTES))||!Number.isSafeInteger(b.revision)||b.revision<0)fail('Trang đọc chưa hợp lệ.');
  if(b.bookmark!=null&&!validPosition(b.bookmark))fail('Vị trí trong trang chưa hợp lệ.');
  const bookmark=b.bookmark?JSON.stringify({offset:b.bookmark.offset,top:b.bookmark.top,scrollY:b.bookmark.scrollY,fontSize:b.bookmark.fontSize}):null;
  const updated=b.revision===0
   ?await db.prepare('INSERT INTO reading_progress(user_id,chapter_id,page,bookmark,revision,updated) VALUES(?,?,?,?,1,?) ON CONFLICT DO NOTHING RETURNING revision').bind(user.id,path[3],b.page,bookmark,Date.now()).first<any>()
   :await db.prepare('UPDATE reading_progress SET page=?,bookmark=?,revision=revision+1,updated=? WHERE user_id=? AND chapter_id=? AND revision=? RETURNING revision').bind(b.page,bookmark,Date.now(),user.id,path[3],b.revision).first<any>();
  if(!updated)fail('Vị trí đọc đã được cập nhật ở trang khác. Mở lại Chap để đồng bộ.',409);
  return json({ok:true,revision:updated.revision},200,headers);
 }
 const isSearch=path.length===5&&path[4]==='search';
 if((path.length===4||isSearch)&&['GET','HEAD'].includes(req.method)){
  const row=await db.prepare('SELECT c.* FROM chapters c JOIN stories s ON s.id=c.story_id WHERE c.id=? AND c.deleted=0 AND s.archived=0').bind(path[3]).first<any>();
  if(!row)fail('Không tìm thấy Chap.',404);
  if(req.method==='HEAD')return new Response(null,{headers});
  if(isSearch){
   const q=str(url.searchParams.get('q')||'',1,160),cursor=Number(url.searchParams.get('cursor')||0),limit=Number(url.searchParams.get('limit')||40);
   if(!chapterContentQuery(q))fail('Nhập nội dung cần tìm.',400);
   if(!Number.isSafeInteger(cursor)||cursor<0||cursor>=row.bytes||!Number.isSafeInteger(limit)||limit<1||limit>40)fail('Vị trí tìm kiếm chưa hợp lệ.',400);
   const offset=Math.max(0,cursor-3),end=Math.min(row.bytes,cursor+CHAPTER_SEARCH_BYTES+CHAPTER_SEARCH_OVERLAP+3);
   const object=await bucket.get(row.object_key,{range:{offset,length:end-offset}});if(!object)fail('Không tìm thấy nội dung Chap.',404);
   const bytes=new Uint8Array(await object.arrayBuffer());let start=cursor-offset;while(start<bytes.length&&(bytes[start]&0xc0)===0x80)start++;
   const stop=previousUtf8Boundary(bytes,Math.min(bytes.length,cursor+CHAPTER_SEARCH_BYTES-offset));
   const decodedEnd=previousUtf8Boundary(bytes,bytes.length-(end<row.bytes?3:0));
   const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes.subarray(start,decodedEnd));
   const items=chapterSearchHits(text,q,offset+start,offset+stop,limit);
   const next=items.length===limit?items[items.length-1].end:offset+stop;
   return json({items,nextCursor:next<row.bytes?next:null,scannedBytes:Math.min(next,row.bytes),totalBytes:row.bytes},200,headers);
  }
  const pages=Math.max(1,Math.ceil(row.bytes/CHAPTER_PAGE_BYTES));let page=Number(url.searchParams.get('page')||0);
  const at=url.searchParams.has('at')?Number(url.searchParams.get('at')):null;
  if(at!==null){if(!Number.isSafeInteger(at)||at<0||at>=row.bytes)fail('Vị trí đọc chưa hợp lệ.',400);page=Math.floor(at/CHAPTER_PAGE_BYTES)}
  if(!Number.isSafeInteger(page)||page<0||page>=pages)fail('Phần văn bản chưa hợp lệ.',400);
  async function readPage(n:number){
   const offset=Math.max(0,n*CHAPTER_PAGE_BYTES-CHAPTER_LINE_LOOKBACK-3),end=Math.min(row.bytes,(n+1)*CHAPTER_PAGE_BYTES+3);
   const object=await bucket.get(row.object_key,{range:{offset,length:end-offset}});if(!object)fail('Không tìm thấy nội dung Chap.',404);
   const bytes=new Uint8Array(await object.arrayBuffer());
   const start=n===0?0:chapterPageBoundary(bytes,n*CHAPTER_PAGE_BYTES-offset);
   const stop=n===pages-1?bytes.length:chapterPageBoundary(bytes,(n+1)*CHAPTER_PAGE_BYTES-offset);
   const body=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes.subarray(start,stop));
   return {body,start:offset+start,end:offset+stop};
  }
  let content=await readPage(page);
  if(at!==null&&at>=content.end&&page<pages-1){page++;content=await readPage(page)}
  const [previous,next]=await db.batch([
   db.prepare('SELECT id,number,title FROM chapters WHERE story_id=? AND deleted=0 AND number<? ORDER BY number DESC LIMIT 1').bind(row.story_id,row.number),
   db.prepare('SELECT id,number,title FROM chapters WHERE story_id=? AND deleted=0 AND number>? ORDER BY number ASC LIMIT 1').bind(row.story_id,row.number)
  ]);
  return json({chapter:{id:row.id,story_id:row.story_id,title:row.title,number:row.number,body:content.body,bytes:row.bytes},page,pages,start:content.start,end:content.end,previous:previous.results[0]||null,next:next.results[0]||null},200,headers);
 }
 if(path.length!==3)fail('Không tìm thấy chức năng.',404);
 const storyId=str(url.searchParams.get('storyId'),1,100);
 if(!await db.prepare('SELECT id FROM stories WHERE id=? AND archived=0').bind(storyId).first())fail('Không tìm thấy truyện.',404);
 if(req.method==='GET'){
  const q=searchKey(str(url.searchParams.get('q')||'',0,160)),page=Number(url.searchParams.get('page')||0),order=url.searchParams.get('order')==='desc'?'DESC':'ASC';
  if(!Number.isSafeInteger(page)||page<0||page>100000)fail('Trang chưa hợp lệ.');
  const trash=url.searchParams.get('deleted')==='1';
  const where='story_id=? AND '+(trash?'deleted>0':'deleted=0')+' AND instr(search_key,?)>0';
  const results=await db.batch([
   db.prepare('SELECT id,title,number,bytes,created,deleted FROM chapters WHERE '+where+' ORDER BY number '+order+' LIMIT 50 OFFSET ?').bind(storyId,q,page*50),
   db.prepare('SELECT count(*) AS total FROM chapters WHERE '+where).bind(storyId,q),
   db.prepare('SELECT coalesce(max(number),0)+1 AS nextNumber FROM chapters WHERE story_id=?').bind(storyId)
  ]);
  return json({items:results[0].results,total:(results[1].results[0] as any).total,nextNumber:(results[2].results[0] as any).nextNumber,page},200,headers);
 }
 if(req.method==='POST'){
  const title=str(url.searchParams.get('title'),1,160),name=str(url.searchParams.get('filename'),1,255),number=Number(url.searchParams.get('number'));
  if(!Number.isSafeInteger(number)||number<1||number>100000)fail('Số chương phải từ 1 đến 100.000.');
  if(!/\.txt$/i.test(name)||!/^text\/plain(?:;|$)/i.test(req.headers.get('Content-Type')||''))fail('Chọn tệp .txt mã hóa UTF-8.');
  if(Number(req.headers.get('Content-Length'))>LEGACY_UPLOAD_BYTES)fail('Mỗi tệp Chap tối đa 2 MB.',413);
  const reader=req.body?.getReader();if(!reader)fail('Tệp không có nội dung.');
  const chunks:Uint8Array[]=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>LEGACY_UPLOAD_BYTES){await reader.cancel();fail('Mỗi tệp Chap tối đa 2 MB.',413)}chunks.push(value)}}finally{reader.releaseLock()}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
  let body='';try{body=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{fail('Tệp chưa đúng UTF-8. Hãy lưu lại dưới dạng UTF-8 rồi tải lên.')}
  if(!body.trim()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(body))fail('Tệp cần chứa văn bản thuần, không rỗng.');
  if(await db.prepare('SELECT id FROM chapters WHERE story_id=? AND number=? AND deleted=0').bind(storyId,number).first())fail('Số chương này đã tồn tại. Hãy chọn số khác.',409);
  if(await db.prepare('SELECT id FROM chapter_uploads WHERE story_id=? AND number=? AND completed_chapter_id IS NULL').bind(storyId,number).first())fail('Số chương đang có phiên tải dở.',409);
  const id=uid(),key='chapters/'+id+'.txt';
  await bucket.put(key,bytes,{httpMetadata:{contentType:'text/plain; charset=utf-8'}});
  try{await db.prepare('INSERT INTO chapters(id,story_id,title,number,object_key,bytes,search_key,created) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM stories WHERE id=? AND archived=0)').bind(id,storyId,title,number,key,size,searchKey(number+' '+title),Date.now(),storyId).run();
   if(!await db.prepare('SELECT id FROM chapters WHERE id=?').bind(id).first())fail('Truyện đã được chuyển vào thùng rác.',409);
  }catch(e:any){await bucket.delete(key);if(await db.prepare('SELECT id FROM chapters WHERE story_id=? AND number=? AND deleted=0').bind(storyId,number).first())fail('Số chương này đã tồn tại. Hãy chọn số khác.',409);throw e}
  return json({ok:true,id},201,headers);
 }
 fail('Phương thức không được hỗ trợ.',405);
 return null;
}
