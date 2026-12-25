import {normalizeCode,refundPolicy} from './vip-offer';
import {env} from 'cloudflare:workers';
import {commitCatalogChange} from './catalog-revision';
import {DAY,orderById} from './sepay';
import {coverMime} from './story-transfer';

const q=(sql:string,...args:any[])=>env.DB!.prepare(sql).bind(...args);
const setting=(name:string)=>q('SELECT value FROM app_settings WHERE key=?',name).first<string>('value');
export const bankSource='bank:v1';
const benefits='Nghe mọi tập đã khóa trong các truyện bạn có quyền xem\nBao gồm tập mới trong thời hạn gói\nGiữ tiến độ khi đổi thiết bị';
type Tier={salePrice?:number|null,requireCode?:boolean,code?:string,name:string,price:number,days:number,scope:string,active:boolean};
type Payee={dynamic?:boolean,bank:string,account:string,holder:string,qr:string,auto:boolean};
type Config={policy?:string,revision:string,enabled:boolean,plans:Tier[],payee:Payee};
const blank:Config={revision:'draft',enabled:false,payee:{bank:'',account:'',holder:'',qr:'',auto:false},
  plans:[30,180,365].map((days,i)=>({days,name:'Hội viên '+days+' ngày',price:[49000,249000,449000][i],scope:benefits,active:true}))};
export async function bankSettings():Promise<Config>{
  const value=await setting('vip_catalog');
  return value?JSON.parse(value):blank;
}
function secret(){
  const key=env.SEPAY_BANK_WEBHOOK_SECRET;
  if(!key||key.length<24||[env.SEPAY_SANDBOX_IPN,env.SEPAY_SANDBOX_KEY,env.CCG_CRON_SECRET].includes(key))return;
  return key;
}
export const adminConfig=async()=>({policy:refundPolicy,...await bankSettings(),webhookReady:!!secret()});
export function storefront(c:Config,available:boolean){
  const configured=!!((c.payee.qr||c.payee.dynamic)&&c.payee.account&&(!c.payee.auto||secret()));
  // Explicit public projection: never spread administrator credentials into state or /plans.
  const plans=c.plans.map((tier,i)=>({
    name:tier.name,active:tier.active,days:tier.days,scope:tier.scope,listPrice:tier.price,
    price:tier.requireCode?tier.price:tier.salePrice||tier.price,
    salePrice:tier.salePrice||null,requireCode:!!tier.requireCode,version:c.revision+'-'+i,sandbox:false,
    selling:tier.active&&c.enabled&&configured&&available})).filter(t=>t.active);
  return {...plans[0],plans,policy:c.policy||refundPolicy,hasDonateQr:!!c.payee.qr,enabled:c.enabled,available,configured,draft:c.revision==='draft'};
}
export async function quotePromotion(version:string,code:unknown,userId:string,ctx:any){
  const c=await bankSettings();
  const tier=c.plans.find((p,i)=>p.active&&c.revision+'-'+i===version);
  if(!tier?.requireCode||!tier.salePrice||!c.enabled)return ctx.fail('Gói đã thay đổi hoặc không cần mã.',409);
  const now=Date.now();
  const tries=await q("INSERT INTO attempts(id,count,window) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET count=CASE WHEN window<? THEN 1 ELSE count+1 END, window=CASE WHEN window<? THEN ? ELSE window END RETURNING count",
    'vip-code:'+userId,now,now-600000,now-600000,now).first<number>('count');
  if(!tries||tries>20)return ctx.fail('Bạn đã thử nhiều lần. Vui lòng thử lại sau 10 phút.',429);
  if(typeof code!=='string'||code.length>64||!tier.code||normalizeCode(code)!==tier.code)
    return ctx.fail('Mã giảm giá không đúng cho gói này. Hãy kiểm tra hoặc xóa mã để mua theo giá gốc.');
  return tier.salePrice;
}
async function payeeOf(o:any):Promise<Payee>{
  const saved=await setting('vip_payee:'+o.merchant);
  if(!saved)throw Object.assign(new Error('Thiếu thông tin nhận tiền của đơn này.'),{status:409});
  return JSON.parse(saved);
}
export async function transferInfo(o:any){
  if(o.environment!==bankSource||o.state!=='pending'||o.expires<=Date.now()||o.reason)return null;
  const {bank,account,holder,auto,dynamic}=await payeeOf(o);
  return {bank,account,holder,dynamic:!!dynamic,auto:auto&&!!secret(),qr:'/api/orders/'+o.id+'/qr'};
}
export async function readQr(id:string,ctx:any){
  if(!/^vip-qr\/[a-f0-9-]{36}$/.test(id))return ctx.fail('Chưa có ảnh QR.',404);
  const obj=await env.BUCKET!.get(id);
  if(!obj)return ctx.fail('Không tìm thấy QR.',404);
  return new Response(obj.body,{headers:{'Content-Type':obj.httpMetadata?.contentType||'application/octet-stream',
    'Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'}});
}
export async function orderQr(o:any,ctx:any){
  if(!(await transferInfo(o)))return ctx.fail('Đơn không còn nhận chuyển khoản.',409);
  const payee=await payeeOf(o);
  if(!payee.dynamic)return readQr(payee.qr,ctx);
  return dynamicQR(payee,o.amount,o.id,ctx);
}
export async function dynamicQR(payee:Pick<Payee,'bank'|'account'>,amount:number,memo:string,ctx:any){
  // Explicit merchant opt-in. Do not forward cookies, buyer identity or the discount code.
  const params=new URLSearchParams({acc:payee.account,bank:payee.bank,amount:String(amount),des:memo,template:'qronly'});
  const response=await fetch('https://vietqr.app/img?'+params,{redirect:'manual',signal:AbortSignal.timeout(8000)});
  const mime=response.headers.get('content-type')?.split(';')[0];
  if(!response.ok||!mime||!['image/png','image/jpeg','image/webp'].includes(mime))return ctx.fail('Không tạo được VietQR.',502);
  return new Response(response.body,{headers:{'Content-Type':mime,'Cache-Control':'private, no-store',
    'Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'}});

}

// A configuration revision is also the immutable recipient snapshot for its orders.
export async function saveCatalog(req:Request,admin:any,ctx:any){
  const {str,fail}=ctx;
  if(Number(req.headers.get('Content-Length'))>3*1024*1024)fail('Ảnh QR tối đa 2 MB.');
  const form=await req.formData();
  const b=JSON.parse(String(form.get('settings')||'null'));
  const previous=await bankSettings();
  if(!b||b.revision!==previous.revision)fail('Cấu hình vừa thay đổi. Tải lại trước khi lưu.',409);
  if(!Array.isArray(b.plans)||b.plans.length!==3||typeof b.enabled!=='boolean')fail('Kiểm tra ba gói VIP.');
  if((previous.plans.some((p,i)=>p.salePrice&&b.plans[i]?.salePrice===undefined)||previous.payee.dynamic&&b.dynamic===undefined))
    fail('Hãy tải lại trình quản trị trước khi sửa ưu đãi.',409);
  const plans:Tier[]=b.plans.map((p:any)=>{
    if(!Number.isSafeInteger(p.price)||p.price<1000||p.price>10000000||!Number.isSafeInteger(p.days)||p.days<1||p.days>3650||typeof p.active!=='boolean')
      fail('Giá từ 1.000 đến 10.000.000 đồng. Thời hạn từ 1 đến 3.650 ngày.');
    const scope=str(p.scope,1,1200).split(/\r?\n/).map((s:string)=>s.trim()).filter(Boolean);
    if(!scope.length||scope.length>8)fail('Nhập từ 1 đến 8 quyền lợi mỗi gói.');
    const salePrice=p.salePrice??null,requireCode=p.requireCode===true;
    if(salePrice!==null&&(!Number.isSafeInteger(salePrice)||salePrice<1000||salePrice>=p.price))
      fail('Giá sau giảm phải từ 1.000 đồng và thấp hơn giá gốc.');
    if(p.requireCode!==undefined&&typeof p.requireCode!=='boolean')fail('Kiểm tra chế độ giảm giá.');
    const code=requireCode?normalizeCode(str(p.code,1,40)):'';
    if(requireCode&&(!salePrice||!/^[A-Z0-9_-]{1,40}$/.test(code)))
      fail('Nhập giá sau giảm và mã gồm chữ không dấu, số, dấu gạch ngang hoặc gạch dưới.');
    return {salePrice,requireCode,code,name:str(p.name,1,60),scope:scope.join('\n'),price:p.price,days:p.days,active:p.active};
  });
  if(!plans.some(p=>p.active))fail('Cần ít nhất một gói hiển thị. Tắt mở bán nếu muốn tạm ngừng nhận đơn.');
  const revision=crypto.randomUUID(),reason=str(b.reason,5,300);
  const qr=form.get('qr'),file=qr instanceof File&&qr.size?qr:null;
  const payee:Payee={dynamic:b.dynamic===true,bank:str(b.bank,0,80),account:str(b.account,0,34),holder:str(b.holder,0,100),auto:b.auto===true,
    qr:file?'vip-qr/'+revision:b.removeQr===true?'':previous.payee.qr};
  if(payee.account&&!/^[a-zA-Z0-9]{4,34}$/.test(payee.account))fail('Kiểm tra số tài khoản.');
  if(b.enabled){
    if(!payee.bank||!payee.account||!payee.holder||(!payee.dynamic&&!payee.qr))fail('Nhập đủ thông tin nhận tiền và chọn VietQR động hoặc tải ảnh QR.');
    if(payee.auto&&!secret())fail('Thiếu khóa xác thực webhook riêng cho chuyển khoản.',409);
    if(!b.confirmed)fail('Hãy kiểm tra QR và tài khoản trước khi mở bán.');
    if(!payee.dynamic&&!file&&(previous.payee.bank!==payee.bank||previous.payee.account!==payee.account))fail('Hãy cập nhật ảnh QR cho tài khoản mới.');
    if(!payee.dynamic&&!file&&!await env.BUCKET!.head(payee.qr))fail('Cần tải lại ảnh QR.');
  }
  if(!file&&previous.payee.qr&&payee.qr&&(previous.payee.bank!==payee.bank||previous.payee.account!==payee.account))
    fail('Thay hoặc gỡ QR cũ khi đổi ngân hàng hoặc tài khoản.');
  if(file){
    if(file.size>2*1024*1024)fail('Ảnh QR tối đa 2 MB.');
    const bytes=new Uint8Array(await file.arrayBuffer()),mime=coverMime(bytes);
    if(!mime)fail('Chỉ nhận ảnh QR PNG, JPEG hoặc WebP.');
    await env.BUCKET!.put(payee.qr,bytes,{httpMetadata:{contentType:mime!}});
  }
  const config:Config={revision,payee,plans,enabled:b.enabled,policy:b.policy==null?previous.policy||refundPolicy:str(b.policy,5,2000)};
  const saved=JSON.stringify(config);
  const [result]=await commitCatalogChange([
    q("INSERT INTO app_settings(key,value) VALUES('vip_catalog',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE json_extract(app_settings.value,'$.revision')=?",saved,previous.revision),
    q("INSERT INTO app_settings(key,value) SELECT ?,? WHERE EXISTS(SELECT 1 FROM app_settings WHERE key='vip_catalog' AND value=?)",'vip_payee:'+revision,JSON.stringify({...payee,policy:config.policy}),saved),
    q("INSERT INTO audit_log(id,actor,target,previous,action,reason,created) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM app_settings WHERE key='vip_catalog' AND value=?)",
      crypto.randomUUID(),admin.id,revision,previous.revision,b.enabled?'vip-open':'vip-draft',reason,Date.now(),saved)
  ]);
  if(!result.meta.changes){
    if(file)await env.BUCKET!.delete(payee.qr);
    fail('Cấu hình đã được thay đổi ở cửa sổ khác.',409);
  }
  return ctx.json({ok:true});
}

export async function endPending(userId:string){
  await q("UPDATE orders SET state='expired' WHERE environment=? AND user_id=? AND state='pending' AND expires<=? AND NOT EXISTS(SELECT 1 FROM payments WHERE invoice=orders.id)",bankSource,userId,Date.now()).run();
}
export async function cancelPayment(o:any,user:any,ctx:any){
  if(o.user_id!==user.id||o.environment!==bankSource)ctx.fail('Không thể hủy đơn này.',403);
  const result=await q("UPDATE orders SET state='expired',reason='Người mua đã hủy' WHERE id=? AND state='pending' AND NOT EXISTS(SELECT 1 FROM payments WHERE invoice=?)",o.id,o.id).run();
  if(!result.meta.changes)ctx.fail('Trạng thái đơn đã đổi. Vui lòng kiểm tra lại.',409);
  return ctx.json({ok:true});
}

// The write of a unique transaction, period, receipt and audit trail is one D1 batch.
// Only a signed bank message or an authenticated administrator may reach this function.
async function settle(o:any,actor:string,txn:string,ref:string,paid:number,reason:string,manual=false){
  const now=Date.now(),key='bank:'+txn;
  const [payment]=await commitCatalogChange([
    q("INSERT OR IGNORE INTO payments(txn,invoice,amount,paid_at,reference) SELECT ?,o.id,o.amount,?,? FROM orders o "+
      "JOIN users u ON u.id=o.user_id AND u.archived_at IS NULL WHERE o.id=? AND o.environment=? AND o.amount=? AND "+
      (manual?"o.state IN ('pending','review','expired')":"o.state='pending' AND o.expires>? AND o.reason IS NULL")+
      " AND NOT EXISTS(SELECT 1 FROM payments WHERE invoice=o.id OR reference=?) "+
      (manual?"":"AND NOT EXISTS(SELECT 1 FROM payment_events WHERE id=?)"),
      key,paid,ref,o.id,bankSource,o.amount,...(manual?[]:[now]),ref,...(manual?[]:[key])),
    q("INSERT OR IGNORE INTO membership_periods(invoice,user_id,source,start,end) "+
      "SELECT id,user_id,environment,base,base+days*? FROM (SELECT o.id,o.user_id,o.environment,v.days,"+
      "max(?,coalesce((SELECT max(end) FROM membership_periods m WHERE m.user_id=o.user_id AND m.source=o.environment AND m.revoked IS NULL),0)) base "+
      "FROM orders o JOIN plan_versions v ON v.version=o.version JOIN payments p ON p.invoice=o.id WHERE o.id=? AND p.txn=? AND o.state IN ('pending','review','expired'))",
      DAY,now,o.id,key),
    q("UPDATE orders SET state='paid',reason=NULL,reference=?,paid_at=?,checked=? WHERE id=? AND state IN ('pending','review','expired') "+
      "AND EXISTS(SELECT 1 FROM membership_periods m JOIN payments p ON p.invoice=m.invoice WHERE m.invoice=? AND p.txn=?)",ref,paid,now,o.id,o.id,key),
    q("INSERT OR IGNORE INTO audit_log(id,actor,target,previous,action,reason,created) SELECT ?,?,?,?,'paid',?,? WHERE EXISTS(SELECT 1 FROM payments WHERE invoice=? AND txn=?)",
      'grant:'+o.id,actor,o.id,o.state,reason,now,o.id,key),
    ...manual?[]:[q("INSERT OR IGNORE INTO payment_events(id,invoice,kind,txn,received,amount,result,reference) "+
      "SELECT ?,?,'BANK_IN',?,?,?,'Đã xác nhận',? WHERE EXISTS(SELECT 1 FROM payments WHERE invoice=? AND txn=?)",
      key,o.id,txn,now,String(o.amount),ref,o.id,key)]
  ]);
  return !!payment.meta.changes;
}
export async function approveTransfer(o:any,admin:any,b:any,reason:string,ctx:any){
  if(!['pending','review','expired'].includes(o.state)||b.confirm!==o.id||b.amount!==o.amount)
    ctx.fail('Đối chiếu lại số tiền và mã đơn.',409);
  const ref=ctx.str(b.reference,4,100).toUpperCase();
  if(!/^[A-Z0-9._/-]+$/.test(ref))ctx.fail('Mã giao dịch ngân hàng không hợp lệ.');
  if(await q("SELECT 1 FROM payment_events WHERE kind='BANK_IN' AND reference=? AND (amount<>? OR (invoice<>? AND invoice<>'unknown' AND EXISTS(SELECT 1 FROM orders WHERE id=payment_events.invoice)))",ref,String(o.amount),o.id).first())
    ctx.fail('Mã giao dịch gắn với số tiền hoặc đơn khác. Hãy kiểm tra lại sao kê.',409);
  if(!await settle(o,admin.id,'manual:'+ref,ref,Date.now(),reason,true))ctx.fail('Đơn đã được xử lý hoặc mã giao dịch đã được dùng.',409);
  return ctx.json({ok:true});
}

export async function bankWebhook(req:Request,ctx:any){
  const key=secret(),ts=req.headers.get('X-SePay-Timestamp')||'',signature=req.headers.get('X-SePay-Signature')||'';
  if(!key||req.method!=='POST'||new URL(req.url).protocol!=='https:'||!/^\d{10}$/.test(ts)||Math.abs(Number(ts)*1000-Date.now())>300000||
    !/^sha256=[a-f\d]{64}$/i.test(signature)||Number(req.headers.get('Content-Length'))>65536)return ctx.fail('Không được phép.',403);
  const body=await req.text(),enc=new TextEncoder();
  const k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const sig=Uint8Array.from(signature.slice(7).match(/../g)!,s=>parseInt(s,16));
  if(body.length>65536||!await crypto.subtle.verify('HMAC',k,sig,enc.encode(ts+'.'+body)))return ctx.fail('Chữ ký không hợp lệ.',403);
  let tx;
  try{tx=JSON.parse(body)}catch{return ctx.fail('Dữ liệu không hợp lệ.')}
  if(!tx)return ctx.fail('Thiếu giao dịch.');
  if(!Number.isSafeInteger(tx.id)||tx.id<=0||!Number.isSafeInteger(tx.transferAmount)||tx.transferAmount<=0)ctx.fail('Giao dịch không hợp lệ.');
  const ok=()=>ctx.json({success:true});
  if(tx.transferType!=='in')return ok();
  const codes=[...new Set([tx.content,tx.code].flatMap(v=>String(v||'').toUpperCase().match(/CCG[A-F0-9]{20}(?![A-Z0-9])/g)||[]))];
  const invoice=codes.length===1?codes[0]:'',o=invoice?await orderById(invoice):null;
  const id=String(tx.id),ref=String(tx.referenceCode||'').trim().toUpperCase()||'SEPAY-'+id;
  if(await q('SELECT 1 FROM payment_events WHERE id=?','bank:'+id).first())return ok();
  const log=(result:string)=>q("INSERT OR IGNORE INTO payment_events(id,invoice,kind,txn,received,amount,result,reference) VALUES(?,?,'BANK_IN',?,?,?,?,?)",
    'bank:'+id,invoice||'unknown',id,Date.now(),String(tx.transferAmount),result,ref.slice(0,100));
  if(!o||o.environment!==bankSource){await log('Không khớp mã đơn').run();return ok()}
  if(await q('SELECT 1 FROM payments WHERE txn=? AND invoice=?','bank:'+id,invoice).first())return ok();
  const payee=await payeeOf(o);
  const paid=/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(tx.transactionDate)?Date.parse(tx.transactionDate.replace(' ','T')+'+07:00'):NaN;
  let mismatch=!payee.auto?'Đơn đối soát thủ công':
    tx.accountNumber!==payee.account||String(tx.gateway).toLowerCase()!==payee.bank.toLowerCase()?'Sai ngân hàng hoặc tài khoản nhận':
    tx.transferAmount!==o.amount||o.currency!=='VND'?'Sai số tiền':
    !Number.isFinite(paid)||paid<o.created-1000||paid>o.expires||paid>Date.now()+60000?'Ngoài thời hạn đơn':
    ref.length>100?'Mã giao dịch quá dài':
    o.state==='paid'||o.state==='refunded'?'Có thêm khoản chuyển cho đơn đã thu':
    o.state!=='pending'||o.expires<=Date.now()?'Đơn đã đóng hoặc cần kiểm tra':'';
  if(!mismatch&&await settle(o,'sepay:bank',id,ref,paid,'SePay '+id)){
    return ok();
  }
  if(await q('SELECT 1 FROM payments WHERE txn=? AND invoice=?','bank:'+id,invoice).first())return ok();
  mismatch||='Giao dịch trùng hoặc đơn đã thay đổi';
  await env.DB!.batch([log(mismatch),q("UPDATE orders SET state='review',reason=? WHERE id=? AND state='pending' AND changes()=1",mismatch,invoice)]);
  return ok();
}
