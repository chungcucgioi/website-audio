/** Linked sample-peak limiter for boost and optional speech processing. */
export class PeakGuardKernel {
 constructor(rate=48000,ceiling=Math.pow(10,-1/20),lookaheadMs=5){this.ceiling=ceiling;this.minCeiling=Math.min(ceiling,10**(-3/20));this.delay=Math.max(1,Math.round(rate*lookaheadMs/1000));this.release=Math.exp(-1/(rate*.08));this.reset()}
 reset(){this.buffers=[];this.frame=0;this.envelope=1;this.gainHistory=new Float64Array(this.delay+1).fill(1);this.gainSum=this.delay+1;this.head=0;this.tail=0;this.indices=new Float64Array(this.delay+2);this.peaks=new Float64Array(this.delay+2);this.started=false;this.flags=null}
 process(input,output,enabled){
  const frames=output[0]?.length||0,channels=output.length;
  if(!enabled&&!this.started){for(let c=0;c<channels;c++){const source=input[c]||input[0];for(let i=0;i<frames;i++)output[c][i]=Number.isFinite(source?.[i])?source[i]:0}return}
  if(!this.started||this.buffers.length!==channels){this.reset();this.buffers=Array.from({length:channels},()=>new Float32Array(this.delay+1));this.flags=new Uint8Array(this.delay+1);this.started=true}
  const capacity=this.indices.length,ring=this.delay+1;
  let index=this.frame%ring;
  for(let i=0;i<frames;i++,this.frame++){
   this.flags[index]=enabled?1:0;
   let peak=0;
   for(let c=0;c<channels;c++){
    const x=(input[c]||input[0])?.[i],sample=Number.isFinite(x)?x:0;
    this.buffers[c][index]=sample;
    peak=Math.max(peak,Math.abs(sample));
   }
   // Only a peak above the lower of the two ceilings can ever reduce gain.
   // Keep it for the entire lookahead, even across a change of mode.
   if(peak>this.minCeiling){
    while(this.tail>this.head&&this.peaks[(this.tail-1)%capacity]<=peak)this.tail--;
    const slot=this.tail++%capacity;
    this.indices[slot]=this.frame;
    this.peaks[slot]=peak;
   }
   if(this.tail>this.head&&this.indices[this.head%capacity]<this.frame-this.delay)this.head++;
   const maximum=this.tail>this.head?this.peaks[this.head%capacity]:0;
   const target=maximum>this.ceiling?this.ceiling/maximum:1;
   this.envelope=target<this.envelope?target:this.release*this.envelope+(1-this.release)*target;
   // Every gain in this lookahead window already protects the delayed sample.
   // Averaging them spreads attenuation across the lookahead instead of a one-sample step.
   this.gainSum+=this.envelope-this.gainHistory[index];this.gainHistory[index]=this.envelope;
   if(++index===ring)index=0;
   const gain=this.flags[index]?this.gainSum/ring:1;
   for(let c=0;c<channels;c++)output[c][i]=this.buffers[c][index]*gain;
   // Keep deque counters bounded for multi-hour listening sessions.
   if(this.head>1000000){const shift=Math.floor(this.head/capacity)*capacity;this.head-=shift;this.tail-=shift}
  }
 }
}

// Two second-order Butterworth filters. Each channel has independent delay
// lines. Only the gain envelope is shared, to keep the stereo image stable.
class VoiceFilter {
 constructor(rate,hz,highPass) {
  const k=Math.tan(Math.PI*Math.min(hz/rate,.43)), norm=1/(1+Math.SQRT2*k+k*k);
  this.b0=(highPass?1:k*k)*norm;
  this.b1=(highPass?-2:2)*this.b0;
  this.a1=2*(k*k-1)*norm;
  this.a2=(1-Math.SQRT2*k+k*k)*norm;
  this.reset();
 }
 reset(){this.z1=0;this.z2=0}
 tick(x){
  const y=this.b0*x+this.z1;
  this.z1=this.b1*x-this.a1*y+this.z2;
  this.z2=this.b0*x-this.a2*y;
  return y;
 }
}

export class SpeechKernel {
 constructor(rate=48000){
  this.rate=rate;
  this.decay=Math.exp(-1/(rate*.14));
  this.open=1-Math.exp(-1/(rate*.002));
  this.slow=1-Math.exp(-1/(rate*.15));
  this.channels=[];
  this.reset();
 }
 reset(){
  this.level=0;this.gain=1;
  for(const pair of this.channels){pair.low.reset();pair.high.reset()}
 }
 process(input,output){
  if(this.channels.length!==output.length){
   this.channels=output.map(()=>({low:new VoiceFilter(this.rate,75,true),high:new VoiceFilter(this.rate,9000,false)}));
   this.reset();
  }
  const count=output[0]?.length||0;
  for(let i=0;i<count;i++){
   let peak=0;
   for(let c=0;c<output.length;c++){
    const x=(input[c]||input[0])?.[i], pair=this.channels[c];
    const y=pair.high.tick(pair.low.tick(Number.isFinite(x)?x:0));
    output[c][i]=y;
    peak=Math.max(peak,Math.abs(y));
   }
   // Soften low-level noise in pauses without a hard gate. Lift softer
   // speech by at most 2 dB, never amplify the noise floor on its own.
   this.level=Math.max(peak,this.level*this.decay);
   const voiced=Math.min(1,Math.max(0,(this.level-.001)/.007));
   const lift=Math.min(1,Math.max(0,(this.level-.01)/.025),Math.max(0,(.45-this.level)/.25));
   const target=.35+.65*voiced+.25*lift;
   this.gain+=(target-this.gain)*(this.gain<1 && target>this.gain?this.open:this.slow);
   for(let c=0;c<output.length;c++)output[c][i]*=this.gain;
  }
 }
}

export class ProtectedOutput {
 constructor(rate,ceiling=Math.pow(10,-1/20)){
  this.peak=new PeakGuardKernel(rate,ceiling,5);
  this.voice=new SpeechKernel(rate);
  this.ceiling=ceiling;
  this.voiceCeiling=Math.pow(10,-3/20);
  this.speech=false;
 }
 reset(){this.peak.reset();this.voice.reset()}
 process(input,output,boost,speech){
  if(speech!==this.speech){this.voice.reset();this.speech=speech}
  this.peak.ceiling=speech?this.voiceCeiling:this.ceiling;
  // Reuse the output buffer for the filtered samples, never mutate input.
  if(speech)this.voice.process(input,output);
  this.peak.process(speech?output:input,output,boost||speech);
 }
}
if(typeof registerProcessor==='function'){
 class AudioPeakGuard extends AudioWorkletProcessor {
  static get parameterDescriptors(){
   return ['enabled','speech'].map(name=>({name,defaultValue:0,minValue:0,maxValue:1,automationRate:'k-rate'}))
  }
  constructor(options){
   super();
   this.kernel=new ProtectedOutput(sampleRate,options.processorOptions?.ceiling);
   this.port.onmessage=event=>{if(event.data?.type==='reset')this.kernel.reset()};
  }
  process(inputs,outputs,parameters){
   this.kernel.process(inputs[0],outputs[0],parameters.enabled[0]>.5,parameters.speech[0]>.5);
   return true;
  }
 }
 registerProcessor('nghe-peak-guard',AudioPeakGuard)
}
