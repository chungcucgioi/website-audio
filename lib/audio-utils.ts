/** Shared, deterministic naming and ordering rules for the catalog and player. */
export function cleanEpisodeTitle(value:string){
 const title=String(value||'').normalize('NFC').replace(/\u00a0/g,' ').trim();
 // Strip the range and every audio extension, including filenames with spaces before the dot.
 const match=/^(?:tập|tap)\s*([^\s(]+)\s*\(\s*[^()]+?\s*[-–—−]\s*[^()]+?\s*\)\s*(?:\.[a-z0-9]+\s*)*$/iu.exec(title);
 return match?'Tập '+match[1]:title;
}
// Public titles must not surface textual chapter codes from old uploads.
export function listenerTitle(e:any){
 const name=cleanEpisodeTitle(e.title);
 return /(?:chương|chuong|chap(?:ter)?)\s*[.\-:#]?\s*\d|\bchap\b/iu.test(name)?(e.number?'Tập '+e.number:'Tập audio'):name;
}
export function numberFromTitle(value:string){const m=/^(?:tập|tap)\s*(\d+)\b/iu.exec(String(value));return m?Number(m[1]):null}
export function resumePosition(position:number){return Math.max(0,(Number.isFinite(position)?position:0)-10)}
export function normalizeEpisodeSort(mode:unknown){return mode==='manual'?'manual':'number'}
export function orderedEpisodes(list:any[],mode='number'){
 return [...list].sort((a,b)=>mode==='manual'?((a.manual_order||a.number)-(b.manual_order||b.number)||a.number-b.number||a.id.localeCompare(b.id)):(a.number-b.number||a.id.localeCompare(b.id)));
}
export function parseSegments(episode:any){try{const list=typeof episode.segments==='string'?JSON.parse(episode.segments):episode.segments;return Array.isArray(list)&&list.length?list:[]}catch{return []}}
export function episodeParts(episode:any){const list=parseSegments(episode);return list.length?list:[{object_key:episode.object_key,duration:episode.duration,bytes:episode.bytes,mime:episode.mime,title:episode.title,source_number:episode.number,source_id:episode.id}]}

export function nextEpisodeNumber(episodes:any[]){return episodes.reduce((highest,e)=>Math.max(highest,Number(e.number)||0),0)+1}
