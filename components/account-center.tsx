'use client';
import React,{useEffect,useMemo,useState} from 'react';
import {BookOpen,BookmarkCheck,CalendarDays,Crown,Flag,Headphones,Heart,History,LockKeyhole,PenLine,Play,Search,UserRound,X} from 'lucide-react';
import {Avatar} from './image-input';
import ProfileEditor from './profile-editor';
import {OwnerSecurity} from './owner-security';
import {GoogleLogin} from './google-login';
import {MemberCard} from './member-card';
import {Cover} from './covers';
import {api,chapterPath,matches,storyPath,time} from './shared';
import {buildShelfIndex} from './realm-library';

const date=new Intl.DateTimeFormat('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Asia/Ho_Chi_Minh'});
const stamp=(ms:number)=>ms>0?date.format(ms):'';
const root='/tai-khoan';

function useAccountList(path:string,owner:any){
  const [items,put]=useState<any[]>(),[error,fail]=useState(''),[retry,request]=useState(0);
  useEffect(()=>{
    if(!path)return;
    const controller=new AbortController();
    fail('');
    api(path,undefined,'GET',{signal:controller.signal}).then(r=>{
      if(!controller.signal.aborted)put(r.items||[]);
    }).catch(e=>{if(!controller.signal.aborted)fail(e.message)});
    return ()=>controller.abort();
  },[path,owner,retry]);
  const status=error?<p className="form-error" role="alert">{error} <button className="text-button" onClick={()=>request(n=>n+1)}>Thử lại</button></p>:
    !items?<p role="status">Đang tải…</p>:null;
  return {items:items||[],status};
}

function Reports({data,actions}:any){
  const {items,status}=useAccountList('support',data.user);
  return <section className="account-collection report-log">
    <div className="collection-tools"><h2>Báo lỗi của tôi</h2>
      <button className="button small" onClick={()=>actions.report()}><Flag size={16}/>Gửi báo lỗi</button></div>
    {status||(!items.length?<div className="collection-empty"><Flag/><h3>Bạn chưa gửi báo lỗi nào</h3></div>:
      items.map(r=><details key={r.id}><summary>
        <span className={r.resolved?'resolved':''}>{r.resolved?'Đã xử lý':'Đã nhận'}</span>
        <strong>{r.body.slice(0,75)}{r.body.length>75?'…':''}</strong><time>{stamp(r.created)}</time>
      </summary><p>{r.body}</p>{r.resolution&&<p><b>Phản hồi của quản trị viên</b><br/>{r.resolution}</p>}</details>))}
  </section>;
}

function Collection({data,actions,saved}:any){
  const admin=data.user.role==='admin';
  const [reading,switchMode]=useState(false),[query,search]=useState(''),[limit,more]=useState(20);
  const {items:chapters,status}=useAccountList(!saved&&admin?'admin/reading-history':'',data.user);
  const {index,history}=useMemo(()=>buildShelfIndex(data),[data.stories,data.episodes,data.progress,data.plan]);
  const catalog=useMemo(()=>new Map<string,any>(data.stories.map((s:any)=>[s.id,s])),[data.stories]);
  const listened=useMemo(()=>[...history.values()].filter(v=>catalog.has(v.story_id))
    .sort((a,b)=>(b.updated||0)-(a.updated||0)),[history,catalog]);
  const read=chapters.filter((c:any)=>catalog.has(c.story_id));
  const list=saved?data.favorites.filter((id:string)=>catalog.has(id)).map((id:string)=>({story_id:id})):reading?read:listened;
  const results=list.filter((v:any)=>matches(query,catalog.get(v.story_id)?.title,v.ep?.title,v.title));
  const title=saved?'Truyện yêu thích':reading?'Đã đọc':'Đã nghe';
  function toggle(next:boolean){switchMode(next);search('');more(20)}
  return <section className="account-collection">
    <div className="collection-tools">
      {!saved&&admin?<div className="reading-mode" role="group" aria-label="Loại lịch sử">
        <button aria-pressed={!reading} onClick={()=>toggle(false)}><Headphones size={15}/>Đã nghe ({listened.length})</button>
        <button aria-pressed={reading} onClick={()=>toggle(true)}><BookOpen size={15}/>Đã đọc ({read.length})</button>
      </div>:<h2>{title} <small>{list.length}</small></h2>}
      {list.length>0&&<label className="collection-search"><Search size={16}/><input type="search" aria-label="Tìm trong danh sách" value={query}
        onChange={e=>{search(e.target.value);more(20)}} placeholder="Tìm truyện…"/></label>}
    </div>
    {reading&&status?status:!results.length?<div className="collection-empty">
      {query?<Search/>:saved?<BookmarkCheck/>:reading?<BookOpen/>:<Headphones/>}
      <h3>{query?'Không tìm thấy truyện phù hợp':saved?'Bạn chưa lưu truyện nào':reading?'Bạn chưa đọc chương nào':'Bạn chưa nghe truyện nào'}</h3>
      {query?<button className="text-button" onClick={()=>search('')}>Xóa tìm kiếm</button>:
      <a href="/thu-vien" className="button small" onClick={e=>actions.link(e,'/thu-vien')}>Khám phá truyện</a>}
    </div>:results.slice(0,limit).map((item:any)=>{
      const s=catalog.get(item.story_id),d=index.get(s.id),ep=saved?d.ep:item.ep;
      const path=storyPath(s),readPath=reading?chapterPath(s,item.id):'';
      const finished=item.duration>0&&item.position>=item.duration-1;
      const prefix=reading?'Chương '+item.number:ep?'Tập '+ep.number:'';
      const name=reading?item.title:ep?.title;
      const playText=saved?d.action:!ep?.allowed?'Xem quyền nghe':finished?'Nghe lại':item.position>0?'Nghe tiếp':'Nghe ngay';
      return <article className="account-book" key={s.id}>
        <a className="collection-cover" href={path} onClick={e=>actions.link(e,path)} aria-label={'Mở '+s.title}><Cover story={s} small/></a>
        <div className="collection-info">
          <h3><a href={path} onClick={e=>actions.link(e,path)}>{s.title}</a></h3>
          <p>{saved?[s.writer,s.genre,s.episode_count+' tập'].filter(Boolean).join(' · '):prefix+(name&&name!==prefix?' · '+name:'')}</p>
          {!saved&&<div className="collection-time">
            {!!item.updated&&<span><CalendarDays size={14}/>{stamp(item.updated)}</span>}
            {!reading&&item.duration>0&&<span><Headphones size={14}/>{time(item.position)} / {time(item.duration)}</span>}
          </div>}
          {!saved&&!reading&&item.duration>0&&<progress aria-label={'Tiến độ '+s.title} value={Math.min(item.position,item.duration)} max={item.duration}/>}
          <div className="collection-actions">
            {reading?<a href={readPath} onClick={e=>actions.link(e,readPath)}><BookOpen size={15}/>Đọc tiếp</a>:
              (ep||saved&&d.trial)&&<button onClick={()=>saved&&d.trial?actions.sample(s):actions.request(ep)}>
                {ep?.allowed||saved&&d.trial?<Play size={14} fill="currentColor"/>:<LockKeyhole size={14}/>}{playText}
              </button>}
            <a href={path} onClick={e=>actions.link(e,path)}>Xem truyện</a>
          </div>
        </div>
        {saved&&<button className="icon-button" aria-label={'Bỏ lưu '+s.title} title="Bỏ lưu" onClick={()=>actions.favorite(s)}><Heart size={19} fill="currentColor"/></button>}
      </article>
    })}
    {results.length>limit&&<button className="button secondary collection-more" onClick={()=>more(n=>n+20)}>Xem thêm</button>}
  </section>
}

export function AccountCenter({section,data,actions,reload,notify,logout,onPasswordChanged,onClose}:any){
  const u=data.user,admin=u.role==='admin',member=data.membership?.end>Date.now()&&!data.membership?.revoked;
  const tabs=[
    {key:'',icon:UserRound,name:'Thông tin cá nhân'},
    ...(admin?[{key:'bao-mat',icon:LockKeyhole,name:'Bảo mật'}]:[]),
    {key:'yeu-thich',icon:Heart,name:'Truyện yêu thích'},
    {key:'lich-su',icon:History,name:admin?'Lịch sử đọc/nghe':'Lịch sử nghe'},
    {key:'bao-loi',icon:Flag,name:'Báo lỗi của tôi'}
  ];
  const current=tabs.find(t=>t.key===section)||tabs[0];
  function edit(){
    document.getElementById('profile-edit')?.scrollIntoView({behavior:'smooth',block:'start'});
    document.querySelector<HTMLInputElement>('.account-page input[name="fullName"]')?.focus({preventScroll:true});
  }
  return <div className="account-center">
    <div className="account-heading"><h1>Tài khoản của tôi</h1>
      <button className="icon-button" aria-label="Đóng chỉnh sửa tài khoản" title="Đóng" onClick={onClose}><X size={19}/></button>
    </div>
    <nav className="account-tabs" aria-label="Mục tài khoản">
      {tabs.map(({key,icon:Icon,name})=>{
        const href=root+(key?'/'+key:'');
        return <a key={key} href={href} onClick={e=>actions.link(e,href)} aria-current={current.key===key?'page':undefined}><Icon size={16}/>{name}</a>
      })}
    </nav>
    {admin&&current.key==='bao-mat'?<OwnerSecurity/>:
    current.key==='bao-loi'?<Reports data={data} actions={actions}/>:
    current.key?<Collection key={current.key} data={data} actions={actions} saved={current.key==='yeu-thich'}/>:<>
      <div className="profile-summary">
        {member?<MemberCard data={data} profile/>:<div className="account-identity">
          <Avatar person={u} large/><div><strong>{u.full_name||u.username}</strong><small>{u.email||'@'+u.username}</small></div>
          <span className="account-role">{admin?'Quản trị viên':'Thành viên miễn phí'}</span>
        </div>}
        <div className="profile-actions">
          <button className="button secondary" onClick={edit}><PenLine size={16}/>Cập nhật</button>
          <a className="button" href="/hoi-vien" onClick={e=>actions.link(e,'/hoi-vien')}><Crown size={17}/>{admin?'Hội viên':member?'Gia hạn':'Nâng cấp'}</a>
        </div>
      </div>
      <section className="panel account-page">
        <ProfileEditor inline user={u} reload={reload} notify={notify} logout={logout} onPasswordChanged={onPasswordChanged}/>
        {!admin&&<GoogleLogin data={data} done={async()=>{await reload();notify('Đã liên kết Google.')}}/>}
        {admin?<a className="text-button recovery-link" href="/tai-khoan/bao-mat" onClick={e=>actions.link(e,'/tai-khoan/bao-mat')}><LockKeyhole size={16}/>Quản lý Passkey và thiết bị</a>:u.password_set!==0&&<button type="button" className="text-button recovery-link" onClick={()=>actions.modal({type:'recovery'})}>Tạo mã dự phòng cho tài khoản</button>}
      </section>
    </>}
  </div>
}
