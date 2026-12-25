// A cheap, bounded pre-filter in each Worker isolate, not a global rate limiter.
// The durable account check and all access checks still run after this layer.
type Budget=readonly [number,number]; // burst and refill per minute
const budgets={
  identity:[16,24],state:[32,90],events:[12,24],sync:[70,150],
  view:[24,48],community:[14,36],media:[220,480],image:[200,480],
  writes:[90,210],other:[120,240],page:[45,120]
} as const;
type Group=keyof typeof budgets;
const buckets=new Map<string,{at:number,left:number}>();
const cap=8192;
// Independent buckets for the costliest shared resources, even if the network address changes.
const shared:Partial<Record<Group,Budget>>={
  state:[120,1800],events:[90,600],view:[200,2400],community:[90,900],identity:[80,480]
};
const callbacks=new Set(['/api/payments/sepay/ipn','/api/payments/bank/webhook','/api/payments/reconcile']);
function spend(key:string,[burst,rate]:Budget,now:number){
  const last=buckets.get(key);
  const remaining=last?Math.min(burst,last.left+Math.max(0,now-last.at)*rate/60000):burst;
  if(remaining<1)return Math.max(1,Math.ceil((1-remaining)*60/rate));
  if(last)buckets.delete(key);
  else if(buckets.size>=cap)buckets.delete(buckets.keys().next().value!);
  buckets.set(key,{at:now,left:remaining-1});
  return 0;
}
function bot(req:Request){
  return (req as Request & {cf?:{botManagement?:{verifiedBot?:boolean,score?:number}}}).cf?.botManagement;
}
export function automated(req:Request){
  const signals=bot(req);
  return signals?.verifiedBot||(signals?.score===1&&req.headers.get('Sec-Fetch-Site')!=='same-origin')||
    /bot\b|crawl|spider|slurp|headlesschrome|scrapy|python-requests|wget\/|curl\/|httpclient|preview|facebookexternalhit/i.test(req.headers.get('user-agent')||'')||
    /prefetch|prerender/i.test((req.headers.get('purpose')||'')+' '+(req.headers.get('sec-purpose')||''));
}
function group(path:string,read:boolean):Group{
  if(!path.startsWith('/api/'))return 'page';
  if(/^\/api\/(?:auth|recovery)(?:\/|$)/.test(path))return 'identity';
  if(/^\/api\/state(?:\/|$)/.test(path))return 'state';
  if(/^\/api\/events(?:\/|$)/.test(path))return 'events';
  if(/^\/api\/sync(?:\/|$)/.test(path))return 'sync';
  if(/^\/api\/stories\/[^/]+\/view\/?$/.test(path))return 'view';
  if(!read&&/^\/api\/stories\/[^/]+\/(?:discussion|rating)/.test(path))return 'community';
  if(/^\/api\/(?:covers|avatars)\//.test(path))return 'image';
  if(/^\/api\/(?:media|playback|progress|listening)(?:\/|$)/.test(path))return 'media';
  return read?'other':'writes';
}
const deny=(status:number,error:string,wait?:number)=>Response.json({error},{status,headers:{
  'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(wait?{'Retry-After':String(wait)}:{})
}});
export function trafficGuard(req:Request,now=Date.now()):Response|null{
  const {pathname:path,origin}=new URL(req.url);
  const read=req.method==='GET'||req.method==='HEAD';
  if(callbacks.has(path))return null; // exact endpoints authenticate their own signed payloads
  if(req.url.length>8192)return deny(414,'Địa chỉ quá dài.');
  const api=path.startsWith('/api/');
  if(api&&!read&&req.method!=='OPTIONS'&&req.headers.get('origin')!==origin)return deny(403,'Nguồn yêu cầu không hợp lệ.');
  const kind=group(path,read);
  const length=Number(req.headers.get('content-length')||0);
  if((kind==='view'&&length>0)||((kind==='identity'||kind==='community')&&length>16384))
    return deny(413,'Yêu cầu quá lớn.');
  const signals=bot(req);
  if(api&&(kind==='identity'||kind==='view'||kind==='community'||kind==='events')&&
    ((signals?.score===1&&!signals.verifiedBot&&req.headers.get('Sec-Fetch-Site')!=='same-origin')||(!read&&automated(req))))
    return deny(403,'Yêu cầu tự động bị từ chối.');
  if(api&&req.headers.get('sec-fetch-site')==='cross-site'&&['state','events','sync','view','media'].includes(kind))
    return deny(403,'Vui lòng truy cập trực tiếp trên website.');
  // Only use the platform's client address, never a forwarded chain or a query parameter.
  const ip=req.headers.get('CF-Connecting-IP');
  const pool=shared[kind];
  const rate=(ip?spend(kind+'|'+ip.slice(0,64),budgets[kind],now):0)||
    (pool?spend('shared|'+kind,pool,now):0);
  if(rate)return deny(429,'Quá nhiều yêu cầu. Vui lòng thử lại sau '+rate+' giây.',rate);
  return null;
}

/** Bound small public payloads even when a streamed request has no Content-Length.
 * Leave media, uploaded files and signed bank notifications untouched. */
export async function boundedPayload(req:Request):Promise<Request|Response>{
  if(!req.body||req.method==='GET'||req.method==='HEAD')return req;
  const path=new URL(req.url).pathname;
  if(!/^\/api\/(?:auth|recovery|stories|orders|support|progress|playback|listen-metric|favorite)(?:\/|$)/.test(path))return req;
  const max=16384;
  if(req.headers.has('content-length')){
    const n=Number(req.headers.get('content-length'));
    if(!Number.isSafeInteger(n)||n<0||n>max)return deny(413,'Yêu cầu quá lớn.');
    return req;
  }
  const reader=req.body.getReader();
  const small=new Uint8Array(max);
  let offset=0;
  try{
    for(;;){
      const next=await reader.read();
      if(next.done)break;
      if(offset+next.value.length>max){void reader.cancel().catch(()=>{});return deny(413,'Yêu cầu quá lớn.')}
      small.set(next.value,offset);
      offset+=next.value.length;
    }
    // Vinext may wrap the incoming object in a framework Request. Workers
    // require a URL or a native Request, even when replacing the entire body.
    return new Request(req.url,{method:req.method,headers:new Headers(req.headers),body:small.slice(0,offset)});
  }catch{return deny(400,'Không đọc được yêu cầu.')}
  finally{reader.releaseLock()}
}
