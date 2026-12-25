export function migrationWriteFence(request:Request,env:{MIGRATION_READ_ONLY?:string}):Response|null {
 if(env.MIGRATION_READ_ONLY==='true'&&new URL(request.url).pathname.startsWith('/api/')&&!['GET','HEAD','OPTIONS'].includes(request.method))return Response.json({error:'Website đang đối chiếu dữ liệu. Vui lòng thử lại sau.'},{status:503,headers:{'Cache-Control':'no-store','Retry-After':'60'}});
 return null;
}
/** Standalone target only. Never initialize an empty target with demo records. */
export async function migrationTargetGate(env:{DB?:D1Database}):Promise<Response|null>{
 try{const row=await env.DB?.prepare("SELECT value FROM app_meta WHERE key='migration_verified' AND EXISTS(SELECT 1 FROM users WHERE id='administrator' AND role='admin')").first<{value:number}>();if(row?.value===1)return null}catch{}
 return Response.json({error:'Bản chuyển đổi chưa được xác minh dữ liệu.'},{status:503,headers:{'Cache-Control':'no-store','Retry-After':'60'}});
}
