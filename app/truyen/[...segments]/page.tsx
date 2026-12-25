import type {Metadata} from 'next';
import {headers} from 'next/headers';
import {env} from 'cloudflare:workers';
import AudioApp from '../../../components/audio-app';
import {storyPath} from '../../../components/shared';

export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{segments:string[]}>}):Promise<Metadata>{
  const {segments}=await params;
  const hidden={robots:{index:false,follow:false}};
  const id=segments[0]?.split('--').pop();
  if(!id||segments[1]==='doc')return hidden;
  const story=await env.DB!.prepare("SELECT id,title,narrator,writer,synopsis,cover_key,cover_url,updated FROM stories WHERE visibility='public' AND archived=0 AND id=?").bind(id).first<any>();
  if(!story)return hidden;
  const host=(await headers()).get('host');
  if(!host||!/^[a-z0-9.:-]+$/i.test(host))return hidden;
  const base=(/^(localhost|127\.0\.0\.1)(:|$)/.test(host)?'http://':'https://')+host;
  const title=story.title+' · Chung Cực Giới',url=base+storyPath(story);
  const description=(story.synopsis||[story.title,story.writer,story.narrator,'Nghe truyện audio tại Chung Cực Giới'].filter(Boolean).join(' · ')).slice(0,220);
  const image=story.cover_key?base+'/api/covers/'+encodeURIComponent(id)+'?v='+story.updated:story.cover_url||base+'/van-nguyet.webp';
  return {title,description,alternates:{canonical:url},openGraph:{title,description,url,images:[image],locale:'vi_VN',siteName:'Chung Cực Giới'}};
}
export default function Page(){return <AudioApp/>}
