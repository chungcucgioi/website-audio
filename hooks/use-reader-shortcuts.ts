'use client';
import {useEffect} from 'react';

export function useReaderShortcuts({enabled,canTurn,page,pages,turnPage,find}:{enabled:boolean,canTurn:boolean,page:number,pages:number,turnPage:(page:number)=>void,find:()=>void}){
 useEffect(()=>{
  if(!enabled)return;
  const onKey=(event:KeyboardEvent)=>{
   if(event.defaultPrevented||event.isComposing||event.altKey)return;
   const target=event.target as HTMLElement|null;
   if(target?.closest?.('[role="dialog"],[role="menu"],[role="listbox"],[data-reader-shortcuts="off"]'))return;
   if((event.ctrlKey||event.metaKey)&&!event.shiftKey&&event.key.toLowerCase()==='f'){
    event.preventDefault();if(!event.repeat)find();return;
   }
   if(!canTurn||event.ctrlKey||event.metaKey||event.shiftKey||event.repeat)return;
   if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
   // Leave caret movement, native form controls and focused actions alone.
   if(target?.isContentEditable||target?.closest?.('input,textarea,select,button,a[href],summary,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="slider"],[role="combobox"],[role="tab"],[role="button"]'))return;
   const next=page+(event.key==='ArrowLeft'?-1:1);
   if(next<0||next>=pages)return;
   event.preventDefault();turnPage(next);
  };
  document.addEventListener('keydown',onKey);
  return()=>document.removeEventListener('keydown',onKey);
 },[enabled,canTurn,page,pages,turnPage,find]);
}
