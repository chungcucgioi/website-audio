import {ownerLogin,ownerRoute,checkApproval} from '../../../lib/owner-security';
import {googleClient,googleRoute} from '../../../lib/google-login';
import {boundedPayload} from '../../../lib/traffic-guard';
import {storyView} from '../../../lib/story-views';
import {communityRoute} from '../../../lib/community';
import {adminPeople} from '../../../lib/manual-membership';
import {membershipRoute,serverCallback,membershipFor,membershipSource,included,plan} from '../../../lib/membership';
import {recoveryRoute} from '../../../lib/recovery';
import {libraryRoute} from '../../../lib/listening-library';
import {listenerTitle} from '../../../lib/audio-utils';
import {accountAccess} from '../../../lib/account-access';
import {checkIdentity} from '../../../lib/account-identity';
import {commitCatalogChange} from '../../../lib/catalog-revision';
import {storyTransferRoute} from '../../../lib/story-transfer-route';
import {playbackRoute} from '../../../lib/playback-session';
import {chapterUploadRoute} from '../../../lib/chapter-uploads';
import {fileTrashRoute,removeUnreferencedFiles} from '../../../lib/file-trash';
import {chapterRoute} from '../../../lib/chapters';
import {listeningRoute} from '../../../lib/listening-presence';
import {byteRange,cachedAudio} from '../../../lib/media-stream';
import {canViewStory,visibleSQL,visibleArgs,findVisibleStory} from '../../../lib/catalog-access';
import {notificationRoute,unreadNotifications} from '../../../lib/story-notifications';
import {cleanEpisodeTitle,episodeParts,parseSegments} from '../../../lib/audio-utils';
import {featureRoute,catalogMutation,publicAvatar,safeImageURL,imageBytes} from '../../../lib/site-features';
import { env } from 'cloudflare:workers';
import { adminSentinel } from '../../../lib/admin-seed';
import { ensureInitialAdmin } from '../../../lib/initial-admin';
export const dynamic='force-dynamic';
const enc=new TextEncoder();
const cookieName='__Host-nghe-session';
const sessionToken=(req:Request)=>req.headers.get('Cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
const clearCookie=cookieName+'=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';
const uid=()=>crypto.randomUUID();
const hex=(a:ArrayBuffer)=>Array.from(new Uint8Array(a),x=>x.toString(16).padStart(2,'0')).join('');
const db=()=>env.DB!;
const genreKey=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase().replace(/\s+/g,' ').trim();
const defaults=['Tiên hiệp','Huyền huyễn','Hệ thống','Đô thị','Dị năng','Đồng nhân','Linh dị','Light novel','Lịch sử','Ngôn tình','Võng du','Khoa học viễn tưởng','Võ hiệp','Tây huyễn','Sảng văn','Điền văn','Phản diện','Chữa lành','Tản văn','Phiêu lưu','Đời sống','Khác'];
async function ensureGenres(){if(await db().prepare("SELECT key FROM app_meta WHERE key='genres_initialized'").first())return;const existing=(await db().prepare('SELECT DISTINCT genre FROM stories').all()).results.flatMap((r:any)=>String(r.genre).split(',').map((x:string)=>x.trim()).filter(Boolean));const names=[...defaults,...existing];await db().batch(names.map(name=>db().prepare('INSERT OR IGNORE INTO genres(key,name) VALUES(?,?)').bind(genreKey(name),name)).concat([db().prepare("INSERT OR IGNORE INTO app_meta(key,value) VALUES('genres_initialized',1)")]));}
async function storyGenres(b:any){const names=Array.isArray(b.genres)?b.genres:String(b.genre||'Khác').split(',');if(!names.length||names.length>30)fail('Chọn ít nhất một thể loại (tối đa 30).');const clean=[...new Set(names.map((n:any)=>str(n,1,60)))];const known=(await db().prepare('SELECT key,name FROM genres').all()).results;return [...new Set(clean.map((n:any)=>{const g:any=known.find((g:any)=>g.key===genreKey(n));if(!g)fail('Thể loại chưa tồn tại. Hãy thêm thể loại trước.');return g.name}))].join(', ');}

const bucket=()=>env.BUCKET!;
function json(data:any,status=200,headers:Record<string,string>={}) {return Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}})}
function fail(message:string,status=400):never{throw Object.assign(new Error(message),{status})}
function str(x:any,min=1,max=300){if(typeof x!=='string'||x.trim().length<min||x.trim().length>max)fail('Vui lòng kiểm tra lại thông tin.');return x.trim()}
const hash=async(s:string)=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
async function passwordHash(password:string,salt?:string){salt ||=hex(crypto.getRandomValues(new Uint8Array(16)).buffer);const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);return salt+':'+hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:100000,salt:new Uint8Array(salt.match(/../g)!.map(x=>parseInt(x,16)))},key,256))}
async function verify(password:string,stored:string){const actual=await passwordHash(password,stored.split(':')[0]);let diff=actual.length^stored.length;for(let i=0;i<stored.length;i++)diff|=(actual.charCodeAt(i)||0)^stored.charCodeAt(i);return diff===0}
const sessionId=async(req:Request)=>hash(sessionToken(req)||'');
async function user(req:Request){const token=sessionToken(req);if(!token)return null;return db().prepare(`SELECT u.id,u.username,u.email,u.role,u.all_access,u.full_name,u.phone,u.avatar_key,u.avatar_url,u.updated,u.google_sub,u.password_set FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires>? AND u.archived_at IS NULL AND (u.role<>'admin' OR (s.active>? AND (s.assurance=1 OR NOT EXISTS (SELECT 1 FROM owner_keys WHERE user_id=u.id))))`).bind(await hash(token),Date.now(),Date.now()-900000).first<any>()}
async function required(req:Request,admin=false){const u=await user(req);if(!u)fail('Vui lòng đăng nhập để tiếp tục.',401);if(admin&&u.role!=='admin')fail('Chỉ quản trị viên được thực hiện thao tác này.',403);return u}
async function allowed(u:any,e:any){
 if(!u||(!e.published&&u.role!=='admin')||!e.bytes)return false;
 if(!await canViewStory(u,{id:e.story_id,visibility:e.story_visibility}))return false;
 if(e.is_public||u.role==='admin'||u.all_access||included(e,await membershipFor(u)))return true;
 return !!await db().prepare('SELECT id FROM grants WHERE user_id=? AND story_id=? AND (episode_id IS NULL OR episode_id=?)').bind(u.id,e.story_id,e.id).first();
}
async function episode(id:string){const e=await db().prepare('SELECT e.*,s.visibility AS story_visibility FROM episodes e JOIN stories s ON s.id=e.story_id WHERE e.id=? AND s.archived=0 AND e.deleted=0').bind(id).first<any>();if(!e)fail('Không tìm thấy tập audio.',404);return e}
async function state(req:Request, retry=true):Promise<Response>{
 const [u]=await Promise.all([user(req),ensureInitialAdmin(db(),env.NGHE_BOOTSTRAP_ADMIN_PASSWORD_HASH),ensureGenres()]);
 const admin=u?.role==='admin',scope=visibleSQL(),args=visibleArgs(u),none=()=>null;
 const [membership,offer,source]=await Promise.all([membershipFor(u),plan(),admin?membershipSource():null]);
 const now=Date.now();
 const published=admin?'':' AND e.published=1';
 const statements=[
 db().prepare("SELECT value FROM app_meta WHERE key='revision'"),
 db().prepare('SELECT s.*,(SELECT count(*) FROM comments c JOIN users u ON u.id=c.user_id AND u.archived_at IS NULL WHERE c.story_id=s.id AND c.deleted=0 AND c.id LIKE \'post:%\') AS commentCount,(SELECT round(avg(stars),1) FROM story_ratings r JOIN users u ON u.id=r.user_id AND u.archived_at IS NULL WHERE r.story_id=s.id) AS rating FROM stories s WHERE archived=0 AND '+scope+' ORDER BY s.created DESC,s.id').bind(...args),
 db().prepare('SELECT e.id,e.story_id,e.published,e.audio_activity,e.on_youtube,e.title,e.number,e.duration,e.bytes,e.mime,e.is_public,e.manual_order,e.created,e.updated,e.media_version,e.integrity_verified,e.segments FROM episodes e JOIN stories s ON e.story_id=s.id WHERE s.archived=0 AND e.deleted=0'+published+' AND '+scope+' ORDER BY e.number').bind(...args),
 u?db().prepare('SELECT g.story_id,g.episode_id FROM grants g JOIN stories s ON s.id=g.story_id WHERE g.user_id=? AND s.archived=0 AND (g.episode_id IS NULL OR EXISTS(SELECT 1 FROM episodes e WHERE e.id=g.episode_id AND e.published=1 AND e.deleted=0)) AND '+scope).bind(u.id,...args):none(),
 u?db().prepare('SELECT p.* FROM progress p JOIN episodes e ON e.id=p.episode_id JOIN stories s ON s.id=e.story_id WHERE p.user_id=? AND s.archived=0 AND e.deleted=0'+published+' AND '+scope+' ORDER BY p.playback_epoch DESC,p.sequence DESC,p.updated DESC LIMIT 500').bind(u.id,...args):none(),
 u?db().prepare('SELECT f.story_id FROM favorites f JOIN stories s ON s.id=f.story_id WHERE f.user_id=? AND s.archived=0 AND '+scope).bind(u.id,...args):none(),
 admin?adminPeople(source!,now,u.id):none(),
 admin?db().prepare('SELECT id,user_id,story_id,episode_id FROM grants WHERE user_id IN (SELECT id FROM users WHERE archived_at IS NULL)'):none(),
 admin?db().prepare('SELECT story_id,user_id,created FROM story_viewers WHERE user_id IN (SELECT id FROM users WHERE archived_at IS NULL)'):none(),
 admin?db().prepare('SELECT s.*,(SELECT count(*) FROM episodes e WHERE e.story_id=s.id) AS episode_count FROM stories s WHERE archived=1 ORDER BY created DESC'):none(),
 admin?db().prepare('SELECT e.id,e.story_id,e.number,e.title,e.created,e.updated,e.deleted FROM episodes e JOIN stories s ON s.id=e.story_id WHERE e.deleted>0 AND s.archived=0 ORDER BY e.updated DESC'):none(),
 admin?db().prepare('SELECT id,story_id,title,number,size,created FROM uploads WHERE completed_episode_id IS NULL ORDER BY created'):none(),
 db().prepare('SELECT name FROM genres ORDER BY name COLLATE NOCASE'),
 u?db().prepare('SELECT u.all_access,s.expires,s.started FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.id=? AND u.archived_at IS NULL AND s.user_id=? AND s.id=? AND s.expires>?').bind(u.id,u.id,await hash(sessionToken(req)!),Date.now()):none(),
 ];
 // Do not spend D1 statements on empty placeholders for anonymous visitors and non-admins.
 const results=await db().batch<any>(statements.filter((s):s is D1PreparedStatement=>s!==null));
 let n=0;
 const [rev,stories,eps,grants,progress,favorites,people,allGrants,storyViewers,trash,deletedEpisodes,activeUploads,genres,identity]=statements.map(s=>s?results[n++].results:[]);
 const totals=new Map<string,number>();
 for(const e of eps)totals.set(e.story_id,(totals.get(e.story_id)||0)+1);
 // Read the global grant and session in the same snapshot as the revision and story grants.
 if(u&&!identity.length){
   if(retry)return state(req,false);
   fail('Phiên đăng nhập đã thay đổi.',401);
 }
 if(u)u.all_access=identity[0].all_access;
 const whole=new Set(grants.filter(g=>!g.episode_id).map(g=>g.story_id)),specific=new Set(grants.filter(g=>g.episode_id).map(g=>g.episode_id));
 // Private editorial fields must never leave the server in a listener response.
 const shapeStory=({original_title,youtube_title,...s}:any)=>({...s,episode_count:totals.get(s.id)||0,
   ...(admin?{original_title,youtube_title}:{}),
   status:s.status==='completed'?'completed':'ongoing',recommended:s.recommended===1,
   sample_key:undefined,sample_duration:s.sample_key&&(admin||s.visibility==='public')?s.sample_duration:null,hasSample:!!s.sample_key&&s.visibility==='public'&&!s.archived,author:undefined,description:undefined,visibility:admin?s.visibility:undefined,cover_key:undefined,cover_source_url:admin?s.cover_url:undefined,cover_url:s.cover_key?'/api/covers/'+s.id+'?v='+s.updated:s.cover_url});
 const shapeUser=(x:any)=>({...x,googleLinked:!!x.google_sub,google_sub:undefined,avatar_key:undefined,avatar_source_url:x.avatar_url,avatar_url:publicAvatar(x)});
 const permission=(e:any)=>{
   const direct=!!u&&!!e.bytes&&(!!e.is_public||admin||!!u.all_access||whole.has(e.story_id)||specific.has(e.id));
   const viaMembership=!direct&&!!u&&!!e.bytes&&included(e,membership);
   return {allowed:direct||viaMembership,...(viaMembership?{allowedUntil:membership!.until}:{})};
 };
 const session=identity[0];
 const renewAfter=u&&!admin&&session.expires?session.expires-listenerWindow+day:0;
 return json({renewAfter,googleClientId:await googleClient(),googleManaged:admin&&!!env.GOOGLE_CLIENT_ID,plan:offer,membership,vipUntil:membership?.until||0,revision:rev[0]?.value||0,user:u?shapeUser(u):null,stories:stories.map(shapeStory),episodes:eps.map(e=>({...e,title:admin?cleanEpisodeTitle(e.title):listenerTitle(e),segments:parseSegments(e).map(p=>({duration:p.duration,bytes:p.bytes,mime:p.mime,title:admin?cleanEpisodeTitle(p.title):undefined})),...permission(e)})),grants,progress,favorites:favorites.map(f=>f.story_id),people:people.filter(x=>x.archived_at==null).map(shapeUser),trashedUsers:people.filter(x=>x.archived_at!=null).sort((a,b)=>b.archived_at-a.archived_at).map(shapeUser),allGrants,genres:genres.map(g=>g.name),trash:trash.map(shapeStory),deletedEpisodes:deletedEpisodes.map(e=>({...e,title:cleanEpisodeTitle(e.title)})),activeUploads,storyViewers,notificationUnread:await unreadNotifications(u)})
}

// Listeners keep a rolling idle window. Passkeys and owner sessions use their
// own, shorter limits. A legacy 30-day session becomes eligible immediately.
const day=86_400_000,listenerWindow=365*day;
function listenerCookie(token:string,seconds:number){
 return {'Set-Cookie':cookieName+'='+token+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+seconds};
}
async function createSession(userId:string){
 const token=hex(crypto.getRandomValues(new Uint8Array(32)).buffer),now=Date.now();
 const result=await db().prepare(`INSERT INTO sessions(id,user_id,expires,started)
   SELECT ?,id,?,? FROM users WHERE id=? AND archived_at IS NULL AND role='user'`)
   .bind(await hash(token),now+listenerWindow,now,userId).run();
 if(!result.meta.changes)fail('Tài khoản không còn hoạt động.',401);
 await db().prepare('DELETE FROM sessions WHERE expires<?').bind(now).run();
 return json({ok:true},200,listenerCookie(token,listenerWindow/1000));
}
// Origin-checked POST only. Extend the same revocable session, never recreate a
// deleted row. Derive the original start for pre-upgrade 30-day listener cookies.
async function renewListener(req:Request,u:any){
 if(u.role!=='user')fail('Không thể gia hạn phiên quản trị.',403);
 const now=Date.now(),token=sessionToken(req)!;
 const row=await db().prepare(`UPDATE sessions SET
   started=coalesce(nullif(started,0),expires-?),
   expires=?
   WHERE id=? AND user_id=? AND expires>? AND expires<=?
   AND EXISTS(SELECT 1 FROM users WHERE id=sessions.user_id AND role='user' AND archived_at IS NULL)
   RETURNING expires`).bind(30*day,now+listenerWindow,
     await hash(token),u.id,now,now+listenerWindow-day).first<{expires:number}>();
 if(!row)return json({ok:true});
 return json({ok:true},200,listenerCookie(token,Math.floor((row.expires-now)/1000)));
}

async function auth(req:Request,kind:string){await ensureInitialAdmin(db(),env.NGHE_BOOTSTRAP_ADMIN_PASSWORD_HASH);const b=await req.json() as any;const now=Date.now();const name=str(b?.username,1,254).toLowerCase();const ip=req.headers.get('CF-Connecting-IP')||'local';
const keys=await Promise.all([hash('account:'+name),hash('ip:'+ip)]);
// Make the durable limit atomic across concurrent requests, before expensive password verification.
const cutoff=now-900000;
// Spend the IP quota first. A denied IP must not create records for more account names.
const attempts=await db().batch([...[keys[1],keys[0]].map((key,i)=>db().prepare(
  'INSERT INTO attempts(id,count,window) SELECT ?,1,? WHERE '+(i?'changes()=1':'1')+' ON CONFLICT(id) DO UPDATE SET count=CASE WHEN window<=? THEN 1 ELSE count+1 END, window=CASE WHEN window<=? THEN ? ELSE window END WHERE window<=? OR count<12'
  ).bind(key,now,cutoff,cutoff,now,cutoff)),
  db().prepare('DELETE FROM attempts WHERE rowid IN (SELECT rowid FROM attempts WHERE window<=? ORDER BY window LIMIT 16)').bind(cutoff)]);
if(!attempts[0].meta.changes||!attempts[1].meta.changes)return json({error:'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút.'},429,{'Retry-After':'900'});
if(typeof b.password!=='string'||b.password.length<8||b.password.length>128)fail('Mật khẩu cần có từ 8 đến 128 ký tự.');
let u:any;
if(kind==='register'){
 const email=str(b.email,0,254).toLowerCase();
 if(!/^[a-z0-9_.-]{3,32}$/.test(name)||name==='admin')fail('Tên tài khoản gồm 3–32 ký tự: chữ không dấu, số, dấu chấm, gạch dưới.');
 await checkIdentity(db(),name,email,fail);
 u={id:uid(),username:name,email,role:'user'};
 // The unique indexes arbitrate concurrent submissions after the preliminary check.
 const result=await db().prepare("INSERT INTO users(id,username,email,password,role,created) VALUES(?,?,?,?,'user',?) ON CONFLICT DO NOTHING")
   .bind(u.id,name,email,await passwordHash(b.password),now).run();
 if(!result.meta.changes)fail('Tên tài khoản hoặc email đã được sử dụng.',409);
}else{u=await db().prepare('SELECT * FROM users WHERE (username=? OR email=?) AND archived_at IS NULL').bind(name,name).first<any>();const valid=await verify(b.password,u?.password||adminSentinel());if(!u||!u.password_set||!valid)fail('Tài khoản hoặc mật khẩu không đúng.',401)}
await db().prepare('DELETE FROM attempts WHERE id=?').bind(keys[0]).run();if(u.role==='admin')return ownerLogin(req,u,{hash,json});return createSession(u.id);
}
function demoAudio(n:number){const sampleRate=8000,seconds=30,count=sampleRate*seconds;const bytes=new Uint8Array(44+count*2),v=new DataView(bytes.buffer);const word=(i:number,s:string)=>{for(let j=0;j<s.length;j++)v.setUint8(i+j,s.charCodeAt(j))};word(0,'RIFF');v.setUint32(4,36+count*2,true);word(8,'WAVE');word(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sampleRate,true);v.setUint32(28,sampleRate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);word(36,'data');v.setUint32(40,count*2,true);for(let i=0;i<count;i++){const t=i/sampleRate,fade=Math.min(1,t/2,(seconds-t)/3);const a=[174.61,220,261.63][(n-1)%3];const wave=(Math.sin(2*Math.PI*a*t)+.35*Math.sin(2*Math.PI*a*1.5*t)+.18*Math.sin(2*Math.PI*a*2*t))*.13*fade*(.7+.3*Math.sin(t*.7));v.setInt16(44+i*2,Math.round(wave*32767),true)}return bytes}
async function media(req:Request,id:string){
 const u=await required(req);let e=await episode(id);if(!await canViewStory(u,{id:e.story_id,visibility:e.story_visibility}))fail('Không tìm thấy tập audio.',404);if(!await allowed(u,e))fail('Bạn chưa được cấp quyền nghe tập này.',403);
 const version=new URL(req.url).searchParams.get('v');
 if(version!==null&&version!==String(e.media_version))fail('Audio đã thay đổi. Hãy tải lại tập.',409);
 const segments=episodeParts(e),segment=Number(new URL(req.url).searchParams.get('segment')||0);if(!Number.isInteger(segment)||segment<0||segment>=segments.length)fail('Không tìm thấy phần audio.',404);e={...e,...segments[segment]};
 let demo:Uint8Array|undefined;if(e.object_key.startsWith('demo:'))demo=demoAudio(Number(e.object_key.split(':')[1]));
 const size=demo?.length||e.bytes;if(!Number.isSafeInteger(size)||size<=0)fail('Audio chưa sẵn sàng.',404);const range=byteRange(req.headers.get('Range'),size);
 const headers:Record<string,string>={'Content-Type':e.mime,'Accept-Ranges':'bytes','Cache-Control':'private, no-store','Vary':'Cookie','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff','Content-Disposition':'inline'};
 if(!range)return new Response(null,{status:416,headers:{...headers,'Content-Range':'bytes */'+size}});
 const {start,end,status}=range;if(status===206)headers['Content-Range']=`bytes ${start}-${end}/${size}`;headers['Content-Length']=String(end-start+1);
 if(e.object_key.startsWith('drive:'))fail('Nguồn audio này không còn được hỗ trợ. Vui lòng liên hệ quản trị viên để cập nhật tập.',410);
 if(req.method==='HEAD'){if(!demo&&!await bucket().head(e.object_key))fail('Audio chưa sẵn sàng.',404);return new Response(null,{status,headers})}
 const media=demo?{body:demo.slice(start,end+1),cache:'DEMO'}:await cachedAudio(bucket(),e.object_key,start,end,new URL(req.url).origin);if(!media.body)fail('Audio chưa sẵn sàng.',404);headers['X-Audio-Cache']=media.cache;
 return new Response(media.body as BodyInit,{status,headers})
}

async function handle(req:Request, committed:()=>void){const url=new URL(req.url),path=url.pathname.replace(/^\/api\//,'').split('/');
try{
const cb=await serverCallback(req,{fail,str,json});if(cb)return cb;
if((path[0]==='auth'&&['forgot','reset'].includes(path[1]))||(path[0]==='admin'&&(['email','drive','accounts'].includes(path[1])||(path[1]==='users'&&path[3]==='password'))))return json({error:'Không tìm thấy chức năng.'},404);if(!['GET','HEAD'].includes(req.method)&&req.headers.get('Origin')!==url.origin)fail('Yêu cầu không hợp lệ.',403);
if(req.method==='GET'&&url.pathname==='/api/admin/reading-history'){
 const actor=await required(req,true);
 const {results}=await db().prepare(
    "WITH recent AS (SELECT c.story_id,c.id,c.number,c.title,p.updated, "+
    "row_number() OVER(PARTITION BY c.story_id ORDER BY p.updated DESC,c.id) AS n "+
    "FROM reading_progress p JOIN chapters c ON c.id=p.chapter_id JOIN stories s ON s.id=c.story_id "+
    "WHERE p.user_id=? AND c.deleted=0 AND s.archived=0) "+
    "SELECT story_id,id,number,title,updated FROM recent WHERE n=1 ORDER BY updated DESC"
 ).bind(actor.id).all();
 return json({items:results});
}
if(req.method==='GET'&&url.pathname==='/api/state')return await state(req);
if(req.body){
  const bounded=await boundedPayload(req);if(bounded instanceof Response)return bounded;
  req=bounded;
}
const context={hash,sessionToken,sessionId,clearCookie,genreKey,json,fail,str,required,user,verify,passwordHash,uid,episode,canViewStory,findVisibleStory,createSession,allowed};
const approval=await checkApproval(req,context);if(approval)return approval;
if(path[0]==='auth'&&path[1]==='owner'&&path.length===3)return await ownerRoute(req,context,path[2]);
if(path[0]==='site-avatar'||(path[0]==='admin'&&path[1]==='site-avatar'))return json({error:'Không tìm thấy chức năng.'},404);
if(path[1]==='google'){const google=await googleRoute(req,context);if(google)return google;return json({error:'Không tìm thấy chức năng.'},404)}
if(path[0]==='stories'&&path.length===3&&path[2]==='view')return await storyView(req,path[1],context);
const discussion=await communityRoute(req,context);if(discussion)return discussion;
const library=await libraryRoute(req,context);if(library)return library;
const recovery=await recoveryRoute(req,context);if(recovery)return recovery;
const member=await membershipRoute(req,context);if(member)return member;
const transfer=await storyTransferRoute(req,context);if(transfer)return transfer;const fileTrash=await fileTrashRoute(req,context);if(fileTrash)return fileTrash;const chapterUploads=await chapterUploadRoute(req,context);if(chapterUploads)return chapterUploads;const chapters=await chapterRoute(req,context);if(chapters)return chapters;const playback=await playbackRoute(req,context);if(playback)return playback;const listening=await listeningRoute(req,context);if(listening)return listening;const notifications=await notificationRoute(req,context);if(notifications)return notifications;const feature=await featureRoute(req,context);if(feature)return feature;
if(path[0]==='state'&&req.method==='GET')return await state(req);
if(path[0]==='auth'&&['login','register'].includes(path[1])&&req.method==='POST')return await auth(req,path[1]);
if(path[0]==='covers'&&['GET','HEAD'].includes(req.method)){
 const s=await db().prepare('SELECT id,cover_key,archived,visibility FROM stories WHERE id=?').bind(path[1]).first<any>();
 if(!s?.cover_key)fail('Không tìm thấy ảnh bìa.',404);
 if(s.archived)await required(req,true);
 else if(s.visibility!=='public'&&!await canViewStory(await user(req),s))fail('Không tìm thấy ảnh bìa.',404);
 // Cover keys are immutable. Revalidate permission before every 304 and before reading R2.
 const tag='"'+await hash(s.cover_key)+'"';
 const headers={'ETag':tag,'Cache-Control':'private, no-cache','Vary':'Cookie','X-Content-Type-Options':'nosniff'};
 if(req.headers.get('If-None-Match')===tag)return new Response(null,{status:304,headers});
 const obj=await bucket().get(s.cover_key);if(!obj)fail('Không tìm thấy ảnh bìa.',404);
 return new Response(req.method==='HEAD'?null:obj.body,{headers:{...headers,'Content-Type':obj.httpMetadata?.contentType||'image/jpeg','Content-Length':String(obj.size)}});
}
if(path[0]==='media'&&['GET','HEAD'].includes(req.method))return await media(req,path[1]);
const u=await required(req,path[0]==='admin');
const access=await accountAccess(req,u,context);
if(access){committed();return access}
if(url.pathname==='/api/auth/renew'&&req.method==='POST')return await renewListener(req,u);
if(path[0]==='auth'&&path[1]==='logout'&&req.method==='POST'){const token=sessionToken(req);if(token)await db().prepare('DELETE FROM sessions WHERE id=?').bind(await hash(token)).run();return json({ok:true},200,{'Set-Cookie':clearCookie})}
if(path[0]==='auth'&&path[1]==='password'&&req.method==='POST'){const b=await req.json() as any;if(typeof b.password!=='string'||b.password.length<12||b.password.length>128)fail('Mật khẩu mới cần có từ 12 đến 128 ký tự.');const saved=await db().prepare('SELECT password,password_set FROM users WHERE id=?').bind(u.id).first<any>();if(!saved.password_set)fail('Liên hệ quản trị viên để thiết lập mật khẩu cho tài khoản này.',409);if(typeof b.current!=='string'||!await verify(b.current,saved.password))fail('Mật khẩu hiện tại chưa đúng.',401);await db().batch([db().prepare('UPDATE users SET password=? WHERE id=?').bind(await passwordHash(b.password),u.id),db().prepare('DELETE FROM account_recovery WHERE user_id=?').bind(u.id),db().prepare('DELETE FROM owner_challenges WHERE user_id=?').bind(u.id),db().prepare('DELETE FROM sessions WHERE user_id=?').bind(u.id)]);return json({ok:true},200,{'Set-Cookie':clearCookie})}
if(path[0]==='favorite'&&req.method==='POST'){const b=await req.json() as any;const s=await findVisibleStory(u,str(b.storyId));if(!s)fail('Không tìm thấy truyện.',404);if(b.active)await db().prepare('INSERT OR IGNORE INTO favorites(user_id,story_id,created) VALUES(?,?,?)').bind(u.id,b.storyId,Date.now()).run();else await db().prepare('DELETE FROM favorites WHERE user_id=? AND story_id=?').bind(u.id,b.storyId).run();return json({ok:true})}
if(path[0]==='admin'&&path[1]==='genres'&&req.method==='POST'){
 const b=await req.json() as any,name=str(b.name,1,60).replace(/\s+/g,' ');if(name.includes(','))fail('Tên thể loại không được chứa dấu phẩy.');const key=genreKey(name);if(await db().prepare('SELECT key FROM genres WHERE key=?').bind(key).first())fail('Thể loại đã tồn tại. Không thể thêm trùng.',409);
 try{await db().prepare('INSERT INTO genres(key,name) VALUES(?,?)').bind(key,name).run()}catch(e){if(await db().prepare('SELECT key FROM genres WHERE key=?').bind(key).first())fail('Thể loại đã tồn tại.',409);throw e}return json({ok:true,name});
}
if(path[0]==='admin'&&path[1]==='covers'&&req.method==='PUT'){
 const story=await db().prepare('SELECT id,cover_key FROM stories WHERE id=? AND archived=0').bind(path[2]).first<any>();if(!story)fail('Không tìm thấy truyện.',404);
 const {bytes,mime}=await imageBytes(req,fail);
 const key='covers/'+uid();await bucket().put(key,bytes,{httpMetadata:{contentType:mime}});try{await db().prepare('UPDATE stories SET cover_key=?,cover_url=NULL,updated=? WHERE id=?').bind(key,Date.now(),story.id).run()}catch(e){await bucket().delete(key);throw e}if(story.cover_key)await bucket().delete(story.cover_key);return json({ok:true});
}
if(path[0]==='admin'&&path[1]==='stories'&&path[3]==='recommendation'&&path.length===4&&req.method==='PUT'){
 const {recommended}=await req.json() as any;
 if(typeof recommended!=='boolean')fail('Lựa chọn đề cử chưa hợp lệ.');
 // A pin is editorial, it must not promote a title in the recent updates feed.
 const result=await db().prepare('UPDATE stories SET recommended=? WHERE id=? AND archived=0').bind(Number(recommended),path[2]).run();
 if(!result.meta.changes)fail('Không tìm thấy truyện.',404);
 return json({ok:true,recommended});
}
if(path[0]==='admin'&&path[1]==='stories'&&path.length<=3){
 if(req.method==='POST'||req.method==='PUT'){
 const b=await req.json() as any;const old=req.method==='PUT'?await db().prepare('SELECT * FROM stories WHERE id=? AND archived=0').bind(path[2]).first<any>():null;if(req.method==='PUT'&&!old)fail('Không tìm thấy truyện.',404);
 const coverURL='coverUrl'in b?safeImageURL(b.coverUrl,fail):old?.cover_url||null;const coverKey=b.removeImage||('coverUrl'in b&&coverURL)?null:old?.cover_key||null;
 const visibility=b.visibility??old?.visibility??'public';if(!['public','private'].includes(visibility))fail('Chế độ truyện chưa hợp lệ.');const realms=str(b.realms??old?.realms??'',0,20000);
 const status=b.status??(old?.status==='completed'?'completed':'ongoing');
 if(!['ongoing','completed'].includes(status))fail('Trạng thái truyện chưa hợp lệ.');
 if(b.recommended!==undefined&&typeof b.recommended!=='boolean')fail('Lựa chọn đề cử chưa hợp lệ.');
 const pin=b.recommended===undefined?null:Number(b.recommended);
 const internal=[str(b.original_title??old?.original_title??'',0,300),str(b.youtube_title??old?.youtube_title??'',0,300),pin];
 const content={
   status,writer:str(b.writer??old?.writer??'',0,160),narrator:str(b.narrator??old?.narrator??'',0,160),
   synopsis:str(b.synopsis??old?.synopsis??'',0,6000),title:str(b.title??old?.title,1,160),
   author:old?.author||'',description:old?.description||'',
   genre:await storyGenres(b.genres||b.genre?b:{...b,genre:old?.genre||'Khác'}),
   color:/^#[0-9a-fA-F]{6}$/.test(b.color)?b.color:old?.color||'#526b5c',
   art:Number.isInteger(b.art)&&b.art>=0&&b.art<4?b.art:old?.art||0,
   cover_url:b.removeImage?null:coverURL,cover_key:coverKey
 };
 // Recency is based on visible edits, including changes of visibility.
 const changed=!old||visibility!==old.visibility||realms!==old.realms||
   Object.entries(content).some(([key,value])=>(old[key]??'')!==(value??''));
 const values=[...internal,...Object.values(content),changed?Date.now():old.updated,visibility,realms];
 if(req.method==='POST'){const id=uid();await db().prepare('INSERT INTO stories(id,original_title,youtube_title,recommended,status,writer,narrator,synopsis,title,author,description,genre,color,art,cover_url,cover_key,updated,visibility,realms,created) VALUES(?,?,?,COALESCE(?,0),?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,...values,Date.now()).run();return json({ok:true,id})}
 await db().prepare('UPDATE stories SET original_title=?,youtube_title=?,recommended=COALESCE(?,recommended),status=?,writer=?,narrator=?,synopsis=?,title=?,author=?,description=?,genre=?,color=?,art=?,cover_url=?,cover_key=?,updated=?,visibility=?,realms=? WHERE id=?').bind(...values,path[2]).run();if(old.cover_key&&!coverKey)await bucket().delete(old.cover_key);return json({ok:true})}
 if(req.method==='DELETE'){await db().prepare('UPDATE stories SET archived=1 WHERE id=?').bind(path[2]).run();return json({ok:true})}
}
if(path[0]==='admin'&&path[1]==='trash'){
 const story=await db().prepare('SELECT id,cover_key,sample_key FROM stories WHERE id=? AND archived=1').bind(path[2]).first<any>();if(!story)fail('Truyện không có trong thùng rác.',404);
 if(req.method==='POST'){await db().prepare('UPDATE stories SET archived=0 WHERE id=?').bind(story.id).run();return json({ok:true})}
 if(req.method==='DELETE'){const b=await req.json() as any;if(b.confirm!==story.id)fail('Cần xác nhận xóa vĩnh viễn truyện.');
 const chapterPending=(await db().prepare('SELECT object_key,upload_id FROM chapter_uploads WHERE story_id=? AND completed_chapter_id IS NULL').bind(story.id).all()).results as any[];for(const x of chapterPending){try{await bucket().resumeMultipartUpload(x.object_key,x.upload_id).abort()}catch{}await bucket().delete(x.object_key)}
 const pending=(await db().prepare('SELECT * FROM uploads WHERE story_id=?').bind(story.id).all()).results;for(const x of (pending as any[]).filter(x=>!x.completed_episode_id))try{await bucket().resumeMultipartUpload(x.object_key,x.upload_id).abort()}catch{}
 const audio=new Set<string>(pending.map(x=>String(x.object_key)));
 const files=await db().prepare('SELECT object_key,segments FROM episodes WHERE story_id=?').bind(story.id).all();
 for(const file of files.results){
   audio.add(String(file.object_key));
   for(const part of parseSegments(file))audio.add(part.object_key);
 }
 await removeUnreferencedFiles(false,audio,story.id);
 const objects=(await db().prepare('SELECT object_key FROM chapters WHERE story_id=?').bind(story.id).all()).results.map(c=>String(c.object_key));
 if(story.sample_key)objects.push(story.sample_key);if(story.cover_key)objects.push(story.cover_key);for(let i=0;i<objects.length;i+=1000)await bucket().delete(objects.slice(i,i+1000));
 await db().batch([db().prepare('DELETE FROM uploads WHERE story_id=?').bind(story.id),db().prepare('DELETE FROM stories WHERE id=? AND archived=1').bind(story.id)]);return json({ok:true})}
}
if(path[0]==='admin'&&path[1]==='users'&&path[3]==='alias'&&req.method==='PUT'){const target=await db().prepare('SELECT id FROM users WHERE id=? AND archived_at IS NULL').bind(str(path[2])).first();if(!target)fail('Không tìm thấy người dùng.',404);const b=await req.json() as any,alias=str(b.alias,0,100);if(alias)await db().prepare('INSERT INTO admin_aliases(admin_id,user_id,alias,updated) VALUES(?,?,?,?) ON CONFLICT(admin_id,user_id) DO UPDATE SET alias=excluded.alias,updated=excluded.updated').bind(u.id,path[2],alias,Date.now()).run();else await db().prepare('DELETE FROM admin_aliases WHERE admin_id=? AND user_id=?').bind(u.id,path[2]).run();return json({ok:true})}
return json({error:'Không tìm thấy chức năng.'},404)
}catch(e:any){if(e instanceof SyntaxError)return json({error:'Nội dung yêu cầu không hợp lệ.'},400);if(!e.status)console.error('Audio API',req.method,url.pathname,e.message);return json({error:e.status?e.message:'Có lỗi xảy ra. Vui lòng thử lại.'},e.status||500)}}
async function dispatch(req:Request){let committed=false;const response=await handle(req,()=>{committed=true});if(response.ok&&!committed&&catalogMutation(req))await commitCatalogChange([]);return response}
export { dispatch as GET,dispatch as HEAD,dispatch as POST,dispatch as PUT,dispatch as DELETE };
