/** One confirmation covers the captured list, never later additions to a story. */
export type AudioTarget = {id:string; updated:number};
export type AudioAction = 'trash' | 'purge' | 'unlock' | 'lock';

// Purge also touches multipart uploads, R2 objects and composite sources.
export const audioBatchSize = {trash:200, purge:25, unlock:200, lock:200} as const;
