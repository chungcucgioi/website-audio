/** In-memory transport for mounted client regressions; real SQL is covered by test:api. */
export function playbackFixture(){
 let epoch=0,token='',sequence=0;
 const progress=new Map<string,any>();
 return {progress,fetch(url:string,init?:RequestInit){
  if(url.startsWith('/api/playback/claim')){const b=JSON.parse(init?.body as string);if(b.expectedEpoch!==epoch)return Response.json({error:'Newer owner'},{status:409});token=b.token;epoch++;sequence=0;return Response.json({token,epoch,sequence,progress:progress.get(b.episodeId)||null})}
  if(url.startsWith('/api/playback')){const q=new URL(url,'https://test').searchParams;return Response.json({epoch,owns:token===q.get('token'),sequence,progress:progress.get(q.get('episodeId')||'')||null})}
  if(url==='/api/progress'){const b=JSON.parse(init?.body as string);if(b.token!==token||b.epoch!==epoch)return Response.json({error:'Newer owner'},{status:409});if(b.sequence<=sequence)return Response.json({accepted:false});sequence=b.sequence;const p={episode_id:b.episodeId,position:b.position,duration:b.duration,media_version:b.mediaVersion,playback_epoch:epoch,sequence,updated:Date.now()};progress.set(b.episodeId,p);return Response.json({accepted:true,progress:p})}
  return null;
 }};
}
