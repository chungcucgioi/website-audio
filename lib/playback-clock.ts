// A clock belongs to one player. Only the visible time displays subscribe to it.
export function playbackClock(){
 let value=0;
 const listeners=new Set<()=>void>();
 return {
  get:()=>value,
  set(next:number){
   if(value===next)return;
   value=next;
   for(const listener of listeners)listener();
  },
  subscribe(listener:()=>void){
   listeners.add(listener);
   return ()=>{listeners.delete(listener)};
  }
 };
}
export type PlaybackClock=ReturnType<typeof playbackClock>;
