import {env} from 'cloudflare:workers';
import {visibleSQL,visibleArgs} from './catalog-access';
import {automated} from './traffic-guard';

const windowMs=30*60_000,minimum=8000,maximum=5*60_000;
const bytes=new TextEncoder();
const hex=(data:ArrayBuffer)=>Array.from(new Uint8Array(data),n=>n.toString(16).padStart(2,'0')).join('');
const q=(sql:string,...args:any[])=>env.DB!.prepare(sql).bind(...args);
let key:CryptoKey|undefined;
// Only a non-extractable server key is cached. No per-visitor data is shared across requests.
async function viewKey(){
  if(key)return key;
  const read=()=>q("SELECT value FROM app_settings WHERE key='view_signing_v1'").first<string>('value');
  let seed=await read();
  if(!seed){
    await q("INSERT OR IGNORE INTO app_settings(key,value) VALUES('view_signing_v1',hex(randomblob(32)))").run();
    seed=await read();
  }
  if(!seed)throw new Error('View key unavailable');
  key=await crypto.subtle.importKey('raw',bytes.encode(seed),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
  return key;
}

const guestCookie='__Host-ccg-visit';
function identity(req:Request,u:any,headers:Record<string,string>){
  if(u)return 'member:'+u.id;
  const ip=req.headers.get('CF-Connecting-IP');
  if(ip){
    const ua=req.headers.get('User-Agent')||'';
    const family=ua.match(/Edg|Firefox|FxiOS|CriOS|Chrome|Safari/i)?.[0]?.toLowerCase()||'other';
    return ['guest',ip,family,/Mobi|Android/i.test(ua)].join(':');
  }
  // Some deployments have no trusted address. Never trust a client-supplied forwarded chain.
  const cookie=req.headers.get('Cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(guestCookie+'='))?.slice(guestCookie.length+1);
  if(cookie&&/^[\da-f-]{36}$/.test(cookie))return 'guest:'+cookie;
  const id=crypto.randomUUID();
  headers['Set-Cookie']=guestCookie+'='+id+'; Secure; HttpOnly; Path=/; SameSite=Lax; Max-Age=3600';
  return 'guest:'+id;
}

// A ticket only proves time and viewer binding. Authorization is checked again in the write itself.
export async function storyView(req:Request,story:string,ctx:any){
  const {fail,json}=ctx;
  if(req.method!=='POST')return fail('Phương thức không hợp lệ.',405);
  if(automated(req))return json({ignored:true});
  const ticket=req.headers.get('X-Story-Visit')||'';
  const start=ticket==='start';
  const now=Date.now();
  if(story.length>150||(!start&&!/^\d{13}\.[a-f0-9]{64}$/.test(ticket)))return fail('Lượt xem không hợp lệ.',400);
  const issued=start?now:Number(ticket.slice(0,13));
  if(!start&&(now-issued<minimum||now-issued>maximum))return fail('Phiên xem chưa hợp lệ hoặc đã hết hạn.',409);
  const u=await ctx.user(req);
  if(u?.role==='admin')return json({ignored:true});
  const headers:Record<string,string>={};
  const who=identity(req,u,headers),secret=await viewKey();
  const viewer=hex(await crypto.subtle.sign('HMAC',secret,bytes.encode(JSON.stringify(['viewer',story,who]))));
  const payload=bytes.encode(JSON.stringify(['visit',story,viewer,issued]));
  const scope='s.id=? AND s.archived=0 AND '+visibleSQL();
  const args=[story,...visibleArgs(u)];
  if(start){
    const row=await q('SELECT s.view_count AS views,w.seen FROM stories s LEFT JOIN story_view_windows w ON w.story_id=s.id AND w.viewer=? WHERE '+scope,viewer,...args).first<{views:number,seen:number|null}>();
    if(!row)return fail('Không tìm thấy truyện.',404);
    if(row.seen&&row.seen>now-windowMs)return json({views:row.views},200,headers);
    const signature=hex(await crypto.subtle.sign('HMAC',secret,payload));
    return json({views:row.views,ticket:issued+'.'+signature},200,headers);
  }
  const mac=Uint8Array.from(ticket.slice(14).match(/../g)!,x=>parseInt(x,16));
  if(!await crypto.subtle.verify('HMAC',secret,mac,payload))return fail('Phiên xem không hợp lệ.',403);
  // Serialised batch prevents replay and concurrent tabs from inflating views.
  // Do not change story timestamps or broadcast a catalog reload for a view.
  const [claim,,total]=await env.DB!.batch<{views:number}>([
    q('INSERT INTO story_view_windows(story_id,viewer,seen) SELECT s.id,?,? FROM stories s WHERE '+scope+
      ' ON CONFLICT(story_id,viewer) DO UPDATE SET seen=excluded.seen WHERE story_view_windows.seen<=?',
      viewer,now,...args,now-windowMs),
    q('UPDATE stories SET view_count=view_count+1 WHERE id=? AND changes()=1',story),
    q('SELECT view_count AS views FROM stories s WHERE '+scope,...args),
    q('DELETE FROM story_view_windows WHERE rowid IN (SELECT rowid FROM story_view_windows WHERE seen<=? ORDER BY seen LIMIT 32)',now-windowMs)
  ]);
  if(!total.results.length)return fail('Không tìm thấy truyện.',404);
  return json({views:total.results[0].views,counted:!!claim.meta.changes});
}
