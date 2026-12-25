import {spawnSync} from 'node:child_process';
import {ownedCloudflareConfig} from './owned-cloudflare-config.mjs';
ownedCloudflareConfig(); // Fail before the build if the account/bindings were not supplied.
const result=spawnSync(process.execPath,['node_modules/vinext/dist/cli.js','build'],{stdio:'inherit',env:{...process.env,NGHE_DEPLOY_TARGET:'owned-cloudflare'}});
if(result.error)throw result.error;
process.exit(result.status??1);
