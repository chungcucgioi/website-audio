import {dynamicQR,quotePromotion,adminConfig,approveTransfer,bankSettings,bankSource,bankWebhook,cancelPayment,endPending,orderQr,readQr,saveCatalog,storefront,transferInfo} from './bank-membership';
import {env} from 'cloudflare:workers';
import {audit,authenticated,checkout,configured,DAY,merchant,orderById,reconcile,source} from './sepay';
import {commitCatalogChange} from './catalog-revision';
import {manualMembership,validPeriod} from './manual-membership';
import {isLockedEpisode,membershipScope} from './audio-access';
import {visibleSQL,visibleArgs} from './catalog-access';
import {listenerTitle} from './audio-utils';

const q=(sql:string,...values:any[])=>env.DB!.prepare(sql).bind(...values);
const uid=()=>crypto.randomUUID();
const terms=(price:number)=>({version:'sandbox-v1-'+price,price,name:'VIP 30 ngày',days:30,scope:membershipScope});
export async function plan(){
  const saved=await q("SELECT value FROM app_settings WHERE key='vip_test'").first<string>('value');
  const settings=saved?JSON.parse(saved):{};
  const available=!!await q("SELECT 1 AS available FROM episodes e JOIN stories s ON s.id=e.story_id WHERE s.archived=0 AND s.visibility='public' AND e.deleted=0 AND e.published=1 AND e.is_public=0 AND e.bytes>0 LIMIT 1").first();
  const catalog=await bankSettings();
  if(catalog.revision!=='draft'||!settings.enabled||!configured())return storefront(catalog,available);
  const legacy={...terms(settings.price||49000),sandbox:true,available,configured:true,enabled:true,selling:available,active:true};
  return {...legacy,plans:[legacy],draft:false};
}
// All durations share one entitlement. A renewal extends the contiguous paid interval.
export async function membershipSource(){
  return configured()&&(await bankSettings()).revision==='draft'?source:bankSource;
}
export async function membershipFor(user:any){
  if(!user)return null;
  const now=Date.now();
  const rows=(await q(`SELECT m.start,m.end,coalesce(v.name,'Hội viên') AS name FROM membership_periods m
    LEFT JOIN orders o ON o.id=m.invoice LEFT JOIN plan_versions v ON v.version=o.version
    WHERE m.user_id=? AND m.source=? AND m.revoked IS NULL AND m.end>? AND ${validPeriod}
    ORDER BY m.start`,user.id,await membershipSource(),now).all<{start:number,end:number,name:string}>()).results;
  const current=rows[0];
  if(!current||current.start>now)return null;
  let until=current.end;
  for(const period of rows.slice(1)){
    if(period.start>until)break;
    until=Math.max(until,period.end);
  }
  return {...current,until};
}
export async function vipUntil(user:any){return (await membershipFor(user))?.until||0}
export function included(e:any,membership:{until:number}|null){
  return isLockedEpisode(e)&&!!membership&&membership.until>Date.now();
}
const publicOrders="SELECT o.id,o.environment,o.user_id,o.amount,v.price AS listPrice,o.currency,o.created,o.expires,CASE WHEN o.environment='bank:v1' AND o.state='pending' AND o.expires<=unixepoch('subsec')*1000 THEN 'expired' ELSE o.state END AS state,o.reason,o.reference,o.paid_at,o.episode_id,o.story_id,o.label,v.name,v.scope,v.days,v.version,m.start,m.end,m.revoked FROM orders o JOIN plan_versions v ON v.version=o.version LEFT JOIN membership_periods m ON m.invoice=o.id";
async function orderResponse(o:any,url:URL,ctx:any){
  const order=await q(publicOrders+' WHERE o.id=?',o.id).first();
  const policy=o.environment===bankSource?await q("SELECT json_extract(value,'$.policy') AS policy FROM app_settings WHERE key=?",'vip_payee:'+o.merchant).first<string>('policy'):null;
  return ctx.json({order,policy,checkout:await checkout(o,url.origin),transfer:await transferInfo(o)});
}

async function createOrder(req:Request,u:any,url:URL,ctx:any){
  if(u.role==='admin')ctx.fail('Hãy sử dụng tài khoản người nghe để thử mua gói.',403);
  const {str,fail}=ctx,b=await req.json() as any,intent=str(b.intent,12,80);
  await endPending(u.id);
  const existing=await q('SELECT * FROM orders WHERE user_id=? AND intent=?',u.id,intent).first();
  if(existing){
    if(existing.version!==b.version||existing.episode_id!==(b.episodeId||null))fail('Yêu cầu này đã được dùng cho đơn khác.',409);
    return orderResponse(existing,url,ctx);
  }
  const offer=await plan(),now=Date.now(),p=offer.plans.find(item=>item.version===b.version);
  if(!p?.selling)return fail('Gói tạm dừng hoặc đã đổi giá. Vui lòng kiểm tra lại.',409);
  const amount=b.code?await quotePromotion(p.version,b.code,u.id,ctx):p.price;
  const original='listPrice' in p?p.listPrice:p.price;
  let e:any=null;
  if(b.episodeId){
    e=await ctx.episode(str(b.episodeId));
    if(!isLockedEpisode(e)||!await ctx.findVisibleStory(u,e.story_id)||await ctx.allowed(u,e))fail('Tập không còn cần hoặc không thuộc gói này.',409);
  }else if((await vipUntil(u))>now&&b.renew!==true)fail('Bạn đang là hội viên. Hãy chọn Gia hạn.',409);
  const invoice='CCG'+uid().replaceAll('-','').slice(0,20).toUpperCase();
  const rev=p.version.slice(0,p.version.lastIndexOf('-'));
  const environment=p.sandbox?source:bankSource;
  const guard=p.sandbox?"EXISTS(SELECT 1 FROM app_settings WHERE key='vip_test' AND value=?) AND NOT EXISTS(SELECT 1 FROM app_settings WHERE key='vip_catalog')":
    "EXISTS(SELECT 1 FROM app_settings WHERE key='vip_catalog' AND json_extract(value,'$.revision')=?)";
  const setting=p.sandbox?JSON.stringify({enabled:true,price:p.price}):rev;
  const result=await env.DB!.batch([
    q('INSERT OR IGNORE INTO plan_versions(version,name,days,price,scope,created) VALUES(?,?,?,?,?,?)',p.version,p.name,p.days,original,p.scope,now),
    q("INSERT OR IGNORE INTO orders(id,user_id,intent,version,amount,currency,merchant,environment,episode_id,story_id,label,created,expires) "+
      "SELECT ?,?,?,?,?,'VND',?,?,?,?,?,?,? WHERE "+guard+" "+
      "AND NOT EXISTS(SELECT 1 FROM orders WHERE user_id=? AND environment=? AND state='review') "+
      "AND (?=1 OR NOT EXISTS(SELECT 1 FROM membership_periods WHERE user_id=? AND end>? AND revoked IS NULL AND source=?))",
      invoice,u.id,intent,p.version,amount,p.sandbox?merchant():rev,environment,e?.id||null,e?.story_id||null,e?(listenerTitle(e)==='Tập '+e.number?listenerTitle(e):'Tập '+e.number+' · '+listenerTitle(e)):null,now,now+15*60000,setting,u.id,environment,b.renew===true?1:0,u.id,now,environment),
    q("SELECT * FROM orders WHERE user_id=? AND environment=? AND (intent=? OR state='pending') ORDER BY intent=? DESC LIMIT 1",u.id,environment,intent,intent)
  ]);
  const order=result[2].results[0] as any;
  if(!order)fail('Kiểm tra quyền hiện tại và đơn cần đối soát trong Gói của tôi.',409);
  if(order.episode_id!==(e?.id||null)||order.version!==p.version||order.amount!==amount)fail('Bạn đã có một đơn khác đang chờ. Mở Gói của tôi để xem.',409);
  return orderResponse(order,url,ctx);
}
async function adjust(ctx:any,admin:any,b:any){
  const {fail,str}=ctx,invoice=str(b.invoice),reason=str(b.reason,5,500),o=await orderById(invoice);
  if(!o)fail('Không tìm thấy đơn.',404);
  const now=Date.now(),ops:D1PreparedStatement[]=[];
  if(b.action==='approve'&&o.environment===bankSource)return approveTransfer(o,admin,b,reason,ctx);
  if(b.action==='recheck'&&o.environment===bankSource)fail('Hãy đối chiếu giao dịch với sao kê ngân hàng.',409);
  if(b.action==='refund'){
    if(o.environment===bankSource&&b.confirm!==invoice)fail('Cần xác nhận đã hoàn tiền qua ngân hàng.',409);
    if(o.state!=='paid')fail('Chỉ ghi nhận hoàn tiền cho đơn đã thu.',409);
    const period=await q('SELECT * FROM membership_periods WHERE invoice=? AND revoked IS NULL',invoice).first<any>();
    if(!period)fail('Kỳ đã thu hồi hoặc không tồn tại.',409);
    // Remove only the unused part of this period; shift later renewals by the same length.
    const delta=Math.max(0,period.end-Math.max(period.start,now));
    const [changed]=await commitCatalogChange([
      q("UPDATE orders SET state='refunded',reason=NULL WHERE id=? AND state='paid' AND EXISTS(SELECT 1 FROM membership_periods WHERE invoice=? AND revoked IS NULL AND start=? AND end=?)",invoice,invoice,period.start,period.end),
      q("INSERT INTO audit_log(id,actor,target,previous,action,reason,created) SELECT ?,?,?,'paid','refund',?,? WHERE changes()=1",'refund:'+invoice,admin.id,invoice,reason,now),
      q('UPDATE membership_periods SET revoked=? WHERE invoice=? AND revoked IS NULL AND changes()=1',now,invoice),
      q('UPDATE membership_periods SET start=start-?,end=end-? WHERE user_id=? AND source=? AND start>=? AND revoked IS NULL AND changes()=1',
        delta,delta,o.user_id,o.environment,period.end)
    ]);
    if(!changed.meta.changes)fail('Kỳ VIP đã đổi. Hãy tải lại để kiểm tra.',409);
    return ctx.json({ok:true});
  }else if(b.action==='restore'){
    if(o.state!=='paid'||!await q('SELECT 1 FROM payments WHERE invoice=?',invoice).first())fail('Cần giao dịch đã xác minh trước khi cấp bù.',409);
    ops.push(q("INSERT OR IGNORE INTO membership_periods(invoice,user_id,source,start,end) SELECT ?,?,?,base,base+days*? FROM (SELECT days,max(?,coalesce((SELECT max(end) FROM membership_periods WHERE user_id=? AND source=? AND revoked IS NULL),0)) base FROM plan_versions WHERE version=?)",invoice,o.user_id,o.environment,DAY,now,o.user_id,o.environment,o.version));
  }else if(b.action==='return-unmatched'){
    if(o.environment!==bankSource||o.state!=='review'||b.confirm!==invoice)fail('Hãy xác nhận đã xử lý khoản chuyển sai.',409);
    const [closed]=await commitCatalogChange([
      q("UPDATE orders SET state='expired',reason='Đã xử lý khoản chuyển sai' WHERE id=? AND state='review' AND NOT EXISTS(SELECT 1 FROM payments WHERE invoice=?) AND NOT EXISTS(SELECT 1 FROM payment_events WHERE invoice=? AND kind='BANK_IN' AND resolved IS NULL)",invoice,invoice,invoice),
      q("INSERT INTO audit_log(id,actor,target,previous,action,reason,created) SELECT ?,?,?,'review','return-unmatched',?,? WHERE changes()=1",uid(),admin.id,invoice,reason,now)
    ]);
    if(!closed.meta.changes)fail('Còn sự kiện chưa đối chiếu hoặc trạng thái đơn đã đổi.',409);
    return ctx.json({ok:true});
  }else if(b.action==='close'){
    if(!['pending','review'].includes(o.state)||o.expires>now)fail('Đơn chưa hết hạn hoặc đã xử lý.',409);
    if(await q('SELECT 1 FROM payments WHERE invoice=?',invoice).first())fail('Đã có khoản thu. Cần đối soát.',409);
    ops.push(q("UPDATE orders SET state='expired',reason=NULL WHERE id=? AND state IN ('pending','review') AND NOT EXISTS(SELECT 1 FROM payments WHERE invoice=?)",invoice,invoice));
  }else if(b.action==='recheck'){
    if(o.state!=='review'&&!o.reason)fail('Đơn không cần xử lý.',409);
    if(o.state==='review'&&await q("SELECT 1 FROM orders WHERE user_id=? AND state='pending'",o.user_id).first())fail('Còn đơn chờ.',409);
    ops.push(q("UPDATE orders SET reason=NULL,state=CASE WHEN state='review' THEN 'pending' ELSE state END WHERE id=?",invoice));
  }else fail('Thao tác không hợp lệ.');
  await commitCatalogChange([...ops,audit(admin.id,invoice,o.state,b.action,reason)]);
  if(b.action==='recheck')await reconcile(invoice);
  return ctx.json({ok:true});
}

export async function serverCallback(req:Request,ctx:any){
  const {pathname}=new URL(req.url);
  if(pathname==='/api/payments/bank/webhook')return bankWebhook(req,ctx);
  const cron=pathname==='/api/payments/reconcile';
  if(!cron&&pathname!=='/api/payments/sepay/ipn')return null;
  if(req.method!=='POST'||!configured()||(cron&&(env.CCG_CRON_SECRET===env.SEPAY_SANDBOX_IPN||env.CCG_CRON_SECRET===env.SEPAY_SANDBOX_KEY))||!(await authenticated(req,cron?env.CCG_CRON_SECRET:env.SEPAY_SANDBOX_IPN)))ctx.fail('Không được phép.',403);
  if(cron){
    const rows=await q("SELECT id FROM orders WHERE state='pending' AND environment=? AND checked<? ORDER BY checked LIMIT 12",source,Date.now()-60000).all<any>();
    const outcomes=await Promise.allSettled(rows.results.map(row=>reconcile(row.id)));
    return ctx.json({checked:outcomes.length,failed:outcomes.filter(o=>o.status==='rejected').length});
  }
  const notice=await req.json() as any;
  const invoice=ctx.str(notice?.order?.order_invoice_number,1,100);
  await reconcile(invoice,notice);
  return ctx.json({success:true});
}

export async function membershipRoute(req:Request,ctx:any){
  const url=new URL(req.url),path=url.pathname.slice(5),{required,user,fail,json,str}=ctx;
  const get=req.method==='GET',post=req.method==='POST';
  const manual=path.match(/^admin\/users\/([^/]+)\/membership$/);
  if(manual){
    const admin=await required(req,true);
    return manualMembership(req,ctx,admin.id,manual[1],await membershipSource());
  }
  // Donations expose only the current QR, never the payee record or a historical order.
  if(path==='donate/qr'&&get)return readQr((await bankSettings()).payee.qr,ctx);
  if(path==='plans'&&get){
    const p=await plan(),id=url.searchParams.get('episodeId'),u=await user(req);
    if(id){
      const e=await q("SELECT e.*,s.visibility AS story_visibility FROM episodes e JOIN stories s ON e.story_id=s.id WHERE e.id=? AND e.deleted=0 AND e.published=1 AND s.archived=0 AND "+visibleSQL(),id,...visibleArgs(u)).first<any>();
      if(!e||!isLockedEpisode(e)||await ctx.allowed(u,e))return json({plans:[]});
    }
    return json({plans:p.plans.filter(t=>t.selling)});
  }
  if(path==='plans/quote'&&post){
    const u=await required(req),b=await req.json() as any;
    return json({amount:await quotePromotion(str(b.version),b.code,u.id,ctx)});
  }
  if(path==='orders'&&post)return createOrder(req,await required(req),url,ctx);
  if(path==='orders'&&get){
    const u=await required(req);
    const orders=await q(publicOrders+' WHERE o.user_id=? ORDER BY o.created DESC',u.id).all();
    const cases=await q('SELECT * FROM support_cases WHERE user_id=? ORDER BY created DESC LIMIT 100',u.id).all();
    return json({orders:orders.results,cases:cases.results,until:await vipUntil(u)});
  }
  if(path.startsWith('orders/')){
    const u=await required(req),[,invoice,action]=path.split('/'),o=await orderById(invoice);
    if(!o||o.user_id!==u.id&&u.role!=='admin')fail('Không tìm thấy đơn.',404);
    if(get&&action==='qr')return orderQr(o,ctx);
    if(post&&action==='cancel')return cancelPayment(o,u,ctx);
    if(post&&action==='check'){
      if(o.environment===bankSource)await endPending(o.user_id);
      else if(o.checked<Date.now()-4000)await reconcile(invoice);
    }else if(!get)fail('Không hỗ trợ.',405);
    return orderResponse(await orderById(invoice),url,ctx);
  }
  if(path==='support'&&get){
    const u=await required(req);
    const cases=await q('SELECT id,body,created,resolved,resolution FROM support_cases WHERE user_id=? ORDER BY created DESC LIMIT 100',u.id).all();
    return json({items:cases.results});
  }
  if(path==='support'&&post){
    const u=await user(req),b=await req.json() as any;
    const invoice=b.invoice?str(b.invoice):null,story=b.storyId?str(b.storyId):null,episode=b.episodeId?str(b.episodeId):null;
    if(invoice&&(!u||(await orderById(invoice))?.user_id!==u.id))fail('Không tìm thấy đơn.',404);
    if(story&&!await ctx.findVisibleStory(u,story))fail('Không tìm thấy truyện.',404);
    if(episode){
      const e=await ctx.episode(episode);
      if(!e.published||e.story_id!==story)fail('Không tìm thấy tập.',404);
    }
    const id=uid(),body=str(b.body,5,1200);
    const device=/Mobile|Android/i.test(req.headers.get('User-Agent')||'')?'Di động':'Máy tính';
    const position=Number.isFinite(b.position)?Math.max(0,Math.round(b.position)):0;
    await env.DB!.batch([q('INSERT INTO support_cases(id,user_id,invoice,episode_id,story_id,position,device,body,created) VALUES(?,?,?,?,?,?,?,?,?)',id,u?.id||null,invoice,episode,story,position,device,body,Date.now()),audit(u?.id||'guest',id,'','opened','Báo lỗi')]);
    return json({id});
  }
  if(path==='listen-metric'&&post){
    const u=await user(req),b=await req.json() as any;
    if(!['sample','sample-list','play','return','checkout','post-purchase'].includes(b.kind))fail('Không hợp lệ.');
    if(b.kind==='post-purchase'){
      if(u&&u.role!=='admin'&&typeof b.episodeId==='string'){
        const now=Date.now();
        // At most one first play per active paid period. No device or IP identifier.
        await q("INSERT OR IGNORE INTO audit_log(id,actor,target,previous,action,reason,created) "+
          "SELECT 'play:'||m.invoice,'player',m.invoice,'paid','played','Phát VIP lần đầu',? FROM membership_periods m "+
          "JOIN episodes e ON e.id=? JOIN stories s ON s.id=e.story_id WHERE m.user_id=? AND m.source=? "+
          "AND m.start<=? AND m.end>? AND m.revoked IS NULL AND m.manual_tier IS NULL AND e.published=1 AND e.deleted=0 "+
          "AND e.is_public=0 AND e.bytes>0 AND s.archived=0 AND "+visibleSQL(),
          now,b.episodeId,u.id,await membershipSource(),now,now,...visibleArgs(u)).run();
      }
      return json({ok:true});
    }
    if(u?.role!=='admin')await q('INSERT INTO listen_metrics(day,kind,environment,total) VALUES(?,?,?,1) ON CONFLICT(day,kind,environment) DO UPDATE SET total=total+1',new Date().toISOString().slice(0,10),b.kind,configured()?source:'catalog').run();
    return json({ok:true});
  }
  if(!path.startsWith('admin/membership'))return null;
  const admin=await required(req,true);
  if(path==='admin/membership/preview-qr'&&post){
    const b=await req.json() as any;
    const account=str(b.account,4,34),bank=str(b.bank,1,80);
    if(!/^[a-zA-Z0-9]{4,34}$/.test(account))fail('Kiểm tra số tài khoản.');
    return dynamicQR({account,bank},1000,'CCGTEST',ctx);
  }
  if(path==='admin/membership/catalog'&&post)return saveCatalog(req,admin,ctx);
  if(path==='admin/membership/qr'&&get)return readQr((await bankSettings()).payee.qr,ctx);
  if(path!=='admin/membership')fail('Không tìm thấy chức năng.',404);
  if(get){
    const rows=async(sql:string)=>(await q(sql).all()).results;
    const [orders,events,cases,logs,metrics]=await Promise.all([
      rows(publicOrders+" ORDER BY (o.state='paid' AND m.invoice IS NULL) DESC,(o.reason IS NOT NULL) DESC,o.created DESC"),
      rows("SELECT * FROM payment_events WHERE kind='BANK_IN' AND result<>'Đã xác nhận' AND resolved IS NULL OR id IN (SELECT id FROM payment_events ORDER BY received DESC LIMIT 100) ORDER BY received DESC"),
      rows('SELECT * FROM support_cases ORDER BY resolved IS NULL DESC,created DESC LIMIT 200'),
      rows('SELECT * FROM audit_log ORDER BY created DESC LIMIT 100'),
      rows("SELECT * FROM listen_metrics WHERE day >= date('now','-29 days') ORDER BY day DESC")]);
    const catalog=await adminConfig();
    const stats=await q("SELECT count(*) AS orders,count(o.paid_at) AS paid,"+
      "sum(CASE WHEN m.start<=? THEN 1 ELSE 0 END) AS started,count(played.id) AS played,"+
      "avg(max(0,granted.created-o.paid_at)) AS wait FROM orders o JOIN users u ON o.user_id=u.id "+
      "LEFT JOIN membership_periods m ON m.invoice=o.id LEFT JOIN audit_log granted ON granted.id='grant:'||o.id "+
      "LEFT JOIN audit_log played ON played.id='play:'||o.id WHERE o.environment=? AND u.role<>'admin'",Date.now(),catalog.revision==='draft'?source:bankSource).first();
    return json({orders,events,cases,logs,metrics,stats,catalog,plan:await plan()});
  }
  if(!post)fail('Không hỗ trợ.',405);
  const b=await req.json() as any;
  if(b.action==='plan'){
    if((await bankSettings()).revision!=='draft')fail('Đã chuyển sang cấu hình chuyển khoản.',409);
    if(!Number.isSafeInteger(b.price)||b.price<1000||b.price>10000000||typeof b.enabled!=='boolean')fail('Giá thử chưa hợp lệ.');
    const previous=await plan(),p=terms(b.price);
    if(b.enabled&&!configured())fail('Chưa có cấu hình SePay Sandbox riêng.',409);
    await commitCatalogChange([
      q('INSERT OR IGNORE INTO plan_versions(version,name,days,price,scope,created) VALUES(?,?,?,?,?,?)',p.version,p.name,p.days,p.price,p.scope,Date.now()),
      q("INSERT INTO app_settings(key,value) VALUES('vip_test',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",JSON.stringify({enabled:b.enabled,price:b.price})),
      audit(admin.id,p.version,previous.version,b.enabled?'enable':'pause',str(b.reason,5,500))]);
    return json({ok:true});
  }
  if(b.action==='resolve-bank'){
    const reason=str(b.reason,5,500),id=str(b.id);
    const [changed]=await env.DB!.batch([
      q("UPDATE payment_events SET resolved=? WHERE id=? AND kind='BANK_IN' AND result<>'Đã xác nhận' AND resolved IS NULL",Date.now(),id),
      q("INSERT INTO audit_log(id,actor,target,previous,action,reason,created) SELECT ?,?,?, 'review','bank-resolved',?,? WHERE changes()=1",
        uid(),admin.id,id,reason,Date.now())
    ]);
    if(!changed.meta.changes)fail('Sự kiện đã được xử lý hoặc không tồn tại.',409);
    return json({ok:true});
  }
  if(b.action==='resolve'){
    const resolution=str(b.reason,5,500),id=str(b.id);
    const [result]=await env.DB!.batch([q('UPDATE support_cases SET resolution=?,resolved=? WHERE id=? AND resolved IS NULL',resolution,Date.now(),id),audit(admin.id,id,'opened','resolved',resolution)]);
    if(!result.meta.changes)fail('Yêu cầu đã được xử lý.',409);
    return json({ok:true});
  }
  return adjust(ctx,admin,b);
}
