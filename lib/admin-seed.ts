// Random, per-isolate sentinel for legacy bootstrap and constant-time login fallback.
// No reusable/default administrator password is shipped in source control.
// Owned deployment must restore the existing administrator and pass migrationTargetGate.
const randomHex=(bytes:number)=>Array.from(crypto.getRandomValues(new Uint8Array(bytes)),x=>x.toString(16).padStart(2,'0')).join('');
let sentinel:string|undefined;
// Cloudflare permits randomness during a request, not module initialization.
export function adminSentinel(){return sentinel??=randomHex(16)+':'+randomHex(32)}
