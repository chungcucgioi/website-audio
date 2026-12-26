'use client';
import React,{useState,useEffect,useRef,useMemo,useDeferredValue} from 'react';
import {History,AudioLines,Compass,Library,Heart,Headphones,Search,ArrowRight,ChevronRight,Play,Pause,Lock,Check,Plus,X,LogOut,ShieldCheck,Users,BookOpen,Upload,Clock,Copy,Settings,CheckCircle2,Loader2,ChevronDown,Music2,ArrowUpRight,FileAudio,Trash2,Globe,DownloadCloud,Volume2,UserRound} from 'lucide-react';
import {useStoryView} from '../hooks/use-story-view';
import {emailError,normalizeEmail} from '../lib/email';
import {RelatedStories,RealmLibrary,QuickSearch,Detail,defaultFilters,metric} from './realm-library';
import Discussion from './discussion';
import {GoogleLogin} from './google-login';
import {MemberCard} from './member-card';
import {OwnerLogin,useOwnerActivity} from './owner-security';
import {AccountCenter} from './account-center';
import {Crown,Flag,MessageCircle} from 'lucide-react';
import {ListeningDialog} from './listening-dialog';
import {DonateDialog} from './donate-dialog';
import {refundPolicy} from '../lib/vip-offer';
import {Membership,Receipt,ConfirmPlan} from './membership';
import {Cover} from './covers';
import {api,empty,matches,norm,colors,storyPath,episodePath,chapterPath,time} from './shared';
import ThemeToggle from './theme-toggle';
import NotificationsBell from './notifications-bell';
import PrivateStoryAccess from './private-story-access';
import UploadPanel from './upload-panel';
import {Wordmark} from './brand';
import AdminStudio,{sectionLabel} from './admin-studio';
import {GoogleSettings} from './google-login';
import {VipEditor} from './vip-editor';
import {StoryEditor} from './admin-forms';
import EpisodePanel from './episode-panel';
import AudioDownload from './audio-download';
import BulkAudioDialog from './bulk-audio-dialog';
import {EpisodeEditor} from './episode-editors';
import {Recovery} from './recovery';
import ProfileEditor from './profile-editor';
import ChapterReader from './chapter-reader';
import ChaptersPanel from './chapters-panel';
import {usePlayerShortcuts} from '../hooks/use-player-shortcuts';
import {Avatar} from './image-input';
import {useAudioEngine} from '../hooks/use-audio-engine';
import {useCatalogSync} from '../hooks/use-catalog-sync';
import {safeDecode,pauseUploads} from '../lib/client-safety';
import {requestJSON} from '../lib/request-json';
import AppErrorBoundary from './app-error-boundary';
import {resumePosition} from '../lib/audio-utils';
import {MiniProgress,MiniTime,PlaybackControls,PlayerSettings} from './player-controls';
const viewPaths:Record<string,string>={membership:'/hoi-vien',discover:'/',library:'/thu-vien',admin:'/quan-tri',account:'/tai-khoan'};
const viewNames:Record<string,string>={membership:'Hội viên',discover:'Trang chủ',library:'Thư viện',admin:'Quản trị viên',account:'Tài khoản'};
function byAddress(e:any,storyId:string,address:string){
 const [number,...rest]=address.split('--');
 return e.story_id===storyId&&(rest.length?e.id===safeDecode(rest.join('--')):e.number===Number(number));
}
export default function AudioApp(){return <AppErrorBoundary><AudioWorkspace/></AppErrorBoundary>}
function AudioWorkspace(){
 const [data,setData]=useState<any>(empty),[loading,setLoading]=useState(true),[loadError,setLoadError]=useState(''),[route,setRoute]=useState('/'),[query,setQuery]=useState(''),[filters,setFilters]=useState(defaultFilters),[modal,setModal]=useState<any>(null),[authMode,setAuthMode]=useState('login'),[error,setError]=useState(''),[busy,setBusy]=useState(false),[toast,setToast]=useState(''),[storyTab,setStoryTab]=useState('intro'),[uploadBusy,setUploadBusy]=useState(false),[accountMenu,setAccountMenu]=useState(false);

 const dataRef=useRef<any>(empty),reloadLock=useRef<Promise<any>|null>(null),reloadQueued=useRef<Promise<any>|null>(null),uploadOwners=useRef(new Set<string>());
 function handleUploadBusy(value:boolean,owner='legacy'){if(value)uploadOwners.current.add(owner);else uploadOwners.current.delete(owner);setUploadBusy(uploadOwners.current.size>0)}
 const notify=(message:string)=>setToast(message);
 useOwnerActivity(data.user?.role==='admin',notify);
 function syncData(next:any){dataRef.current=next;setData(next)}
 async function reload(silent=false):Promise<any>{if(reloadLock.current){if(!reloadQueued.current)reloadQueued.current=reloadLock.current.catch(()=>{}).then(()=>{reloadQueued.current=null;return reload(silent)});return reloadQueued.current;}const pending=(async()=>{try{const next=await api('state',undefined,'GET');const path=location.pathname.split('/');if(path[1]==='truyen'){const id=safeDecode(path[2]||'').split('--').pop(),st=next.stories.find((s:any)=>s.id===id);if(st){let canonical='';if(path[3]==='nghe'){const prev=dataRef.current.episodes.find((e:any)=>byAddress(e,id!,path[4]||''));const ep=next.episodes.find((e:any)=>prev?e.id===prev.id:byAddress(e,id!,path[4]||''));if(ep)canonical=episodePath(st,ep)}else if(path[3]==='doc')canonical=chapterPath(st,safeDecode(path[4]||''));else canonical=storyPath(st);if(canonical&&canonical!==location.pathname){history.replaceState(null,'',canonical);setRoute(canonical)}}}if(dataRef.current.user && dataRef.current.user.id!==next.user?.id){
   setAccountMenu(false);setModal(null);setError('');setQuery('');setFilters(defaultFilters);
   if(silent&&!next.user)notify('Phiên đăng nhập đã kết thúc.');
  }
  setModal((m:any)=>m?.type==='resume'&&!next.episodes.some((e:any)=>e.id===m.episode.id&&e.allowed)?null:m);
  syncData(next);setLoadError('');return next}catch(e:any){if(!silent)setLoadError(e.message);throw e}finally{setLoading(false);reloadLock.current=null}})();reloadLock.current=pending;return pending}
 // Keep acknowledged progress available to the player without redrawing a hidden library.
 function syncProgress(next:any){
  dataRef.current=next;
  if(!document.hidden)setData(next);
 }
 useEffect(()=>{
  const reveal=()=>{if(!document.hidden)setData(dataRef.current)};
  document.addEventListener('visibilitychange',reveal);
  return ()=>document.removeEventListener('visibilitychange',reveal);
 },[]);
 const engine=useAudioEngine({data,loading,getData:()=>dataRef.current,onData:syncProgress,notify,navigate:go,onLocked:e=>locked(e),onPlayed:id=>{metric('play');if(data.progress.some((p:any)=>p.episode_id===id))metric('return');if(data.vipUntil>Date.now())metric('post-purchase',id)}});
 const {current,currentRef,playing,buffering,clock,getPosition,duration,speed,setSpeed,volume,setVolume,timer,countdown,setTimer,autoNext,setAutoNext,audioError,outputState,resetQuality,begin,play,togglePlay,seek,next,recover,closeAudio,saveProgress}=engine;
 usePlayerShortcuts({enabled:!!current&&!!data.user&&!modal&&!route.includes('/doc/'),toggle:togglePlay,seek,getPosition,duration});
 useCatalogSync(dataRef,reload);
 useEffect(()=>{
   if(!data.renewAfter||!data.user||data.user.role==='admin')return;
   let stopped=false,inFlight=false,timer:ReturnType<typeof setTimeout>;
   async function renew(){
     if(stopped||inFlight)return;
     clearTimeout(timer);
     if(document.hidden||navigator.onLine===false)return;
     const delay=data.renewAfter-Date.now();
     if(delay>0){timer=setTimeout(renew,Math.min(delay,dayMs));return}
     // A failed refresh is not logout. Only /state can change account identity.
     inFlight=true;
     try{
       await requestJSON('/api/auth/renew',{method:'POST'});
       if(!stopped)await reload(true);
     }catch(e:any){
       if(!stopped&&e.status===401)await reload(true).catch(()=>{});
     }
     inFlight=false;
     if(!stopped)timer=setTimeout(renew,60000);
   }
   const dayMs=86400000;
   document.addEventListener('visibilitychange',renew);
   window.addEventListener('online',renew);
   void renew();
   return ()=>{
     stopped=true;clearTimeout(timer);
     document.removeEventListener('visibilitychange',renew);
     window.removeEventListener('online',renew);
   };
 },[data.renewAfter,data.user?.id]);

 useEffect(()=>{setRoute(location.pathname);const params=new URLSearchParams(location.search),old=params.get('story'),invoice=params.get('order'),status=params.get('status');
 if(status&&['completed','ongoing','recent','picks','popular'].includes(status))setFilters(f=>({...f,status}));
 reload().then((d:any)=>{
 if(status==='private'&&d.user?.role==='admin'&&['/thu-vien','/truyen'].includes(location.pathname))setFilters(f=>({...f,status}));
 if(invoice&&/^CCG[A-Z0-9]{20}$/.test(invoice)&&location.pathname==='/hoi-vien'){
 const receipt={type:'receipt',invoice};if(d.user)setModal(receipt);else auth('login',receipt);
 }if(old){const s=d.stories.find((s:any)=>s.id===old);if(s){history.replaceState(null,'',storyPath(s));setRoute(storyPath(s))}}}).catch(()=>{});const pop=()=>{window.dispatchEvent(new Event('nghe-leave-reader'));setRoute(location.pathname);setModal(null);setStoryTab('intro');const previous=history.state;
 if(previous?.account===(dataRef.current.user?.id||'')&&previous?.filters){
   setFilters(previous.filters);setQuery(previous.query||'');
 }
 const y=previous?.scroll||0;setTimeout(()=>window.scrollTo(0,y),0)};addEventListener('popstate',pop);return()=>removeEventListener('popstate',pop)},[]);
 useEffect(()=>{if(toast){const t=setTimeout(()=>setToast(''),5500);return()=>clearTimeout(t)}},[toast]);
 useEffect(()=>{if(!modal)return;const before=document.activeElement as HTMLElement,old=document.body.style.overflow;document.body.style.overflow='hidden';const dialog=document.querySelector('[role=dialog]') as HTMLElement;const controls=()=>Array.from(dialog?.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],summary')||[]) as HTMLElement[];controls()[0]?.focus();const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!busy&&!uploadBusy){e.preventDefault();setModal(null);setError('')}if(e.key==='Tab'){const list=controls(),first=list[0],last=list[list.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}};document.addEventListener('keydown',key);return()=>{document.body.style.overflow=old;document.removeEventListener('keydown',key);before?.focus()}},[modal?.type,busy,uploadBusy]);
 useEffect(()=>{const check=(e:BeforeUnloadEvent)=>{if(uploadBusy){e.preventDefault();e.returnValue=''}};addEventListener('beforeunload',check);return()=>removeEventListener('beforeunload',check)},[uploadBusy]);
 function go(path:string){if(location.pathname!==path)window.dispatchEvent(new Event('nghe-leave-reader'));if(uploadBusy){pauseUploads();setUploadBusy(false);notify('Đã tạm dừng tải lên để chuyển trang. Các phần đã tải được giữ để tiếp tục.');}try{saveProgress(true)}catch{}if(location.pathname!==path){const listPage=['/','/thu-vien','/truyen','/yeu-thich','/lich-su'].includes(location.pathname);
 const snapshot=listPage?{filters,query,account:dataRef.current.user?.id||''}:{};
 history.replaceState({scroll:window.scrollY||0,...snapshot},'',location.pathname+location.search);history.pushState(path==='/tai-khoan'?{fromApp:true}:null,'',path)}setModal(null);setRoute(path);setAccountMenu(false);if(path==='/'){setQuery('');setFilters(defaultFilters)}setStoryTab('intro');window.scrollTo(0,0)}
 function link(e:React.MouseEvent,path:string){if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();go(path)}
 function openStory(s:any,tab='audio'){go(storyPath(s));setStoryTab(tab)}
 function auth(mode='login',next?:any){setAuthMode(mode);setError('');setModal({type:'auth',next})}
 async function submitAuth(e:React.FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError('');const values=Object.fromEntries(new FormData(e.currentTarget));try{
  if(authMode==='register'){
   const mail=normalizeEmail(String(values.email||''));
   const problem=emailError(mail);
   if(problem)throw new Error(problem);
   values.email=mail;
  }
  const result=await api('auth/'+authMode,values);
  if(result.ownerChallenge){setModal({...modal,type:'owner-login',challenge:result.ownerChallenge});return}
  await finishLogin();
 }catch(e:any){setError(e.message)}finally{setBusy(false)}}
 async function finishLogin(){
  const fresh=await reload(),intent=modal.next;setModal(null);
  if(intent?.type==='story')go(storyPath(intent.story));
  else if(intent?.episode){const ep=fresh.episodes.find((x:any)=>x.id===intent.episode.id);
    if(ep?.allowed)setModal({...intent,type:'locked',episode:ep});
    else if(ep)setModal({...intent,episode:ep});else notify('Không còn tìm thấy tập đã chọn.');
  }else if(intent)setModal(intent);
  notify(authMode==='register'?'Đăng ký thành công.':'Chào mừng bạn quay lại.')}
 async function logout(){if(uploadBusy){pauseUploads();setUploadBusy(false);}saveProgress(true);try{await api('auth/logout',{});closeAudio();await reload();setModal(null);go('/');notify('Đã đăng xuất.')}catch(e:any){notify(e.message)}}
 async function favorite(s:any){if(!data.user)return auth();try{await api('favorite',{storyId:s.id,active:!data.favorites.includes(s.id)});await reload()}catch(e:any){notify(e.message)}}
 function locked(e:any){
   const story=dataRef.current.stories.find((x:any)=>x.id===e.story_id);
   if(!story)return;
   const m={type:'locked',episode:e,story};
   if(!dataRef.current.user&&e.is_public)auth('login',m);else setModal(m);
 }
 function requestEpisode(e:any,navigate=true){
   const d=dataRef.current,ep=d.episodes.find((x:any)=>x.id===e?.id);
   if(!ep)return notify('Tập không còn trong thư viện.');
   if(!d.user||!ep.allowed)return locked(ep);
   const s=d.stories.find((s:any)=>s.id===ep.story_id);
   if(navigate&&s)go(episodePath(s,ep));else setModal(null);
   if(currentRef.current?.id===ep.id){play();return}
   const p=d.progress.find((p:any)=>p.episode_id===ep.id);
   if(p?.position>.5&&p.position<p.duration-1){setModal({type:'resume',episode:ep,progress:{...p,position:resumePosition(p.position)}});return}
   begin(ep,0,true,false,!p)
 }
 async function episodeMutation(kind:string){setBusy(true);setError('');const e=modal.episode;try{await api('admin/episodes/'+e.id+(kind==='restore'?'/restore':kind==='purge'?'/purge':''),kind==='restore'?{number:Number(modal.number||e.number)}:kind==='purge'?{confirm:e.id}:undefined,kind==='restore'?'POST':'DELETE');if(kind==='delete'&&currentRef.current?.id===e.id)closeAudio();await reload();setModal(null);notify(kind==='purge'?'Đã xóa vĩnh viễn tập và dữ liệu liên quan.':kind==='restore'?'Đã khôi phục tập.':'Đã xóa tập khỏi mục lục. Có thể khôi phục ở mục Tập đã xóa.')}catch(e:any){setError(e.message)}finally{setBusy(false)}}
 async function trashUser(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(busy)return;
  const {person}=modal;
  setError('');setBusy(true);
  try{
   await api('admin/users/'+person.id,{confirm:person.id},'DELETE');
   await reload();setModal(null);
   notify('Đã chuyển tài khoản '+person.username+' vào Thùng Rác.');
  }catch(e:any){setError(e.message)}finally{setBusy(false)}
 }
 async function purgeUser(){
  if(busy||modal?.type!=='purgeUser')return;
  const {person}=modal;
  setError('');setBusy(true);
  try{
   await api('admin/users/'+person.id+'/purge',{confirm:person.id,archivedAt:Math.abs(person.archived_at)},'DELETE');
   setModal(null);
   notify('Đã xóa vĩnh viễn tài khoản '+person.username+'.');
   await reload();
  }catch(e:any){
   setError(e.message);
   if(e.status===404||e.status===409||e.status===503)void reload(true).catch(()=>{});
  }finally{setBusy(false)}
 }
 async function trashStory(permanent=false){setBusy(true);setError('');try{const s=modal.story;await api((permanent?'admin/trash/':'admin/stories/')+s.id,permanent?{confirm:s.id}:undefined,'DELETE');if(currentRef.current?.story_id===s.id)closeAudio();await reload();setModal(null);go(permanent?'/quan-tri/thung-rac':'/quan-tri/truyen');notify(permanent?'Đã xóa vĩnh viễn truyện cùng ảnh bìa và audio.':'Đã chuyển truyện vào thùng rác. Bạn có thể khôi phục trong Góc quản trị.')}catch(e:any){setError(e.message)}finally{setBusy(false)}}
 async function publicEpisode(e:any){try{await api('admin/episodes/'+e.id,{isPublic:!e.is_public},'PUT');await reload();notify(e.is_public?'Đã khóa tập.':'Đã mở tập cho tất cả người dùng đã đăng nhập.')}catch(e:any){notify(e.message)}}
 function copy(s:any){navigator.clipboard.writeText(location.origin+storyPath(s)).then(()=>notify('Đã sao chép liên kết truyện.')).catch(()=>notify('Bạn có thể sao chép liên kết trên thanh địa chỉ.'))}
 const parts=route.split('/'),storyId=parts[1]==='truyen'?safeDecode(parts[2]||'').split('--').pop():null,story=data.stories.find((s:any)=>s.id===storyId),pageEpisode=parts[3]==='nghe'?data.episodes.find((e:any)=>byAddress(e,storyId!,parts[4]||'')):null;
 const checkoutId=parts[1]==='hoi-vien'&&parts[2]==='thanh-toan'&&/^CCG[A-Z0-9]{20}$/.test(parts[3])?parts[3]:'';
 const accountSection=parts[1]==='tai-khoan'?parts[2]||'':parts[1];
 const view=checkoutId?'membership':['tai-khoan','lich-su','yeu-thich'].includes(parts[1])?'account':parts[1]==='quan-tri'?'admin':route==='/truyen'?'library':Object.entries(viewPaths).find(([,p])=>p===route)?.[0]||'discover',isPlayer=!!pageEpisode,isCurrentPage=isPlayer&&current?.id===pageEpisode.id,isAdmin=data.user?.role==='admin',isReader=parts[3]==='doc',chapterId=isReader?safeDecode(parts[4]||''):'';
 const studio=view==='admin'&&isAdmin;
 const navigation=[{id:'discover',icon:Compass},{id:'library',icon:Library},
   {id:'membership',icon:Crown},...(isAdmin?[{id:'admin',icon:ShieldCheck}]:[])];
 useStoryView(!isAdmin&&!isReader?story?.id:undefined,data.user?.id||'',views=>{
   const d=dataRef.current;
   if(d.user?.id!==data.user?.id)return;
   const item=d.stories.find((s:any)=>s.id===storyId);
   if(!item||views<=(item.view_count||0))return;
   syncData({...d,stories:d.stories.map((s:any)=>s.id===storyId?{...s,view_count:views}:s)});
 });
 const storyEpisodes=story?data.episodes.filter((e:any)=>e.story_id===story.id).sort((a:any,b:any)=>a.number-b.number):[];
 useEffect(()=>{
  document.title=studio?sectionLabel(parts[2]||'')+' · Góc quản trị · Chung Cực Giới':story?story.title+' · Chung Cực Giới':view==='account'?'Tài khoản của tôi · Chung Cực Giới':'Chung Cực Giới';
 },[story?.title,route,studio]);
 useEffect(()=>{
  if(data.vipUntil){
   let timer:ReturnType<typeof setTimeout>;
   const checkExpiry=()=>{
    const left=(data.membership?.end||data.vipUntil)-Date.now();
    if(left>0)timer=setTimeout(checkExpiry,Math.min(left+100,2000000000));
    else {
      const d=dataRef.current;
      if(d.user?.id!==data.user?.id)return;
      if(d.vipUntil&&d.vipUntil<=Date.now()){
        syncData({...d,vipUntil:0,membership:null,episodes:d.episodes.map((e:any)=>
          e.allowedUntil&&e.allowedUntil<=Date.now()?{...e,allowed:false}:e)});
      }
      void reload(true).catch(()=>{timer=setTimeout(checkExpiry,30000)});
    }
   };
   checkExpiry();
   return ()=>clearTimeout(timer);
  }
 },[data.vipUntil,data.membership?.end,data.revision]);
 const actions={
   request:requestEpisode,go,link,auth,copy,favorite,modal:setModal,openStory,
   sample:(s:any)=>{if(playing||buffering)togglePlay();setModal({type:'sample',story:s})},
   report:(s?:any,e?:any,invoice?:string)=>{const active=e||(s&&current?.story_id===s.id?current:null);setModal({type:'report',story:s,episode:active,invoice,position:active&&current?.id===active.id?getPosition():0})}
 };
 const settings=<PlayerSettings outputState={outputState} onOriginal={resetQuality} speed={speed} setSpeed={setSpeed} volume={volume} setVolume={setVolume} autoNext={autoNext} setAutoNext={setAutoNext} timer={timer} countdown={countdown} timerEnabled={!!current} setTimer={setTimer}/>;
 function episodeList(compact=false){return <EpisodePanel key={'episodes:'+story.id+':'+(data.user?.id||'guest')} onBusy={handleUploadBusy} story={story} data={data} current={current} playing={playing} requestEpisode={requestEpisode} publicEpisode={publicEpisode} reload={reload} notify={notify} setModal={m=>{setError('');setModal(m)}} compact={compact}/>}
 return <div className={studio?"app-shell studio":"app-shell"}><a href="#main" className="skip-link">Đến nội dung chính</a>
 {!studio&&<header className="site-header">
   <div className="header-inner">
     <a className="brand" href="/" aria-label="Chung Cực Giới" onClick={e=>link(e,'/')}><Wordmark/></a>
     <QuickSearch data={data} go={go} query={query} setQuery={setQuery}/>
     <div className="header-account">
       <ThemeToggle/>
       <NotificationsBell key={data.user?.id||'guest'} data={data} reload={reload} go={go} auth={()=>auth()}/>
       {data.user?<div className="account-menu-wrap">
         <button className="profile" aria-expanded={accountMenu} aria-label="Tùy chọn tài khoản" onClick={()=>setAccountMenu(!accountMenu)}>
           <Avatar person={data.user}/>
           <span>{data.user.full_name||data.user.username}<small>{isAdmin?'Quản trị viên':data.vipUntil>Date.now()?'Hội viên':'Người nghe'}</small></span>
           <ChevronDown size={15}/>
         </button>
         {accountMenu&&<div className="account-menu">
           <a href="/tai-khoan" onClick={e=>link(e,'/tai-khoan')}><UserRound size={16}/>Tài khoản</a>
           {isAdmin&&<a href="/quan-tri" onClick={e=>link(e,'/quan-tri')}><ShieldCheck size={16}/>Góc quản trị</a>}
           <a href="/hoi-vien" onClick={e=>link(e,'/hoi-vien')}><Crown size={16}/>Gói của tôi</a>
           <button onClick={logout}><LogOut size={16}/>Đăng xuất</button>
         </div>}
       </div>:<>
         <button className="text-button login-top" aria-label="Đăng nhập" onClick={()=>auth()}><UserRound size={19}/><span>Đăng nhập</span></button>
         <button className="button small signup-top" onClick={()=>auth('register')}>Đăng ký</button>
       </>}
     </div>
   </div>
   <div className="cc-navigation">
     <nav aria-label="Điều hướng chính">
       {navigation.map(({id,icon:Icon})=>
         <a key={id} href={viewPaths[id]} aria-current={!story&&view===id?'page':undefined}
           className={!story&&view===id?'active':''} onClick={e=>link(e,viewPaths[id])}><Icon size={18}/>{viewNames[id]}</a>)}
     </nav>
   </div>
 </header>}
 <main id="main">{loadError&&!loading&&data.stories.length>0&&<div className="notice" role="alert"><p>{loadError}</p><button className="text-button" onClick={()=>reload().catch(()=>{})}>Thử cập nhật lại</button></div>}{loading?<div className="loading-screen"><Loader2 size={28} className="spin"/><p>Đang mở không gian nghe của bạn…</p></div>:loadError&&data.stories.length===0?<div className="empty-state"><Headphones size={32}/><h1>Chưa tải được thư viện</h1><p>{loadError}</p><button className="button" onClick={()=>reload().catch(()=>{})}>Thử lại</button></div>:parts[1]==='truyen'&&parts[2]?story?<>
 <div className="page-breadcrumb"><a href="/" onClick={e=>link(e,'/')}>Trang chủ</a><ChevronRight size={13}/>{isPlayer||isReader?<a href={storyPath(story)} onClick={e=>link(e,storyPath(story))}>{story.title}</a>:<span>{story.title}</span>}{isReader&&isAdmin&&<><ChevronRight size={13}/><span>Đọc Chap</span></>}{isPlayer&&<><ChevronRight size={13}/><span>Tập {pageEpisode.number}</span></>}</div>
 {isReader?(isAdmin?<ChapterReader userId={data.user.id} key={'reader:'+story.id+':'+data.user.id} story={story} chapterId={chapterId} shortcutsEnabled={!modal} hasMiniPlayer={!!current} onClose={()=>openStory(story,'chap')} onChapter={id=>go(chapterPath(story,id))}/>:<div className="empty-state"><Lock size={30}/><h1>Không tìm thấy nội dung</h1><button className="button secondary" onClick={()=>openStory(story)}>Về trang truyện</button></div>):parts[3]==='nghe'&&!pageEpisode?<div className="empty-state"><h1>Không tìm thấy tập</h1><button className="button" onClick={()=>openStory(story)}>Về trang truyện</button></div>:isPlayer?<>
 <section className="listening-panel panel"><div className="listening-art"><div className="sound-orbit" aria-hidden="true"><span/><span/><span/></div><Cover story={story}/><span className="listening-label"><AudioLines size={15}/>{isCurrentPage&&playing?'ĐANG LẮNG NGHE':'KHÔNG GIAN NGHE CỦA BẠN'}</span></div><div className="listening-content"><div className="section-heading"><span className="eyebrow">TẬP {pageEpisode.number} · {pageEpisode.allowed?'ĐÃ CÓ QUYỀN NGHE':'TẬP ĐANG KHÓA'}</span><button className="icon-button" aria-label="Tắt audio và về trang truyện" onClick={()=>{closeAudio();openStory(story)}}><X size={21}/></button></div><h1>{pageEpisode.title}</h1><a className="listening-story" href={storyPath(story)} onClick={e=>link(e,storyPath(story))}>{story.title}</a>
 {isCurrentPage?<><PlaybackControls playing={playing} buffering={buffering} clock={clock} getPosition={getPosition} duration={duration} onToggle={togglePlay} onSeek={seek} onSkip={next}/>{buffering&&<p className="player-status" role="status">Đang tải audio…</p>}{audioError&&<div className="audio-error" role="alert"><p>{audioError}</p><button className="text-button" onClick={recover}>Thử lại từ vị trí đã lưu</button></div>}</>:<div className="start-listening"><p>{pageEpisode.allowed&&pageEpisode.duration>0&&<><Clock size={16}/>{time(pageEpisode.duration)}</>}{data.progress.find((p:any)=>p.episode_id===pageEpisode.id)?.position>0?' · Đã có vị trí nghe được lưu':''}</p><button className="button large" onClick={()=>requestEpisode(pageEpisode,false)}>{pageEpisode.allowed?<Play size={19} fill="currentColor"/>:<Lock size={18}/>} {pageEpisode.allowed?'Bắt đầu nghe':'Xem quyền nghe'}</button></div>}{settings}
 <div className="listening-footer"><button className="text-button" onClick={()=>actions.report(story,pageEpisode)}><Flag size={15}/>Báo lỗi</button><button className="text-button" onClick={()=>document.getElementById('chapters')?.scrollIntoView({behavior:'smooth'})}><BookOpen size={16}/>Chọn tập</button><button className="text-button" onClick={()=>favorite(story)}><Heart size={16} fill={data.favorites.includes(story.id)?'currentColor':'none'}/>{data.favorites.includes(story.id)?'Đang theo dõi':'Theo dõi'}</button><button className="text-button" onClick={()=>copy(story)}><Copy size={15}/>Chia sẻ</button></div></div></section><div id="chapters">{episodeList(true)}</div></>:<>
 <Detail key={story.id} s={story} actions={actions} data={data}/>
 {story.demo===1&&<div className="notice"><Music2 size={17}/><p>Truyện minh họa giao diện. Các tập mẫu là âm thanh thư giãn tự tạo.</p></div>}
 <div className="tabs story-tabs" id="story-details" role="group" aria-label="Thông tin bộ truyện">
   {[{id:'intro',name:'Giới thiệu',Icon:BookOpen},...(isAdmin?[{id:'chap',name:'Chap',Icon:Lock}]:[]),
     {id:'audio',name:'Audio',Icon:Headphones},{id:'realms',name:'Thông tin truyện',Icon:Compass},{id:'discussion',name:'Bình luận ('+(story.commentCount||0)+')',Icon:MessageCircle}].map(({id,name,Icon})=>
     <button key={id} className={storyTab===id?'selected':''} aria-pressed={storyTab===id} onClick={()=>{
       if(storyTab!==id&&uploadBusy){pauseUploads();setUploadBusy(false)}
       setStoryTab(id)
     }}><Icon size={17}/>{name}</button>)}
 </div>
 {storyTab==='chap'&&isAdmin?<ChaptersPanel key={'chapters:'+story.id+':'+data.user.id} story={story} revision={data.revision} notify={notify} onBusy={handleUploadBusy} onRead={id=>go(chapterPath(story,id))}/>:
 storyTab==='discussion'?<Discussion key={story.id+':'+(data.user?.id||'guest')} story={story} data={data} auth={auth} reload={reload} notify={notify}/>:storyTab==='audio'?<>
   {episodeList()}
   {isAdmin&&<UploadPanel key={'uploads:'+story.id} pending={data.activeUploads} story={story} episodes={storyEpisodes} reload={reload} notify={notify} onBusy={handleUploadBusy}/>}
 </>:<>
  <section className="panel story-intro realms-panel desk-intro">
    {storyTab==='intro'&&<h2>Giới thiệu</h2>}
    <p className="realm-copy">{storyTab==='realms'?story.realms||'Nội dung đang được cập nhật.':story.synopsis||'Giới thiệu truyện đang được cập nhật.'}</p>
    {isAdmin&&<button className="text-button" onClick={()=>setModal({type:'editStory',story})}><Settings size={15}/>{storyTab==='realms'?'Chỉnh sửa thông tin truyện':'Chỉnh sửa giới thiệu'}</button>}
  </section>
  {isAdmin&&storyTab==='intro'&&story.visibility==='private'&&<PrivateStoryAccess story={story} data={data} reload={reload} notify={notify}/>}
 </>}
 <RelatedStories story={story} data={data} link={link}/>
 </>}
 </>:<div className="empty-state"><BookOpen size={32}/><h1>Không tìm thấy truyện</h1><p>Truyện có thể đã được chuyển vào thùng rác.</p><button className="button" onClick={()=>go('/')}>Về trang chủ</button></div>:checkoutId?<section className="vip-order-page">{data.user?<Receipt key={checkoutId+data.user.id} data={data} modal={{invoice:checkoutId,page:true}} actions={actions} reload={reload}/>:<button className="button" onClick={()=>auth()}>Đăng nhập để xem đơn</button>}</section>:view==='membership'?<Membership key={data.user?.id||'guest'} data={data} actions={actions} reload={reload} notify={notify}/>:view==='account'?data.user?
 <AccountCenter key={data.user.id} data={data} actions={actions} section={accountSection} reload={reload} notify={notify} logout={logout}
   onClose={()=>history.state?.fromApp?history.back():go('/')}
   onPasswordChanged={async()=>{closeAudio();await reload();setModal(null);go('/')}}/>
 :<div className="empty-state"><UserRound size={32}/><h1>Tài khoản</h1><p>Đăng nhập để xem thông tin cá nhân, truyện theo dõi và lịch sử nghe.</p><button className="button" onClick={()=>auth()}>Đăng nhập</button></div>:view==='admin'?isAdmin?<AdminStudio section={parts[2]||''} data={data} actions={actions} reload={reload} notify={notify} logout={logout} setModal={(m:any)=>{setError('');setModal(m)}}/>:<div className="empty-state"><ShieldCheck size={34}/><h1>Góc quản trị</h1><p>Đăng nhập tài khoản quản trị viên để quản lý thư viện.</p><button className="button" onClick={()=>auth()}>Đăng nhập</button></div>:<>
 <RealmLibrary data={data} view={view} query={query} setQuery={setQuery} filters={filters} setFilters={setFilters} actions={actions}/>
 </>}
 {!studio&&<footer className="site-footer"><a href="/" className="footer-brand" onClick={e=>link(e,'/')}><Wordmark/></a>
 {(story||view!=='discover')&&<button className="text-button" onClick={()=>setModal({type:'help'})}>Mẹo nghe</button>}
 <button className="text-button" onClick={()=>setModal({type:'policy'})}>Thông tin và chính sách</button>
 <button className="text-button" onClick={()=>actions.report(story,pageEpisode)}>Liên hệ và báo lỗi</button></footer>}</main>
 {current&&!isCurrentPage&&<section className="mini-player" aria-label="Trình nghe thu nhỏ"><MiniProgress clock={clock} duration={duration}/><button className="mini-cover" aria-label="Mở trình nghe" onClick={()=>{const s=data.stories.find((s:any)=>s.id===current.story_id);if(s)go(episodePath(s,current))}}><Cover story={data.stories.find((s:any)=>s.id===current.story_id)||{title:'Audio'}} small/></button><button className="mini-info" onClick={()=>{const s=data.stories.find((s:any)=>s.id===current.story_id);if(s)go(episodePath(s,current))}}><strong>{current.title}</strong><span>{data.stories.find((s:any)=>s.id===current.story_id)?.title}</span><MiniTime clock={clock} duration={duration} speed={speed} timer={timer} countdown={countdown}/></button><button data-player-toggle aria-keyshortcuts="Space" title="Phát / tạm dừng (Space)" className="mini-play" aria-label={playing?'Tạm dừng audio thu nhỏ':'Phát audio thu nhỏ'} onClick={togglePlay}>{buffering?<Loader2 size={20} className="spin"/>:playing?<Pause size={20} fill="currentColor"/>:<Play size={20} fill="currentColor"/>}</button><button className="icon-button" aria-label="Tắt audio" onClick={()=>closeAudio()}><X size={19}/></button>{audioError&&<div className="mini-error"><span>{audioError}</span><button onClick={recover}>Thử lại</button></div>}</section>}
 {!studio&&<nav className="cc-mobile" data-admin={isAdmin?'yes':'no'} aria-label="Lối tắt">{navigation.map(({id,icon:Icon})=><a key={id} href={viewPaths[id]} aria-current={!story&&view===id?"page":undefined} className={!story&&view===id?'active':''} onClick={e=>link(e,viewPaths[id])}><Icon size={20}/>{viewNames[id]}</a>)}</nav>}
 {engine.audioElement}
 {modal&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy&&!uploadBusy){setModal(null);setError('')}}}><section className={'modal '+(['editStory','manualVip','account'].includes(modal.type)?'wide':'')} role="dialog" aria-modal="true" aria-label={modal.type==='donate'?'Ủng hộ Chung Cực Giới':modal.type==='downloadAudio'?'Tải bản gốc':modal.type==='bulkAudio'?(modal.action==='lock'?'Xác nhận khóa audio':modal.action==='unlock'?'Xác nhận mở khóa audio':modal.action==='purge'?'Xóa vĩnh viễn tất cả audio':modal.allSelected?'Xóa tất cả audio':'Xóa các file đã chọn'):modal.type==='resume'?'Tiếp tục nghe':modal.type==='auth'?'Đăng nhập và đăng ký':modal.type==='editStory'?'Thông tin truyện':modal.type==='manualVip'?'Quản lý hội viên':modal.type==='googleSettings'?'Cấu hình đăng nhập Google':modal.type==='trashUser'?'Xác nhận xóa tài khoản':modal.type==='purgeUser'?'Xác nhận xóa vĩnh viễn tài khoản':'Thông tin'}><button className="modal-close icon-button" aria-label="Đóng hộp thoại" disabled={busy} onClick={()=>{if(uploadBusy){pauseUploads();setUploadBusy(false)}setModal(null);setError('')}}><X size={20}/></button>
 {modal.type==='donate'?<DonateDialog key={data.revision} available={data.plan?.hasDonateQr} admin={isAdmin} actions={actions}/>:
 ['sample','locked','report','release'].includes(modal.type)?<ListeningDialog modal={modal} actions={actions} data={data} reload={reload} notify={notify}/>:
 modal.type==='confirmPlan'?<ConfirmPlan data={data} modal={modal} actions={actions}/>:
 modal.type==='receipt'?<Receipt data={data} modal={modal} actions={actions} reload={reload}/>:
 modal.type==='policy'?<div className="cc-dialog"><h2>Chung Cực Giới</h2>
 <p>Thư viện truyện audio tiếng Việt. Bạn có thể nghe bản mẫu công khai và đăng nhập để nghe những tập được mở.</p>
 <h3>Quyền riêng tư</h3><p>Tài khoản lưu mục theo dõi, tiến độ và thông tin hỗ trợ. Tên hiển thị, ảnh đại diện, bình luận và số sao có thể được người xem truyện nhìn thấy. Trang dùng cookie phiên, lưu tùy chọn trên thiết bị và đếm lượt sử dụng. Quản trị viên có thể xem phiên nghe để hỗ trợ.</p>
 <h3>Điều khoản và bản quyền</h3><p>Quyền nghe dành cho tài khoản được cấp. Hãy gửi tên truyện và thông tin liên hệ nếu bạn cần phản ánh về quyền phân phối.</p>
 <h3>Thanh toán và hoàn tiền</h3><p>{data.plan?.sandbox?'Chỉ dùng giao dịch mô phỏng trong Sandbox.':data.plan?.policy||refundPolicy}</p><button className="button" onClick={()=>actions.report()}>Liên hệ hỗ trợ</button></div>:
 modal.type==='owner-login'?<OwnerLogin challenge={modal.challenge} done={finishLogin} back={()=>auth('login',modal.next)}/>:
 modal.type==='recovery'?<Recovery issue={!!data.user} back={()=>data.user?setModal(view==='account'?null:{type:'account'}):auth('login',modal.next)} done={()=>{auth('login',modal.next);notify('Đã đổi mật khẩu. Hãy đăng nhập lại.')}}/>:
 modal.type==='auth'?<><div className="cc-auth-brand"><Wordmark/></div><h2>{authMode==='login'?'Chào mừng bạn trở lại':'Bắt đầu hành trình của bạn'}</h2><p className="modal-subtitle">Đăng nhập để theo dõi truyện, đồng bộ tiến độ và nghe nội dung được cấp quyền.</p><div className="tabs auth-tabs"><button className={authMode==='login'?'selected':''} onClick={()=>{setAuthMode('login');setError('')}}>Đăng nhập</button><button className={authMode==='register'?'selected':''} onClick={()=>{setAuthMode('register');setError('')}}>Đăng ký</button></div><form onSubmit={submitAuth}>{authMode==='register'&&<label>Email<input name="email" type="email" required autoComplete="email" autoCapitalize="none" spellCheck={false} onChange={()=>setError('')} onBlur={e=>{if(e.target.value)setError(emailError(e.target.value))}} maxLength={254} placeholder="ban@email.com"/></label>}<label>{authMode==='login'?'Tên tài khoản hoặc email':'Tên tài khoản'}<input name="username" required autoComplete="username" minLength={authMode==='register'?3:1} maxLength={authMode==='login'?254:32} placeholder={authMode==='login'?'Nhập tài khoản của bạn':'Chữ không dấu, số, dấu chấm hoặc gạch dưới'}/></label><label>Mật khẩu<input name="password" type="password" required minLength={8} maxLength={128} autoComplete={authMode==='login'?'current-password':'new-password'} placeholder="Tối thiểu 8 ký tự"/></label>{error&&<p className="form-error" role="alert">{error}</p>}<button className="button full" type="submit" disabled={busy}>{busy?<Loader2 size={17} className="spin"/>:<ArrowRight size={17}/>} {busy&&authMode==='register'?'Đang kiểm tra email…':authMode==='login'?'Đăng nhập':'Tạo tài khoản'}</button></form>{authMode==='login'&&<GoogleLogin data={data} done={finishLogin}/>}<p className="form-hint">{authMode==='register'?'Mỗi email chỉ dùng cho một tài khoản. Bạn có thể nghe các tập mở sau khi đăng ký.':'Đăng nhập để mở các tập miễn phí và kiểm tra quyền nghe.'}</p>{authMode==='login'&&<button type="button" className="text-button" onClick={()=>setModal({type:'recovery',next:modal.next})}>Dùng mã dự phòng</button>}</>:
 modal.type==='resume'?<><span className="modal-logo"><History size={28}/></span><span className="eyebrow">TIẾP NỐI CÂU CHUYỆN</span><h2>Bạn muốn bắt đầu từ đâu?</h2><p className="modal-subtitle">{modal.episode.title}</p><div className="resume-position"><span>VỊ TRÍ ĐÃ LƯU</span><strong>{time(modal.progress.position)}</strong><small>trên tổng {time(modal.progress.duration)}</small></div><button className="button full" onClick={()=>{const m=modal;setModal(null);begin(m.episode,m.progress.position,true,false,true)}}><Play size={17} fill="currentColor"/>Nghe tiếp từ {time(modal.progress.position)}</button><button className="button secondary full" onClick={()=>{const e=modal.episode;setModal(null);begin(e,0)}}><History size={17}/>Nghe lại từ đầu</button></>:
 modal.type==='editEpisode'?<EpisodeEditor episode={modal.episode} reload={reload} onSave={()=>{setModal(null);notify('Đã sửa thông tin tập.')}}/>:
 modal.type==='downloadAudio'?isAdmin&&<AudioDownload selection={modal} busy={busy} setBusy={setBusy} onClose={()=>setModal(null)}/>:
 modal.type==='bulkAudio'?isAdmin&&<BulkAudioDialog selection={modal} busy={busy} setBusy={setBusy}
  reload={reload} onCancel={()=>setModal(null)}
  onMoved={batch=>{if(batch.some(t=>t.id===currentRef.current?.id))closeAudio()}}
  onDone={message=>{
   setModal(null);
   if(isPlayer&&modal.action==='trash'&&modal.targets.some((t:any)=>t.id===pageEpisode.id))go(storyPath(modal.story));
   notify(message);
  }}/>:
 modal.type==='purgeEpisode'?<><span className="eyebrow">TỆP ĐÃ XÓA · AUDIO</span><h2>Xóa vĩnh viễn tập audio?</h2><p>{modal.episode.title}</p><p>Tập và dữ liệu liên quan sẽ bị xóa vĩnh viễn. Phần audio còn được dùng trong tập ghép khác được giữ để tập ghép vẫn nghe được.</p>{error&&<p className="form-error" role="alert">{error}</p>}<div className="button-row modal-actions"><button className="button secondary" disabled={busy} onClick={()=>setModal(null)}>Hủy</button><button className="button danger-button" disabled={busy} onClick={()=>episodeMutation('purge')}>{busy?'Đang xóa…':'Xóa vĩnh viễn audio'}</button></div></>:
 modal.type==='deleteEpisode'||modal.type==='restoreEpisode'?<><span className="eyebrow">QUẢN LÝ TẬP AUDIO</span><h2>{modal.type==='deleteEpisode'?'Xóa tập khỏi mục lục?':'Khôi phục tập audio'}</h2><p className="modal-subtitle">{modal.episode.title}</p>{modal.type==='deleteEpisode'?<p>Tập được ẩn khỏi danh sách nghe. Bạn có thể khôi phục tại mục Tập đã xóa.</p>:<label className="restore-number">Số tập khi khôi phục<input type="number" min={1} max={100000} defaultValue={modal.episode.number} onChange={e=>setModal({...modal,number:e.target.value})}/></label>}{error&&<p className="form-error">{error}</p>}<div className="button-row modal-actions"><button className="button secondary" disabled={busy} onClick={()=>setModal(null)}>Hủy</button><button className="button" disabled={busy} onClick={()=>episodeMutation(modal.type==='deleteEpisode'?'delete':'restore')}>{busy?<Loader2 className="spin" size={16}/>:<Check size={16}/>}Xác nhận</button></div></>:
 modal.type==='editStory'?<StoryEditor notify={notify} key={modal.story?.id||'new'} story={modal.story} data={data} reload={reload} onSave={id=>{setModal(null);const s=dataRef.current.stories.find((s:any)=>s.id===id);if(s&&view!=='admin'&&!story)openStory(s,'intro');else if(s&&story?.id===s.id&&storyPath(s)!==route)openStory(s,storyTab);notify('Đã lưu thông tin truyện.')}}/>:
 modal.type==='purgeUser'?<>
  <span className="modal-logo danger"><Trash2 size={28}/></span>
  <h2>Xóa vĩnh viễn tài khoản?</h2>
  <p className="modal-subtitle account-id"><strong>{modal.person.username}</strong>{modal.person.email&&' · '+modal.person.email}</p>
  <p>Hồ sơ, ảnh đại diện, quyền đã cấp, danh sách theo dõi và tiến độ nghe sẽ bị xóa khỏi hệ thống. <strong>Thao tác này không thể hoàn tác.</strong></p>
  <p className="form-hint">Tên đăng nhập và email sẽ có thể dùng để tạo tài khoản mới.</p>
  {error&&<p className="form-error" role="alert">{error}</p>}
  <div className="button-row modal-actions">
   <button type="button" className="button secondary" disabled={busy} onClick={()=>setModal(null)}>Hủy</button>
   <button type="button" className="button danger-button" disabled={busy} onClick={purgeUser}>{busy?<Loader2 className="spin" size={17}/>:<Trash2 size={17}/>}{busy?'Đang xóa…':'Xóa vĩnh viễn'}</button>
  </div>
 </>:
 modal.type==='trashUser'&&isAdmin?<>
  <span className="modal-logo danger"><Trash2 size={28}/></span>
  <h2>Bạn chắc chắn muốn xóa tài khoản?</h2>
  <p className="modal-subtitle account-id"><strong>{modal.person.username}</strong>{modal.person.email&&' · '+modal.person.email}</p>
  <p>Tài khoản sẽ được chuyển vào Thùng Rác và đăng xuất trên mọi thiết bị. Quyền xem, quyền nghe, theo dõi và tiến độ vẫn được giữ lại.</p>
  <p className="form-hint">Bạn có thể khôi phục tài khoản trong Thùng Rác của Góc quản trị.</p>
  <form onSubmit={trashUser}>
   {error&&<p className="form-error" role="alert">{error}</p>}
   <div className="button-row modal-actions">
    <button type="button" className="button secondary" disabled={busy} onClick={()=>setModal(null)}>Hủy</button>
    <button type="submit" className="button danger-button" disabled={busy}>{busy?<Loader2 className="spin" size={17}/>:<Trash2 size={17}/>}Chuyển vào Thùng Rác</button>
   </div>
  </form>
 </>:
 modal.type==='manualVip'&&isAdmin?<VipEditor key={modal.person.id} person={modal.person} data={data} reload={reload} notify={notify} setBusy={setBusy} close={()=>setModal(null)}/>:
 modal.type==='googleSettings'&&isAdmin?<GoogleSettings data={data} reload={reload} notify={notify}/>:
 modal.type==='trash'||modal.type==='purge'?<><span className="modal-logo danger"><Trash2 size={28}/></span><h2>{modal.type==='purge'?'Xóa vĩnh viễn bộ truyện?':'Chuyển truyện vào thùng rác?'}</h2><p className="modal-subtitle"><strong>{modal.story.title}</strong></p><p>{modal.type==='purge'?'Toàn bộ Chap, audio, ảnh bìa, quyền nghe và tiến độ của truyện sẽ bị xóa. Thao tác này không thể khôi phục.':'Truyện sẽ ẩn khỏi thư viện. Audio, ảnh bìa và quyền nghe được giữ để bạn có thể khôi phục.'}</p>{error&&<p className="form-error" role="alert">{error}</p>}<div className="button-row modal-actions"><button className="button secondary" disabled={busy} onClick={()=>setModal(null)}>Giữ lại</button><button className={'button '+(modal.type==='purge'?'danger-button':'')} disabled={busy} onClick={()=>trashStory(modal.type==='purge')}>{busy?<Loader2 className="spin" size={17}/>:<Trash2 size={17}/>} {modal.type==='purge'?'Xóa vĩnh viễn':'Chuyển vào thùng rác'}</button></div></>:
 modal.type==='account'?<><MemberCard data={data} go={go}/><ProfileEditor key={data.user.id} user={data.user} reload={reload} notify={notify} logout={logout} onPasswordChanged={async()=>{closeAudio();await reload();setModal(null);go('/')}}/><GoogleLogin data={data} done={async()=>{await reload();notify('Đã liên kết Google.')}}/>{data.user.role==='admin'?<button type="button" className="text-button" onClick={()=>go('/tai-khoan/bao-mat')}>Bảo mật và Passkey</button>:data.user.password_set!==0&&<button type="button" className="text-button" onClick={()=>setModal({type:'recovery'})}>Tạo mã dự phòng cho tài khoản</button>}</>:
 modal.type==='help'?<><span className="modal-logo"><Headphones size={28}/></span><h2>Nghe theo nhịp của bạn</h2><div className="help-items"><div><Play/><section><h3>Điều khiển bằng bàn phím</h3><p>Space để phát hoặc tạm dừng; ← lùi 10 giây, → tiến 10 giây. Dùng được cả ở trình nghe thu nhỏ. Phím tắt nhường thao tác khi đang nhập liệu, chỉnh thanh trượt hoặc mở hộp thoại.</p></section></div><div><Clock/><section><h3>Hẹn giờ trước khi ngủ</h3><p>Khi đang phát một tập, chọn Hẹn giờ rồi chọn số phút. Bạn có thể xem thời gian còn lại, đổi mốc hoặc hủy hẹn giờ ngay trong trình nghe.</p></section></div><div><History/><section><h3>Nghe tiếp từ vị trí đã lưu</h3><p>Tải lại trang sẽ khôi phục trình nghe. Khi mở lại tập đã nghe, vị trí nghe tiếp được lùi 10 giây. Lần đầu nghe không hỏi lại. Một số trình duyệt yêu cầu bấm phát để cho phép âm thanh sau khi tải lại.</p></section></div><div><Volume2/><section><h3>Âm lượng và bộ lọc</h3><p>Trình phát tự giảm tiếng ù, tiếng xì và hạn chế đỉnh âm trên trình duyệt hỗ trợ. Chọn Âm thanh gốc để đưa âm lượng về 100% và giữ nguyên tốc độ nghe. Mức trên 100% chỉ áp dụng đến khi tải lại trang.</p></section></div><div><Headphones/><section><h3>Di chuyển, câu chuyện vẫn tiếp tục</h3><p>Trình nghe thu nhỏ nằm ở góc phải bên dưới khi bạn xem trang khác. Bấm dấu × để tắt và lưu vị trí. Giữ tab mở để nghe nền; khóa màn hình và tiết kiệm pin có thể ảnh hưởng tùy thiết bị.</p></section></div><div><ShieldCheck/><section><h3>Quyền nghe của bạn</h3><p>Đăng nhập để nghe các tập mở. Chọn tập đã khóa để xem điều kiện mở tập.</p></section></div></div></>:null}
 </section></div>}
 {toast&&<div className="toast" role="status"><CheckCircle2 size={19}/><span>{toast}</span><button className="icon-button" aria-label="Ẩn thông báo" onClick={()=>setToast('')}><X size={16}/></button></div>}
 </div>
}
function GaugeIcon(){return <span className="speed-icon">1x</span>}
