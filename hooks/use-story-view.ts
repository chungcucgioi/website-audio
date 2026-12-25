'use client';
import {useEffect,useRef} from 'react';
import {requestJSON} from '../lib/request-json';

// One continuous foreground visit across story tabs and the player. Server time is authoritative.
export function useStoryView(id:string|undefined,account:string,update:(n:number)=>void){
  const callback=useRef(update);
  callback.current=update;
  useEffect(()=>{
    if(!id)return;
    let finished=false,timer:ReturnType<typeof setTimeout>|undefined,request:AbortController|undefined;
    const stop=()=>{clearTimeout(timer);request?.abort();request=undefined};
    const run=async()=>{
      stop();
      if(document.hidden||finished)return;
      const gate=new AbortController();
      request=gate;
      const send=(token:string)=>requestJSON('/api/stories/'+encodeURIComponent(id)+'/view',
        {method:'POST',headers:{'X-Story-Visit':token}},{signal:gate.signal,timeoutMs:10000});
      const valid=()=>!gate.signal.aborted&&!document.hidden;
      try{
        const result=await send('start');
        if(!valid())return;
        if(Number.isSafeInteger(result.views))callback.current(result.views);
        if(!result.ticket){finished=true;return}
        timer=setTimeout(async()=>{
          if(!valid())return;
          try{
            const final=await send(result.ticket);
            if(valid()&&Number.isSafeInteger(final.views)){finished=true;callback.current(final.views)}
          }catch{/* Statistics must never stop playback. */}
        },8100);
      }catch{/* Views are best effort. */}
    };
    document.addEventListener('visibilitychange',run);
    window.addEventListener('pagehide',stop);
    void run();
    return ()=>{stop();document.removeEventListener('visibilitychange',run);window.removeEventListener('pagehide',stop)};
  },[id,account]);
}
