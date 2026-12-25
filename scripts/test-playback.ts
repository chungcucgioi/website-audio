import assert from 'node:assert/strict';
import {PlaybackCoordinator} from '../lib/playback-coordinator';
import {playbackFixture} from './playback-fixture';
const server=playbackFixture(),checks:string[]=[];
let requests=0,claims=0,offline=false,holdSave=false,releaseSave:(()=>void)|null=null;
Object.assign(globalThis,{fetch:async(url:string,init?:RequestInit)=>{
 requests++;if(offline)throw new Error('offline');if(url==='/api/playback/claim')claims++;
 const response=server.fetch(url,init)!;
 if(holdSave&&url==='/api/progress'){holdSave=false;await new Promise<void>(r=>{releaseSave=r})}
 return response;
}});
class Channel {
 static all=new Set<Channel>();onmessage:((e:any)=>void)|null=null;
 constructor(readonly name:string){Channel.all.add(this)}
 postMessage(data:any){for(const c of Channel.all)if(c!==this&&c.name===this.name)c.onmessage?.({data})}
 close(){Channel.all.delete(this)}
}
Object.assign(globalThis,{BroadcastChannel:Channel});
let aLost=0,bLost=0,flushed=0;
const a=new PlaybackCoordinator('u',()=>aLost++,async()=>{flushed++;await a.save({episodeId:'one',position:21,duration:30,mediaVersion:1})});
const before=requests;const b=new PlaybackCoordinator('u',()=>bLost++,async()=>{});assert.equal(requests,before);assert.equal(claims,0);
await a.claim('one');assert(a.owns());assert(!b.owns());assert.equal(aLost,0);
const passive=new PlaybackCoordinator('u',()=>assert.fail('Passive tab cannot lose ownership'),async()=>{});await passive.verify(true);assert(a.owns());assert.equal(aLost,0);assert.equal(claims,1);
checks.push('Mount, observer verification and opening a second tab do not request ownership or pause the active tab');
const resumed=await b.claim('one');assert.equal(resumed.position,21);assert.equal(flushed,1);assert.equal(aLost,1);assert(!a.owns());assert(b.owns());
const saves=requests;assert.equal(await a.save({episodeId:'one',position:0,duration:30,mediaVersion:1}),null);assert.equal(requests,saves);
checks.push('BroadcastChannel flushes the old position on Play and immediately revokes the old player and writer after server confirmation');
// Two writes can be accepted in order but their HTTP responses arrive in reverse order.
holdSave=true;const older=b.save({episodeId:'one',position:22,duration:30,mediaVersion:1});await new Promise(r=>setTimeout(r,0));
assert.equal((await b.save({episodeId:'one',position:23,duration:30,mediaVersion:1}))?.position,23);releaseSave!();assert.equal(await older,null);
checks.push('Delayed accepted progress responses cannot overwrite a newer accepted response in this tab');
// Ignore old broadcasts, and isolate account channel names.
const foreign=new Channel('nghe-playback-v1:another-user');foreign.postMessage({type:'claim',epoch:1000,token:'foreign'});assert(b.owns());
const late=new Channel('nghe-playback-v1:u');late.postMessage({type:'claim',epoch:1,token:'late'});assert(b.owns());
holdSave=true;const pending=b.save({episodeId:'one',position:22,duration:30,mediaVersion:1});await new Promise(r=>setTimeout(r,0));await a.claim('one');releaseSave!();assert.equal(await pending,null);assert.equal(bLost,1);assert(a.owns());
checks.push('A late accepted response cannot repopulate the revoked tab; old messages and other-account messages cannot revoke the winner');
a.dispose();b.dispose();passive.dispose();foreign.close();late.close();
Object.assign(globalThis,{BroadcastChannel:undefined});
let cLost=0;const c=new PlaybackCoordinator('u',()=>cLost++,async()=>{}),d=new PlaybackCoordinator('u',()=>{},async()=>{});
await c.claim('one');await c.save({episodeId:'one',position:27,duration:30,mediaVersion:1});const cross=await d.claim('one');assert.equal(cross.position,27);assert(c.owns());assert.equal(await c.verify(true),false);assert.equal(cLost,1);assert(!c.owns());assert(d.owns());
checks.push('Separate browsers/devices converge through server verification and resume from the latest accepted progress');
const now=Date.now;let clock=now();Date.now=()=>clock;
try{
 clock+=3600000;assert(await d.verify(true));assert(d.owns());checks.push('An OS timer suspension without a network failure does not expire ownership or pause background audio');
 offline=true;assert(await d.verify(true));clock+=29000;assert(await d.verify(true));assert(d.owns());clock+=1001;assert.equal(await d.verify(true),false);assert(!d.owns());const previousClaims=claims;offline=false;assert.equal(await d.verify(true),false);assert.equal(claims,previousClaims);
 await d.claim('one');assert(d.owns());checks.push('Actual disconnection gets a bounded grace; offline playback pauses, reconnect never steals ownership, and explicit Play can recover');
}finally{Date.now=now;offline=false}
// Simulate tab shutdown during a request, without relying on unload delivery.
const closing=new PlaybackCoordinator('u',()=>{},async()=>{});const claim=closing.claim('one');closing.dispose();await assert.rejects(claim);assert(!closing.owns());
c.dispose();d.dispose();checks.push('Closing during an in-flight acquisition cannot revive the disposed player');
console.log(JSON.stringify({passed:checks.length,checks},null,2));
