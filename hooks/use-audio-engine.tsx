'use client';
import React,{useEffect,useRef,useState} from 'react';
import {mergeProgress,progressKey,episodePath} from '../components/shared';
import {playbackClock} from '../lib/playback-clock';
import {PlaybackCoordinator} from '../lib/playback-coordinator';
import {TabPlayerState} from '../lib/tab-player-state';
import {AudioOutput,preserveVoicePitch,type OutputState} from '../lib/audio-output';
import {requestJSON} from '../lib/request-json';
import {storePreference,setMediaAction} from '../lib/client-safety';
import {orderedEpisodes,resumePosition} from '../lib/audio-utils';
type Options={onPlayed?:(id:string)=>void,onLocked?:(e:any)=>void,data:any,loading:boolean,getData:()=>any,onData:(d:any)=>void,notify:(s:string)=>void,navigate:(path:string)=>void};
export function useAudioEngine(options:Options){
 const opts=useRef(options);opts.current=options;
 const [current,setCurrent]=useState<any>(null),[playing,setPlaying]=useState(false),[buffering,setBuffering]=useState(false),[clock]=useState(playbackClock),[duration,setDuration]=useState(0),[speed,setSpeed]=useState(1),[volume,setVolume]=useState(1),[timer,setTimerMinutes]=useState(0),[timerDeadline,setTimerDeadline]=useState(0),[countdown]=useState(playbackClock),[autoNext,setAutoNext]=useState(true),[audioError,setAudioError]=useState(''),[outputState,setOutputState]=useState<OutputState>('original');
 const setPosition=clock.set,setTimerRemaining=countdown.set;
 const lastDevice=useRef(0),lastTick=useRef(0);
 const played=useRef('');
 const audio=useRef<HTMLAudioElement>(null),currentRef=useRef<any>(null),segmentIndex=useRef(0),segmentDurations=useRef<number[]>([]),pendingSeek=useRef<number|null>(null),switching=useRef(false),wantPlay=useRef(false),lastRemote=useRef(0),restored=useRef(''),stall=useRef<ReturnType<typeof setTimeout>|null>(null),retries=useRef(0),output=useRef<AudioOutput|null>(null),speedRef=useRef(1),volumeRef=useRef(1),autoRef=useRef(true),activeKeyRef=useRef(''),restoring=useRef(false),generation=useRef(0),lastActive=useRef(0),warmed=useRef(''),warmAbort=useRef<AbortController|null>(null);
 const coordinator=useRef<PlaybackCoordinator|null>(null),tabState=useRef<TabPlayerState|null>(null),restoredEpoch=useRef(0),playIntent=useRef(0),explicitPosition=useRef(false);
 const deadlineRef=useRef(0),timerMinutesRef=useRef(0);
 const notify=(s:string)=>opts.current.notify(s);
 function offset(){return segmentDurations.current.slice(0,segmentIndex.current).reduce((n,v)=>n+v,0)}
 function total(){return segmentDurations.current.reduce((n,v)=>n+v,0)||audio.current?.duration||currentRef.current?.duration||0}
 function actual(){return offset()+((audio.current?.readyState||0)<1?(pendingSeek.current||0):(audio.current?.currentTime||0))}
 function active(){const c=currentRef.current,epoch=coordinator.current?.lease?.epoch||restoredEpoch.current;if(!c||!epoch||!tabState.current)return;restoredEpoch.current=epoch;tabState.current.save({episodeId:c.id,position:actual(),duration:total(),mediaVersion:c.media_version,timerDeadline:deadlineRef.current,timerMinutes:timerMinutesRef.current,epoch,updated:Date.now()})}
 async function saveProgress(force=false){
  const a=audio.current,c=currentRef.current,session=coordinator.current;
  if(!session?.owns()||!c||played.current!==c.id||!a||switching.current||restoring.current||a.readyState<1)return;
  const now=Date.now();if(!force&&now-lastRemote.current<5000)return;
  const duration=total();if(!Number.isFinite(duration)||duration<=0)return;
  lastRemote.current=now;
  const p=await session.save({episodeId:c.id,position:Math.min(actual(),duration),duration,mediaVersion:c.media_version});
  if(!p||coordinator.current!==session||!session.owns())return;
  const d=opts.current.getData();if(d.user?.id!==session.userId)return;
  const progress=mergeProgress([p],d.progress||[]);try{localStorage.setItem(progressKey(d.user),JSON.stringify(progress))}catch{}
  opts.current.onData({...d,progress});
 }
 function losePlayback(reason:string){
  explicitPosition.current=false;wantPlay.current=false;generation.current++;clearStall();warmAbort.current?.abort();
  audio.current?.pause();setPlaying(false);setBuffering(false);setAudioError(reason);
  if('mediaSession'in navigator)try{navigator.mediaSession.playbackState='paused'}catch{}
  closeAudio();notify(reason);
 }
 async function acquire(e:any,resume:boolean,claim=true,followStory=false){
  const session=coordinator.current;if(!session)throw new Error('Vui lòng đăng nhập lại.');
  if(!claim){if(session.owns()&&await session.verify(true)&&session.owns())return null;throw new Error('Audio đã chuyển sang phiên khác.');}
  const saved=await session.claim(e.id,followStory);restoredEpoch.current=session.lease?.epoch||0;return resume?saved:null;
 }


 // Use an absolute wall-clock deadline: background throttling must not extend the timer.
 function setTimer(minutes:number){
  const value=Number.isFinite(minutes)?Math.max(0,Math.min(180,minutes)):0;
  deadlineRef.current=value?Date.now()+value*60000:0;timerMinutesRef.current=value;
  setTimerMinutes(value);setTimerDeadline(deadlineRef.current);setTimerRemaining(Math.ceil(value*60));active();
 }
 function checkTimer(){
  const deadline=deadlineRef.current;if(!deadline)return false;
  const remaining=Math.max(0,Math.ceil((deadline-Date.now())/1000));if(!document.hidden||!remaining)setTimerRemaining(remaining);
  if(Date.now()<deadline)return false;
  deadlineRef.current=0;timerMinutesRef.current=0;setTimerMinutes(0);setTimerDeadline(0);
  playIntent.current++;coordinator.current?.cancel();wantPlay.current=false;generation.current++;clearStall();warmAbort.current?.abort();
  audio.current?.pause();setPlaying(false);setBuffering(false);setAudioError('');saveProgress(true);active();
  if('mediaSession'in navigator)try{navigator.mediaSession.playbackState='paused'}catch{}
  notify('Đã dừng audio theo hẹn giờ.');return true;
 }
 function applyVolume(){const a=audio.current;if(!a)return;if(!output.current)output.current=new AudioOutput(a,setOutputState);output.current.setVolume(volumeRef.current)}
 function activate(){applyVolume();output.current?.activate()}
 function resetQuality(){
  volumeRef.current=1;
  setVolume(1);
  applyVolume();
  notify('Đã đưa âm lượng về 100%.');
 }

 function warmNext(){const c=currentRef.current,a=audio.current;if(!c?.segments?.length||!wantPlay.current||!a||!Number.isFinite(a.duration)||(a.duration-a.currentTime)/Math.max(1,a.playbackRate)>20||segmentIndex.current>=c.segments.length-1)return;const url='/api/media/'+encodeURIComponent(c.id)+'?v='+c.media_version+'&segment='+(segmentIndex.current+1);if(warmed.current===url)return;warmed.current=url;warmAbort.current?.abort();const controller=new AbortController();warmAbort.current=controller;fetch(url,{headers:{Range:'bytes=0-'},signal:controller.signal}).then(r=>r.body?.cancel()).catch(()=>{})}
 function clearStall(){if(stall.current)clearTimeout(stall.current);stall.current=null}
 async function play(userInitiated=false){
  if(checkTimer()||!audio.current||!currentRef.current)return;
  const intent=++playIntent.current;setAudioError('');activate();
  try{
   if(userInitiated){setBuffering(true);await saveProgress(true);const saved=await acquire(currentRef.current,!explicitPosition.current,true,!explicitPosition.current);
    if(intent!==playIntent.current)return;
    if(saved&&saved.episode_id!==currentRef.current.id){const nextEpisode=opts.current.getData().episodes.find((e:any)=>e.id===saved.episode_id&&e.allowed);if(nextEpisode){await begin(nextEpisode,saved.position,true,true,false,false);return}}
    if(saved&&saved.media_version===currentRef.current.media_version){const loc=locate(saved.position);if(loc.index===segmentIndex.current&&audio.current.readyState>=1){audio.current.currentTime=loc.remaining;setPosition(saved.position)}else loadSegment(loc.index,loc.remaining,false)}
   }
   if(!coordinator.current?.owns()||intent!==playIntent.current)return;
   wantPlay.current=true;explicitPosition.current=false;active();
   await audio.current.play();if(!wantPlay.current||!coordinator.current?.owns())audio.current.pause();
  }catch(e:any){if(intent!==playIntent.current||e.name==='AbortError')return;wantPlay.current=false;setBuffering(false);setPlaying(false);setAudioError(e.name==='NotAllowedError'?'Phiên nghe đã khôi phục. Nhấn phát để trình duyệt cho phép âm thanh.':e.message||'Chưa phát được audio. Nhấn thử lại để tiếp tục.');active()}
 }

 function loadSegment(index:number,localPosition:number,autoplay:boolean){if(checkTimer())autoplay=false;const a=audio.current!,c=currentRef.current;if(!c)return;clearStall();generation.current++;warmAbort.current?.abort();switching.current=true;output.current?.reset();a.pause();segmentIndex.current=index;pendingSeek.current=Math.max(0,localPosition);setBuffering(autoplay);a.src='/api/media/'+encodeURIComponent(c.id)+'?v='+c.media_version+(c.segments?.length?'&segment='+index:'');a.preload=autoplay?'auto':'metadata';a.defaultPlaybackRate=speedRef.current;a.playbackRate=speedRef.current;a.load();switching.current=false;wantPlay.current=autoplay;if(autoplay)play();else setPlaying(false)}
 function locate(pos:number){let index=0,remaining=Math.max(0,pos);while(index<segmentDurations.current.length-1&&remaining>=segmentDurations.current[index]){remaining-=segmentDurations.current[index];index++}return {index,remaining}}
 async function begin(e:any,from=0,autoplay=true,isRestore=false,resumeLatest=false,claimOwnership=true){
  const listener=opts.current.getData().user?.id;
  e=opts.current.getData().episodes.find((episode:any)=>episode.id===e?.id);
  if(!listener||!e?.allowed){notify('Vui lòng đăng nhập và có quyền nghe trước khi phát audio.');return}
  const intent=++playIntent.current;if(autoplay)activate();
  if(autoplay){setBuffering(true);try{if(!isRestore)await saveProgress(true);const saved=await acquire(e,resumeLatest,claimOwnership);if(intent!==playIntent.current)return;if(saved&&saved.media_version===e.media_version)from=resumePosition(saved.position)}catch(err:any){if(intent===playIntent.current){setBuffering(false);setAudioError(err.message);notify(err.message)}return}}
  if(!isRestore&&!autoplay)await saveProgress(true);
  if(intent!==playIntent.current)return;
  const fresh=opts.current.getData().episodes.find((episode:any)=>episode.id===e.id);
  if(listener!==opts.current.getData().user?.id||!fresh?.allowed){setBuffering(false);return}
  e=fresh;
  restoring.current=true;played.current='';explicitPosition.current=false;currentRef.current=e;setCurrent(e);segmentDurations.current=e.segments?.length?e.segments.map((p:any)=>p.duration||0):[e.duration||0];activeKeyRef.current=opts.current.getData().user.id;setPosition(from);setDuration(segmentDurations.current.reduce((n,v)=>n+v,0));retries.current=0;setAudioError('');lastRemote.current=0;lastTick.current=0;const loc=locate(from);loadSegment(loc.index,loc.remaining,autoplay);restoring.current=false;active();
 }

 function pausePlayback(){
  playIntent.current++;coordinator.current?.cancel();wantPlay.current=false;clearStall();
  audio.current?.pause();setPlaying(false);setBuffering(false);void saveProgress(true);active();
  if('mediaSession'in navigator)try{navigator.mediaSession.playbackState='paused'}catch{}
 }
 function togglePlay(){
  if(!currentRef.current)return;
  if(buffering||!audio.current?.paused)pausePlayback();
  else void play(true);
 }
 async function resumeFromDevice(){
  if(!currentRef.current||!audio.current?.paused||checkTimer())return;
  const session=coordinator.current;
  if(!session?.owns())return play(true);
  // Reuse the current position only while this device still owns playback.
  const intent=++playIntent.current;
  activate();
  if(await session.verify(true)&&intent===playIntent.current&&session===coordinator.current)await play();
 }
 function syncDevicePosition(){
  if(!('mediaSession'in navigator)||!currentRef.current)return;
  const length=total(),pos=actual();
  if(!Number.isFinite(length)||length<=0||!Number.isFinite(pos))return;
  lastDevice.current=Date.now();
  try{navigator.mediaSession.setPositionState({duration:length,playbackRate:speedRef.current,position:Math.max(0,Math.min(length,pos))})}catch{}
 }
 function timeUpdate(){
  if(!currentRef.current||checkTimer())return;
  const now=Date.now();
  // Clock subscribers are tiny. Background tabs need no display updates.
  if(!document.hidden)setPosition(actual());
  if(now-lastRemote.current>=5000)void saveProgress();
  if(now-lastTick.current<1000&&now>=lastTick.current)return;
  lastTick.current=now;
  if(wantPlay.current)void coordinator.current?.verify();
  if(now-lastActive.current>=(document.hidden?5000:1000)){
   lastActive.current=now;
   active();
  }
  // Media Session extrapolates elapsed time at the last reported speed.
  // Seek, rate, pause, visibility and track changes still update immediately.
  if(now-lastDevice.current>=5000)syncDevicePosition();
  warmNext();
 }
 function seek(pos:number){
  const a=audio.current,length=total();
  if(!a||!currentRef.current||!Number.isFinite(length)||length<=0||!Number.isFinite(pos))return;
  explicitPosition.current=a.paused||!coordinator.current?.owns();
  const value=Math.max(0,Math.min(length,pos)),loc=locate(value);
  if(loc.index!==segmentIndex.current){void saveProgress(true);loadSegment(loc.index,loc.remaining,wantPlay.current)}
  else if(a.readyState<1||!Number.isFinite(a.duration))pendingSeek.current=loc.remaining;
  else{a.currentTime=Math.min(loc.remaining,a.duration);void saveProgress(true)}
  setPosition(value);active();syncDevicePosition();
 }
 function next(dir=1,automatic=false){if(checkTimer())return;const c=currentRef.current;if(!c)return;const d=opts.current.getData(),story=d.stories.find((s:any)=>s.id===c.story_id);const mode=story?.episode_sort||'number';const list=orderedEpisodes(d.episodes.filter((e:any)=>e.story_id===c.story_id),mode),idx=list.findIndex(e=>e.id===c.id),e=list[idx+dir];if(!e){wantPlay.current=false;active();return notify(dir>0?'Bạn đã đến tập cuối của bộ truyện.':'Đây là tập đầu tiên.')}if(!e.allowed){wantPlay.current=false;audio.current?.pause();return opts.current.onLocked?opts.current.onLocked(e):notify('Tập tiếp theo đang khóa.')}if(location.pathname.includes('/nghe/')&&story)opts.current.navigate(episodePath(story,e));begin(e,0,true,false,false,!automatic)}
 function recover(userInitiated=true){if(checkTimer())return;if(!coordinator.current?.owns()){if(userInitiated)void play(true);return}const a=audio.current;if(!a||!currentRef.current)return;const pos=actual();saveProgress(true);retries.current++;setAudioError('');const loc=locate(pos);loadSegment(loc.index,loc.remaining,!userInitiated);if(userInitiated)void play(true)}
 function waiting(){
  const a=audio.current;
  if(checkTimer()||!wantPlay.current||!a)return;
  setBuffering(true);
  if(stall.current)return;
  const source=a.src;
  const bufferedEnd=()=>a.buffered?.length?a.buffered.end(a.buffered.length-1):0;
  let received=bufferedEnd();
  function check(){
   stall.current=null;
   if(!a||!wantPlay.current||a.src!==source||a.readyState>=3||checkTimer())return;
   const latest=bufferedEnd();
   if(latest>received){received=latest;stall.current=setTimeout(check,8000);return}
   if(retries.current<1)recover(false);
   else{setBuffering(false);setAudioError('Kết nối audio đang chậm. Nhấn thử lại để nghe tiếp từ vị trí đã lưu.')}
  }
  stall.current=setTimeout(check,8000);
 }
 function closeAudio(clear=true){playIntent.current++;coordinator.current?.cancel();setTimer(0);void saveProgress(true);generation.current++;warmAbort.current?.abort();wantPlay.current=false;clearStall();switching.current=true;audio.current?.pause();output.current?.suspend();audio.current?.removeAttribute('src');audio.current?.load();currentRef.current=null;setCurrent(null);setPlaying(false);setBuffering(false);setAudioError('');setPosition(0);setDuration(0);switching.current=false;if(clear){tabState.current?.clear();restoredEpoch.current=0}if('mediaSession'in navigator)try{navigator.mediaSession.metadata=null;navigator.mediaSession.playbackState='none'}catch{}}
 useEffect(()=>{
  const userId=options.data.user?.id;if(!userId)return;
  const session=new PlaybackCoordinator(userId,losePlayback,()=>saveProgress(true));coordinator.current=session;
   const tab=new TabPlayerState(userId);tabState.current=tab;restored.current='';restoredEpoch.current=0;
   try{localStorage.removeItem('nghe-active-v4:'+userId)}catch{}
  const check=()=>{if(!currentRef.current)return;if(session.owns())void session.verify(true);else if(restoredEpoch.current)void checkRestoredOwner(session,tab)},tick=setInterval(check,4000);
  addEventListener('online',check);addEventListener('pageshow',check);
  return()=>{playIntent.current++;wantPlay.current=false;audio.current?.pause();session.dispose();tab.dispose();if(coordinator.current===session)coordinator.current=null;if(tabState.current===tab)tabState.current=null;clearInterval(tick);removeEventListener('online',check);removeEventListener('pageshow',check)};
 },[options.data.user?.id]);
 useEffect(()=>{const attachedAudio=audio.current;try{const s=Number(localStorage.getItem('nghe-speed-v2'));setSpeed(s>=1&&s<=3?s:1);const v=Number(localStorage.getItem('nghe-volume-v3'));setVolume(localStorage.getItem('nghe-volume-v3')!==null&&v>=0&&v<=1?v:1);setAutoNext(localStorage.getItem('nghe-auto')!=='false')}catch{}const leave=()=>{saveProgress(true);active()},hide=()=>{
   checkTimer();
   if(document.hidden)leave();
   else if(currentRef.current){setPosition(actual());syncDevicePosition()}
  };addEventListener('pagehide',leave);addEventListener('beforeunload',leave);document.addEventListener('visibilitychange',hide);return()=>{saveProgress(true);wantPlay.current=false;generation.current++;warmAbort.current?.abort();switching.current=true;attachedAudio?.pause();attachedAudio?.removeAttribute('src');attachedAudio?.load();output.current?.dispose();output.current=null;removeEventListener('pagehide',leave);removeEventListener('beforeunload',leave);document.removeEventListener('visibilitychange',hide);clearStall()}},[]);
 async function checkRestoredOwner(session:PlaybackCoordinator,tab:TabPlayerState){
  const epoch=restoredEpoch.current;if(!epoch||tabState.current!==tab||coordinator.current!==session||session.owns())return;
  try{const state=await requestJSON('/api/playback',{}, {timeoutMs:8000});
   if(restoredEpoch.current===epoch&&tabState.current===tab&&coordinator.current===session&&!session.owns()&&state.epoch!==epoch){closeAudio();notify('Audio đã chuyển sang tab hoặc thiết bị khác.')}
  }catch{}
 }
 useEffect(()=>{if(options.loading||!options.data.user)return;const identity=options.data.user.id,tab=tabState.current,session=coordinator.current;
  if(!tab||!session||session.userId!==identity||restored.current===identity)return;
  restored.current=identity;let cancelled=false;const restoreIntent=playIntent.current;
  void (async()=>{
   await tab.ready;
   if(cancelled||restoreIntent!==playIntent.current||tabState.current!==tab||coordinator.current!==session)return;
   const saved=tab.read();if(!saved)return;
   const ep=opts.current.getData().episodes.find((e:any)=>e.id===saved.episodeId&&e.allowed);
   if(!ep){tab.clear();return}
   try{
    const state=await requestJSON('/api/playback',{}, {timeoutMs:8000});
    if(cancelled||restoreIntent!==playIntent.current||tabState.current!==tab||coordinator.current!==session)return;
    if(state.epoch!==saved.epoch){tab.clear();return}
    restoredEpoch.current=saved.epoch;
    const deadline=Number(saved.timerDeadline),expired=Number.isFinite(deadline)&&deadline>0&&deadline<=Date.now();
    if(Number.isFinite(deadline)&&deadline>Date.now()&&deadline<=Date.now()+180*60000){deadlineRef.current=deadline;timerMinutesRef.current=Number(saved.timerMinutes)||Math.ceil((deadline-Date.now())/60000);setTimerMinutes(timerMinutesRef.current);setTimerDeadline(deadline);setTimerRemaining(Math.ceil((deadline-Date.now())/1000))}
    const from=Math.min(ep.duration||Infinity,Math.max(0,saved.position));
    await begin(ep,from,false,true);
    if(expired)notify('Đã dừng audio theo hẹn giờ.');
   }catch{/* Failed verification must never recreate a potentially foreign player. */}
  })();
  return()=>{cancelled=true};
 },[options.loading,options.data.user?.id]);
 useEffect(()=>{const c=currentRef.current;if(!c||options.loading)return;const fresh=options.data.episodes.find((e:any)=>e.id===c.id);if(!options.data.user||activeKeyRef.current!==options.data.user.id||!fresh||!fresh.allowed){closeAudio();notify(!fresh?'Tập đang nghe đã được ẩn khỏi thư viện.':'Quyền nghe tập này vừa thay đổi.');return}if(fresh.media_version!==c.media_version){const desired=wantPlay.current;
  const offset=Math.min(actual(),fresh.duration||0);
  begin(fresh,offset,desired,true,false,false);notify('Audio của tập đã được cập nhật. Đang dùng bản mới.')}else{currentRef.current=fresh;setCurrent(fresh)}},[options.data.revision,options.data.user?.id,options.data.episodes]);
 useEffect(()=>{speedRef.current=speed;if(audio.current){audio.current.defaultPlaybackRate=speed;audio.current.playbackRate=speed;preserveVoicePitch(audio.current)}storePreference('nghe-speed-v2',String(speed))},[speed]);
 useEffect(()=>{volumeRef.current=volume;applyVolume();storePreference('nghe-volume-v3',String(Math.min(1,volume)))},[volume]);
 useEffect(()=>{autoRef.current=autoNext;storePreference('nghe-auto',String(autoNext))},[autoNext]);
 useEffect(()=>{if(!current?.id||!options.data.user)return;const device=crypto.randomUUID();const send=(closed=false)=>{const c=currentRef.current,a=audio.current;if(!c&&!closed)return;void requestJSON('/api/listening',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({device,episodeId:c?.id,position:actual(),playing:!!a&&!a.paused&&!a.ended&&a.readyState>=3,closed}),keepalive:closed},{timeoutMs:8000}).catch(()=>{})};send();const t=setInterval(()=>send(),15000),leave=()=>send(true);addEventListener('pagehide',leave);return()=>{clearInterval(t);removeEventListener('pagehide',leave);send(true)}},[current?.id,options.data.user?.id]);
 useEffect(()=>{
  if(!timerDeadline)return;
  const check=()=>{checkTimer()};check();
  const tick=setInterval(check,1000);let alarm:ReturnType<typeof setTimeout>;
  const arm=()=>{alarm=setTimeout(()=>{if(!checkTimer()&&deadlineRef.current===timerDeadline)arm()},Math.max(1,timerDeadline-Date.now()))};arm();
  addEventListener('pageshow',check);addEventListener('focus',check);
  return()=>{clearInterval(tick);clearTimeout(alarm);removeEventListener('pageshow',check);removeEventListener('focus',check)};
 },[timerDeadline]);
 // A MediaElementSource cannot be attached twice. Suspend its context for
 // idle sessions and reuse it on the next Play, including headset controls.
 useEffect(()=>{
  if(!playing&&!buffering&&(audio.current?.paused||audioError))output.current?.suspend();
  if(playing)output.current?.resumeIfIdle();
 },[playing,buffering,current,audioError]);
 const story=current&&options.data.stories.find((s:any)=>s.id===current.story_id);
 useEffect(()=>{
  if(!current||!navigator.mediaSession||typeof MediaMetadata==='undefined')return;
  const name=current.title?.trim()||'';
  const episode=current.number?'Tập '+current.number:'Tập audio';
  const title=/^tập\s*\d+/iu.test(name)?name:name?episode+' · '+name:episode;
  const info={title,artist:story?.title||'Chung Cực Giới',album:'Chung Cực Giới'};
  try{
   const artwork=story?.cover_url?[{src:new URL(story.cover_url,location.origin).href}]:[];
   navigator.mediaSession.metadata=new MediaMetadata({...info,artwork});
  }catch{
   // Some webviews reject artwork. Keep the text and controls usable.
   try{navigator.mediaSession.metadata=new MediaMetadata(info)}catch{}
  }
 },[current?.id,current?.number,current?.title,story?.title,story?.cover_url]);
 const sessionActive=!!current;
 useEffect(()=>{
  const ms=navigator.mediaSession;
  if(!sessionActive||!ms)return;
  const skip=(dir:number,seconds?:number)=>seek(actual()+dir*(seconds&&seconds>0?seconds:10));
  const actions:Partial<Record<MediaSessionAction,MediaSessionActionHandler>>={
   play:()=>{void resumeFromDevice()},
   pause:pausePlayback,
   seekbackward:d=>skip(-1,d?.seekOffset),
   seekforward:d=>skip(1,d?.seekOffset),
   seekto:d=>{if(d.seekTime!==undefined)seek(d.seekTime)},
   previoustrack:()=>next(-1),
   nexttrack:()=>next(1)
  };
  const keys=Object.keys(actions) as MediaSessionAction[];
  for(const key of keys)setMediaAction(ms,key,actions[key]!);
  return()=>{
   for(const key of keys)setMediaAction(ms,key,null);
   try{ms.setPositionState()}catch{}
   try{ms.metadata=null}catch{}
   try{ms.playbackState='none'}catch{}
  };
 },[sessionActive]);
 useEffect(()=>{
  if(!current||!navigator.mediaSession)return;
  try{navigator.mediaSession.playbackState=playing?'playing':'paused'}catch{}
  syncDevicePosition();
 },[current?.id,playing,duration,speed]);
 const audioElement=<audio ref={audio} preload="metadata" playsInline onLoadedMetadata={()=>{checkTimer();const a=audio.current!;if(Number.isFinite(a.duration)){segmentDurations.current[segmentIndex.current]=a.duration;setDuration(total());if(pendingSeek.current!==null){try{a.currentTime=Math.min(pendingSeek.current,Math.max(0,a.duration-.05));pendingSeek.current=null}catch{}}setPosition(actual())}a.playbackRate=speedRef.current;applyVolume();active();syncDevicePosition()}} onCanPlay={()=>{setBuffering(false);clearStall()}} onWaiting={waiting} onStalled={waiting} onPlaying={()=>{if(checkTimer()||!wantPlay.current||!coordinator.current?.owns()){audio.current?.pause();setPlaying(false);setBuffering(false);return}if(played.current!==currentRef.current?.id){played.current=currentRef.current?.id;opts.current.onPlayed?.(played.current)}setPlaying(true);setBuffering(false);setAudioError('');retries.current=0;clearStall();active();if('mediaSession'in navigator)try{navigator.mediaSession.playbackState='playing'}catch{}}} onTimeUpdate={timeUpdate} onPause={()=>{if(!audio.current?.paused)return;setPlaying(false);if(!switching.current&&!restoring.current){active();saveProgress(true);if('mediaSession'in navigator)try{navigator.mediaSession.playbackState='paused'}catch{}}}} onEnded={()=>{if(checkTimer()||!wantPlay.current)return;saveProgress(true);const c=currentRef.current;if(c?.segments?.length&&segmentIndex.current<c.segments.length-1){loadSegment(segmentIndex.current+1,0,true);return}setPlaying(false);if(autoRef.current)next(1,true);else{wantPlay.current=false;active()}}} onError={()=>{if(switching.current||!currentRef.current)return;setPlaying(false);setBuffering(false);setAudioError('Chưa tải được audio. Kiểm tra kết nối hoặc quyền nghe rồi bấm thử lại.')}}/>;
 return {current,currentRef,playing,buffering,clock,countdown,getPosition:actual,get position(){return clock.get()},get timerRemaining(){return countdown.get()},duration,speed,setSpeed,volume,setVolume,timer,setTimer,autoNext,setAutoNext,audioError,outputState,resetQuality,audioElement,begin,play:()=>play(true),togglePlay,seek,next,recover:()=>recover(true),closeAudio,saveProgress};
}
