import {env} from 'cloudflare:workers';
import {commitCatalogChange} from './catalog-revision';
import {publicAvatar} from './site-features';
import {visibleSQL,visibleArgs} from './catalog-access';

export async function communityRoute(req:Request,ctx:any){
  const url=new URL(req.url);
  const match=url.pathname.match(/^\/api\/stories\/([^/]+)\/(discussion|rating)(?:\/([^/]+))?$/);
  if(!match)return null;
  const [,story,action,id]=match;
  const {json,fail,str}=ctx;
  const read=req.method==='GET';
  const u=read?await ctx.user(req):await ctx.required(req);
  if(!await ctx.findVisibleStory(u,story))fail('Không tìm thấy truyện.',404);
  const db=env.DB!;
  const q=(sql:string,...args:any[])=>db.prepare(sql).bind(...args);
  const visible='SELECT s.id FROM stories s WHERE s.id=? AND s.archived=0 AND '+visibleSQL();
  const args=[story,...visibleArgs(u)];
  if(read&&action==='discussion'&&!id){
    const offset=Number(url.searchParams.get('offset')||0);
    if(!Number.isSafeInteger(offset)||offset<0||offset>1000000)fail('Trang không hợp lệ.');
    const [rows,stats]=await db.batch<any>([
      q(`SELECT c.id,c.body,c.created,c.updated,c.user_id,u.username,u.full_name,u.avatar_key,u.updated AS avatar_updated,r.stars
        FROM comments c JOIN users u ON u.id=c.user_id AND u.archived_at IS NULL
        LEFT JOIN story_ratings r ON r.user_id=c.user_id AND r.story_id=c.story_id
        WHERE c.story_id IN (${visible}) AND c.deleted=0 AND c.id LIKE 'post:%'
        ORDER BY c.created DESC,c.id DESC LIMIT 21 OFFSET ?`,...args,offset),
      q(`SELECT count(*) AS votes,round(avg(stars),1) AS average,max(CASE WHEN user_id=? THEN stars END) AS mine
         FROM story_ratings r JOIN users u ON u.id=r.user_id AND u.archived_at IS NULL
         WHERE r.story_id IN (${visible})`,u?.id||'',...args)
    ]);
    return json({...stats.results[0],more:rows.results.length>20,items:rows.results.slice(0,20).map(row=>({
      id:row.id,body:row.body,created:row.created,updated:row.updated,name:row.full_name||row.username,
      stars:row.stars,avatar:publicAvatar({id:row.user_id,avatar_key:row.avatar_key,updated:row.avatar_updated}),
      mine:u?.id===row.user_id
    }))});
  }
  if(Number(req.headers.get('Content-Length'))>16384)fail('Nội dung quá dài.',413);
  const now=Date.now();
  if(action==='rating'&&!id&&req.method==='PUT'){
    const {stars}=await req.json() as any;
    if(!Number.isInteger(stars)||stars<1||stars>5)fail('Chọn từ 1 đến 5 sao.');
    const [r]=await commitCatalogChange([q(`INSERT INTO story_ratings(story_id,user_id,stars,updated)
      SELECT id,?,?,? FROM (${visible}) WHERE 1
      ON CONFLICT(story_id,user_id) DO UPDATE SET stars=excluded.stars,updated=excluded.updated`,u.id,stars,now,...args)]);
    if(!r.meta.changes)fail('Không tìm thấy truyện.',404);
    return json({ok:true});
  }
  if(action==='discussion'){
    if(!id&&req.method==='POST'){
      const body=str((await req.json() as any)?.body,1,1500);
      const [r]=await commitCatalogChange([q(`INSERT INTO comments(id,story_id,user_id,body,created,updated)
        SELECT ?,id,?,?,?,? FROM (${visible})
        WHERE NOT EXISTS(SELECT 1 FROM comments WHERE user_id=? AND created>?)`,
        'post:'+crypto.randomUUID(),u.id,body,now,now,...args,u.id,now-5000)]);
      if(!r.meta.changes)fail('Vui lòng đợi 5 giây giữa hai bình luận.',429);
      return json({ok:true});
    }
    if(id?.startsWith('post:')&&['DELETE','PUT'].includes(req.method)){
      const remove=req.method==='DELETE';
      const body=remove?'':str((await req.json() as any)?.body,1,1500);
      const [r]=await commitCatalogChange([q(`UPDATE comments SET updated=?,deleted=?,body=CASE WHEN ? THEN body ELSE ? END
        WHERE id=? AND story_id IN (${visible}) AND deleted=0 AND (user_id=? OR ?=1)`,
        now,+remove,+remove,body,id,...args,u.id,+(remove&&u.role==='admin'))]);
      if(!r.meta.changes)fail('Không thể chỉnh sửa bình luận này.',403);
      return json({ok:true});
    }
  }
  fail('Phương thức không hỗ trợ.',405);
}
