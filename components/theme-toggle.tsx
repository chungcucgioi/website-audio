'use client';
import React,{useState,useEffect,useRef} from 'react';
import {storePreference} from '../lib/client-safety';
import {Sun,Moon,Palette,Check,X} from 'lucide-react';

const options=[
  {key:'violet',name:'Tử Vân',color:'#7152d6'},
  {key:'ocean',name:'Bích Hải',color:'#087986'},
  {key:'amber',name:'Hổ Phách',color:'#b66416'},
  {key:'rose',name:'Đào Hoa',color:'#c54470'}
];
function apply(theme?:string,palette?:string){
  const root=document.documentElement;
  const mode=theme==='dark'?'dark':'light';
  const hue=options.find(item=>item.key===palette)?.key||'violet';
  root.dataset.theme=mode;
  root.dataset.palette=hue;
  root.style.colorScheme=mode;
  return {mode,hue};
}

export default function ThemeToggle(){
  const [choice,setChoice]=useState({mode:'light',hue:'violet'});
  const [open,setOpen]=useState(false);
  const panel=useRef<HTMLDivElement>(null);
  const toggle=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const root=document.documentElement;
    setChoice(apply(root.dataset.theme,root.dataset.palette));
    function sync(event:StorageEvent){
      if(event.key==='nghe-theme')setChoice(apply(event.newValue||'light',root.dataset.palette));
      if(event.key==='ccg-palette')setChoice(apply(root.dataset.theme,event.newValue||'violet'));
    }
    addEventListener('storage',sync);
    return ()=>removeEventListener('storage',sync);
  },[]);
  useEffect(()=>{
    if(!open)return;
    function outside(e:Event){if(!panel.current?.contains(e.target as Node))setOpen(false)}
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    return ()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('focusin',outside);
    };
  },[open]);
  function select(mode:string,hue:string){
    setChoice(apply(mode,hue));
    storePreference('nghe-theme',mode);
    storePreference('ccg-palette',hue);
  }
  function close(){setOpen(false);toggle.current?.focus()}
  return <div className="cc-theme" ref={panel} onKeyDown={e=>{if(open&&e.key==='Escape'){e.stopPropagation();close()}}}>
    <button ref={toggle} className="icon-button header-action theme-toggle" aria-label="Đổi màu giao diện"
      title="Đổi màu giao diện" aria-expanded={open} onClick={()=>setOpen(!open)}>
      <Palette size={21}/>
    </button>
    {open&&<section className="cc-palette" aria-label="Tùy chỉnh giao diện">
      <div><strong>Giao diện</strong><button className="icon-button" aria-label="Đóng bảng màu" onClick={close}><X size={19}/></button></div>
      <div className="cc-mode">
        <button aria-pressed={choice.mode==='light'} onClick={()=>select('light',choice.hue)}><Sun size={17}/>Sáng</button>
        <button aria-pressed={choice.mode==='dark'} onClick={()=>select('dark',choice.hue)}><Moon size={17}/>Tối</button>
      </div>
      <div className="cc-swatches">
        {options.map(({key,name,color})=><button key={key} aria-pressed={choice.hue===key}
          onClick={()=>select(choice.mode,key)}>
          <span style={{background:color}}>{choice.hue===key&&<Check size={16} strokeWidth={3}/>}</span>{name}
        </button>)}
      </div>
    </section>}
  </div>;
}
