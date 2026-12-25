'use client';
import React,{useEffect,useMemo,useState} from 'react';
import {LayoutDashboard,BookOpen,Star,Tags,Users,Trash2,Plus,Search,Headphones,
  ArrowLeftRight,Library,Crown,MessagesSquare,Globe,LogOut,Pencil,ShieldCheck,
  Check,LockKeyhole,Menu,X,ChevronRight,Loader2,Clock3} from 'lucide-react';
import {StoryStatus} from './story-status';
import {Wordmark} from './brand';
import ThemeToggle from './theme-toggle';
import {Avatar} from './image-input';
import {Cover} from './covers';
import {Membership} from './membership';
import AdminHub from './admin-hub';
import {api,matches,storyPath} from './shared';
import {updateLabel} from './home-shelves';

const pages=[
  {key:'',label:'Tổng quan',icon:LayoutDashboard,group:'Quản trị'},
  {key:'truyen',label:'Truyện & audio',icon:BookOpen,group:'Nội dung'},
  {key:'de-cu',label:'Truyện đề cử',icon:Star,group:'Nội dung'},
  {key:'the-loai',label:'Thể loại',icon:Tags,group:'Nội dung'},
  {key:'xuat-nhap',label:'Xuất nhập truyện',icon:ArrowLeftRight,group:'Nội dung'},
  {key:'nguoi-dung',label:'Người dùng',icon:Users,group:'Cộng đồng'},
  {key:'hoi-vien',label:'Hội viên và đối soát',icon:Crown,group:'Cộng đồng'},
  {key:'ho-tro',label:'Yêu cầu hỗ trợ',icon:MessagesSquare,group:'Cộng đồng'},
  {key:'thung-rac',label:'Thùng rác',icon:Trash2,group:'Hệ thống'}
];
const resolvePage=(key:string)=>pages.find(p=>p.key===(key==='tai-khoan'?'nguoi-dung':key))||pages[0];
function dest(key:string){return '/quan-tri'+(key?'/'+key:'')}
export function sectionLabel(key:string){return resolvePage(key).label}

export default function AdminStudio(props:any){
  const {data,actions,section,reload,notify,setModal,logout}=props;
  const [menu,setMenu]=useState(false);
  const active=resolvePage(section);
  const user=data.user;
  useEffect(()=>{setMenu(false)},[section]);
  useEffect(()=>{
    if(!menu)return;
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setMenu(false)};
    document.addEventListener('keydown',key);
    return ()=>document.removeEventListener('keydown',key);
  },[menu]);
  const stories=useMemo(()=>{
    const times=new Map<string,number>();
    for(const e of data.episodes)times.set(e.story_id,Math.max(times.get(e.story_id)||0,e.created||0,e.updated||0));
    return data.stories.map((s:any)=>({...s,changed:Math.max(s.updated||0,s.created||0,times.get(s.id)||0)}))
      .sort((a:any,b:any)=>b.changed-a.changed||b.created-a.created);
  },[data.stories,data.episodes]);
  if(user?.role!=='admin')return null;
  const pinCount=stories.filter((s:any)=>s.recommended).length;
  const trash=data.trash.length+(data.trashedUsers?.length||0);
  const tab=({ 'the-loai':'genres','xuat-nhap':'transfer','nguoi-dung':'users','thung-rac':'trash' } as Record<string,string>)[active.key];
  function route(e:React.MouseEvent,path:string){setMenu(false);actions.link(e,path)}
  return <div className="desk">
    {menu&&<button className="desk-shade" onClick={()=>setMenu(false)} aria-label="Đóng điều hướng"/>}
    <aside className={'desk-side'+(menu?' expanded':'')} id="desk-nav">
      <div className="desk-brand">
        <a className="brand" href="/" onClick={e=>route(e,'/')}><Wordmark/></a>
        <button className="desk-menu" aria-label="Đóng menu quản trị" onClick={()=>setMenu(false)}><X/></button>
      </div>
      <nav aria-label="Điều hướng quản trị">
        {pages.map(({key,label,icon:Icon,group},i)=><React.Fragment key={key}>
          {i>0&&group!==pages[i-1].group&&<span>{group}</span>}
          <a href={dest(key)} onClick={e=>route(e,dest(key))} aria-current={active.key===key?'page':undefined}>
            <Icon size={18}/>{label}
            {key==='de-cu'&&<small>{pinCount}</small>}{key==='thung-rac'&&trash>0&&<small>{trash}</small>}
          </a>
        </React.Fragment>)}
      </nav>
      <div className="desk-links">
        <a href="/thu-vien" onClick={e=>route(e,'/thu-vien')}><Library size={18}/>Thư viện</a>
        <a href="/" onClick={e=>route(e,'/')}><Globe size={18}/>Xem trang chủ</a>
        <button onClick={logout}><LogOut size={18}/>Đăng xuất</button>
      </div>
    </aside>
    <div className="desk-main">
      <header className="desk-header">
        <button className="desk-menu" aria-controls="desk-nav" aria-expanded={menu} aria-label="Mở menu quản trị" onClick={()=>setMenu(true)}><Menu size={23}/></button>
        <a href="/quan-tri" onClick={e=>route(e,'/quan-tri')}><ShieldCheck size={19}/>Góc quản trị</a>
        <ChevronRight size={16}/><span>{active.label}</span>
        <div className="desk-person"><ThemeToggle/>
          <a href="/tai-khoan" onClick={e=>route(e,'/tai-khoan')} aria-label="Tài khoản quản trị"><Avatar person={user}/><b>{user.full_name||user.username}</b></a>
        </div>
      </header>
      <div className="desk-body" key={active.key}>
        <div className="desk-heading">
          <h1>{active.label}</h1>
          {tab==='users'?<button className="button small secondary" onClick={()=>setModal({type:'googleSettings'})}><ShieldCheck size={17}/>Đăng nhập bằng Google</button>:<button className="button" onClick={()=>setModal({type:'editStory'})}><Plus size={18}/>Tạo truyện mới</button>}
        </div>
        {!active.key?<Overview {...props} stories={stories} pinCount={pinCount}/>:
          active.key==='de-cu'||active.key==='truyen'?<StoryDesk {...props} stories={stories} picks={active.key==='de-cu'} pinCount={pinCount}/>:
          tab?<AdminHub tab={tab} data={data} reload={reload} notify={notify} setModal={setModal}/>:
          <Membership admin supportOnly={active.key==='ho-tro'} data={data} actions={actions} reload={reload} notify={notify}/>}
      </div>
    </div>
  </div>
}

function Overview({data,stories,actions,pinCount,setModal}:any){
  const metrics=[
    {label:'Bộ truyện',key:'truyen',n:stories.length,icon:BookOpen},
    {label:'Tập audio',key:'truyen',n:data.episodes.length,icon:Headphones},
    {label:'Đang đề cử',key:'de-cu',n:pinCount,icon:Star},
    {label:'Người nghe',key:'nguoi-dung',n:data.people.filter((p:any)=>p.role==='user').length,icon:Users}
  ];
  const full=stories.filter((s:any)=>s.status==='completed').length;
  const hidden=stories.filter((s:any)=>s.visibility==='private').length;
  return <>
    <div className="desk-metrics">
      {metrics.map(({label,key,n,icon:Icon})=><a key={label} href={dest(key)} onClick={e=>actions.link(e,dest(key))}>
        <span><Icon size={22}/></span><div><small>{label}</small><strong>{n.toLocaleString('vi-VN')}</strong></div>
      </a>)}
    </div>
    <div className="desk-overview">
      <section className="panel">
        <div className="desk-row-heading"><h2><Clock3 size={20}/>Vừa cập nhật</h2>
          <a href={dest('truyen')} onClick={e=>actions.link(e,dest('truyen'))}>Xem tất cả</a>
        </div>
        {stories.slice(0,6).map((s:any)=><div className="desk-recent" key={s.id}>
          <a href={storyPath(s)} onClick={e=>actions.link(e,storyPath(s))}><Cover story={s} small/>
            <span><strong>{s.title}</strong><small>{s.episode_count} tập · {updateLabel(s.changed)}</small></span>
          </a>
          <button aria-label={'Sửa '+s.title} className="icon-button" onClick={()=>setModal({type:'editStory',story:s})}><Pencil size={17}/></button>
        </div>)}
        {!stories.length&&<p className="desk-note">Tạo truyện mới để bắt đầu xây dựng thư viện.</p>}
      </section>
      <div className="desk-stack">
        <section className="panel">
          <h2>Thư viện truyện</h2>
          <div className="desk-progress"><i style={{width:(stories.length?full*100/stories.length:0)+'%'}}/></div>
          <p>Hoàn Thành <b>{full}</b></p><p>Đang Ra <b>{stories.length-full}</b></p>
          <p>Riêng tư <b>{hidden}</b></p>
          <p>Đang tải dở <b>{data.activeUploads.length} tập</b></p>
        </section>
        <section className="panel desk-feature">
          <Star size={24}/><h2>Truyện đề cử</h2>
          <p>Chọn những bộ muốn giới thiệu trên trang chủ.</p>
          <a href={dest('de-cu')} onClick={e=>actions.link(e,dest('de-cu'))} className="button">Quản lý đề cử</a>
        </section>
      </div>
    </div>
  </>
}

function StoryDesk({stories,actions,picks,pinCount,setModal,reload,notify}:any){
  const [query,setQuery]=useState(''),[filter,setFilter]=useState(''),[count,setCount]=useState(30);
  const [busy,setBusy]=useState('');
  const found=stories.filter((s:any)=>matches(query,s.title,s.original_title,s.youtube_title,s.writer,s.genre)&&
    (!filter||(filter==='pinned'?s.recommended:filter==='other'?!s.recommended:s.visibility===filter||s.status===filter)));
  if(picks)found.sort((a:any,b:any)=>Number(!!b.recommended)-Number(!!a.recommended));
  async function toggle(s:any){
    if(busy)return;
    setBusy(s.id);
    try{
      await api('admin/stories/'+encodeURIComponent(s.id)+'/recommendation',{recommended:!s.recommended},'PUT');
      await reload();
      notify((s.recommended?'Đã gỡ đề cử cho “':'Đã đề cử “')+s.title+'”.');
    }catch(e:any){notify(e.message)}finally{setBusy('')}
  }
  return <section className="panel desk-catalog">
    {picks&&<div className="desk-advice"><Star size={21}/><div><strong>{pinCount} truyện đang được đề cử</strong>
      <p>Chọn từng bộ để thêm vào trang chủ. Truyện riêng tư chỉ hiện với người có quyền xem.</p></div></div>}
    <div className="desk-tools">
      <label><Search size={18}/><input type="search" aria-label="Tìm truyện quản trị" placeholder="Tìm truyện" title="Tìm theo tên truyện, tên gốc, tên YouTube, tác giả hoặc thể loại" value={query} onChange={e=>{setQuery(e.target.value);setCount(30)}}/></label>
      <select value={filter} aria-label="Lọc truyện quản trị" onChange={e=>{setFilter(e.target.value);setCount(30)}}>
        <option value="">Tất cả truyện</option><option value="pinned">Đã đề cử</option><option value="other">Chưa đề cử</option>
        <option value="completed">Hoàn Thành</option><option value="ongoing">Đang Ra</option>
        <option value="public">Công khai</option><option value="private">Riêng tư</option>
      </select>
      <span role="status">{found.length} kết quả</span>
    </div>
    {found.slice(0,count).map((s:any)=><article className="desk-story" key={s.id}>
      <a className="desk-title" href={storyPath(s)} onClick={e=>actions.link(e,storyPath(s))}><Cover story={s} small/>
        <div><strong>{s.title}</strong>
          <small className="desk-story-meta">
            <span>{s.visibility==='private'?<><LockKeyhole size={14}/>Riêng tư</>:<><Globe size={14}/>Công khai</>} · {s.episode_count} tập</span>
            <StoryStatus status={s.status}/>
          </small>
          {s.original_title&&<small>Tên Gốc · {s.original_title}</small>}
          {s.youtube_title&&<small>Tên Youtube · {s.youtube_title}</small>}
        </div>
      </a>
      <div className="desk-actions">
        {picks?<button className="desk-pick" aria-pressed={s.recommended} aria-label={(s.recommended?'Gỡ đề cử ':'Đề cử ')+s.title} onClick={()=>toggle(s)} disabled={!!busy}>
          {busy===s.id?<Loader2 size={17} className="spin"/>:s.recommended?<Check size={17}/>:<Star size={17}/>}
          {s.recommended?'Gỡ đề cử':'Đề cử'}
        </button>:<>
          <button onClick={()=>actions.openStory(s,'chap')}><BookOpen size={16}/>Chap</button>
          <button onClick={()=>actions.openStory(s,'audio')}><Headphones size={16}/>Audio</button>
          <button aria-label={'Sửa '+s.title} onClick={()=>setModal({type:'editStory',story:s})}><Pencil size={16}/>Sửa</button>
          <button className="danger" aria-label={'Chuyển vào thùng rác '+s.title} onClick={()=>setModal({type:'trash',story:s})}><Trash2 size={17}/></button>
        </>}
      </div>
    </article>)}
    {!found.length&&<p className="desk-note">{stories.length?'Không tìm thấy bộ truyện phù hợp.':'Chưa có truyện trong thư viện.'}</p>}
    {found.length>count&&<button className="button secondary" onClick={()=>setCount(count+30)}>Xem thêm truyện</button>}
  </section>
}
