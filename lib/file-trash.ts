import {env} from 'cloudflare:workers';
import {chapterSearchKey} from './chapter-text';
import {parseSegments} from './audio-utils';
import {audioBatchSize, type AudioAction, type AudioTarget} from './audio-trash';

/** Keep a purge tombstone until R2 cleanup succeeds, so failed deletion can be retried. */
export async function fileTrashRoute(req:Request,ctx:any):Promise<Response|null>{
 const pathname=new URL(req.url).pathname;
 const access=pathname==='/api/admin/audio-unlock'?'unlock':pathname==='/api/admin/audio-lock'?'lock':null;
 if(access||pathname==='/api/admin/audio-trash'){
  await ctx.required(req,true);
  if(req.method!==(access?'PUT':'DELETE'))ctx.fail('Phương thức không hợp lệ.',405);
  return bulkAudio(req,ctx,access);
 }
 const path=pathname.split('/').filter(Boolean);
 const chapter=path[2]==='chapters',audio=path[2]==='episodes';
 if(path[0]!=='api'||path[1]!=='admin'||(!chapter&&!audio)||!path[3])return null;
 const action=path[4]||'';
 if(!(chapter&&((!action&&req.method==='DELETE')||(action==='restore'&&req.method==='POST')))&&!(action==='purge'&&req.method==='DELETE'))return null;
 await ctx.required(req,true);
 const {json,fail}=ctx,db=env.DB!,table=chapter?'chapters':'episodes',id=path[3];
 const row=await db.prepare(`SELECT f.* FROM ${table} f JOIN stories s ON s.id=f.story_id WHERE f.id=? AND s.archived=0`).bind(id).first<any>();
 if(!row)fail('Không tìm thấy tệp.',404);
 if(!action){await db.prepare('UPDATE chapters SET deleted=1 WHERE id=? AND deleted=0').bind(id).run();return json({ok:true})}
 const b=await req.json() as any;
 if(action==='restore'){
  const number=b.number??row.number;
  if(!Number.isSafeInteger(number)||number<1||number>100000)fail('Số chương chưa hợp lệ.');
  if(row.deleted!==1)fail('Tệp không thể khôi phục hoặc đang xóa vĩnh viễn.',409);
  try{const result=await db.prepare('UPDATE chapters SET deleted=0,number=?,search_key=? WHERE id=? AND deleted=1').bind(number,chapterSearchKey(number+' '+row.title),id).run();if(!result.meta.changes)fail('Trạng thái tệp đã thay đổi.',409)}catch(e:any){if(e.status)throw e;fail('Số chương đã tồn tại. Chọn số khác để khôi phục.',409)}
  return json({ok:true});
 }
 if(b.confirm!==id)fail('Cần xác nhận xóa vĩnh viễn tệp.');
 if(!row.deleted)fail('Chuyển tệp vào mục đã xóa trước.',409);
 const marked=await db.prepare(`UPDATE ${table} SET deleted=2 WHERE id=? AND deleted IN (1,2) RETURNING id`).bind(id).first();
 if(!marked)fail('Trạng thái tệp đã thay đổi. Hãy tải lại danh sách.',409);
 await cleanMarkedFiles(chapter,row.story_id,[id]);
 return json({ok:true});
}

async function bulkAudio(req:Request,ctx:any,access:'unlock'|'lock'|null){
 const {fail,json}=ctx, db=env.DB!;
 const body=await req.json().catch(()=>null) as any;
 const storyId=ctx.str(body?.storyId), action:AudioAction=body?.action;
 const targets:AudioTarget[]=body?.episodes;
 if((access?action!==access:action!=='trash'&&action!=='purge')||body.confirm!==action+':'+storyId)
  fail('Cần xác nhận đúng bộ truyện và thao tác.');
 if(!Array.isArray(targets)||!targets.length||targets.length>audioBatchSize[action]||
    targets.some(t=>!t||typeof t.id!=='string'||!t.id.trim()||t.id.length>300||
      !Number.isSafeInteger(t.updated)||t.updated<0)||new Set(targets.map(t=>t.id)).size!==targets.length)
  fail('Danh sách tập không hợp lệ.');

 // Only change a complete, unchanged batch. Newly uploaded episodes are never
 // included, and a restore or an overwrite invalidates an older confirmation.
 const purge=action==='purge',unlock=action==='unlock',lock=action==='lock';
 const snapshot=JSON.stringify(targets.map(t=>[t.id,t.updated]));
 const eligible=`WITH eligible AS MATERIALIZED (
   SELECT e.id,e.story_id,e.title FROM json_each(?) t
   CROSS JOIN episodes e ON e.id=json_extract(t.value,'$[0]') AND e.updated=json_extract(t.value,'$[1]')
   JOIN stories s ON s.id=e.story_id AND s.archived=0
   WHERE e.story_id=? AND e.deleted ${purge?'IN (1,2)':unlock?'=0 AND e.is_public=0':lock?'=0 AND e.is_public=1':'=0'}
 )`;
 const guard='(SELECT count(*) FROM eligible)=?';
 const where=`WHERE id IN (SELECT id FROM eligible) AND ${guard}`;
 const conflict=()=>fail('Danh sách audio đã thay đổi. Hãy kiểm tra lại các tập còn lại.',409);
 if(!purge){
  // Access changes preserve publication, story visibility and individual grants.
  const changes=unlock?'is_public=1':lock?'is_public=0':'deleted=1';
  const now=Date.now();
  const changed=await db.prepare(`${eligible} UPDATE episodes SET ${changes},updated=max(updated+1,?) ${where}`)
    .bind(snapshot,storyId,now,targets.length).run();
  if(changed.meta.changes!==targets.length)conflict();
 }else{
  const marked=await db.prepare(`${eligible} UPDATE episodes SET deleted=2 ${where} RETURNING id`)
    .bind(snapshot,storyId,targets.length).all<{id:string}>();
  if(marked.results.length!==targets.length)conflict();
  await cleanMarkedFiles(false,storyId,marked.results.map(r=>r.id));
 }
 return json({ok:true,count:targets.length});
}

/** Single and bulk purges share the same reference and retry rules. */
async function cleanMarkedFiles(chapter:boolean,storyId:string,ids:string[]){
 const db=env.DB!,bucket=env.BUCKET!,table=chapter?'chapters':'episodes';
 const uploads=chapter?'chapter_uploads':'uploads',completed=chapter?'completed_chapter_id':'completed_episode_id',replace=chapter?'replace_chapter_id':'replace_episode_id';
 const selected='(SELECT value FROM json_each(?))', idsJson=JSON.stringify(ids);
 const marked=`story_id=? AND deleted=2 AND id IN ${selected}`;
 const receiptScope=`story_id=? AND (${completed} IN ${selected} OR ${replace} IN ${selected})`;
 const rows=(await db.prepare(`SELECT object_key${chapter?'':',segments'} FROM ${table} WHERE ${marked}`)
  .bind(storyId,idsJson).all()).results;
 if(!rows.length)return;
 const receipts=(await db.prepare(`SELECT object_key,upload_id,${completed} FROM ${uploads} WHERE ${receiptScope}`)
  .bind(storyId,idsJson,idsJson).all()).results as any[];
 const candidates=new Set<string>();
 for(const row of rows){
  candidates.add(row.object_key as string);
  if(!chapter)for(const part of parseSegments(row))candidates.add(part.object_key);
 }
 for(const receipt of receipts){
  candidates.add(receipt.object_key);
  if(!receipt[completed]){try{await bucket.resumeMultipartUpload(receipt.object_key,receipt.upload_id).abort()}catch{}}
 }
 await removeUnreferencedFiles(chapter,candidates);
 await db.batch([
  db.prepare(`DELETE FROM ${uploads} WHERE ${receiptScope}`).bind(storyId,idsJson,idsJson),
  ...(chapter?[]:[db.prepare(`DELETE FROM story_events WHERE story_id=? AND episode_id IN ${selected}`).bind(storyId,idsJson)]),
  db.prepare(`DELETE FROM ${table} WHERE ${marked}`).bind(storyId,idsJson)
 ]);
}

// Completed upload receipts can point to previous audio versions. When a
// whole story is purged, only references outside that story need protection.
export async function removeUnreferencedFiles(chapter:boolean,candidates:Set<string>,purgingStory?:string){
 const db=env.DB!,bucket=env.BUCKET!,table=chapter?'chapters':'episodes';
 // Keep bytes referenced by live or recoverable files, including merged audio.
 // Filter in D1 instead of downloading the whole catalogue for each batch.
 const keys=[...candidates].filter(k=>k&&!/^(demo|composite|drive):/.test(k));
 for(let i=0;i<keys.length;i+=1000){
  const chunk=keys.slice(i,i+1000);
  const segmentRefs=chapter?'':`UNION SELECT json_extract(part.value,'$.object_key') AS object_key
    FROM episodes e, json_each(e.segments) part
    WHERE e.deleted<>2 AND (?2 IS NULL OR e.story_id<>?2) AND e.segments<>'[]' AND json_extract(part.value,'$.object_key') IN (SELECT value FROM candidates)`;
  const used=await db.prepare(`WITH candidates AS (SELECT value FROM json_each(?))
    SELECT object_key FROM ${table} WHERE deleted<>2 AND (?2 IS NULL OR story_id<>?2) AND object_key IN (SELECT value FROM candidates)
    ${segmentRefs}`).bind(JSON.stringify(chunk),purgingStory??null).all<{object_key:string}>();
  const retained=new Set(used.results.map(r=>r.object_key));
  const unused=chunk.filter(k=>!retained.has(k));
  if(unused.length)await bucket.delete(unused);
 }
}
