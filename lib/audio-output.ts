export type OutputState='original'|'speech'|'basic'|'starting'|'protected'|'gesture'|'unavailable';
export function preserveVoicePitch(audio:HTMLAudioElement){try{audio.preservesPitch=true;(audio as any).webkitPreservesPitch=true;(audio as any).mozPreservesPitch=true}catch{}}
export function requestedGain(value:number){const v=Math.max(0,Math.min(2,Number.isFinite(value)?value:1));return v<=1?v:1+(v-1)*.5}

// Only a playback hint. Never request access to a headset or microphone.
function preferPlayback(){
 try {
  const session=(navigator as Navigator & {audioSession?:{type:string}}).audioSession;
  if(session && session.type!=='playback')session.type='playback';
 } catch {}
}

/** One output path per audio element. The volume and speed controls never
 * disable voice filtering. Never capture media with a suspended context. */
export class AudioOutput {
 private volume=1;
 private context:AudioContext|null=null;
 private source:MediaElementAudioSourceNode|null=null;
 private boost:GainNode|null=null;
 private level:GainNode|null=null;
 private guard:AudioWorkletNode|null=null;
 private fallback:AudioNode[]=[];
 private preparing=false;
 private disposed=false;
 private idle=false;

 constructor(private audio:HTMLAudioElement,private report:(state:OutputState)=>void){preserveVoicePitch(audio)}

 setVolume(value:number){
  this.volume=Math.max(0,Math.min(2,Number.isFinite(value)?value:1));
  if(this.source){this.applyGraph();return}
  this.audio.volume=Math.min(1,this.volume);
  if(!this.audio.paused)void this.prepare();
 }

 suspend(){
  if(this.idle||this.disposed)return;
  this.idle=true;
  const ctx=this.context;
  if(ctx&&ctx.state!=='closed')void ctx.suspend?.().catch(()=>{});
 }

 resumeIfIdle(){
  if(this.idle)this.activate();
 }

 activate(){
  if(this.disposed)return;
  const wasIdle=this.idle;
  this.idle=false;
  preferPlayback();
  preserveVoicePitch(this.audio);
  if(this.context && (wasIdle||this.context.state!=='running'))this.context.resume().catch(()=>{});
  void this.prepare();
 }

 private applyGraph(){
  if(!this.context||!this.level||this.disposed)return;
  const now=this.context.currentTime;
  const level=this.level.gain,volume=Math.min(1,this.volume);
  // Keep attenuation downstream so the user's volume never affects speech detection.
  level.cancelScheduledValues(now);
  if(volume===0)level.setValueAtTime(0,now);
  else level.setTargetAtTime(volume,now,.008);
  if(!this.guard||!this.boost){
   this.report(this.fallback.length?'basic':'unavailable');
   return;
  }
  const boost=this.boost.gain;
  boost.cancelScheduledValues(now);
  if(this.volume>1)boost.setTargetAtTime(requestedGain(this.volume),now,.015);
  else boost.setValueAtTime(1,now);
  this.guard.parameters.get('enabled')!.setValueAtTime(this.volume>1?1:0,now);
  this.guard.parameters.get('speech')!.setValueAtTime(1,now);
  this.report(this.context.state!=='running'?'gesture':this.volume>1?'protected':'speech');
 }

 // Native Web Audio filters also work when the browser lacks AudioWorklet.
 // Keep gain at or below unity without the lookahead peak limiter.
 private basicFilters(context:AudioContext,level:GainNode){
  const low=context.createBiquadFilter(),high=context.createBiquadFilter();
  low.type='highpass';low.frequency.value=75;low.Q.value=0;
  high.type='lowpass';high.frequency.value=Math.min(9000,context.sampleRate*.43);high.Q.value=0;
  const compressor=context.createDynamicsCompressor();
  compressor.threshold.value=-5;compressor.knee.value=4;compressor.ratio.value=8;
  compressor.attack.value=.003;compressor.release.value=.12;
  low.connect(high);high.connect(compressor);compressor.connect(level);
  this.fallback=[low,high,compressor];
  return low;
 }

 private recover(){
  if(this.disposed||!this.source||!this.level||!this.context)return;
  this.source.disconnect();
  this.boost?.disconnect();
  this.guard?.disconnect();
  this.guard=null;
  try{this.source.connect(this.basicFilters(this.context,this.level))}
  catch{this.source.connect(this.level)}
  this.applyGraph();
 }

 private async prepare(){
  if(this.preparing||this.disposed||this.idle)return;
  if(this.source){this.applyGraph();return}
  const C:typeof AudioContext=window.AudioContext||(window as any).webkitAudioContext;
  if(!C){this.report('unavailable');return}
  if(!this.context && navigator.userActivation?.isActive===false){this.report('gesture');return}
  this.preparing=true;
  this.report('starting');
  try {
   const context=this.context??(this.context=new C({latencyHint:'playback'}));
   context.onstatechange=()=>{
    if(this.disposed||this.idle||context!==this.context)return;
    if(this.source)this.applyGraph();
    else if(context.state==='running')void this.prepare();
   };
   if(context.state!=='running')context.resume().catch(()=>{});
   let guard:AudioWorkletNode|null=null;
   if(context.audioWorklet && typeof AudioWorkletNode!=='undefined'){
    try{
     await context.audioWorklet.addModule('/audio-peak-guard.js?v=3');
     if(this.disposed||this.idle)return;
     const processor=new AudioWorkletNode(context,'nghe-peak-guard',{
      numberOfInputs:1,numberOfOutputs:1,channelCountMode:'max',channelInterpretation:'speakers',
      parameterData:{speech:1}
     });
     if(processor.parameters.has('speech')&&processor.parameters.has('enabled'))guard=processor;
    }catch{/* Use the built-in filter path below. */}
   }
   if(this.disposed||this.idle)return;
   if(context.state!=='running'){this.report('gesture');return}
   const boost=context.createGain(),level=context.createGain();
   level.gain.value=Math.min(1,this.volume);
   let first:AudioNode;
   if(guard){
    boost.connect(guard);guard.connect(level);
    this.boost=boost;
    this.guard=guard;
    guard.onprocessorerror=()=>this.recover();
    first=boost;
   }else first=this.basicFilters(context,level);
   level.connect(context.destination);
   this.level=level;
   this.source=context.createMediaElementSource(this.audio);
   this.source.connect(first);
   this.audio.volume=1;
   this.applyGraph();
  } catch {
   if(this.disposed)return;
   if(this.source){this.recover();return}
   this.audio.volume=Math.min(1,this.volume);
   this.context?.close().catch(()=>{});
   this.context=null;
   this.guard=null;
   this.report('unavailable');
  } finally {this.preparing=false}
 }
 reset(){this.guard?.port.postMessage({type:'reset'})}
 dispose(){
  this.disposed=true;
  this.source?.disconnect();
  this.boost?.disconnect();
  this.guard?.disconnect();
  for(const node of this.fallback)node.disconnect();
  this.level?.disconnect();
  this.context?.close().catch(()=>{});
 }
}
