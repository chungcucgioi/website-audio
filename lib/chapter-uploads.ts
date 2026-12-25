import {env} from 'cloudflare:workers';
import {MAX_CHAPTER_BYTES,CHAPTER_CHUNK_BYTES,analyzeChapterPart,validateChapterEdges,chapterSearchKey,chapterDigest} from './chapter-text';

export async function chapterUploadRoute(req:Request,ctx:any):Promise<Response|null>{
 const url=new URL(req.url),path=url.pathname.split('/').filter(Boolean);
 if(path[0]!=='api'||path[1]!=='admin'||path[2]!=='chapter-uploads')return null;
 const {required,json,str,uid}=ctx,fail:(s:string,status?:number)=>never=ctx.fail;
 await required(req,true);
 const db=env.DB!,bucket=env.BUCKET!,headers={'Cache-Control':'private, no-store','Vary':'Cookie'};
 const payload=async(row:any)=>({id:row.id,chunkSize:CHAPTER_CHUNK_BYTES,completedChapterId:row.completed_chapter_id,parts:(await db.prepare('SELECT part_number AS partNumber,bytes,sha256,etag FROM chapter_upload_parts WHERE upload_id=? ORDER BY part_number').bind(row.id).all()).results});
 if(path.length===3&&req.method==='POST'){
  const b=await req.json() as any,storyId=str(b.storyId,1,100),title=str(b.title,1,160),filename=str(b.filename,1,255),fingerprint=str(b.fingerprint,1,500),number=b.number,size=b.size;
  if(!Number.isSafeInteger(number)||number<1||number>100000)fail('Số chương phải từ 1 đến 100.000.');
  if(!Number.isSafeInteger(size)||size<1||size>MAX_CHAPTER_BYTES)fail('Mỗi tệp Chap tối đa 100 MB.',413);
  if(!/\.txt$/i.test(filename))fail('Chọn tệp .txt mã hóa UTF-8.');
  if(!await db.prepare('SELECT id FROM stories WHERE id=? AND archived=0').bind(storyId).first())fail('Không tìm thấy truyện.',404);
  const replaceId=b.replaceChapterId?str(b.replaceChapterId,1,100):null;
  const previous=await db.prepare('SELECT * FROM chapter_uploads WHERE story_id=? AND number=? AND fingerprint=? AND size=? AND title=? AND replace_chapter_id IS ? AND (completed_chapter_id IS NULL OR EXISTS(SELECT 1 FROM chapters c WHERE c.id=completed_chapter_id AND c.deleted=0)) ORDER BY created DESC LIMIT 1').bind(storyId,number,fingerprint,size,title,replaceId).first<any>();
  if(previous)return json(await payload(previous),200,headers);
  const target=replaceId?await db.prepare('SELECT * FROM chapters WHERE id=? AND story_id=? AND number=? AND deleted=0').bind(replaceId,storyId,number).first<any>():null;
  if(replaceId&&!target)fail('Chap ghi đè đã thay đổi hoặc bị xóa. Tải lại danh sách.',409);
  if(!target&&await db.prepare('SELECT id FROM chapters WHERE story_id=? AND number=? AND deleted=0').bind(storyId,number).first())fail('Số chương đã tồn tại. Đổi số chương trước khi tải.',409);
  if(await db.prepare('SELECT id FROM chapter_uploads WHERE story_id=? AND number=? AND completed_chapter_id IS NULL').bind(storyId,number).first())fail('Số chương đang có phiên tải dở. Chọn lại tệp cũ hoặc hủy phiên trước.',409);
  const id=uid(),key='chapters/'+id+'.txt',multipart=await bucket.createMultipartUpload(key,{httpMetadata:{contentType:'text/plain; charset=utf-8'}});
  try{const inserted=await db.prepare('INSERT INTO chapter_uploads(id,story_id,title,number,object_key,upload_id,size,fingerprint,replace_chapter_id,replace_object_key,created) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM stories WHERE id=? AND archived=0) AND (? IS NULL OR EXISTS(SELECT 1 FROM chapters WHERE id=? AND deleted=0 AND object_key=?))').bind(id,storyId,title,number,key,multipart.uploadId,size,fingerprint,target?.id||null,target?.object_key||null,Date.now(),storyId,target?.id||null,target?.id||null,target?.object_key||null).run();if(!inserted.meta.changes)fail('Chap hoặc truyện đã thay đổi.',409)}catch(e){await multipart.abort();fail('Số chương vừa được giữ bởi phiên tải khác. Hãy thử lại.',409)}
  return json({id,chunkSize:CHAPTER_CHUNK_BYTES,parts:[]},200,headers);
 }
 if(path.length===3&&req.method==='GET'){
  const storyId=str(url.searchParams.get('storyId'),1,100);
  const rows=await db.prepare('SELECT u.id,u.title,u.number,u.size FROM chapter_uploads u JOIN stories s ON s.id=u.story_id WHERE u.story_id=? AND s.archived=0 AND u.completed_chapter_id IS NULL ORDER BY u.created DESC LIMIT 100').bind(storyId).all();return json({items:rows.results},200,headers);
 }
 if(path.length!==4)fail('Không tìm thấy chức năng.',404);
 const upload=await db.prepare('SELECT u.* FROM chapter_uploads u JOIN stories s ON s.id=u.story_id WHERE u.id=? AND s.archived=0').bind(path[3]).first<any>();
 if(!upload)fail('Phiên tải không tồn tại hoặc truyện đã vào thùng rác.',404);
 if(req.method==='GET')return json(await payload(upload),200,headers);
 if(upload.completed_chapter_id){if(req.method==='POST')return json({ok:true,id:upload.completed_chapter_id},200,headers);fail('Phiên tải đã hoàn tất.',409)}
 const multipart=bucket.resumeMultipartUpload(upload.object_key,upload.upload_id);
 if(req.method==='DELETE'){
  // Delete the open receipt first: a concurrent finalizer can no longer insert its chapter.
  const removed=await db.prepare('DELETE FROM chapter_uploads WHERE id=? AND completed_chapter_id IS NULL').bind(upload.id).run();
  if(!removed.meta.changes)fail('Phiên tải đã hoàn tất. Hãy tải lại danh sách.',409);
  try{await multipart.abort()}catch{}await bucket.delete(upload.object_key);return json({ok:true},200,headers);
 }
 const count=Math.ceil(upload.size/CHAPTER_CHUNK_BYTES);
 if(req.method==='PUT'){
  const part=Number(url.searchParams.get('part'));
  if(!Number.isSafeInteger(part)||part<1||part>count)fail('Phần tải chưa hợp lệ.');
  const max=CHAPTER_CHUNK_BYTES;if(Number(req.headers.get('Content-Length'))>max)fail('Phần tải quá lớn.',413);
  const reader=req.body?.getReader();if(!reader)fail('Phần tải rỗng.');const chunks:Uint8Array[]=[];let size=0;
  try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();fail('Phần tải quá lớn.',413)}chunks.push(value)}}finally{reader.releaseLock()}
  const expected=Math.min(CHAPTER_CHUNK_BYTES,upload.size-(part-1)*CHAPTER_CHUNK_BYTES);
  if(size!==expected)fail('Dung lượng phần tải không đúng.');
  const data=new Uint8Array(size);let offset=0;for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.length}
  const digest=await chapterDigest(data.buffer),supplied=req.headers.get('X-Text-SHA256');
  if(supplied!==digest)fail('Phần text không khớp với file gốc. Hãy thử lại.',422);
  let edges:{nonblank:number,prefix:string,suffix:string};try{edges=analyzeChapterPart(data,part===1,part===count)}catch{fail('Tệp chưa đúng văn bản UTF-8. Hãy lưu lại dưới dạng UTF-8 rồi tải lên.')}
  // Claim the digest before writing R2 so two tabs cannot overwrite a part with different bytes.
  await db.prepare("INSERT INTO chapter_upload_parts(upload_id,part_number,etag,sha256,bytes,nonblank,prefix,suffix) VALUES(?,?,'',?,?,?,?,?) ON CONFLICT(upload_id,part_number) DO NOTHING").bind(upload.id,part,digest,size,edges.nonblank,edges.prefix,edges.suffix).run();
  const claimed=await db.prepare('SELECT etag,sha256,bytes FROM chapter_upload_parts WHERE upload_id=? AND part_number=?').bind(upload.id,part).first<any>();
  if(!claimed||claimed.sha256!==digest)fail('File đã thay đổi so với phiên tải trước. Hủy phiên cũ rồi chọn lại file.',409);
  if(claimed.etag)return json({partNumber:part,...claimed},200,headers);
  const result=await multipart.uploadPart(part,data);
  await db.prepare('UPDATE chapter_upload_parts SET etag=? WHERE upload_id=? AND part_number=? AND sha256=?').bind(result.etag,upload.id,part,digest).run();
  return json({...result,sha256:digest,bytes:size},200,headers);
 }
 if(req.method==='POST'){
  const parts=(await db.prepare('SELECT part_number AS partNumber,etag,bytes,nonblank,prefix,suffix FROM chapter_upload_parts WHERE upload_id=? ORDER BY part_number').bind(upload.id).all()).results as any[];
  if(parts.length!==count||parts.some((p,i)=>p.partNumber!==i+1||!p.etag)||parts.reduce((n,p)=>n+p.bytes,0)!==upload.size)fail('Chap chưa tải đầy đủ. Bấm tiếp tục tải.');
  let nonblank=false;try{nonblank=validateChapterEdges(parts)}catch{fail('Tệp chứa ký tự UTF-8 không hợp lệ tại chỗ nối phần tải.')}if(!nonblank)fail('Tệp chỉ có khoảng trắng, không có nội dung.');
  let object=await bucket.head(upload.object_key);
  if(!object){try{await multipart.complete(parts.map(({partNumber,etag})=>({partNumber,etag})))}catch(e){if(!await bucket.head(upload.object_key))throw e}object=await bucket.head(upload.object_key)}
  if(!object||object.size!==upload.size)fail('Dung lượng file đã lưu chưa khớp.');
  // Archive the exact previous version and install the new one in one D1 transaction.
  // The new chapter ID prevents old reading-progress requests from affecting the new file.
  const ops:D1PreparedStatement[]=[];
  if(upload.replace_chapter_id)ops.push(db.prepare('UPDATE chapters SET deleted=1 WHERE id=? AND object_key=? AND deleted=0 AND EXISTS(SELECT 1 FROM chapter_uploads WHERE id=? AND completed_chapter_id IS NULL) AND EXISTS(SELECT 1 FROM stories WHERE id=? AND archived=0)').bind(upload.replace_chapter_id,upload.replace_object_key,upload.id,upload.story_id));
  ops.push(db.prepare('INSERT INTO chapters(id,story_id,title,number,object_key,bytes,search_key,created) SELECT id,story_id,title,number,object_key,size,?,created FROM chapter_uploads WHERE id=? AND completed_chapter_id IS NULL AND EXISTS(SELECT 1 FROM stories WHERE id=? AND archived=0)'+(upload.replace_chapter_id?' AND changes()=1':'')+' ON CONFLICT(id) DO NOTHING').bind(chapterSearchKey(upload.number+' '+upload.title),upload.id,upload.story_id));
  ops.push(db.prepare('UPDATE chapter_uploads SET completed_chapter_id=id WHERE id=? AND EXISTS(SELECT 1 FROM chapters WHERE id=?)').bind(upload.id,upload.id));
  try{await db.batch(ops)}catch(e){if(await db.prepare('SELECT id FROM chapters WHERE story_id=? AND number=? AND deleted=0 AND id<>?').bind(upload.story_id,upload.number,upload.id).first())fail('Số chương đã tồn tại. Hủy phiên này và đổi số.',409);throw e}
  if(!await db.prepare('SELECT id FROM chapters WHERE id=? AND deleted=0').bind(upload.id).first()){if(!await db.prepare('SELECT id FROM chapter_uploads WHERE id=?').bind(upload.id).first())await bucket.delete(upload.object_key);fail('Chap đã thay đổi, phiên tải đã hủy hoặc truyện đã vào thùng rác.',409);}
  return json({ok:true,id:upload.id},200,headers);
 }
 fail('Phương thức không được hỗ trợ.',405);
}
