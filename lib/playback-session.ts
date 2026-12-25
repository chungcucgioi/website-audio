import {membershipFor} from './membership';
import {env} from 'cloudflare:workers';

/** All ownership and progress decisions use the primary D1 connection. No replica/cache. */
export async function playbackRoute(req:Request,ctx:any):Promise<Response|null>{
 const url=new URL(req.url),path=url.pathname;
 if(!['/api/playback','/api/playback/claim','/api/progress'].includes(path))return null;
 const {required,json,fail,episode,allowed}=ctx,u=await required(req),db=env.DB!;
 const progress=(id:string)=>db.prepare('SELECT p.*,e.media_version FROM progress p JOIN episodes e ON e.id=p.episode_id WHERE p.user_id=? AND p.episode_id=?').bind(u.id,id);
 const owner=()=>db.prepare('SELECT epoch,token,sequence FROM playback_ownership WHERE user_id=?').bind(u.id);
 if(path==='/api/playback'&&req.method==='GET'){
  const id=url.searchParams.get('episodeId');
  if(id){const e=await episode(id);if(!await allowed(u,e))fail('Bạn chưa được cấp quyền.',403)}
  const result=await db.batch(id?[owner(),progress(id)]:[owner()]);
  const state=result[0].results[0] as any;
  return json({epoch:state?.epoch||0,owns:!!state&&state.token===url.searchParams.get('token'),sequence:state?.sequence||0,progress:result[1]?.results[0]||null});
 }
 if(req.method!=='POST')fail('Phương thức không được hỗ trợ.',405);
 const b=await req.json() as any;
 if(typeof b.token!=='string'||!/^[-a-z0-9]{20,80}$/i.test(b.token))fail('Phiên phát chưa hợp lệ. Hãy tải lại trang.',409);
 if(path==='/api/playback/claim'){
  if(!Number.isSafeInteger(b.expectedEpoch)||b.expectedEpoch<0)fail('Phiên phát chưa hợp lệ.');
  const e=await episode(b.episodeId);if(!await allowed(u,e))fail('Bạn chưa được cấp quyền.',403);
  // Compare-and-swap also fences late/duplicated claim requests. A retried token is idempotent.
  const result=await db.batch([
   db.prepare('INSERT INTO playback_ownership(user_id,token,epoch,sequence,updated) SELECT ?,?,1,0,? WHERE ?=0 OR EXISTS(SELECT 1 FROM playback_ownership WHERE user_id=?) ON CONFLICT(user_id) DO UPDATE SET token=excluded.token,epoch=playback_ownership.epoch+1,sequence=0,updated=excluded.updated WHERE playback_ownership.epoch=? AND playback_ownership.token<>excluded.token').bind(u.id,b.token,Date.now(),b.expectedEpoch,u.id,b.expectedEpoch),
   owner(),b.followStory===true?db.prepare('SELECT p.*,e.media_version FROM progress p JOIN episodes e ON e.id=p.episode_id JOIN stories s ON s.id=e.story_id WHERE p.user_id=? AND e.story_id=? AND e.deleted=0 AND s.archived=0 AND e.published=1 AND e.bytes>0 AND (?=1 OR e.is_public=1 OR EXISTS(SELECT 1 FROM grants g WHERE g.user_id=? AND g.story_id=e.story_id AND (g.episode_id IS NULL OR g.episode_id=e.id))) ORDER BY p.playback_epoch DESC,p.sequence DESC,p.updated DESC LIMIT 1').bind(u.id,e.story_id,u.role==='admin'||u.all_access||await membershipFor(u)?1:0,u.id):progress(e.id)
  ]);
  const state=result[1].results[0] as any;
  if(state?.token!==b.token)fail('Quyền phát đã chuyển sang phiên mới hơn. Nhấn Play để tiếp tục tại đây.',409);
  return json({token:b.token,epoch:state.epoch,sequence:state.sequence,progress:result[2].results[0]||null});
 }
 const e=await episode(b.episodeId);if(!await allowed(u,e))fail('Bạn chưa được cấp quyền.',403);
 if(!Number.isSafeInteger(b.epoch)||b.epoch<1||!Number.isSafeInteger(b.sequence)||b.sequence<1)fail('Thứ tự lưu tiến độ chưa hợp lệ.');
 if(!Number.isFinite(b.position)||!Number.isFinite(b.duration)||b.position<0||b.duration<=0||b.position>b.duration+1||b.duration>365*86400)fail('Vị trí nghe không hợp lệ.');
 if(b.mediaVersion!==e.media_version)fail('Audio đã thay đổi. Hãy tải lại tập.',409);
 const now=Date.now();
 // One transaction: an obsolete owner or lower sequence cannot write ANY episode.
 const guard='EXISTS(SELECT 1 FROM playback_ownership WHERE user_id=? AND token=? AND epoch=? AND sequence<?)';
 const result=await db.batch([
  db.prepare('INSERT INTO progress(user_id,episode_id,position,duration,updated,playback_epoch,sequence) SELECT ?,?,?,?,?,?,? WHERE '+guard+' AND EXISTS(SELECT 1 FROM episodes WHERE id=? AND media_version=? AND deleted=0) ON CONFLICT(user_id,episode_id) DO UPDATE SET position=excluded.position,duration=excluded.duration,updated=excluded.updated,playback_epoch=excluded.playback_epoch,sequence=excluded.sequence').bind(u.id,e.id,b.position,b.duration,now,b.epoch,b.sequence,u.id,b.token,b.epoch,b.sequence,e.id,b.mediaVersion),
  db.prepare('UPDATE playback_ownership SET sequence=?,updated=? WHERE user_id=? AND token=? AND epoch=? AND sequence<? RETURNING sequence').bind(b.sequence,now,u.id,b.token,b.epoch,b.sequence),
  owner(),progress(e.id)
 ]);
 const state=result[2].results[0] as any;
 if(state?.token!==b.token||state?.epoch!==b.epoch)fail('Audio đang được phát ở phiên khác.',409);
 return json({ok:true,accepted:(result[0].meta.changes||0)>0,progress:result[3].results[0]||null});
}
