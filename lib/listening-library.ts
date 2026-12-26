import {publicationStatements} from './story-notifications';
import { env } from 'cloudflare:workers';
import { byteRange } from './media-stream';
import { episodeParts } from './audio-utils';
import { commitCatalogChange } from './catalog-revision';

const formats:Record<string,string>={'audio/mpeg':'mp3','audio/mp3':'mp3','audio/mp4':'m4a','audio/x-m4a':'m4a','audio/wav':'wav','audio/x-wav':'wav','audio/webm':'webm','audio/ogg':'ogg','audio/flac':'flac','audio/aac':'aac','audio/opus':'opus'};
async function original(req:Request,key:string,name?:string){
  const bucket=env.BUCKET!, object=await bucket.head(key);
  if(!object)return new Response(null,{status:404});
  const headers=new Headers({'Content-Type':name?'application/octet-stream':'audio/mpeg','Cache-Control':'private, no-store, no-transform','Vary':'Cookie','Accept-Ranges':'bytes','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff','ETag':object.httpEtag});
  if(name)headers.set('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16)));
  const value=req.headers.get('Range');
  const range=byteRange(value,object.size);
  if(!range){headers.set('Content-Range','bytes */'+object.size);return new Response(null,{status:416,headers})}
  const {status,start}=range,end=name&&value?.endsWith('-')?object.size-1:range.end,length=end-start+1;
  if(status===206)headers.set('Content-Range','bytes '+start+'-'+end+'/'+object.size);
  headers.set('Content-Length',String(length));
  if(req.method==='HEAD')return new Response(null,{status,headers});
  const item=await bucket.get(key,{range:{offset:start,length},onlyIf:{etagMatches:object.etag}});
  if(!item || !('body' in item))return new Response(null,{status:409});
  return new Response(item.body,{status,headers});
}

export async function libraryRoute(req:Request,ctx:any){
  const {required,json,fail,episode}=ctx, url=new URL(req.url);
  const [root,type,id]=url.pathname.split('/').slice(2),read=['GET','HEAD'].includes(req.method);
  const db=env.DB!;
  if(root==='admin'&&type==='episode-labels'&&req.method==='PUT'){
    await required(req,true);
    const b=await req.json() as any;
    const {episodes,youtube}=b;
    if(!Array.isArray(episodes)||!episodes.length||episodes.length>10000||
      episodes.some(t=>typeof t?.id!=='string'||!Number.isSafeInteger(t.updated))||
      new Set(episodes.map(t=>t.id)).size!==episodes.length)
      fail('Kiểm tra lại danh sách tập.');
    if(typeof youtube!=='boolean')fail('Kiểm tra nhãn YouTube.');
    const ids=JSON.stringify(episodes.map((t:any)=>[t.id,t.updated]));
    const [result]=await commitCatalogChange([db.prepare(`WITH chosen AS MATERIALIZED (
      SELECT e.id FROM json_each(?) t JOIN episodes e ON e.id=json_extract(t.value,'$[0]') AND e.updated=json_extract(t.value,'$[1]')
      JOIN stories s ON s.id=e.story_id AND s.archived=0 WHERE e.story_id=? AND e.deleted=0
    ) UPDATE episodes SET on_youtube=?,updated=max(updated+1,?)
      WHERE id IN (SELECT id FROM chosen) AND (SELECT count(*) FROM chosen)=?`)
      .bind(ids,id,+youtube,Date.now(),episodes.length)]);
    if(result.meta.changes!==episodes.length)fail('Danh sách tập đã thay đổi. Chưa áp dụng thay đổi.',409);
    return json({ok:true});
  }
  if(root==='samples'&&read){
    const row=await db.prepare("SELECT sample_key FROM stories WHERE id=? AND archived=0 AND visibility='public'").bind(type||'').first<any>();
    if(!row?.sample_key?.startsWith('samples/'))fail('Không có bản nghe thử.',404);
    return original(req,row.sample_key);
  }
  if(root!=='admin'||!['originals','samples','release'].includes(type))return null;
  await required(req,true);
  if(type==='originals'&&read){
    const e=await episode(id),index=Number(url.searchParams.get('part')??0),parts=episodeParts(e);
    if((url.searchParams.has('story')&&url.searchParams.get('story')!==e.story_id)||
       (url.searchParams.has('version')&&url.searchParams.get('version')!==String(e.media_version)))
      fail('Bản gốc đã thay đổi. Hãy tải lại danh sách.',409);
    if(!Number.isInteger(index)||!parts[index])fail('Phần audio không tồn tại.',404);
    const p=parts[index];
    if(/^(drive|demo|composite):/.test(p.object_key))fail('Không có tệp gốc trên máy chủ.',404);
    const name=(p.title||e.title).replace(/[\\/:*?"<>|\x00-\x1f]/g,' ').slice(0,100).trim();
    return original(req,p.object_key,'Tap-'+e.number+(parts.length>1?'-'+(index+1):'')+' '+name+'.'+(formats[p.mime]||'bin'));
  }
  if(type==='release'&&req.method==='PUT'){
    const b=await req.json() as any;
    if(typeof b.published!=='boolean')fail('Kiểm tra chế độ phát hành.');
    const e=await episode(id);
    if(e.published===+b.published)return json({ok:true});
    const now=Date.now();
    const [changed]=await commitCatalogChange([
      db.prepare(`UPDATE episodes SET published=?,updated=max(updated+1,?)
        WHERE id=? AND deleted=0 AND updated=? AND media_version=?
        AND EXISTS(SELECT 1 FROM stories WHERE id=episodes.story_id AND archived=0)`)
        .bind(+b.published,now,id,e.updated,e.media_version),
      ...(b.published?publicationStatements(id,now):[])
    ]);
    if(!changed.meta.changes)fail('Tập đã thay đổi. Hãy tải lại danh sách.',409);
    return json({ok:true});
  }
  if(type==='samples')fail('Chức năng quản lý nghe thử đã dừng.',410);
  fail('Phương thức không hỗ trợ.',405);
}
