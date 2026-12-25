import assert from 'node:assert/strict';
import {inspectAudio,mp3Window,reportQuality} from '../lib/audio-inspection';
import {PeakGuardKernel,ProtectedOutput} from '../public/audio-peak-guard.js';
import {AudioOutput,requestedGain} from '../lib/audio-output';
const checks:string[]=[];
const limit=Math.pow(10,-1/20);
function render(channels:Float32Array[],enabled=true,rate=48000){const kernel=new PeakGuardKernel(rate),result=channels.map(c=>new Float32Array(c.length));for(let start=0;start<channels[0].length;start+=128){const inputs=channels.map(c=>c.subarray(start,start+128)),outputs=channels.map(c=>new Float32Array(Math.min(128,c.length-start)));kernel.process(inputs,outputs,enabled);outputs.forEach((out,c)=>result[c].set(out,start))}return {kernel,result}}
const original=[Float32Array.from({length:48000},(_,i)=>.95*Math.sin(i*.079)),Float32Array.from({length:48000},(_,i)=>-.2*Math.cos(i*.061))];
const untouched=render(original,false).result;assert.deepEqual(untouched[0],original[0]);assert.deepEqual(untouched[1],original[1]);checks.push('Original mode passes stereo PCM samples unchanged, with no limiter or gain above unity');
for(const rate of [44100,48000,96000]){const input=Float32Array.from({length:rate},(_,i)=>i%151===0?1.5:1.485*Math.sin(i*.081)),{result}=render([input],true,rate);assert(result[0].every(x=>Number.isFinite(x)&&Math.abs(x)<=limit+1e-6));assert(result[0].some(x=>Math.abs(x)>.8))}checks.push('Boosted full-scale speech-like peaks remain below -1 dBFS at 44.1, 48 and 96 kHz');
const quiet=Float32Array.from({length:48000},(_,i)=>.15*Math.sin(i*.071)),{kernel,result:quietOutput}=render([quiet]);for(let i=1000;i<quiet.length-kernel.delay;i++)assert(Math.abs(quietOutput[0][i+kernel.delay]-quiet[i])<1e-7);checks.push('Quiet material retains the requested 1.5x boost when sufficient peak headroom exists');
const pair=Float32Array.from({length:48000},(_,i)=>1.4*Math.sin(i*.13)),pairOut=render([pair,Float32Array.from(pair,x=>-x)]).result;for(let i=0;i<pair.length;i++)assert(Math.abs(pairOut[0][i]+pairOut[1][i])<1e-6);checks.push('Limiter preserves stereo separation and does not fold channels together');
const impulse=new Float32Array(4000).fill(.4);impulse[2000]=2;
const guarded=render([impulse]),samples=guarded.result[0];
for(let i=2000;i<2000+guarded.kernel.delay;i++)assert(Math.abs(samples[i]-samples[i-1])<.002);
assert(samples[2000+guarded.kernel.delay]<=limit+1e-6);
checks.push('Gain reduction ramps through lookahead before a loud transient and still limits its peak');
const transition=new PeakGuardKernel(48000);transition.process([new Float32Array(128).fill(1.5)],[new Float32Array(128)],true);const transitionOutput=new Float32Array(2048),next=Float32Array.from({length:2048},(_,i)=>.96*Math.sin(i*.01));transition.process([next],[transitionOutput],false);for(let i=transition.delay;i<next.length;i++)assert(Math.abs(transitionOutput[i]-next[i-transition.delay])<1e-7);checks.push('Returning to original mode preserves samples after the existing lookahead buffer drains');
// A peak below the normal ceiling may exceed the speech ceiling during a mode change.
const modeChange=new PeakGuardKernel(48000),peak=new Float32Array(128);
peak[127]=.84;
modeChange.process([peak],[new Float32Array(128)],true);
modeChange.ceiling=10**(-3/20);
const tail=new Float32Array(512);
modeChange.process([new Float32Array(512)],[tail],true);
assert(tail[modeChange.delay-1]>.7&&tail[modeChange.delay-1]<.71);
const quietGuard=new PeakGuardKernel(48000);
quietGuard.process([quiet],[new Float32Array(quiet.length)],true);
assert.equal(quietGuard.tail,0);
checks.push('Normal speech skips the peak queue while mode transitions retain peaks needed by the lower ceiling');
const bad=render([Float32Array.from([NaN,Infinity,-Infinity,1.5,...new Array(512).fill(0)])]).result[0];assert(bad.every(Number.isFinite));checks.push('Invalid samples and silence cannot propagate NaN or infinite output');
let captures=0,contexts=0,suspends=0,resumes=0;const modules:string[]=[];const param=()=>({value:1,cancelScheduledValues(){},setValueAtTime(v:number){this.value=v},setTargetAtTime(v:number){this.value=v}});const nodes:any[]=[];
class Context {state='running';currentTime=0;destination={};audioWorklet={async addModule(url:string){modules.push(url)}};constructor(){contexts++}async suspend(){suspends++;this.state='suspended'}async resume(){resumes++;this.state='running'}async close(){this.state='closed'}createGain(){const node={gain:param(),connect(){},disconnect(){}};nodes.push(node);return node}createMediaElementSource(){captures++;return {connect(){},disconnect(){}}}}
let lastGuard:Guard;
class Guard {constructor(){lastGuard=this} onprocessorerror?:()=>void;parameters=new Map([['enabled',param()],['speech',param()]]);port={postMessage(){}};connect(){}disconnect(){}}
const audio:any={volume:1,preservesPitch:false};const states:string[]=[];Object.assign(globalThis,{window:{AudioContext:Context},AudioWorkletNode:Guard});Object.defineProperty(globalThis,'navigator',{value:{userActivation:{isActive:true},audioSession:{type:'auto'}},configurable:true});
const output=new AudioOutput(audio,s=>states.push(s));
audio.paused=true;
output.setVolume(1);
assert.equal(contexts,0);
output.activate();
await new Promise(r=>setImmediate(r));
assert.equal(captures,1);assert.equal(audio.volume,1);assert.equal(audio.preservesPitch,true);
assert.equal(states.at(-1),'speech');assert.equal(lastGuard!.parameters.get('speech')!.value,1);
assert.deepEqual(modules,['/audio-peak-guard.js?v=3']);
assert.equal((navigator as any).audioSession.type,'playback');
checks.push('The first play activates voice processing at normal volume without a settings toggle');
output.suspend();output.suspend();assert.equal(suspends,1);
output.resumeIfIdle();output.resumeIfIdle();
assert.equal(resumes,1);assert.equal(captures,1);assert.equal(contexts,1);
assert.equal(modules.length,1);assert.equal(states.at(-1),'speech');
checks.push('Pausing idles the output and a quick resume reuses the same audio context, worklet and source');
output.setVolume(2);
assert.equal(nodes[0].gain.value,1.5);assert.equal(states.at(-1),'protected');
assert.equal(lastGuard!.parameters.get('speech')!.value,1);
output.activate();output.setVolume(1);
assert.equal(nodes[0].gain.value,1);assert.equal(states.at(-1),'speech');
assert.equal(lastGuard!.parameters.get('speech')!.value,1);
output.setVolume(0);assert.equal(nodes[1].gain.value,0);
output.setVolume(.65);assert.equal(nodes[1].gain.value,.65);
lastGuard!.onprocessorerror!();
assert.equal(states.at(-1),'unavailable');assert.equal(nodes[1].gain.value,.65);
output.setVolume(1);assert.equal(captures,1);
output.dispose();
checks.push('Volume reset, attenuation and protected boost all keep the same filtered path. Processor failure preserves volume.');
class BasicContext extends Context {
 sampleRate=48000;
 createBiquadFilter(){return {type:'',frequency:param(),Q:param(),connect(){},disconnect(){}}}
 createDynamicsCompressor(){return {threshold:param(),knee:param(),ratio:param(),attack:param(),release:param(),connect(){},disconnect(){}}}
}
Object.assign(globalThis,{AudioWorkletNode:undefined,window:{AudioContext:BasicContext}});
const basic=new AudioOutput({volume:1,paused:true} as HTMLAudioElement,s=>states.push(s));
basic.setVolume(2);basic.activate();
assert.equal(states.at(-1),'basic');assert.equal(nodes.at(-1).gain.value,1);
basic.setVolume(0);assert.equal(nodes.at(-1).gain.value,0);basic.dispose();
Object.assign(globalThis,{window:{}});
const fallbackAudio:any={volume:1},fallback=new AudioOutput(fallbackAudio,s=>states.push(s));
fallback.setVolume(2);fallback.activate();assert.equal(fallbackAudio.volume,1);
assert.equal(states.at(-1),'unavailable');assert.equal(requestedGain(2),1.5);assert.equal(requestedGain(NaN),1);
fallback.setVolume(.35);assert.equal(fallbackAudio.volume,.35);fallback.dispose();
checks.push('Fallback filters use Web Audio without amplification and legacy browsers retain native playback');

function speechTone(rate:number,hz:number,amplitude:number){
 const signal=Float32Array.from({length:rate},(_,i)=>amplitude*Math.sin(2*Math.PI*i*hz/rate));
 const result=new Float32Array(rate),processor=new ProtectedOutput(rate);
 for(let i=0;i<rate;i+=128){
  const input=signal.subarray(i,i+128),left=result.subarray(i,i+128),right=new Float32Array(left.length);
  processor.process([input,Float32Array.from(input,x=>-x)],[left,right],false,true);
  assert(right.every((x,j)=>Math.abs(x+left[j])<1e-6));
 }
 assert(result.every(x=>Number.isFinite(x)&&Math.abs(x)<=10**(-3/20)+1e-6));
 const sample=result.subarray(rate/2);
 return Math.sqrt(2*sample.reduce((acc,x)=>acc+x*x,0)/sample.length)/amplitude;
}
for(const rate of [44100,48000,96000]){
 const mid=speechTone(rate,1000,.12);
 assert(mid>1.15&&mid<=1.26);
 assert(speechTone(rate,50,.12)/mid<.5);
 assert(speechTone(rate,14000,.12)/mid<.4);
 assert(speechTone(rate,1000,.0005)<.41);
 speechTone(rate,1600,1.8);
}
const voice=new ProtectedOutput(48000),out=new Float32Array(512);
voice.process([Float32Array.of(NaN,Infinity,-Infinity,1.7)],[out],false,true);
assert(out.every(Number.isFinite));
voice.reset();voice.process([new Float32Array(512)],[out],false,true);assert(out.every(x=>x===0));
checks.push('Automatic voice filtering attenuates 50 Hz rumble, 14 kHz hiss and low noise, lifts quiet speech, preserves stereo, resets and limits peaks at -3 dBFS');

const frames=new Uint8Array(417*8);
for(let k=0;k<8;k++)frames.set([255,251,144,0],417*k);
assert.equal(mp3Window(frames)?.rate,44100);
assert.equal(mp3Window(frames)?.channels,2);
assert.equal(mp3Window(frames.subarray(0,417)),undefined);
assert.equal(mp3Window(new Uint8Array(65536).fill(255)),undefined);
assert.match(reportQuality({rate:16000,channels:1},32,[],true).warning,/MP3 nén mạnh/);
assert.equal(reportQuality({rate:44100,channels:2},128,[],true).warning,'');
const wave=new Uint8Array(44+240000),view=new DataView(wave.buffer);
wave.set(Buffer.from('RIFF....WAVEfmt '));view.setUint32(16,16,true);
view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,44100,true);
view.setUint16(34,16,true);wave.set(Buffer.from('data'),36);view.setUint32(40,wave.length-44,true);
for(const amplitude of [32767,300,3000]){
 for(let p=44;p<wave.length;p+=2)view.setInt16(p,amplitude,true);
 const file=new File([wave],'sample.wav');
 const original=await file.arrayBuffer();
 const check=await inspectAudio(file,Promise.resolve(2.72));
 assert(check.info.includes('3 đoạn'));
 if(amplitude===32767)assert.match(check.warning,/vỡ tiếng/);
 else if(amplitude===300)assert.match(check.warning,/khá nhỏ/);
 else assert.equal(check.warning,'');
 assert.deepEqual(original,await file.arrayBuffer());
}
checks.push('Upload inspection recognizes MP3 frames, insufficient bitrate, near-clipping and very quiet WAV samples while preserving all input bytes');
console.log(JSON.stringify({passed:checks.length,checks},null,2));
