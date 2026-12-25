import {requestJSON} from '../lib/request-json';
export const empty={user:null,stories:[],episodes:[],grants:[],progress:[],favorites:[],people:[],allGrants:[],genres:[],trash:[],trashedUsers:[],deletedEpisodes:[],activeUploads:[],revision:0,storyViewers:[],notificationUnread:0} as any;
export const colors=['#526b5c','#b67e5e','#6b7f8c','#7e7188','#8b8051','#8c6262'];
export const norm=(s:string='')=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase().trim();
export const matches=(q:string,...values:any[])=>norm(values.join(' ')).includes(norm(q));
export const slug=(s:string)=>norm(s).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
export const storyPath=(s:any)=>'/truyen/'+slug(s.title)+'--'+s.id;
export const chapterPath=(s:any,id:string)=>storyPath(s)+'/doc/'+encodeURIComponent(id);
export const episodePath=(s:any,e:any)=>storyPath(s)+'/nghe/'+e.number+'--'+encodeURIComponent(e.id);
export const time=(n=0)=>{const s=Math.max(0,Math.floor(Number.isFinite(n)?n:0));return (s>=3600?Math.floor(s/3600)+':':'')+String(Math.floor(s/60)%60).padStart(2,'0')+':'+String(s%60).padStart(2,'0')};
export async function api(path:string,body?:any,method='POST',options:{signal?:AbortSignal,timeoutMs?:number}={}):Promise<any>{const d=await requestJSON('/api/'+path,{method,headers:{'Content-Type':'application/json'},...(body!==undefined?{body:JSON.stringify(body)}:{})},options);if(method!=='GET'&&typeof BroadcastChannel!=='undefined'){try{const c=new BroadcastChannel('nghe-catalog-v4');c.postMessage({changed:true});c.close()}catch{/* Server synchronization remains available. */}}return d}
export function progressKey(user:any){return 'nghe-progress-v2:'+ (user?.id||'guest')}
export function readProgress(user:any):any[]{try{const rows=JSON.parse(localStorage.getItem(progressKey(user))||'[]');return Array.isArray(rows)?rows.filter(validProgress).slice(0,500):[]}catch{return []}}
export function validProgress(p:any){return !!p&&typeof p.episode_id==='string'&&Number.isFinite(p.position)&&p.position>=0&&Number.isFinite(p.updated)}
export function mergeProgress(server:any[],local:any[]){const result=new Map();for(const p of [...server,...local].filter(validProgress)){const old=result.get(p.episode_id);if(!old||(p.playback_epoch||0)>(old.playback_epoch||0)||((p.playback_epoch||0)===(old.playback_epoch||0)&&((p.sequence||0)>(old.sequence||0)||((p.sequence||0)===(old.sequence||0)&&p.updated>old.updated))))result.set(p.episode_id,p)}return [...result.values()].sort((a,b)=>(b.playback_epoch||0)-(a.playback_epoch||0)||(b.sequence||0)-(a.sequence||0)||b.updated-a.updated).slice(0,500)}
