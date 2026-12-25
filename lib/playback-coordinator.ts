import {requestJSON} from './request-json';
export type PlaybackLease={token:string,epoch:number,sequence:number};
const POLL_MS=4000,OFFLINE_GRACE_MS=30000;
/** A page never acquires ownership on mount, focus, visibility or reconnection. */
export class PlaybackCoordinator {
 lease:PlaybackLease|null=null;
 private channel:BroadcastChannel|null=null;
 private intent=0;

 private lastCheck=0;
 private checking:Promise<boolean>|null=null;
 private disposed=false;
 private observedEpoch=0;
 private appliedSequence=0;
 private failedSince=0;
 constructor(readonly userId:string,private lost:(reason:string)=>void,private flush:()=>Promise<unknown>){
  try{if(typeof BroadcastChannel!=='undefined'){this.channel=new BroadcastChannel('nghe-playback-v1:'+userId);this.channel.onmessage=event=>{
   const m=event.data;if(m?.type==='claim'&&Number.isSafeInteger(m.epoch)){
    this.observedEpoch=Math.max(this.observedEpoch,m.epoch);
    if(this.lease&&m.epoch>=this.lease.epoch&&m.token!==this.lease.token)this.revoke('Audio đã chuyển sang tab hoặc thiết bị khác.');
   }else if(m?.type==='flush'&&this.lease)void this.flush().catch(()=>{});
  }}}catch{}
 }
 owns(){return !!this.lease&&!this.disposed}
 private announce(){try{if(this.lease)this.channel?.postMessage({type:'claim',token:this.lease.token,epoch:this.lease.epoch})}catch{}}
 revoke(reason='Audio đã chuyển sang tab hoặc thiết bị khác.'){
  const had=!!this.lease;this.lease=null;this.intent++;if(had)this.lost(reason);
 }
 cancel(){this.intent++}
 async claim(episodeId:string,followStory=false){
  const intent=++this.intent;
  try{this.channel?.postMessage({type:'flush'})}catch{}
  // Give another local tab a chance to flush its exact current position before the CAS.
  if(this.channel)await new Promise(resolve=>setTimeout(resolve,200));
  const state=await requestJSON('/api/playback?episodeId='+encodeURIComponent(episodeId),{}, {timeoutMs:8000});
  if(intent!==this.intent||this.disposed)throw new Error('Yêu cầu phát đã được thay thế.');
  const token=crypto.randomUUID();
  const data=await requestJSON('/api/playback/claim',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,expectedEpoch:state.epoch,episodeId,followStory})},{timeoutMs:8000});
  if(intent!==this.intent||this.disposed||this.observedEpoch>data.epoch)throw new Error('Yêu cầu phát đã được thay thế.');
  this.lease={token,epoch:data.epoch,sequence:data.sequence||0};this.failedSince=0;this.appliedSequence=0;this.announce();return data.progress;
 }
 async verify(force=false):Promise<boolean>{
  const lease=this.lease;if(!lease||this.disposed)return false;
  const now=Date.now();
  // Pause only after actual network failures, never because the OS suspended timers.
  if(this.failedSince&&now-this.failedSince>=OFFLINE_GRACE_MS){this.revoke('Mất kết nối đồng bộ. Nhấn Play khi có mạng để tiếp tục.');return false}
  if(this.checking)return this.checking;
  if(!force&&now-this.lastCheck<POLL_MS)return true;
  this.lastCheck=now;
  let task:Promise<boolean>;task=(async()=>{try{
   const state=await requestJSON('/api/playback?token='+encodeURIComponent(lease.token),{}, {timeoutMs:8000});
   if(this.lease!==lease)return false;
   if(!state.owns||state.epoch!==lease.epoch){this.revoke();return false}
   this.failedSince=0;return true;
  }catch(e:any){if(this.lease!==lease)return false;if(e.status===401||e.status===403){this.revoke('Phiên đăng nhập hoặc quyền nghe đã thay đổi.');return false}if(!this.failedSince)this.failedSince=Date.now();return true}
  finally{this.checking=null}})();this.checking=task;return task;
 }
 async save(data:{episodeId:string,position:number,duration:number,mediaVersion:number}){
  const lease=this.lease;if(!lease||this.disposed)return null;
  const sequence=++lease.sequence;
  try{
   const result=await requestJSON('/api/progress',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,token:lease.token,epoch:lease.epoch,sequence}),keepalive:true},{timeoutMs:8000});
   // A response that arrives after a takeover must not alter this page or local storage.
   if(this.lease!==lease||!result.accepted||sequence<=this.appliedSequence)return null;
   this.appliedSequence=sequence;
   return result.progress;
  }catch(e:any){if(this.lease===lease&&(e.status===409||e.status===401||e.status===403))this.revoke(e.message);return null}
 }
 dispose(){this.disposed=true;this.lease=null;this.intent++;this.channel?.close()}
}
