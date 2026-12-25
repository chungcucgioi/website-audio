import currentWorker from './index';
import {migrationTargetGate} from '../lib/migration-gate';
export default {
 async fetch(request:Request,env:Cloudflare.Env,ctx:Parameters<typeof currentWorker.fetch>[2]){
  const gate=await migrationTargetGate(env);if(gate)return gate;
  return currentWorker.fetch(request,env,ctx);
 }
};
