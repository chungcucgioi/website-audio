/** Probe metadata only; never decode or join the complete audio in browser memory. */
export function audioDuration(src:string,signal:AbortSignal,timeoutMs=20000):Promise<number>{return new Promise((resolve,reject)=>{
 const media=new Audio();let done=false;
 const finish=(value?:number,error?:Error)=>{if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',abort);media.onloadedmetadata=null;media.ondurationchange=null;media.onerror=null;media.removeAttribute('src');media.load();if(error)reject(error);else resolve(value!)};
 const abort=()=>finish(undefined,Object.assign(new Error('Đã dừng kiểm tra audio.'),{name:'AbortError'}));
 const timer=setTimeout(()=>finish(undefined,new Error('Chưa đọc được thời lượng audio. Sửa thời lượng tại mục Chỉnh sửa tập rồi ghép lại.')),timeoutMs);
 const inspect=()=>{if(Number.isFinite(media.duration)&&media.duration>0)finish(media.duration)};
 signal.addEventListener('abort',abort,{once:true});if(signal.aborted){abort();return}media.preload='metadata';media.onloadedmetadata=inspect;media.ondurationchange=inspect;media.onerror=()=>finish(undefined,new Error('Không tải được audio nguồn để ghép. Kiểm tra tập gốc rồi thử lại.'));media.src=src;
})}
