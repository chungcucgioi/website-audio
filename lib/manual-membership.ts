import {env} from 'cloudflare:workers';
import {bankSettings} from './bank-membership';
import {commitCatalogChange} from './catalog-revision';
import {DAY} from './sepay';

const q=(sql:string,...args:any[])=>env.DB!.prepare(sql).bind(...args);
// Only the server can insert a manual period. It shares the renewal timeline with
// paid periods, but never creates an order, a payment, or an entry in revenue.
export const validPeriod="(m.manual_tier BETWEEN 1 AND 3 OR (m.manual_tier IS NULL AND o.state='paid' AND o.user_id=m.user_id AND o.environment=m.source))";

export function adminPeople(source:string,now:number,actor:string){
  return q(`WITH periods AS (
    SELECT m.user_id,m.start,m.end,
      coalesce(m.manual_tier,CASE substr(o.version,-2) WHEN '-0' THEN 1 WHEN '-1' THEN 2 WHEN '-2' THEN 3 END) tier
    FROM membership_periods m LEFT JOIN orders o ON o.id=m.invoice
    WHERE m.source=? AND m.revoked IS NULL AND ${validPeriod}
  ), summary AS (
    SELECT user_id,max(end) memberUntil,max(CASE WHEN start<=? AND end>? THEN 1 ELSE 0 END) isMember,
      max(CASE WHEN start<=? AND end>? THEN tier END) vipTier FROM periods GROUP BY user_id
  )
  SELECT u.attention,s.isMember,s.memberUntil,s.vipTier,u.id,u.username,u.email,u.role,u.created,u.archived_at,u.all_access,
    u.full_name,u.avatar_url,u.avatar_key,u.updated,a.alias AS admin_alias FROM users u
    LEFT JOIN summary s ON s.user_id=u.id
    LEFT JOIN admin_aliases a ON a.user_id=u.id AND a.admin_id=? ORDER BY u.created DESC,u.id`,
    source,now,now,now,now,actor);
}
const listener="SELECT id FROM users WHERE id=? AND role='user' AND archived_at IS NULL";
const tail='coalesce((SELECT max(end) FROM membership_periods WHERE user_id=? AND source=? AND revoked IS NULL AND end>?),0)';
const stale='Thời hạn hoặc gói đã thay đổi. Hãy tải lại và kiểm tra trước khi xác nhận.';
export async function manualMembership(req:Request,ctx:any,actor:string,userId:string,source:string){
  const {fail,json,str}=ctx;
  if(!await q(listener,userId).first())return fail('Không tìm thấy tài khoản người nghe.',404);
  const now=Date.now();
  if(req.method==='GET'){
    const catalog=await bankSettings();
    const [current,manual]=await env.DB!.batch<any>([
      q('SELECT '+tail+' AS until',userId,source,now),
      q(`SELECT m.invoice AS id,m.manual_tier AS tier,m.start,m.end,m.revoked,
        g.created,g.reason,u.username AS actor,r.reason AS revokeReason,v.username AS revokedBy
        FROM membership_periods m JOIN audit_log g ON g.id=m.invoice
        LEFT JOIN users u ON u.id=g.actor LEFT JOIN audit_log r ON r.id='revoke:'||m.invoice
        LEFT JOIN users v ON v.id=r.actor
        WHERE m.user_id=? AND m.source=? AND m.manual_tier IS NOT NULL
        ORDER BY (m.revoked IS NULL AND m.end>?) DESC,g.created DESC,m.invoice DESC LIMIT 50`,userId,source,now)
    ]);
    return json({until:current.results[0].until,revision:catalog.revision,source,
      plans:catalog.plans.map((p,i)=>({tier:i+1,days:p.days,visible:p.active})),history:manual.results});
  }
  if(req.method!=='POST')return fail('Phương thức không hợp lệ.',405);
  const b=await req.json() as any;
  if(!b||b.confirm!==userId||!Number.isSafeInteger(b.until)||b.until<0||b.source!==source)
    return fail('Hãy xác nhận đúng tài khoản và thời hạn hội viên.',409);
  const reason=str(b.reason,1,300);
  if(b.action==='grant'){
    const catalog=await bankSettings();
    if(!Number.isInteger(b.tier)||b.tier<1||b.tier>3||!catalog.plans[b.tier-1])return fail('Chọn gói VIP hợp lệ.');
    const period=catalog.plans[b.tier-1];
    if(catalog.revision!==b.revision||period.days!==b.days)return fail(stale,409);
    const intent=str(b.intent,12,64);
    if(!/^[a-zA-Z0-9-]+$/.test(intent))return fail('Mã thao tác không hợp lệ.');
    const id='manual:'+intent;
    const base=Math.max(now,b.until),end=base+period.days*DAY;
    // Compare the expiry and catalog revision inside the INSERT, not just in the UI.
    const [write]=await commitCatalogChange([
      q(`INSERT OR IGNORE INTO membership_periods(invoice,user_id,source,start,end,manual_tier)
        SELECT ?,id,?,?,?,? FROM (${listener}) WHERE ${tail}=?
        AND coalesce((SELECT json_extract(value,'$.revision') FROM app_settings WHERE key='vip_catalog'),'draft')=?`,
        id,source,base,end,b.tier,userId,userId,source,now,b.until,catalog.revision),
      q(`INSERT INTO audit_log(id,actor,target,previous,action,reason,created)
        SELECT ?,?,?,?,'vip-grant',?,? WHERE changes()=1`,id,actor,userId,String(b.until),reason,now)
    ]);
    if(!write.meta.changes){
      const prior=await q(`SELECT m.end FROM membership_periods m JOIN audit_log g ON g.id=m.invoice
        WHERE m.invoice=? AND m.user_id=? AND m.source=? AND m.manual_tier=? AND m.revoked IS NULL
        AND m.end-m.start=? AND g.actor=? AND g.reason=? AND g.previous=?`,
        id,userId,source,b.tier,period.days*DAY,actor,reason,String(b.until)).first<{end:number}>();
      if(!prior)return fail(stale,409);
      return json({ok:true,id,until:prior.end});
    }
    return json({ok:true,id,until:end});
  }
  if(b.action==='revoke'){
    const id=str(b.id,1,90);
    const p=await q(`SELECT start,end FROM membership_periods WHERE invoice=? AND user_id=? AND source=?
      AND manual_tier BETWEEN 1 AND 3 AND revoked IS NULL AND end>?`,id,userId,source,now).first<{start:number,end:number}>();
    if(!p||!id.startsWith('manual:'))return fail('Chỉ thu hồi được kỳ VIP do quản trị viên cấp và còn thời gian.',409);
    const delta=p.end-Math.max(now,p.start);
    // Bring later periods forward by exactly the unused part, preserving all purchased days.
    const [changed]=await commitCatalogChange([
      q(`UPDATE membership_periods SET revoked=? WHERE invoice=? AND user_id IN (${listener}) AND source=?
        AND manual_tier BETWEEN 1 AND 3 AND start=? AND end=? AND revoked IS NULL AND ${tail}=?`,
        now,id,userId,source,p.start,p.end,userId,source,now,b.until),
      q(`INSERT INTO audit_log(id,actor,target,previous,action,reason,created)
        SELECT ?,?,?,?,'vip-revoke',?,? WHERE changes()=1`,'revoke:'+id,actor,userId,String(b.until),reason,now),
      q(`UPDATE membership_periods SET start=start-?,end=end-? WHERE user_id=? AND source=?
        AND revoked IS NULL AND start>=? AND changes()=1`,delta,delta,userId,source,p.end)
    ]);
    if(!changed.meta.changes)return fail(stale,409);
    return json({ok:true,until:b.until-delta});
  }
  return fail('Thao tác hội viên không hợp lệ.');
}
