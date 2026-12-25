import {env} from 'cloudflare:workers';
import {storyPath} from '../../components/shared';

export const dynamic='force-dynamic';
export async function GET(request:Request){
  const {origin}=new URL(request.url);
  const {results}=await env.DB!.prepare("SELECT id,title FROM stories WHERE visibility='public' AND archived=0 ORDER BY id").all();
  const urls=['/','/thu-vien',...results.map(storyPath)].map(path=>{
    const url=new URL(path,origin).href.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    return '<url><loc>'+url+'</loc></url>';
  });
  return new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.join('')+'</urlset>',{
    headers:{'Content-Type':'application/xml; charset=UTF-8','Cache-Control':'no-store'}
  });
}
