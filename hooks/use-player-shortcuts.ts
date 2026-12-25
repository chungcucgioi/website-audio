'use client';
import {useEffect} from 'react';

export function usePlayerShortcuts({enabled,toggle,seek,getPosition,duration}:{enabled:boolean,toggle:()=>void,seek:(n:number)=>void,getPosition:()=>number,duration:number}){
 useEffect(()=>{
  if(!enabled)return;
  const onKey=(event:KeyboardEvent)=>{
   if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
   const space=event.code==='Space'||event.key===' ',left=event.key==='ArrowLeft',right=event.key==='ArrowRight';
   if(!space&&!left&&!right)return;
   const target=event.target as HTMLElement|null;
   // Preserve editing, native sliders, menus, dialogs and assistive keyboard controls.
   if(target?.isContentEditable||target?.closest?.('textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="menu"],[role="listbox"],[role="dialog"],[data-player-shortcuts="off"]'))return;
   if(target?.closest?.('input,[role="slider"]')&&!target.closest('[data-player-seek]'))return;
   // Space continues to activate ordinary focused buttons/links; the player toggle opts in.
   if(space&&target?.closest?.('button,a[href],[role="button"],summary')&&!target.closest('[data-player-toggle]'))return;
   event.preventDefault();
   if(space){if(!event.repeat)toggle()}
   else if(Number.isFinite(duration)&&duration>0)seek(Math.max(0,Math.min(duration,getPosition()+(left?-10:10))));
  };
  document.addEventListener('keydown',onKey);
  return()=>document.removeEventListener('keydown',onKey);
 },[enabled,toggle,seek,getPosition,duration]);
}
