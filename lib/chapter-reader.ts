import {CHAPTER_PAGE_BYTES,previousUtf8Boundary} from './chapter-text';

// Fixed anchors allow random page access without building an index or loading the file.
// Look behind each anchor for a complete source line. Pathological unbroken lines
// fall back to a whole word, then a UTF-8 boundary; no original bytes are discarded.
export const CHAPTER_LINE_LOOKBACK=CHAPTER_PAGE_BYTES/2;
export const CHAPTER_SEARCH_BYTES=256*1024;
export const CHAPTER_SEARCH_OVERLAP=4096;
export function chapterPageBoundary(bytes:Uint8Array,anchor:number){
 const at=previousUtf8Boundary(bytes,anchor),floor=Math.max(0,anchor-CHAPTER_LINE_LOOKBACK);
 for(let i=at-1;i>=floor;i--){
  if(bytes[i]===10)return i+1;
  if(bytes[i]===13&&bytes[i+1]!==10)return i+1;
 }
 for(let i=at-1;i>=floor;i--)if(bytes[i]===32||bytes[i]===9)return i+1;
 return at;
}
const fold=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase();
export const chapterContentQuery=(s:string)=>fold(s).trim();
export type ChapterMatch={start:number,end:number};
/** Map folded Vietnamese matches back to exact UTF-16 ranges, including combining marks. */
export function findChapterMatches(text:string,query:string,limit=40):ChapterMatch[]{
 const needle=chapterContentQuery(query);if(!needle)return [];
 const starts:number[]=[],ends:number[]=[],parts:string[]=[];let index=0;
 for(const ch of text){
  const value=fold(ch),end=index+ch.length;parts.push(value);
  if(!value&&ends.length)ends[ends.length-1]=end;
  for(let n=0;n<value.length;n++){starts.push(index);ends.push(end)}index=end;
 }
 const haystack=parts.join(''),matches:ChapterMatch[]=[];let from=0;
 while(matches.length<limit){const at=haystack.indexOf(needle,from);if(at<0)break;matches.push({start:starts[at],end:ends[at+needle.length-1]});from=at+needle.length}
 return matches;
}
export type ChapterSearchHit={offset:number,end:number,before:string,match:string,after:string};
export function chapterSearchHits(text:string,query:string,offset:number,stop:number,limit=40):ChapterSearchHit[]{
 const encoder=new TextEncoder(),hits:ChapterSearchHit[]=[];let index=0,byte=offset;
 for(const hit of findChapterMatches(text,query,limit)){
  byte+=encoder.encode(text.slice(index,hit.start)).length;const start=byte;
  if(start>=stop)break;
  byte+=encoder.encode(text.slice(hit.start,hit.end)).length;index=hit.end;
  hits.push({offset:start,end:byte,before:text.slice(Math.max(0,hit.start-70),hit.start),match:text.slice(hit.start,hit.end),after:text.slice(hit.end,hit.end+100)});
 }
 return hits;
}
