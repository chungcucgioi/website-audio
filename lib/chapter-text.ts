/** Shared bounds; files remain byte-for-byte intact in private storage. */
export const MAX_CHAPTER_BYTES=100*1024*1024;
export const CHAPTER_CHUNK_BYTES=8*1024*1024;
export const CHAPTER_PAGE_BYTES=64*1024;
export const chapterSearchKey=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase().trim();
export function previousUtf8Boundary(bytes:Uint8Array,index:number){let i=index;while(i>0&&i<bytes.length&&(bytes[i]&0xc0)===0x80)i--;return i}
export function decodeChapter(bytes:Uint8Array){
 const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
 if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text))throw new Error('Tệp cần chứa văn bản thuần UTF-8, không phải tệp nhị phân.');
 return text;
}
export async function chapterChunkBounds(file:Blob,chunkSize=CHAPTER_CHUNK_BYTES){
 const bounds=[0];for(let offset=chunkSize;offset<file.size;offset+=chunkSize)bounds.push(offset);bounds.push(file.size);return bounds;
}
const hex=(bytes:Uint8Array)=>Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
export function analyzeChapterPart(bytes:Uint8Array,first:boolean,last:boolean){
 let start=0;while(start<bytes.length&&(bytes[start]&0xc0)===0x80)start++;
 if(start>3||(first&&start))throw new Error('Invalid UTF-8 prefix');
 let stop=bytes.length,lead=bytes.length-1;
 while(lead>=start&&(bytes[lead]&0xc0)===0x80)lead--;
 if(lead>=start){const b=bytes[lead],expected=b>=0xc2&&b<=0xdf?2:b>=0xe0&&b<=0xef?3:b>=0xf0&&b<=0xf4?4:1;if(bytes.length-lead<expected)stop=lead}
 if(last&&stop<bytes.length)throw new Error('Truncated UTF-8');
 const text=decodeChapter(bytes.subarray(start,stop));
 return {prefix:hex(bytes.subarray(0,start)),suffix:hex(bytes.subarray(stop)),nonblank:text.trim()?1:0};
}
export function validateChapterEdges(parts:{prefix:string,suffix:string,nonblank:number}[]){
 let nonblank=parts.some(p=>!!p.nonblank);
 for(let i=0;i<parts.length;i++){
  if((i===0&&parts[i].prefix)||(i===parts.length-1&&parts[i].suffix))throw new Error('Incomplete UTF-8 edge');
  if(i>0){const edge=parts[i-1].suffix+parts[i].prefix;const bytes=new Uint8Array((edge.match(/../g)||[]).map(x=>parseInt(x,16)));if(decodeChapter(bytes).trim())nonblank=true}
 }
 return nonblank;
}
export async function chapterDigest(data:ArrayBuffer){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('')}
