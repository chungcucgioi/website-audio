import {env} from 'cloudflare:workers';
import {listenerTitle} from './audio-utils';
import {visibleSQL,visibleArgs} from './catalog-access';
const db=()=>env.DB!;
// These statements run in the same D1 transaction as publication. A nonzero
// activity survives hide, trash and restore. Only the first release can notify.
export function publicationStatements(id:string,now:number){
 const event=crypto.randomUUID();
 return [
  db().prepare(`INSERT OR IGNORE INTO story_events(id,story_id,episode_id,kind,title,dedupe,created)
    SELECT ?,story_id,id,'new',title,'release:'||id,? FROM episodes
    WHERE id=? AND published=1 AND deleted=0 AND bytes>0 AND audio_activity=0`).bind(event,now,id),
  db().prepare(`INSERT INTO publication_recipients(user_id,story_id,event_id)
    SELECT u.id,s.id,n.id FROM story_events n JOIN stories s ON s.id=n.story_id
    JOIN favorites f ON f.story_id=s.id JOIN users u ON u.id=f.user_id
    WHERE n.id=? AND s.archived=0 AND u.archived_at IS NULL
    AND (s.visibility='public' OR u.role='admin' OR EXISTS (
      SELECT 1 FROM story_viewers sv WHERE sv.story_id=s.id AND sv.user_id=u.id))`).bind(event),
  db().prepare(`UPDATE episodes SET audio_activity=? WHERE id=? AND published=1 AND deleted=0 AND bytes>0 AND audio_activity=0`).bind(now,id)
 ];
}

// Unfollowing cascades to recipients. Also enforce visibility at read time.
const scope=` FROM story_events n JOIN stories s ON s.id=n.story_id
 JOIN episodes e ON e.id=n.episode_id AND e.story_id=s.id
 JOIN publication_recipients f ON f.event_id=n.id AND f.user_id=?
 LEFT JOIN notification_reads r ON r.event_id=n.id AND r.user_id=f.user_id
 WHERE n.kind='new' AND s.archived=0 AND e.deleted=0 AND e.published=1 AND `+visibleSQL();
export async function unreadNotifications(user:any){if(!user)return 0;const x=await db().prepare('SELECT count(*) AS total'+scope+' AND r.event_id IS NULL').bind(user.id,...visibleArgs(user)).first<any>();return x?.total||0}
export async function notificationRoute(req:Request,ctx:any):Promise<Response|null>{
 const url=new URL(req.url),path=url.pathname.split('/').slice(2);if(path[0]!=='notifications')return null;const u=await ctx.required(req);
 if(req.method==='GET'){
  const query=String(url.searchParams.get('q')||'').slice(0,200),search=query?' AND (n.title LIKE ? OR s.title LIKE ?)':'',searchArgs=query?['%'+query+'%','%'+query+'%']:[];
  const before=Number(url.searchParams.get('before')||Date.now()+1),beforeId=url.searchParams.get('beforeId')||'\uffff';if(!Number.isFinite(before))ctx.fail('Mốc thông báo chưa hợp lệ.');
  const rows=(await db().prepare('SELECT n.id,n.story_id,n.episode_id,n.kind,n.title,n.created,s.title AS story_title,s.color,s.art,s.cover_key,s.cover_url,s.updated,e.number,e.deleted,r.created AS read_at'+scope+search+' AND (n.created<? OR (n.created=? AND n.id<?)) ORDER BY n.created DESC,n.id DESC LIMIT 41').bind(u.id,...visibleArgs(u),...searchArgs,before,before,beforeId).all()).results as any[];
  const items=rows.slice(0,40).map(x=>({...x,title:listenerTitle(x),cover_key:undefined,cover_url:x.cover_key?'/api/covers/'+x.story_id+'?v='+x.updated:x.cover_url,episode_id:x.deleted?null:x.episode_id})),last=items[items.length-1];return ctx.json({items,unread:await unreadNotifications(u),next:rows.length>40&&last?{before:last.created,beforeId:last.id}:null})
 }
 if(req.method==='POST'&&path[1]==='read-all'){
  const b=await req.json() as any,until=Math.min(Number(b.until)||Date.now(),Date.now());const rows=(await db().prepare('SELECT n.id'+scope+' AND n.created<=? AND r.event_id IS NULL').bind(u.id,...visibleArgs(u),until).all()).results as any[];
  for(let start=0;start<rows.length;start+=80)await db().batch(rows.slice(start,start+80).map(n=>db().prepare('INSERT OR IGNORE INTO notification_reads(user_id,event_id,created) VALUES(?,?,?)').bind(u.id,n.id,Date.now())));return ctx.json({ok:true})
 }
 if(req.method==='POST'&&path[1]){const n=await db().prepare('SELECT n.id'+scope+' AND n.id=?').bind(u.id,...visibleArgs(u),path[1]).first();if(!n)ctx.fail('Không tìm thấy thông báo.',404);await db().prepare('INSERT OR IGNORE INTO notification_reads(user_id,event_id,created) VALUES(?,?,?)').bind(u.id,path[1],Date.now()).run();return ctx.json({ok:true})}
 return ctx.json({error:'Không tìm thấy chức năng.'},404);
}
