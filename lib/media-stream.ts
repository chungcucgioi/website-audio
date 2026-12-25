import {waitUntil} from 'cloudflare:workers';
/** Keep open-ended browser requests bounded; never buffer an entire uploaded file. */
export const MEDIA_CHUNK=2*1024*1024;
export function byteRange(value:string|null,size:number){
 if(!value)return {start:0,end:size-1,status:200};
 const m=/^bytes=(\d*)-(\d*)$/.exec(value);if(!m||(!m[1]&&!m[2]))return null;
 let start=0,end=size-1;
 if(!m[1]){const suffix=Number(m[2]);if(!Number.isSafeInteger(suffix)||suffix<=0)return null;start=Math.max(0,size-suffix)}
 else{start=Number(m[1]);if(!Number.isSafeInteger(start))return null;if(m[2]){const requested=Number(m[2]);if(!Number.isSafeInteger(requested))return null;end=Math.min(end,requested)}else end=Math.min(end,start+MEDIA_CHUNK-1)}
 return start>end||start>=size?null:{start,end,status:206};
}
export async function cachedAudio(bucket:R2Bucket,key:string,start:number,end:number,origin:string){
 const length=end-start+1;
 if(length>MEDIA_CHUNK)return {body:(await bucket.get(key,{range:{offset:start,length}}))?.body,cache:'BYPASS'};
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))),v=>v.toString(16).padStart(2,'0')).join('');
 const cacheKey=new Request(origin+'/_audio_cache/'+digest+'/'+start+'-'+end),cache=(caches as CacheStorage&{default?:Cache}).default;
 try{const hit=await cache?.match(cacheKey);if(hit)return {body:hit.body,cache:'HIT'}}catch{}
 const object=await bucket.get(key,{range:{offset:start,length}});if(!object)return {body:undefined,cache:'MISS'};
 const response=new Response(object.body,{headers:{'Content-Length':String(length),'Cache-Control':'public,max-age=86400'}});
 // A maximum 2 MB tee is retained while populating the internal edge cache.
 if(cache)waitUntil(cache.put(cacheKey,response.clone()).catch(()=>{}));
 return {body:response.body,cache:'MISS'};
}
