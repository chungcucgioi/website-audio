import {env} from 'cloudflare:workers';
/** Catalog visibility is independent of all_access and listening grants. */
export function visibleSQL(alias='s'){return `(${alias}.visibility='public' OR ?=1 OR EXISTS(SELECT 1 FROM story_viewers sv WHERE sv.story_id=${alias}.id AND sv.user_id=?))`}
export const visibleArgs=(user:any)=>[user?.role==='admin'?1:0,user?.id||''];
export async function canViewStory(user:any,story:any){if(!story)return false;if(user?.role==='admin'||story.visibility==='public')return true;if(!user)return false;return !!await env.DB!.prepare('SELECT story_id FROM story_viewers WHERE story_id=? AND user_id=?').bind(story.id,user.id).first()}
export async function findVisibleStory(user:any,id:string){return env.DB!.prepare('SELECT s.* FROM stories s WHERE s.id=? AND s.archived=0 AND '+visibleSQL()).bind(id,...visibleArgs(user)).first<any>()}
