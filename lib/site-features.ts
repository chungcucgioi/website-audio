import {revision,catalogEvents} from './catalog-revision';
import {checkIdentity} from './account-identity';
import {coverMime} from './story-transfer';
import {publicationStatements} from './story-notifications';
import {env} from 'cloudflare:workers';
import {cleanEpisodeTitle,parseSegments} from './audio-utils';
const db=()=>env.DB!;
const bucket=()=>env.BUCKET!;
const keyOf=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase().replace(/\s+/g,' ').trim();
const chunkSize=8*1024*1024;
export function catalogMutation(req:Request){const p=new URL(req.url).pathname;if(['GET','HEAD'].includes(req.method))return false;if(/^\/api\/admin\/chapters\/[^/]+\/progress$/.test(p))return false;if(p.startsWith('/api/admin/uploads')||p.startsWith('/api/admin/chapter-uploads'))return req.method==='POST'&&p.split('/').length===5;return p.startsWith('/api/admin/')||p.startsWith('/api/account')||p==='/api/auth/register'}
function httpsURL(value:any,fail:any){if(value===''||value===null)return null;if(typeof value!=='string'||value.length>2048)fail('URL ảnh chưa hợp lệ.');try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password)throw new Error();return u.href}catch{fail('Dán đường dẫn ảnh bắt đầu bằng https://.')}}
export function safeImageURL(value:any,fail:any){return httpsURL(value,fail)}
export function publicAvatar(u:any){return u.avatar_key?'/api/avatars/'+u.id+'?v='+u.updated:u.avatar_url||null}
export async function imageBytes(req:Request,fail:any){if(Number(req.headers.get('Content-Length'))>8*1024*1024)fail('Ảnh tối đa 8 MB.');const bytes=new Uint8Array(await req.arrayBuffer());if(!bytes.length||bytes.length>8*1024*1024)fail('Ảnh tối đa 8 MB.');const mime=coverMime(bytes);if(!mime)fail('Chỉ hỗ trợ JPG, PNG hoặc WebP.');return {bytes,mime}}
export async function featureRoute(req:Request,ctx:any):Promise<Response|null>{
 const {json,fail,str,required,user,verify,passwordHash,uid}=ctx;
 const url=new URL(req.url),path=url.pathname.replace(/^\/api\//,'').split('/');
 if(path[0]==='comments'||(path[0]==='admin'&&path[1]==='comments'))fail('Không tìm thấy chức năng.',404);
 if(path[0]==='sync'&&req.method==='GET'){const v=await revision(),etag='"'+v+'"';return req.headers.get('If-None-Match')===etag?new Response(null,{status:304,headers:{ETag:etag,'Cache-Control':'no-store'}}):json({revision:v},200,{ETag:etag})}
 if(path[0]==='events'&&req.method==='GET')return catalogEvents(req);
 if(path[0]==='avatars'&&['GET','HEAD'].includes(req.method)){const u=await db().prepare('SELECT avatar_key FROM users WHERE id=? AND archived_at IS NULL').bind(path[1]).first<any>();if(!u?.avatar_key)fail('Không tìm thấy ảnh đại diện.',404);const o=await bucket().get(u.avatar_key);if(!o)fail('Không tìm thấy ảnh đại diện.',404);return new Response(req.method==='HEAD'?null:o!.body,{headers:{'Content-Type':o!.httpMetadata?.contentType||'image/jpeg','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'}})}
 if(path[0]==='account'){
  const u=await required(req);
  if(path[1]==='avatar'&&req.method==='PUT'){const {bytes,mime}=await imageBytes(req,fail),key='avatars/'+uid();await bucket().put(key,bytes,{httpMetadata:{contentType:mime}});try{const saved=await db().prepare('UPDATE users SET avatar_key=?,avatar_url=NULL,updated=? WHERE id=? AND archived_at IS NULL').bind(key,Date.now(),u.id).run();if(!saved.meta.changes)fail('Tài khoản không còn hoạt động.',401)}catch(e){await bucket().delete(key);throw e}if(u.avatar_key)await bucket().delete(u.avatar_key);return json({ok:true})}
  if(req.method==='PUT'&&path.length===1){const b=await req.json() as any;const fullName=str(b.fullName??u.full_name??'',0,100),phone=str(b.phone??u.phone??'',0,25),email=str(b.email??u.email??'',0,254).toLowerCase(),username=str(b.username??u.username,3,32).toLowerCase();if(phone&&!/^\+?[\d\s().-]{7,25}$/.test(phone))fail('Số điện thoại chưa hợp lệ.');if(!/^[a-z0-9_.-]{3,32}$/.test(username)||(username==='admin'&&u.id!=='administrator'))fail('Tên tài khoản chưa hợp lệ.');if(username!==u.username||email!==(u.email||'')){const saved=await db().prepare('SELECT password FROM users WHERE id=?').bind(u.id).first<any>();if(typeof b.current!=='string'||!await verify(b.current,saved.password))fail('Nhập mật khẩu hiện tại để đổi email hoặc tên tài khoản.',401)}
   if(username!==u.username||email!==(u.email||''))await checkIdentity(db(),username,email,fail,u);
   const avatarURL='avatarUrl'in b?httpsURL(b.avatarUrl,fail):u.avatar_url,key=b.removeImage||('avatarUrl'in b&&avatarURL)?null:u.avatar_key;const saved=await db().prepare('UPDATE OR IGNORE users SET full_name=?,phone=?,email=?,username=?,avatar_url=?,avatar_key=?,updated=? WHERE id=? AND archived_at IS NULL').bind(fullName,phone,email||null,username,b.removeImage?null:avatarURL,key,Date.now(),u.id).run();if(!saved.meta.changes)fail('Tên tài khoản hoặc email đã được sử dụng.',409);if(u.avatar_key&&!key)await bucket().delete(u.avatar_key);return json({ok:true})}
 }
 if(path[0]!=='admin')return null;
 if(!['genres','episodes','uploads'].includes(path[1])&&!(path[1]==='stories'&&path[3]==='order'))return null;
 await required(req,true);
 if(path[1]==='genres'&&['PUT','DELETE'].includes(req.method)){
  const key=decodeURIComponent(path[2]||''),old=await db().prepare('SELECT * FROM genres WHERE key=?').bind(key).first<any>();if(!old)fail('Không tìm thấy thể loại.',404);const b=await req.json() as any;
  const name=req.method==='PUT'?str(b.name,1,60).replace(/\s+/g,' '):null,newKey=name?keyOf(name):null;if(name?.includes(','))fail('Tên thể loại không được chứa dấu phẩy.');if(newKey&&newKey!==key&&await db().prepare('SELECT key FROM genres WHERE key=?').bind(newKey).first())fail('Thể loại đã tồn tại.',409);
  const replacement=req.method==='DELETE'&&b.replacement?await db().prepare('SELECT key,name FROM genres WHERE key=? AND key<>?').bind(keyOf(b.replacement),key).first<any>():null;if(b.replacement&&!replacement)fail('Thể loại thay thế không hợp lệ.');
  const stories=(await db().prepare('SELECT id,genre FROM stories').all()).results as any[];const changes:any[]=[];for(const story of stories){const values=story.genre.split(',').map((v:string)=>v.trim()).filter(Boolean);if(!values.some((v:string)=>keyOf(v)===key))continue;const next=values.flatMap((v:string)=>keyOf(v)===key?(name?[name]:replacement?[replacement.name]:[]):[v]);const unique=[...new Set(next)];if(!unique.length)fail('Có truyện chỉ dùng thể loại này. Chọn một thể loại thay thế trước khi xóa.',409);changes.push(db().prepare('UPDATE stories SET genre=?,updated=? WHERE id=?').bind(unique.join(', '),Date.now(),story.id))}
  await db().batch([...changes,...(name?[db().prepare('DELETE FROM genres WHERE key=?').bind(key),db().prepare('INSERT INTO genres(key,name) VALUES(?,?)').bind(newKey,name)]:[db().prepare('DELETE FROM genres WHERE key=?').bind(key)])]);return json({ok:true,name})
 }
 if(path[1]==='stories'&&path[3]==='order'&&req.method==='PUT'){
  const b=await req.json() as any;if(!['number','manual'].includes(b.mode))fail('Kiểu sắp xếp chưa hợp lệ.');const story=await db().prepare('SELECT id FROM stories WHERE id=? AND archived=0').bind(path[2]).first();if(!story)fail('Không tìm thấy truyện.',404);const ops:any[]=[];
  if(b.ids){const rows=(await db().prepare('SELECT id FROM episodes WHERE story_id=? AND deleted=0').bind(path[2]).all()).results.map((x:any)=>x.id),known=new Set(rows);if(!Array.isArray(b.ids)||new Set(b.ids).size!==rows.length||b.ids.length!==rows.length||b.ids.some((id:any)=>!known.has(id)))fail('Danh sách tập đã thay đổi. Cập nhật lại rồi kéo thả.',409);ops.push(db().prepare('WITH ordering AS (SELECT value AS id,CAST(key AS INTEGER)+1 AS position FROM json_each(?)) UPDATE episodes SET manual_order=ordering.position FROM ordering WHERE episodes.id=ordering.id AND episodes.story_id=? AND episodes.deleted=0').bind(JSON.stringify(b.ids),path[2]))}

  await db().batch([...ops,db().prepare('UPDATE stories SET episode_sort=?,updated=? WHERE id=?').bind(b.mode,Date.now(),path[2])]);return json({ok:true})
 }
 if(path[1]==='episodes'){
  if(path[2]==='merge'&&req.method==='POST')fail('Chức năng ghép tập đã dừng.',410);
  const e=await db().prepare('SELECT e.* FROM episodes e JOIN stories s ON s.id=e.story_id WHERE e.id=? AND s.archived=0').bind(path[2]).first<any>();if(!e)fail('Không tìm thấy tập.',404);
  if(req.method==='DELETE'){if(e.deleted)return json({ok:true});const now=Date.now();await db().prepare('UPDATE episodes SET deleted=1,updated=max(updated+1,?) WHERE id=? AND deleted=0').bind(now,e.id).run();return json({ok:true})}
  if(path[3]==='restore'&&req.method==='POST'){if(e.deleted!==1)fail('Tệp không thể khôi phục hoặc đang xóa vĩnh viễn.',409);const b=await req.json() as any,number=b.number??e.number;if(!Number.isInteger(number)||number<1||number>100000)fail('Số tập chưa hợp lệ.');if(await db().prepare('SELECT id FROM episodes WHERE story_id=? AND number=? AND deleted=0 AND id<>?').bind(e.story_id,number,e.id).first())fail('Số tập đã tồn tại. Chọn số tập khác để khôi phục.',409);const restored=await db().prepare('UPDATE episodes SET deleted=0,number=?,updated=max(updated+1,?) WHERE id=? AND deleted=1').bind(number,Date.now(),e.id).run();if(!restored.meta.changes)fail('Trạng thái tệp đã thay đổi.',409);return json({ok:true})}
  if(req.method==='PUT'&&!e.deleted){const b=await req.json() as any,title=b.title===undefined?e.title:cleanEpisodeTitle(str(b.title,1,255)),number=b.number??e.number;if(!Number.isInteger(number)||number<1||number>100000)fail('Số tập chưa hợp lệ.');if(b.isPublic!==undefined&&typeof b.isPublic!=='boolean')fail('Trạng thái mở tập chưa hợp lệ.');if(await db().prepare('SELECT id FROM episodes WHERE story_id=? AND number=? AND deleted=0 AND id<>?').bind(e.story_id,number,e.id).first())fail('Số tập đã tồn tại.',409);const duration=b.duration??e.duration;if(!Number.isFinite(duration)||duration<0||duration>365*86400)fail('Thời lượng chưa hợp lệ.');if(parseSegments(e).length&&duration!==e.duration)fail('Thời lượng tập ghép được tính từ các phần audio.');const now=Date.now(),isPublic=b.isPublic===undefined?e.is_public:b.isPublic?1:0;if(title===e.title&&number===e.number&&duration===e.duration&&isPublic===e.is_public)return json({ok:true});const result=await db().prepare('UPDATE episodes SET title=?,number=?,duration=?,is_public=?,updated=max(updated+1,?) WHERE id=? AND deleted=0 AND updated=? AND media_version=?').bind(title,number,duration,isPublic,now,e.id,e.updated,e.media_version).run();if(!result.meta.changes)fail('Tập đã thay đổi.',409);return json({ok:true})}
 }
 if(path[1]==='uploads')return uploadRoute(req,ctx,url,path);
 return null;
}
// Bounded container check in addition to browser metadata and part digests.
function audioHeader(bytes:Uint8Array,mime:string,size:number){
 if(bytes.length<12)return false;
 const tag=(offset:number,text:string)=>[...text].every((c,i)=>bytes[offset+i]===c.charCodeAt(0));
 switch(mime){
  case 'audio/wav':{
    if(!tag(0,'RIFF')||!tag(8,'WAVE'))return false;
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
    let format=false;
    for(let p=12;p+8<=bytes.length;){
      const length=view.getUint32(p+4,true);
      if(p+8+length>size)return false;
      if(tag(p,'fmt ')&&length>=16&&p+24<=bytes.length)format=view.getUint32(p+12,true)>0&&view.getUint32(p+16,true)>0;
      if(tag(p,'data'))return format&&length>0;
      p+=8+length+length%2;
    }
    return false;
  }
  case 'audio/mp4':return tag(4,'ftyp')&&size>24;
  case 'audio/flac':return tag(0,'fLaC')&&size>42;
  case 'audio/ogg':return tag(0,'OggS')&&size>27;
  case 'audio/webm':return tag(0,'\x1aE\xdf\xa3');
  case 'audio/aac':
  case 'audio/mpeg':{
    let p=0;
    if(tag(0,'ID3')){
      p=10+bytes.slice(6,10).reduce((n,b)=>128*n+(b&127),0);
      if(p+4>=size)return false;
      if(p+4>bytes.length)return true;
    }
    return bytes[p]===255&&(bytes[p+1]&224)===224&&(bytes[p+1]&24)!==8;
  }
  default:return false;
 }
}

async function uploadRoute(req:Request,ctx:any,url:URL,path:string[]){
 const {json,fail,str,uid}=ctx;
 const format:Record<string,string>={mp3:'audio/mpeg',m4a:'audio/mp4',mp4:'audio/mp4',wav:'audio/wav',ogg:'audio/ogg',opus:'audio/ogg',aac:'audio/aac',flac:'audio/flac',webm:'audio/webm'};
 const payload=async(row:any)=>({id:row.id,chunkSize,completedEpisodeId:row.completed_episode_id,parts:(await db().prepare('SELECT part_number AS partNumber,etag,sha256,verified FROM upload_parts WHERE upload_id=? ORDER BY part_number').bind(row.id).all()).results});
 if(path.length===2&&req.method==='POST'){
  const b=await req.json() as any,storyId=str(b.storyId),number=b.number;if(!await db().prepare('SELECT id FROM stories WHERE id=? AND archived=0').bind(storyId).first())fail('Không tìm thấy truyện.',404);if(!Number.isInteger(number)||number<1||number>100000)fail('Số tập chưa hợp lệ.');if(!Number.isInteger(b.size)||b.size<1||b.size>1024*1024*1024)fail('Audio tối đa 1 GB.');const ext=String(b.filename).split('.').pop()?.toLowerCase(),mime=format[ext||''];if(!mime)fail('Định dạng audio chưa được hỗ trợ.');const title=cleanEpisodeTitle(str(b.title||b.filename,1,255)),fingerprint=b.fingerprint?str(b.fingerprint,1,500):null;
  const target=b.replaceEpisodeId===undefined?null:str(b.replaceEpisodeId);
  const version=target?b.mediaVersion:null,updated=target?b.updated:null;
  if(target&&(!Number.isSafeInteger(version)||version<1||!Number.isSafeInteger(updated)||updated<0))
    fail('Cần tải lại danh sách để xác nhận phiên bản tập.',409);
  const matches=(old:any)=>old&&old.story_id===storyId&&old.number===number&&old.size===b.size&&
    old.fingerprint===fingerprint&&old.mime===mime&&old.replace_episode_id===target&&
    old.replace_version===version&&old.replace_updated===updated;
  if(b.resumeId){
    const old=await db().prepare('SELECT * FROM uploads WHERE id=?').bind(str(b.resumeId)).first<any>();
    if(matches(old))return json(await payload(old));
    if(target)fail('Phiên ghi đè không khớp tập hoặc tệp.',409);
  }
  const current=await db().prepare('SELECT id,updated,media_version FROM episodes WHERE story_id=? AND number=? AND deleted=0')
    .bind(storyId,number).first<any>();
  if(target){
    if(current?.id!==target||current.updated!==updated||current.media_version!==version)
      fail('Tập không còn khớp. Hãy tải lại danh sách.',409);
  }else if(current)fail('Số tập đã tồn tại. Vui lòng chọn số khác.',409);
  const reserved=await db().prepare('SELECT * FROM uploads WHERE story_id=? AND number=? AND completed_episode_id IS NULL').bind(storyId,number).first<any>();
  if(reserved){
    if(fingerprint&&matches(reserved))return json(await payload(reserved));
    fail('Số tập đang có phiên tải khác. Hoàn tất hoặc hủy phiên cũ trước.',409);
  }
  const id=uid(),key='audio/'+uid()+'.'+ext,multipart=await bucket().createMultipartUpload(key,{httpMetadata:{contentType:mime}});
  const duration=Number.isFinite(b.duration)?Math.max(0,b.duration):0;
  try{
    const created=await db().prepare(`INSERT OR IGNORE INTO uploads(id,story_id,title,number,object_key,upload_id,mime,size,duration,fingerprint,created,replace_episode_id,replace_version,replace_updated)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM stories WHERE id=? AND archived=0)
      AND (? IS NULL OR EXISTS(SELECT 1 FROM episodes WHERE id=? AND story_id=? AND number=? AND media_version=? AND updated=? AND deleted=0))`)
      .bind(id,storyId,title,number,key,multipart.uploadId,mime,b.size,duration,fingerprint,Date.now(),target,version,updated,
        storyId,target,target,storyId,number,version,updated).run();
    if(!created.meta.changes)fail('Tập hoặc phiên tải đã thay đổi.',409);
  }catch(e){await multipart.abort();throw e}
  return json({id,chunkSize,parts:[]})
 }
 const upload=await db().prepare('SELECT * FROM uploads WHERE id=?').bind(path[2]).first<any>();if(!upload)fail('Phiên tải không tồn tại.',404);
 if(req.method==='GET')return json(await payload(upload));
 if(upload.completed_episode_id){if(req.method==='POST'){const saved=await db().prepare('SELECT integrity_verified FROM episodes WHERE id=?').bind(upload.completed_episode_id).first<any>();return json({ok:true,id:upload.completed_episode_id,integrityVerified:!!saved?.integrity_verified})}fail('Phiên tải đã hoàn tất.',409)}
 // Old replacement sessions can still be cancelled and cleaned up, never committed.
 if(upload.replace_episode_id!==null&&(upload.replace_version==null||upload.replace_updated==null)&&req.method!=='DELETE')fail('Phiên thay audio cũ chỉ có thể hủy.',410);
 const multipart=bucket().resumeMultipartUpload(upload.object_key,upload.upload_id);
 if(req.method==='DELETE'){const removed=await db().prepare('DELETE FROM uploads WHERE id=? AND completed_episode_id IS NULL').bind(upload.id).run();if(!removed.meta.changes)fail('Phiên tải đã hoàn tất.',409);try{await multipart.abort()}catch{}await bucket().delete(upload.object_key);return json({ok:true})}
 if(req.method==='PUT'){const part=Number(url.searchParams.get('part')),count=Math.ceil(upload.size/chunkSize);if(!Number.isInteger(part)||part<1||part>count)fail('Phần tải chưa hợp lệ.');const expected=Math.min(chunkSize,upload.size-(part-1)*chunkSize),data=await req.arrayBuffer();if(data.byteLength!==expected)fail('Dung lượng phần tải không đúng.');const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join(''),expectedHash=req.headers.get('X-Audio-SHA256');if(upload.replace_episode_id&&!expectedHash)fail('Thiếu mã kiểm tra phần audio.',422);if(expectedHash&&(!/^[a-f0-9]{64}$/.test(expectedHash)||expectedHash!==digest))fail('Phần audio không khớp với file gốc. Hãy thử tải lại phần này.',422);const p=await multipart.uploadPart(part,data);await db().prepare('INSERT INTO upload_parts(upload_id,part_number,etag,sha256,verified) VALUES(?,?,?,?,?) ON CONFLICT(upload_id,part_number) DO UPDATE SET etag=excluded.etag,sha256=excluded.sha256,verified=excluded.verified').bind(upload.id,p.partNumber,p.etag,digest,expectedHash?1:0).run();return json({...p,sha256:digest,verified:!!expectedHash})}

 if(req.method==='POST'){
  if(!await db().prepare('SELECT id FROM stories WHERE id=? AND archived=0').bind(upload.story_id).first())fail('Truyện đã chuyển vào thùng rác.',409);const b=await req.json() as any;if(b.duration!==undefined&&(!Number.isFinite(b.duration)||b.duration<0||b.duration>365*86400))fail('Thời lượng chưa hợp lệ.');if(b.duration!==undefined)upload.duration=b.duration;if(b.title)upload.title=cleanEpisodeTitle(str(b.title,1,255));await db().prepare('UPDATE uploads SET duration=?,title=? WHERE id=?').bind(upload.duration,upload.title,upload.id).run();const count=Math.ceil(upload.size/chunkSize),parts=(await db().prepare('SELECT part_number AS partNumber,etag,sha256,verified FROM upload_parts WHERE upload_id=? ORDER BY part_number').bind(upload.id).all()).results as any[];if(parts.length!==count||parts.some((p,i)=>p.partNumber!==i+1))fail('Audio chưa tải đầy đủ.');if(b.parts&&(!Array.isArray(b.parts)||b.parts.length!==count||b.parts.some((p:any,i:number)=>p.partNumber!==parts[i].partNumber||p.etag!==parts[i].etag)))fail('Danh sách phần tải không hợp lệ.');
  const replace=upload.replace_episode_id;
  const integrity=parts.every(p=>p.verified===1&&/^[a-f0-9]{64}$/.test(p.sha256||''))?1:0;
  if(replace){
    if(!integrity||!b.parts||!(upload.duration>0&&upload.duration<=365*86400))fail('Thiếu phần xác minh hoặc thời lượng audio.',422);
    if(!await db().prepare(`SELECT id FROM episodes WHERE id=? AND story_id=? AND number=? AND deleted=0 AND media_version=? AND updated=?`)
      .bind(replace,upload.story_id,upload.number,upload.replace_version,upload.replace_updated).first())fail('Tập đích đã thay đổi.',409);
  }else if(await db().prepare('SELECT id FROM episodes WHERE story_id=? AND number=? AND deleted=0').bind(upload.story_id,upload.number).first())fail('Số tập đã tồn tại.',409);
  let object=await bucket().head(upload.object_key);
  if(!object){
    try{await multipart.complete(parts)}catch(err){
      if(!await bucket().head(upload.object_key))throw err;
    }
    object=await bucket().head(upload.object_key);
  }
  if(!object||object.size!==upload.size)fail('Audio chưa được tải đầy đủ.');
  if(replace){
    const head=await bucket().get(upload.object_key,{range:{offset:0,length:Math.min(upload.size,65536)}});
    if(!head||!audioHeader(new Uint8Array(await head.arrayBuffer()),upload.mime,upload.size))
      fail('Tệp mới không khớp định dạng audio.',422);
  }
  const id=replace||uid(),now=Date.now();
  // Match the still-pending upload inside the write. Cancelling and committing
  // cannot both win. Retain old R2 bytes, including all shared playlist sources.
  const pending=`EXISTS(SELECT 1 FROM uploads WHERE id=? AND completed_episode_id IS NULL)
    AND EXISTS(SELECT 1 FROM stories WHERE id=? AND archived=0)`;
  const save=replace?db().prepare(`UPDATE episodes SET object_key=?,segments='[]',duration=?,bytes=?,mime=?,
      media_version=media_version+1,updated=max(updated+1,?),integrity_verified=1,
      audio_activity=CASE WHEN published=1 THEN max(audio_activity+1,?) ELSE audio_activity END
      WHERE id=? AND story_id=? AND number=? AND deleted=0 AND media_version=? AND updated=? AND ${pending}`)
    .bind(upload.object_key,upload.duration,upload.size,upload.mime,now,now,id,upload.story_id,upload.number,
      upload.replace_version,upload.replace_updated,upload.id,upload.story_id)
    :db().prepare(`INSERT OR IGNORE INTO episodes(id,story_id,title,number,object_key,duration,bytes,mime,manual_order,created,updated,integrity_verified)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE ${pending}`)
      .bind(id,upload.story_id,upload.title,upload.number,upload.object_key,upload.duration,upload.size,upload.mime,upload.number,upload.created,now,integrity,upload.id,upload.story_id);
  const receipt=db().prepare(`UPDATE uploads SET completed_episode_id=? WHERE id=? AND completed_episode_id IS NULL
    AND EXISTS(SELECT 1 FROM episodes WHERE id=? AND object_key=? AND deleted=0)`).bind(id,upload.id,id,upload.object_key);
  const ops=[save,receipt,
    db().prepare('UPDATE stories SET demo=0 WHERE id=? AND EXISTS(SELECT 1 FROM uploads WHERE id=? AND completed_episode_id=?)')
      .bind(upload.story_id,upload.id,id)];
  if(replace){
    // A retry must not clamp progress for a subsequent version.
    ops.push(db().prepare(`UPDATE progress SET position=min(position,?),duration=?
      WHERE episode_id=? AND EXISTS(SELECT 1 FROM episodes WHERE id=? AND object_key=? AND duration=?)`)
      .bind(upload.duration,upload.duration,id,id,upload.object_key,upload.duration));
  }else ops.push(...publicationStatements(id,now));
  const [saved]=await db().batch(ops);
  if(!saved.meta.changes){
    const latest=await db().prepare('SELECT completed_episode_id FROM uploads WHERE id=?').bind(upload.id).first<any>();
    if(latest?.completed_episode_id)return json({ok:true,id:latest.completed_episode_id,integrityVerified:!!integrity});
    if(!latest)await bucket().delete(upload.object_key);
    fail('Tập hoặc phiên tải đã thay đổi. Tải lại danh sách.',409);
  }
  return json({ok:true,id,integrityVerified:!!integrity})
 }
 return null;
}
