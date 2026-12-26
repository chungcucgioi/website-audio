import {playbackFixture} from './playback-fixture';
import React,{useState} from 'react';
import TestRenderer,{act} from 'react-test-renderer';
import assert from 'node:assert/strict';
import {useAudioEngine} from '../hooks/use-audio-engine';
import {TabPlayerState} from '../lib/tab-player-state';
import {cleanEpisodeTitle,numberFromTitle,orderedEpisodes,resumePosition} from '../lib/audio-utils';
const storage=new Map<string,string>(),tabStorage=new Map<string,string>();
let navigationType='navigate';
Object.defineProperty(globalThis.performance,'getEntriesByType',{value:()=>[{type:navigationType}],configurable:true});
const win=new EventTarget(),doc=Object.assign(new EventTarget(),{hidden:false});
Object.assign(globalThis,{addEventListener:win.addEventListener.bind(win),removeEventListener:win.removeEventListener.bind(win),window:win,document:doc,localStorage:{getItem:(k:string)=>storage.get(k)??null,setItem:(k:string,v:string)=>storage.set(k,v),removeItem:(k:string)=>storage.delete(k)},sessionStorage:{getItem:(k:string)=>tabStorage.get(k)??null,setItem:(k:string,v:string)=>tabStorage.set(k,v),removeItem:(k:string)=>tabStorage.delete(k)},IS_REACT_ACT_ENVIRONMENT:true,location:{origin:'https://audio.test',pathname:'/'}});
class TabChannel {
 static open=new Map<string,Set<TabChannel>>();
 onmessage:((e:{data:any})=>void)|null=null;
 constructor(readonly name:string){const peers=TabChannel.open.get(name)||new Set<TabChannel>();peers.add(this);TabChannel.open.set(name,peers)}
 postMessage(data:any){for(const peer of TabChannel.open.get(this.name)||[])if(peer!==this)queueMicrotask(()=>peer.onmessage?.({data}))}
 close(){TabChannel.open.get(this.name)?.delete(this)}
}
Object.assign(globalThis,{BroadcastChannel:TabChannel});
const liveTab=new TabPlayerState('listener');await liveTab.ready;
liveTab.save({episodeId:'one',position:11,duration:30,mediaVersion:1,epoch:1,timerDeadline:0,timerMinutes:0,updated:Date.now()});
navigationType='reload';
const clonedTab=new TabPlayerState('listener');await clonedTab.ready;
assert.equal(clonedTab.read(),null,'A copied tab must not inherit a live tab player');
clonedTab.dispose();liveTab.dispose();tabStorage.clear();navigationType='navigate';
const tabSeed=new TabPlayerState('listener');await tabSeed.ready;tabSeed.save({episodeId:'one',position:17,duration:30,mediaVersion:1,epoch:1,timerDeadline:0,timerMinutes:0,updated:Date.now()});assert.equal(tabSeed.read()?.position,17);tabSeed.dispose();
navigationType='reload';const reloadTab=new TabPlayerState('listener');await reloadTab.ready;assert.equal(reloadTab.read()?.position,17);reloadTab.dispose();
navigationType='navigate';const freshTab=new TabPlayerState('listener');await freshTab.ready;assert.equal(freshTab.read(),null);freshTab.dispose();tabStorage.clear();
const playback=playbackFixture();Object.assign(globalThis,{BroadcastChannel:undefined,fetch:async(url:string,init?:RequestInit)=>playback.fetch(url,init)||Response.json({ok:true})});
Object.defineProperty(globalThis,'navigator',{value:{userActivation:{isActive:false}},configurable:true});
const checks:string[]=['A new tab discards copied player state; a reload in the original tab retains its paused snapshot'],notices:string[]=[];
for(const name of ['Tập 1 (2820 - 2828).mp3','Tập 1 (2820 - 2828).wav','Tập 1 (2820 - 2828).WAV',' Tập 1 (2820 – 2828) .mp3 ','Tập 1 (X - Y).wav.mp3','Tập 1 (2820 - 2828)'.normalize('NFD')])assert.equal(cleanEpisodeTitle(name),'Tập 1');assert.equal(cleanEpisodeTitle('Tập A (10 – 20)'),'Tập A');assert.equal(cleanEpisodeTitle('Ngoại truyện (phần cuối)'),'Ngoại truyện (phần cuối)');assert.equal(numberFromTitle('Tập 11 (1 - 10).mp3'),11);assert.equal(resumePosition(4*3600+35*60+25),4*3600+35*60+15);assert.equal(resumePosition(4),0);checks.push('Title cleanup preserves custom names; reconnect position rewinds exactly ten seconds without negative values');
const rows=[{id:'10',number:10,created:1,manual_order:3},{id:'2',number:2,created:3,manual_order:2},{id:'11',number:11,created:2,manual_order:1},{id:'1',number:1,created:4,manual_order:4}];assert.deepEqual(orderedEpisodes(rows,'number').map(x=>x.number),[1,2,10,11]);assert.deepEqual(orderedEpisodes(rows,'created').map(x=>x.number),[1,2,10,11]);assert.deepEqual(orderedEpisodes(rows,'manual').map(x=>x.number),[11,2,10,1]);checks.push('Number and manual order remain correct; legacy date sorting falls back to episode number');
const one={id:'one',story_id:'story',number:1,title:'Tập 1',duration:30,media_version:1,allowed:true,segments:[]};
const two={id:'two',story_id:'story',number:2,title:'Tập 2',duration:30,media_version:1,allowed:true,segments:[]};
const merged={id:'merged',story_id:'story',number:3,title:'Tập ghép',duration:30,media_version:1,allowed:true,segments:[{duration:10},{duration:20}]};
const fixture={user:{id:'listener'},revision:1,stories:[{id:'story',title:'Story',episode_sort:'number'}],episodes:[one,two,merged],progress:[]};
let engine:any,renderer:any,replaceData:any,playingAllowed=true,plays=0;
const audio:any={src:'',duration:NaN,currentTime:0,readyState:0,paused:true,playbackRate:1,volume:1,load(){this.currentTime=0;this.duration=NaN;this.readyState=0;this.paused=true},async play(){plays++;if(!playingAllowed)throw Object.assign(new Error('Blocked autoplay'),{name:'NotAllowedError'});this.paused=false},pause(){this.paused=true},removeAttribute(name:string){if(name==='src')this.src=''}};
function Harness(){const [data,setData]=useState(fixture);replaceData=setData;const ref=React.useRef(data);ref.current=data;engine=useAudioEngine({data,loading:false,getData:()=>ref.current,onData:(d:any)=>{ref.current=d;setData(d)},notify:(message:string)=>notices.push(message),navigate:()=>{}});return engine.audioElement}
async function mount(){await act(async()=>{renderer=TestRenderer.create(<Harness/>,{createNodeMock:(element:any)=>element.type==='audio'?audio:null})})}
async function metadata(seconds=30){await act(async()=>{audio.duration=seconds;audio.readyState=4;renderer.root.findByType('audio').props.onLoadedMetadata()})}
async function event(name:string){await act(async()=>renderer.root.findByType('audio').props[name]())}
async function unmount(){await act(async()=>renderer.unmount())}
storage.set('nghe-active-v4:listener',JSON.stringify({episodeId:'two',position:15,playing:true}));
storage.set('nghe-volume-v3','2');
await mount();assert.equal(engine.volume,1);assert.equal(engine.current,null);assert.equal(storage.has('nghe-active-v4:listener'),false);await act(async()=>engine.begin(one,0));await metadata();await event('onPlaying');audio.currentTime=24;await event('onTimeUpdate');await act(async()=>engine.saveProgress(true));assert.equal(engine.position,24);assert.equal(JSON.parse(tabStorage.get('nghe-active-tab-v1:listener')!).position,24);assert.equal(JSON.parse(tabStorage.get('nghe-active-tab-v1:listener')!).episodeId,'one');await unmount();navigationType='reload';
await mount();await act(async()=>{await new Promise(resolve=>setTimeout(resolve,0))});assert.equal(engine.current.id,'one');await metadata();assert.equal(audio.currentTime,24);assert.equal(engine.position,24);assert.equal(engine.playing,false);const restoredPlays=plays;await event('onPlaying');assert.equal(audio.paused,true);assert.equal(plays,restoredPlays);await act(async()=>engine.play());await event('onPlaying');checks.push('Refresh restores the latest saved episode and position paused; only explicit Play reclaims ownership');
await act(async()=>engine.closeAudio());assert.equal(engine.current,null);assert.equal(tabStorage.has('nghe-active-tab-v1:listener'),false);const progress=JSON.parse(storage.get('nghe-progress-v2:listener')!);assert.equal(progress.find((p:any)=>p.episode_id==='one').position,24);assert.equal(resumePosition(progress[0].position),14);await unmount();await mount();assert.equal(engine.current,null);checks.push('Only explicit close removes the active player; saved progress remains raw so a new listening session rewinds once');
await act(async()=>engine.begin(merged,12));assert.match(audio.src,/segment=1/);await metadata(20);assert.equal(audio.currentTime,2);assert.equal(engine.position,12);assert.equal(engine.duration,30);await act(async()=>engine.seek(5));assert.match(audio.src,/segment=0/);await metadata(10);assert.equal(audio.currentTime,5);assert.equal(engine.position,5);audio.currentTime=10;await event('onEnded');assert.match(audio.src,/segment=1/);await metadata(20);assert.equal(engine.position,10);assert.equal(engine.duration,30);checks.push('Merged audio seeks by a single total timeline and automatically crosses part boundaries');
await act(async()=>engine.closeAudio());await unmount();const savedEpoch=(await(await fetch('/api/playback')).json() as any).epoch;tabStorage.set('nghe-active-tab-v1:listener',JSON.stringify({episodeId:'one',position:18,duration:30,playing:true,mediaVersion:1,epoch:savedEpoch,tabId:tabStorage.get('nghe-player-tab-id-v1')}));playingAllowed=false;await mount();await metadata();assert.equal(engine.current.id,'one');await act(async()=>engine.play());assert.match(engine.audioError,/Nhấn phát/);assert(tabStorage.has('nghe-active-tab-v1:listener'));playingAllowed=true;await act(async()=>engine.play());await event('onPlaying');assert.equal(engine.playing,true);assert.equal(audio.currentTime,24);checks.push('Autoplay restrictions keep the restored player and position with an explicit play action');
await act(async()=>replaceData({...fixture,revision:2,episodes:[{...one,media_version:2},two,merged]}));await metadata();assert.equal(engine.current.media_version,2);assert.equal(audio.currentTime,24);checks.push('Overwritten media switches to the new version at the listener’s current position');
await act(async()=>engine.closeAudio());await unmount();
// Drive the same actions a phone sends, including while the document is hidden.
{
 const handlers=new Map<string,any>();
 const device:any={
  setActionHandler(key:string,fn:any){if(fn)handlers.set(key,fn);else handlers.delete(key)},
  setPositionState(value:any){this.timeline=value}
 };
 Object.defineProperty(navigator,'mediaSession',{value:device,configurable:true});
 Object.assign(globalThis,{MediaMetadata:class{constructor(info:any){Object.assign(this,info)}}});
 const command=async(key:string,detail={})=>act(async()=>{await handlers.get(key)(detail)});
 await mount();
 await act(async()=>engine.begin(one,6));await metadata();await event('onPlaying');
 assert.equal(device.metadata.title,'Tập 1');assert.equal(device.metadata.artist,'Story');
 await act(async()=>replaceData({...fixture,revision:2,stories:[{...fixture.stories[0],title:'Tên truyện mới',cover_url:'/cover.webp'}]}));
 assert.equal(device.metadata.artist,'Tên truyện mới');assert.equal(device.metadata.artwork[0].src,'https://audio.test/cover.webp');
 await act(async()=>engine.setSpeed(2));doc.hidden=true;
 await command('seekforward');assert.equal(audio.currentTime,16);
 await command('seekbackward',{seekOffset:4});assert.equal(audio.currentTime,12);
 assert.deepEqual(device.timeline,{duration:30,playbackRate:2,position:12});
 await command('pause');assert(audio.paused);assert.equal(device.playbackState,'paused');
 await command('seekto',{seekTime:19});assert.equal(audio.currentTime,19);
 const src=audio.src;
 await command('play');assert(!audio.paused);await event('onPlaying');
 assert.equal(device.playbackState,'playing');assert.equal(audio.src,src);assert.equal(audio.currentTime,19);assert.equal(audio.playbackRate,2);
 await command('nexttrack');await metadata();assert.equal(device.metadata.title,'Tập 2');
 await command('previoustrack');await metadata();assert.equal(device.metadata.title,'Tập 1');
 await act(async()=>engine.begin(merged,5));await metadata(10);
 await command('seekforward');await metadata(20);
 assert.equal(audio.currentTime,5);assert.equal(device.timeline.position,15);
 doc.hidden=false;
 await act(async()=>engine.closeAudio());
 assert.equal(device.metadata,null);assert.equal(handlers.size,0);assert.equal(device.timeline,undefined);
 await unmount();storage.clear();tabStorage.clear();
 checks.push('Phone actions keep story, cover, speed, position and segment timeline synchronized in the background');
}
// Partial Media Session support and blocked storage must never break the mounted player.
Object.defineProperty(navigator,'mediaSession',{value:{setActionHandler(){throw new Error('NotSupportedError')},setPositionState(){throw new Error('NotSupportedError')},set playbackState(_:string){throw new Error('NotSupportedError')},set metadata(_:any){throw new Error('Unsupported metadata')}},configurable:true});
Object.assign(globalThis,{MediaMetadata:class{constructor(){throw new Error('Metadata not supported')}}});
await mount();await act(async()=>engine.begin(two,0));await metadata();await event('onPlaying');assert.equal(engine.current.id,'two');assert.equal(engine.playing,true);await act(async()=>engine.setSpeed(2));assert.equal(audio.playbackRate,2);checks.push('Unsupported Media Session actions and metadata cannot crash or freeze playback');
const unchangedSource=audio.src,unchangedPosition=audio.currentTime,unchangedPlays=plays;await act(async()=>engine.setVolume(2));assert.equal(audio.volume,1);
assert.equal(storage.get('nghe-volume-v3'),'1');
await act(async()=>engine.resetQuality());
assert.equal(engine.speed,2);assert.equal(engine.volume,1);
assert.equal(audio.playbackRate,2);assert.equal(storage.get('nghe-speed-v2'),'2');
assert.equal(audio.volume,1);assert.equal(audio.preservesPitch,true);assert.equal(audio.src,unchangedSource);assert.equal(audio.currentTime,unchangedPosition);assert.equal(plays,unchangedPlays);assert.equal(engine.playing,true);checks.push('Volume reset keeps 2x speed without reloading, seeking or interrupting playback');
await act(async()=>replaceData({...fixture,user:null} as any));assert.equal(engine.current,null);checks.push('Losing the authenticated session immediately stops the active player');await unmount();
// Exercise the actual engine against wall-clock jumps without waiting minutes.
const realNow=Date.now;let clock=realNow();Date.now=()=>clock;
const savedSession=()=>JSON.parse(tabStorage.get('nghe-active-tab-v1:listener')!);
try {
 storage.clear();tabStorage.clear();navigationType='navigate';await mount();await act(async()=>engine.begin(one));navigationType='reload';await metadata();await event('onPlaying');
 await act(async()=>engine.setTimer(15));const firstDeadline=savedSession().timerDeadline;clock+=60000;await event('onTimeUpdate');assert.equal(engine.timerRemaining,840);
 await act(async()=>engine.setTimer(15));const restarted=savedSession().timerDeadline;assert.equal(restarted,firstDeadline+60000);assert.equal(engine.timerRemaining,900);
 clock=firstDeadline;await event('onTimeUpdate');assert.equal(audio.paused,false);assert.equal(engine.timerRemaining,60);checks.push('Timer counts down by wall clock; selecting the same duration restarts the deadline');
 await act(async()=>engine.begin(merged,2));await metadata(10);assert.equal(savedSession().timerDeadline,restarted);
 clock=restarted;audio.currentTime=9;const beforeEnd=plays;await event('onEnded');assert.equal(plays,beforeEnd);assert.match(audio.src,/segment=0/);assert.equal(audio.paused,true);assert.equal(engine.playing,false);assert.equal(engine.buffering,false);assert.equal(engine.timer,0);assert.equal(savedSession().epoch>0,true);assert.equal(savedSession().position,9);
 const count=notices.filter(x=>x==='Đã dừng audio theo hẹn giờ.').length;await event('onPlaying');assert.equal(audio.paused,true);await event('onTimeUpdate');assert.equal(notices.filter(x=>x==='Đã dừng audio theo hẹn giờ.').length,count);checks.push('Expiry stops merged audio before the next segment, saves position and rejects late playing events exactly once');
 await act(async()=>engine.begin(one));await metadata();await act(async()=>engine.setTimer(5));clock+=300000;const beforeNext=plays;await event('onEnded');assert.equal(engine.current.id,'one');assert.equal(plays,beforeNext);assert.equal(audio.paused,true);checks.push('Expiry wins over automatic next-episode playback');
 await act(async()=>engine.play());await act(async()=>engine.setTimer(5));clock+=60000;await unmount();await mount();assert.equal(engine.timerRemaining,240);assert.equal(engine.timer,5);assert.equal(audio.paused,true);await metadata();await unmount();clock+=240000;const beforeRestore=plays;await mount();await metadata();assert.equal(plays,beforeRestore);assert.equal(engine.timer,0);assert.equal(audio.paused,true);checks.push('Reload retains a running deadline; an expired saved deadline restores paused without autoplay');
 await act(async()=>engine.play());await metadata();await act(async()=>engine.setTimer(5));clock+=300001;await act(async()=>{win.dispatchEvent(new Event('pageshow'))});assert.equal(audio.paused,true);assert.equal(engine.timer,0);
 await act(async()=>engine.play());await act(async()=>engine.setTimer(5));clock+=300001;await act(async()=>{doc.dispatchEvent(new Event('visibilitychange'))});assert.equal(audio.paused,true);checks.push('Resuming a suspended page or changing visibility enforces an overdue timer');
 await act(async()=>engine.play());await act(async()=>engine.setTimer(5));await act(async()=>engine.setTimer(0));clock+=300001;await event('onTimeUpdate');assert.equal(audio.paused,false);assert.equal(savedSession().timerDeadline,0);
 await act(async()=>engine.setTimer(5));await act(async()=>engine.closeAudio());assert.equal(engine.timer,0);await act(async()=>engine.begin(two));await metadata();clock+=300001;await event('onTimeUpdate');assert.equal(audio.paused,false);checks.push('Cancelling or explicitly closing clears the timer; it cannot stop a later session');
 await act(async()=>engine.setTimer(5));clock+=300001;const beforeRetry=plays;await act(async()=>engine.recover());assert.equal(plays,beforeRetry);assert.equal(engine.buffering,false);assert.equal(audio.paused,true);checks.push('An overdue timer prevents retry from restarting stalled audio');
 await unmount();storage.clear();tabStorage.clear();navigationType='navigate';Date.now=realNow;await mount();await act(async()=>engine.begin(one));await metadata();await event('onPlaying');await act(async()=>engine.setTimer(.001));await act(async()=>{await new Promise(resolve=>setTimeout(resolve,100))});assert.equal(audio.paused,true);assert.equal(engine.timer,0);assert.equal(engine.playing,false);checks.push('Scheduled timeout stops playback even without media or navigation events');await unmount();
} finally { Date.now=realNow; }

storage.clear();tabStorage.clear();navigationType='navigate';await mount();await act(async()=>engine.begin(one));await metadata();await event('onPlaying');
await act(async()=>{doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'))});assert.equal(audio.paused,false);doc.hidden=false;
const serverState:any=await(await fetch('/api/playback')).json();const remote:any=await(await fetch('/api/playback/claim',{method:'POST',body:JSON.stringify({episodeId:'one',token:crypto.randomUUID(),expectedEpoch:serverState.epoch})})).json();
await fetch('/api/progress',{method:'POST',body:JSON.stringify({...remote,episodeId:'one',position:23,duration:30,mediaVersion:1,sequence:1})});
await act(async()=>{win.dispatchEvent(new Event('online'))});assert.equal(audio.paused,true);assert.equal(engine.playing,false);await act(async()=>engine.seek(2));await act(async()=>engine.saveProgress(true));assert.equal(playback.progress.get('one').position,23);assert.equal(engine.current,null);assert.equal(tabStorage.has('nghe-active-tab-v1:listener'),false);
await act(async()=>engine.begin(one,2));await event('onPlaying');assert.equal(audio.paused,false);await unmount();
checks.push('Background audio survives tab hiding; remote takeover hides the old player and fences stale progress writes');
// A pending restore must never overwrite a newer explicit Play or resurrect a closed UI.
tabStorage.clear();navigationType='navigate';await mount();await act(async()=>engine.begin(one));await metadata();audio.currentTime=19;await event('onTimeUpdate');await unmount();
const realFetch=globalThis.fetch;let restoreResponse:(()=>void)|undefined;
Object.assign(globalThis,{fetch:async(url:string,init?:RequestInit)=>{const result=await realFetch(url,init);if(url==='/api/playback')await new Promise<void>(r=>{restoreResponse=r});return result}});
navigationType='reload';await mount();assert.equal(engine.current,null);await act(async()=>engine.begin(two));await metadata();await event('onPlaying');await act(async()=>restoreResponse!());assert.equal(engine.current.id,'two');assert.equal(audio.paused,false);await unmount();Object.assign(globalThis,{fetch:realFetch});
// Passive reloads can change their own paused snapshot but still cannot write account progress.
await mount();await metadata();const beforePaused=JSON.stringify([...playback.progress]);await act(async()=>{engine.seek(7);engine.setTimer(12)});assert.equal(JSON.stringify([...playback.progress]),beforePaused);await unmount();await mount();await metadata();assert.equal(audio.currentTime,7);assert.equal(engine.timer,12);assert.equal(audio.paused,true);await act(async()=>engine.closeAudio());await unmount();
checks.push('Late restore cannot replace explicit playback; paused reload settings persist only in that tab and never write account progress');
console.log(JSON.stringify({passed:checks.length,checks},null,2));
