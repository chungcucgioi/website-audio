/** Bound network waits so a stalled request cannot leave the interface locked. */
async function once(url:string,init:RequestInit={},options:{signal?:AbortSignal,timeoutMs?:number}={}):Promise<any>{
 const controller=new AbortController(),timeoutMs=options.timeoutMs??20000;let expired=false,timer:ReturnType<typeof setTimeout>|undefined;
 const abort=()=>controller.abort();options.signal?.addEventListener('abort',abort,{once:true});if(options.signal?.aborted)abort();
 const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{expired=true;controller.abort();reject(Object.assign(new Error('Kết nối quá lâu. Vui lòng thử lại; các phần audio đã tải vẫn được giữ.'),{status:408}))},timeoutMs)});
 try{return await Promise.race([deadline,(async()=>{const r=await fetch(url,{...init,signal:controller.signal,cache:'no-store'});let data:any;try{data=await r.json()}catch{throw Object.assign(new Error(r.ok?'Máy chủ trả về dữ liệu chưa hợp lệ. Hãy thử lại.':'Máy chủ đang bận. Vui lòng thử lại.'),{status:r.status})}if(!r.ok)throw Object.assign(new Error(data.error||'Không thể thực hiện yêu cầu.'),{status:r.status,approval:data.approval});return data})()])}catch(e:any){if(expired)throw Object.assign(new Error('Kết nối quá lâu. Vui lòng thử lại; các phần audio đã tải vẫn được giữ.'),{status:408});if(e.name==='AbortError')throw e;if(e.status)throw e;throw new Error('Mất kết nối. Kiểm tra mạng và thử lại.')}finally{clearTimeout(timer);options.signal?.removeEventListener('abort',abort)}
}

// An approval is requested before the server touches the mutation. Never
// retry a network failure or reuse a permit for another operation.
export async function requestJSON(url:string,init:RequestInit={},options:{signal?:AbortSignal,timeoutMs?:number}={}):Promise<any>{
  try{return await once(url,init,options)}
  catch(error:any){
    if(error.status!==428||!error.approval||!url.startsWith('/api/'))throw error;
    const {ticket,options:publicKey}=error.approval;
    const {useCredential}=await import('./passkey-client');
    const response=await useCredential(publicKey);
    const result=await once('/api/auth/owner/approve',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket,response})
    },options);
    const headers=new Headers(init.headers);
    headers.set('X-Owner-Approval',result.permit);
    return once(url,{...init,headers},options);
  }
}
