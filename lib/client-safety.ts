export function safeDecode(value:string){try{return decodeURIComponent(value)}catch{return value}}
export function storePreference(key:string,value:string){try{localStorage.setItem(key,value)}catch{}}
/** Some mobile browsers expose Media Session but reject individual action types. */
export function setMediaAction(session:MediaSession,action:MediaSessionAction,handler:MediaSessionActionHandler|null){try{session.setActionHandler(action,handler)}catch{}}
export function pauseUploads(){window.dispatchEvent(new Event('nghe-pause-uploads'))}
