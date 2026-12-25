// Advisory only. Read small windows locally, including for multi-hour uploads.
// Never pass the whole file or an untrusted container header to a PCM decoder.
type InputFormat={rate:number,channels:number};
type WindowStats={rms:number,over:number};
export type AudioCheck={info:string,warning:string};
const windowBytes=65536;

export function measureWindow(channels:Float32Array[]):WindowStats{
 let sum=0,over=0,count=0;
 for(const signal of channels){
  for(let i=0;i<signal.length;i++){
   const x=signal[i];
   if(!Number.isFinite(x))continue;
   if(Math.abs(x)>=.999)over++;
   sum+=x*x;
   count++;
  }
 }
 return {rms:count?Math.sqrt(sum/count):0,over:count?over/count:0};
}

// Require consecutive complete Layer III frames. Support MPEG-1, 2 and 2.5
// with variable bitrates. Skip tags, embedded artwork and seek headers.
const rates=[44100,48000,32000];
const high=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320];
const low=[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
function frame(bytes:Uint8Array,i:number){
 if(i+4>bytes.length||bytes[i]!==255||(bytes[i+1]&230)!==226)return;
 const version=(bytes[i+1]>>3)&3;
 const kbps=(version===3?high:low)[bytes[i+2]>>4];
 const rate=rates[(bytes[i+2]>>2)&3]/(version===3?1:version===2?2:4);
 if(version===1||!rate||!kbps)return;
 const size=Math.floor((version===3?144000:72000)*kbps/rate)+((bytes[i+2]>>1)&1);
 return {rate,channels:bytes[i+3]>>6===3?1:2,size};
}
export function mp3Window(bytes:Uint8Array){
 for(let start=0;start<bytes.length-4;start++){
  const first=frame(bytes,start);
  if(!first)continue;
  let end=start,count=0;
  while(count<80){
   const next=frame(bytes,end);
   if(!next||next.rate!==first.rate||next.channels!==first.channels||end+next.size>bytes.length)break;
   end+=next.size;
   count++;
  }
  if(count>=5)return {rate:first.rate,channels:first.channels,buffer:bytes.slice(start+first.size,end).buffer};
 }
}

function wavHeader(view:DataView){
 if(view.byteLength<44||view.getUint32(0)!==0x52494646||view.getUint32(8)!==0x57415645)return;
 let format;
 for(let i=12;i+8<=view.byteLength;){
  const type=view.getUint32(i),size=view.getUint32(i+4,true);
  if(type===0x666d7420&&size>=16&&i+24<=view.byteLength){
   if(view.getUint16(i+8,true)!==1)return;
   const channels=view.getUint16(i+10,true),rate=view.getUint32(i+12,true),bits=view.getUint16(i+22,true);
   if(!rate||![1,2].includes(channels)||![16,24].includes(bits))return;
   format={channels,rate,width:bits/8};
  }
  if(type===0x64617461&&format)return {...format,start:i+8,size};
  i+=8+size+(size%2);
 }
}

export function reportQuality(format:InputFormat|undefined,kbps:number,windows:WindowStats[],mp3:boolean):AudioCheck{
 const meta:string[]=[],issues:string[]=[];
 if(format){
  meta.push((format.rate/1000).toLocaleString('vi-VN')+' kHz',format.channels===1?'Mono':'Stereo');
  if(format.rate<22050)issues.push('Tần số lấy mẫu thấp');
 }
 if(kbps>0 && Number.isFinite(kbps)){
  meta.push('≈ '+kbps+' kb/s');
  if(mp3 && kbps<(format?.channels===2?96:48))issues.push('MP3 nén mạnh');
 }
 if(windows.some(w=>w.over>.001))issues.push('Có đỉnh sát ngưỡng, nghe thử để kiểm tra vỡ tiếng');
 if(windows.length>=2&&windows.every(w=>w.rms<.015)&&windows.some(w=>w.rms>.001))issues.push('Âm lượng mẫu khá nhỏ');
 if(windows.length)meta.push('Đã kiểm tra '+windows.length+' đoạn ngắn');
 return {info:meta.join(' · '),warning:issues.join(' · ')};
}

export async function inspectAudio(file:File,duration:Promise<number>):Promise<AudioCheck>{
 const mp3=/\.mp3$/i.test(file.name),wav=/\.wav$/i.test(file.name);
 const windows:WindowStats[]=[];
 let format:InputFormat|undefined,decoder:OfflineAudioContext|undefined;
 if(mp3||wav){
  const header=new DataView(await file.slice(0,windowBytes).arrayBuffer());
  const pcm=wav?wavHeader(header):undefined;
  let start=pcm?.start||0;
  if(mp3&&header.byteLength>=10&&header.getUint32(0)>>>8===0x494433){
   start=10;
   for(let i=6;i<10;i++)start+=(header.getUint8(i)&127)*128**(9-i);
  }
  const length=Math.min(file.size-start,pcm?.size??file.size);
  const align=pcm?pcm.channels*pcm.width:1;
  for(const part of length>=3*windowBytes?[.1,.5,.9]:[0]){
   if(length<=0||(!pcm&&!mp3))break;
   const offset=start+Math.floor(Math.max(0,length-windowBytes)*part/align)*align;
   const data=await file.slice(offset,Math.min(start+length,offset+windowBytes)).arrayBuffer();
   if(pcm){
    format=pcm;
    const view=new DataView(data),samples=new Float32Array(Math.floor(data.byteLength/pcm.width));
    for(let i=0;i<samples.length;i++){
     const p=i*pcm.width;
     samples[i]=pcm.width===2?view.getInt16(p,true)/32768:
       (view.getInt8(p+2)*65536+view.getUint16(p,true))/8388608;
    }
    if(samples.length)windows.push(measureWindow([samples]));
   }else{
    const sample=mp3Window(new Uint8Array(data));
    if(!sample)continue;
    format={rate:sample.rate,channels:sample.channels};
    if(typeof OfflineAudioContext==='undefined')break;
    try{
     decoder??=new OfflineAudioContext(sample.channels,1,sample.rate);
     const buffer=await decoder.decodeAudioData(sample.buffer);
     // Ignore initial MP3 decoder history at a random seek.
     const skip=Math.ceil(buffer.sampleRate*.08);
     if(buffer.length>skip)windows.push(measureWindow(Array.from({length:buffer.numberOfChannels},(_,c)=>buffer.getChannelData(c).subarray(skip))));
    }catch{/* Some browsers require a complete file. Keep header checks only. */}
   }
  }
 }
 const seconds=await duration;
 return reportQuality(format,seconds>0?Math.round(file.size*.008/seconds):0,windows,mp3);
}
