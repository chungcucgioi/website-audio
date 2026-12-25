import {env} from 'cloudflare:workers';
import {commitCatalogChange} from './catalog-revision';

const encoder=new TextEncoder();
const db=()=>env.DB!;
const q=(sql:string,...values:any[])=>db().prepare(sql).bind(...values);
const id=()=>crypto.randomUUID();
export const DAY=86400000;
export const source='sepay:sandbox';
export const merchant=()=>env.SEPAY_SANDBOX_MERCHANT||'';
export function configured(){
  const key=env.SEPAY_SANDBOX_KEY,ipn=env.SEPAY_SANDBOX_IPN;
  return Boolean(merchant()&&key&&ipn&&key!==ipn&&!key.startsWith('spsk_live_')&&env.CCG_SANDBOX==='1');
}
export async function authenticated(req:Request,secret?:string){
  if(!secret||new URL(req.url).protocol!=='https:')return false;
  const digest=async(v:string)=>new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(v)));
  const [received,expected]=await Promise.all([digest(req.headers.get('X-Secret-Key')||''),digest(secret)]);
  let diff=0;
  for(let i=0;i<32;i++)diff|=received[i]^expected[i];
  return diff===0;
}
export async function checkout(order:any,origin:string){
  if(!configured()||order.environment!==source||order.merchant!==merchant()||order.state!=='pending'||order.expires<=Date.now())return null;
  const back=origin+'/hoi-vien?order='+order.id;
  // SePay uses this exact order and unescaped values, not URLSearchParams.
  const fields={order_amount:String(order.amount),merchant:merchant(),currency:'VND',operation:'PURCHASE',
    order_description:'Chung Cuc Gioi VIP '+order.id,order_invoice_number:order.id,payment_method:'BANK_TRANSFER',
    success_url:back,error_url:back,cancel_url:back};
  const key=await crypto.subtle.importKey('raw',encoder.encode(env.SEPAY_SANDBOX_KEY!),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const message=Object.entries(fields).map(([k,v])=>k+'='+v).join(',');
  const signature=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(message)))));
  return {action:'https://pay-sandbox.sepay.vn/v1/checkout/init',fields:{...fields,signature}};
}
export function audit(actor:string,target:string,previous:string,action:string,reason:string){
  return q('INSERT INTO audit_log(id,actor,target,previous,action,reason,created) VALUES(?,?,?,?,?,?,?)',id(),actor,target,previous,action,reason,Date.now());
}
export const orderById=(invoice:string)=>q('SELECT * FROM orders WHERE id=?',invoice).first<any>();
const money=(x:unknown)=>/^\d{1,12}(\.0{1,2})?$/.test(String(x))?Number(x):NaN;
function parseTime(v:unknown){
  if(typeof v!=='string')return NaN;
  if(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(v))return Date.parse(v.replace(' ','T')+'+07:00');
  return /(?:Z|[+-]\d\d:\d\d)$/.test(v)?Date.parse(v):NaN;
}
const txnKey=(tx:any)=>tx?.id||tx?.transaction_id;
const compact=(v:unknown)=>typeof v==='string'||typeof v==='number'?String(v).slice(0,100):'';
const event=(invoice:string,kind:string,tx:any,result:string)=>{
  const key=compact(txnKey(tx)),amount=compact(tx?.transaction_amount);
  return q('INSERT OR IGNORE INTO payment_events(id,invoice,kind,txn,received,amount,result) VALUES(?,?,?,?,?,?,?)',
    JSON.stringify([source,invoice,kind,key,result]),invoice,kind,key,Date.now(),amount,result);
};
async function review(invoice:string,kind:string,tx:any,reason:string){
  await db().batch([event(invoice,kind,tx,reason),q("UPDATE orders SET reason=?,state=CASE WHEN state='pending' THEN 'review' ELSE state END WHERE id=?",reason,invoice)]);
}

// One atomic D1 batch. No read-modify-write of the account's expiry in JavaScript.
// The payment key and period PK also fence competing IPNs and polling jobs.
async function record(order:any,remote:any,tx:any,paidAt:number){
  const now=Date.now(),invoice=order.id,key=source+':'+compact(txnKey(tx)),reference=compact(remote.order_id);
  const [receipt,period]=await commitCatalogChange([
    q('INSERT OR IGNORE INTO payments(txn,invoice,amount,paid_at,reference) VALUES(?,?,?,?,?)',key,invoice,order.amount,paidAt,reference),
    q("INSERT OR IGNORE INTO membership_periods(invoice,user_id,source,start,end) "+
      "SELECT id,user_id,environment,base,base+days*? FROM ("+
      "SELECT o.id,o.user_id,o.environment,v.days,max(?,coalesce((SELECT max(end) FROM membership_periods m WHERE m.user_id=o.user_id AND m.revoked IS NULL AND m.source=o.environment),0)) base "+
      "FROM orders o JOIN plan_versions v ON o.version=v.version JOIN payments p ON p.invoice=o.id "+
      "WHERE o.id=? AND p.txn=? AND o.state IN ('pending','expired') AND o.reason IS NULL AND o.merchant=? AND o.environment=?)",
      DAY,now,invoice,key,merchant(),source),
    q("UPDATE orders SET state='paid',reference=?,paid_at=?,checked=? WHERE id=? AND state IN ('pending','expired') AND EXISTS (SELECT 1 FROM membership_periods WHERE invoice=?)",reference,paidAt,now,invoice,invoice),
    event(invoice,'ORDER_PAID',tx,'verified'),
    q("INSERT OR IGNORE INTO audit_log(id,actor,target,previous,action,reason,created) SELECT ?,?,?, 'pending','paid',?,? WHERE EXISTS(SELECT 1 FROM membership_periods WHERE invoice=?)",
      'grant:'+invoice,source,invoice,key,now,invoice),
    q("UPDATE orders SET reason=CASE WHEN EXISTS(SELECT 1 FROM payments WHERE txn=? AND invoice<>?) THEN 'Giao dịch trùng đơn khác' WHEN (SELECT count(*) FROM payments WHERE invoice=?)>1 THEN 'Nhiều khoản thu' ELSE reason END WHERE id=?",key,invoice,invoice,invoice)
  ]);
  if(!period.meta.changes){
    const saved=await orderById(invoice);
    if(saved.reason||receipt.meta.changes||!['paid','refunded'].includes(saved.state))
      await review(invoice,'ORDER_PAID',tx,saved.reason||'Đã thu, cần kiểm tra quyền');
  }
}
export async function reconcile(invoice:string,notice?:any){
  const order=await orderById(invoice),kind=compact(notice?.notification_type)||'LOOKUP',tx=notice?.transaction;
  if(!order)return review(invoice,kind,tx,'Mã đơn lạ');
  if(!configured()||order.environment!==source||order.merchant!==merchant())throw Object.assign(new Error('Cấu hình đối soát chưa sẵn sàng.'),{status:503});
  if(notice){
    if(kind==='TRANSACTION_VOID')return review(invoice,kind,tx,'Giao dịch bị hủy');
    if(kind!=='ORDER_PAID'||(notice.merchant&&notice.merchant!==merchant())||
       (notice.merchant_id&&notice.merchant_id!==merchant())||(notice.environment&&notice.environment!=='sandbox'))
      return review(invoice,kind,tx,'Sai sự kiện, cửa hàng hoặc môi trường');
  }
  // IPNs do not always carry a merchant. Confirm under the pinned sandbox account.
  const checked=Date.now();
  await q('UPDATE orders SET checked=? WHERE id=?',checked,invoice).run();
  const response=await fetch('https://pgapi-sandbox.sepay.vn/v1/order/detail/'+encodeURIComponent(invoice),{
    headers:{Authorization:'Basic '+btoa(merchant()+':'+env.SEPAY_SANDBOX_KEY)},redirect:'manual',signal:AbortSignal.timeout(7000)
  });
  if(response.status===404&&checked>order.expires){
    return review(invoice,kind,tx,'Đơn quá hạn chưa tìm thấy tại cổng');
  }
  if(!response.ok)throw Object.assign(new Error('Chưa tra được giao dịch. Vui lòng giữ mã đơn và không chuyển lại.'),{status:503});
  const remote=(await response.json() as any)?.data;
  if(!remote?.order_id||!remote.order_invoice_number||!remote.order_status){
    await db().batch([event(invoice,kind,tx,'Thiếu dữ liệu tra cứu'),q("UPDATE orders SET reason='Thiếu dữ liệu tra cứu' WHERE id=? AND state='pending'",invoice)]);
    return;
  }
  const invalid=(o:any,t:any)=>
    (o?.order_invoice_number!==undefined&&o.order_invoice_number!==invoice)||
    (o?.order_amount!==undefined&&money(o.order_amount)!==order.amount)||
    (o?.order_currency!==undefined&&o.order_currency!=='VND')||
    (o?.merchant_id!==undefined&&o.merchant_id!==merchant())||
    (t?.transaction_amount!==undefined&&money(t.transaction_amount)!==order.amount)||
    (t?.transaction_currency!==undefined&&t.transaction_currency!=='VND');
  if(invalid(remote,null)||invalid(notice?.order,tx)||
    (notice?.order?.order_id&&notice.order.order_id!==remote.order_id)||
    (notice?.order?.order_status&&notice.order.order_status!=='CAPTURED')||
    (tx?.transaction_status&&tx.transaction_status!=='APPROVED')||
    (tx?.transaction_type&&tx.transaction_type!=='PAYMENT'))
    return review(invoice,kind,tx,'Sai mã, tiền hoặc trạng thái giao dịch');
  const all:any[]=Array.isArray(remote.transactions)?remote.transactions:[];
  const approved=all.filter(t=>t.transaction_type==='PAYMENT'&&t.transaction_status==='APPROVED');
  if(all.some(t=>/VOID|REFUND/.test(t.transaction_type)||/VOID|REFUND/.test(t.transaction_status)))return review(invoice,kind,tx,'Cần xác minh hủy hoặc hoàn');
  if(remote.order_status!=='CAPTURED'){
    if(notice||approved.length)return review(invoice,kind,tx,'Chưa khớp thông báo và cổng');
    if(['PENDING','CREATED','UNPAID'].includes(remote.order_status)&&order.expires<=checked)
      return review(invoice,kind,tx,'Đã quá hạn, cần xác minh tại cổng');
    if(['CANCELLED','CANCELED','EXPIRED','FAILED'].includes(remote.order_status))
      await q("UPDATE orders SET state='expired' WHERE id=? AND state='pending'",invoice).run();
    return;
  }
  if(approved.length>1){
    await db().batch(approved.map(t=>event(invoice,kind,t,'Nhiều khoản thu')));
    return review(invoice,kind,tx||approved[0],'Nhiều khoản thu');
  }
  if(!approved.length)return review(invoice,kind,tx,'Thiếu giao dịch được duyệt');
  const payment=approved[0],paidAt=parseTime(payment.transaction_date);
  if(invalid(remote,payment)||remote.order_currency!=='VND'||money(remote.order_amount)!==order.amount||
     payment.transaction_currency!=='VND'||money(payment.transaction_amount)!==order.amount||
     !compact(txnKey(payment))||!Number.isFinite(paidAt)||paidAt<order.created-1000||paidAt>Date.now()+60000||
     (tx?.id&&tx.id!==payment.id)||(tx?.transaction_id&&String(tx.transaction_id)!==String(payment.transaction_id??payment.id)&&(!tx.id||payment.transaction_id!=null)))
    return review(invoice,kind,payment,'Sai số tiền, thời gian hoặc mã giao dịch');
  if(paidAt>order.expires)return review(invoice,kind,payment,'Khoản thu muộn');
  await q("UPDATE orders SET reason=NULL WHERE id=? AND state='pending' AND reason='Thiếu dữ liệu tra cứu'",invoice).run();
  return record(order,remote,payment,paidAt);
}
