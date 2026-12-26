'use client';
import React,{useState} from 'react';
import {Bookmark,BookOpen,CalendarDays,CheckCircle2,Clock3,Folder,Headphones,Library,LockKeyhole,Star,UserRound} from 'lucide-react';
import {ViewCount} from './view-count';
import {StoryStatus} from './story-status';
import {Cover} from './covers';
import {storyPath} from './shared';

// Keep the audio shelf independent of story edits and written chapters.
export function audioUpdatedAt(list:any[]){
  return list.reduce((time,e)=>e.deleted || e.published===0 || e.published===false
    ? time : Math.max(time,e.audio_activity??e.created??0),0);
}

export function lastUpdate(s:any,list:any[]){
  return list.reduce((t,e)=>Math.max(t,e.created||0,e.updated||0),Math.max(s.created||0,s.updated||0));
}

const vietnamDate=new Intl.DateTimeFormat('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Asia/Ho_Chi_Minh'});
export function updateLabel(stamp:number){
  if(!stamp)return '';
  const minutes=Math.floor((Date.now()-stamp)/60000);
  if(minutes<1)return 'Vừa cập nhật';
  if(minutes<60)return minutes+' phút trước';
  if(minutes<1440)return Math.floor(minutes/60)+' giờ trước';
  return vietnamDate.format(stamp);
}

// Both the library filters and the homepage shelves use this exact set and order.
export function inShelf(s:any,info:any,kind:string){
  if(kind==='recent')return info.audioUpdated>0;
  if(kind==='popular')return true;
  if(kind==='picks')return !!s.recommended;
  if(kind==='private')return s.visibility==='private';
  return !kind||kind===(s.status||'ongoing');
}
export function shelfOrder(a:any,b:any,index:Map<string,any>,kind:string){
  const x=index.get(a.id),y=index.get(b.id);
  if(kind==='recent')return y.audioUpdated-x.audioUpdated||a.id.localeCompare(b.id);
  return y.changed-x.changed||b.created-a.created||a.id.localeCompare(b.id);
}

const groups=[
  {title:'Truyện mới cập nhật',Icon:Clock3,kind:'recent',limit:6,empty:'Chưa có truyện mới cập nhật.',hint:'Theo dõi những tập vừa lên sóng'},
  {title:'Truyện đề cử',Icon:Star,kind:'picks',limit:6,empty:'Chưa có đề cử dành cho bạn.',hint:'Khám phá lựa chọn của ban quản trị'},
  {title:'Truyện hoàn thành',Icon:CheckCircle2,kind:'full',limit:6,empty:'Chưa có truyện hoàn thành.',hint:'Tìm những bộ đã đến hồi kết'},
  {title:'Truyện riêng tư',Icon:LockKeyhole,kind:'private',limit:6,empty:'Chưa có truyện riêng tư.',hint:''}
];

export function HomeShelves({data,index,actions}:any){
  const [expanded,setExpanded]=useState<Record<string,boolean>>({});
  const admin=data.user?.role==='admin';
  const visibleGroups=groups.filter(g=>admin||g.kind!=='private');
  const all=React.useMemo(()=>[...data.stories].sort((a,b)=>shelfOrder(a,b,index,'')),[data.stories,index]);
  if(!all.length)return <div className="shelf-gates">
    {visibleGroups.map(({kind,Icon,title,hint,empty})=><section key={kind} className={'shelf-'+kind}>
      <span className="shelf-icon"><Icon size={23}/></span>
      <div><h2>{title}</h2><p>{!data.user?hint:empty}</p></div>
      {!data.user?<button aria-label={'Đăng nhập để xem '+title} onClick={()=>actions.auth()}><LockKeyhole size={17}/></button>
       :admin&&<button onClick={()=>actions.go(kind==='picks'?'/quan-tri/de-cu':'/quan-tri/truyen')}>Quản lý</button>}
    </section>)}
  </div>;
  const recent=all.filter(s=>inShelf(s,index.get(s.id),'recent')).sort((a,b)=>shelfOrder(a,b,index,'recent'));
  const lists:Record<string,any[]>={
    recent,picks:all.filter(s=>inShelf(s,index.get(s.id),'picks')),full:all.filter(s=>s.status==='completed'),
    private:admin?all.filter(s=>s.visibility==='private'):[]
  };
  return <div className="shelves">
    {visibleGroups.map(({title,Icon,kind,empty,limit})=>{
      const list=lists[kind],open=expanded[kind];
      return <section key={kind} className={'shelf shelf-'+kind} aria-label={title}>
        <div className="shelf-heading">
          <h2><span className="shelf-icon"><Icon size={20}/></span>{title}</h2>
          {list.length>limit&&<button aria-expanded={!!open} className="text-button"
            aria-label={open?'Thu gọn '+title:'Xem tất cả '+list.length+' truyện trong mục '+title}
            onClick={()=>setExpanded({...expanded,[kind]:!open})}>
            {open?'Thu gọn':<>Xem tất cả<span> ({list.length})</span></>}
          </button>}
        </div>
        <div className="shelf-list">
          {list.slice(0,open?list.length:limit).map(s=>{
            const info=index.get(s.id),saved=data.favorites.includes(s.id);
            const stamp=kind==='recent'?info.audioUpdated:info.changed;
            const excerpt=(s.synopsis||s.description||'').replace(/\s+/g,' ').trim();
            const writer=s.writer?.trim();
            return <article key={s.id}>
              <a className="shelf-story" href={storyPath(s)} onClick={e=>actions.link(e,storyPath(s))}>
                <span className="cc-book" aria-hidden="true"><Cover story={s} lazy/>{!!info.list.length&&<span className="shelf-audio"><Headphones size={13}/>Audio</span>}</span>
                <span className="shelf-copy">
                  <strong title={s.title}>{s.title}</strong>
                  <span className="shelf-facts">
                    {writer&&<span><UserRound/>{writer}</span>}
                    {s.genre&&<span><Folder/>{s.genre}</span>}
                    <StoryStatus status={s.status}/>
                  </span>
                  <span className="shelf-facts">
                    <span><Headphones/>{info.list.length} tập</span>
                    <ViewCount value={s.view_count}/>
                    {!!stamp&&<time dateTime={new Date(stamp).toISOString()}><CalendarDays/>{updateLabel(stamp)}</time>}
                  </span>
                  {excerpt&&<span className="shelf-excerpt">{excerpt.slice(0,400)}</span>}
                </span>
              </a>
              <div className="shelf-actions">
                <button className="shelf-open" onClick={()=>info.trial?actions.sample(s):info.ep?actions.request(info.ep):actions.openStory(s,'intro')}>
                  {info.ep||info.trial?<Headphones size={16}/>:<BookOpen size={16}/>}
                  {info.trial?'Nghe thử':info.resume?'Nghe tiếp':info.ep?'Nghe audio':'Giới thiệu'}
                </button>
                <button className="icon-button shelf-save" aria-label={(saved?'Bỏ lưu ':'Lưu ')+s.title} aria-pressed={saved}
                  onClick={()=>actions.favorite(s)}><Bookmark size={18} fill={saved?'currentColor':'none'}/></button>
              </div>
            </article>
          })}
        </div>
        {!list.length&&<p className="shelf-empty">{empty}</p>}
        {admin&&kind==='picks'&&<button className="text-button shelf-edit" onClick={()=>actions.go('/quan-tri/de-cu')}><Star size={16}/>Quản lý đề cử</button>}
      </section>
    })}
    <a className="button secondary shelf-link" href="/thu-vien" onClick={e=>actions.link(e,'/thu-vien')}><Library size={18}/>Xem toàn bộ thư viện</a>
  </div>
}
