/** Private player UI state belongs to one browser tab, never to an account-wide store. */
export type TabPlayerSnapshot = {
 episodeId:string;position:number;duration:number;mediaVersion:number;
 timerDeadline:number;timerMinutes:number;epoch:number;updated:number;
};
const TAB_ID_KEY='nghe-player-tab-id-v1';
const prefix='nghe-active-tab-v1:';
function isReload(){
 try{
  const navigation=performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined;
  if(navigation)return navigation.type==='reload';
  return (performance as Performance & {navigation?:{type:number}}).navigation?.type===1;
 }catch{return false}
}
export class TabPlayerState{
 private tabId:string;
 private channel:BroadcastChannel|null=null;
 private disposed=false;
 private savedAfterOpen=false;
 private complete:()=>void=()=>{};
 private timeout:ReturnType<typeof setTimeout>|null=null;
 readonly ready:Promise<void>;
 readonly key:string;
 constructor(userId:string){
  this.key=prefix+userId;
  let previous='';
  try{previous=sessionStorage.getItem(TAB_ID_KEY)||''}catch{}
  // A fresh navigation (including a copied/duplicated tab) is NOT a refresh.
  // sessionStorage can be copied by window.open / browser Duplicate Tab.
  const reload=isReload();
  this.tabId=reload&&previous?previous:crypto.randomUUID();
  try{
   if(!reload)sessionStorage.removeItem(this.key);
   sessionStorage.setItem(TAB_ID_KEY,this.tabId);
  }catch{}
  this.ready=new Promise<void>(resolve=>{this.complete=resolve});
  try{
   if(typeof BroadcastChannel==='undefined'){this.complete();return}
   const channel=new BroadcastChannel('nghe-tab-state-v1:'+userId);
   this.channel=channel;
   const nonce=crypto.randomUUID();
   const finish=()=>{if(this.timeout){clearTimeout(this.timeout);this.timeout=null}this.complete()};
   channel.onmessage=event=>{
    const m=event.data;
    if(this.disposed||m?.tabId!==this.tabId)return;
    if(m.type==='probe'&&m.nonce!==nonce){
     // Another still-open document has this tab ID: it is not safe to restore.
     try{channel.postMessage({type:'present',tabId:this.tabId,nonce:m.nonce})}catch{}
    }else if(m.type==='present'&&m.nonce===nonce){
     if(!this.savedAfterOpen)this.clear();
     this.tabId=crypto.randomUUID();
     try{sessionStorage.setItem(TAB_ID_KEY,this.tabId)}catch{}
     finish();
    }
   };
   if(!reload){finish();return}
   this.timeout=setTimeout(finish,160);
   channel.postMessage({type:'probe',tabId:this.tabId,nonce});
  }catch{this.channel?.close();this.channel=null;this.complete()}
 }
 read():TabPlayerSnapshot|null{
  try{
   const data=JSON.parse(sessionStorage.getItem(this.key)||'null');
   if(!data||data.tabId!==this.tabId||typeof data.episodeId!=='string'||!data.episodeId||
    !Number.isInteger(data.epoch)||data.epoch<1||!Number.isFinite(data.position)||data.position<0||
    !Number.isFinite(data.duration)||data.duration<0)return null;
   return data as TabPlayerSnapshot;
  }catch{return null}
 }
 save(state:TabPlayerSnapshot){
  if(this.disposed)return;
  this.savedAfterOpen=true;
  try{sessionStorage.setItem(this.key,JSON.stringify({...state,tabId:this.tabId}))}catch{}
 }
 clear(){try{sessionStorage.removeItem(this.key)}catch{}}
 dispose(){
  this.disposed=true;
  if(this.timeout){clearTimeout(this.timeout);this.timeout=null}
  this.channel?.close();this.channel=null;this.complete();
 }
}
