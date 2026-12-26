'use client';
import React,{useEffect,useState} from 'react';
import {isLockedEpisode} from '../lib/audio-access';
import {ViewCount} from './view-count';
import {TrendingUp,Clock3,Star,Headphones,Play,Heart,HandHeart,Search,Bookmark,BookOpen,Share2,Flag,Settings,X,AudioLines,LayoutGrid,List,Radio,Tags,UserRound,Shuffle,CalendarDays,PenLine,Globe,LockKeyhole} from 'lucide-react';
import {storePreference} from '../lib/client-safety';
import {StoryStatus} from './story-status';
import {Cover} from './covers';
import {HomeShelves,lastUpdate,audioUpdatedAt,inShelf,shelfOrder,updateLabel} from './home-shelves';
import {matches,norm,storyPath} from './shared';
import {orderedEpisodes} from '../lib/audio-utils';

export const defaultFilters={status:'',genre:'',sort:'new',count:24};
export function metric(kind:string,episodeId?:string){
  void fetch('/api/listen-metric',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,episodeId}),keepalive:true}).catch(()=>{});
}
// Partition the catalog once. A search keystroke or player clock tick need not re-sort every episode.
export function buildShelfIndex(data:any){
  const groups=new Map<string,any[]>(),byEpisode=new Map<string,any>();
  for(const e of data.episodes){
    let group=groups.get(e.story_id);
    if(!group)groups.set(e.story_id,group=[]);
    group.push(e);
    byEpisode.set(e.id,e);
  }
  const progress=new Map<string,any>(),history=new Map<string,any>();
  let last:any;
  for(const p of data.progress){
    const e=byEpisode.get(p.episode_id);
    if(!e)continue;
    const previous=history.get(e.story_id);
    if(!previous||(p.updated||0)>(previous.updated||0))history.set(e.story_id,{...p,ep:e,story_id:e.story_id});
    if(!e.allowed||!(p.position>0))continue;
    if(!progress.has(e.story_id))progress.set(e.story_id,p);
    if(!last&&p.position<p.duration-1)last=p;
  }
  const index=new Map<string,any>();
  for(const s of data.stories)index.set(s.id,describeGroup(data,s,groups.get(s.id)||[],progress.get(s.id)));
  return {index,history,last};
}
export function describe(data:any,s:any){
  const group=data.episodes.filter((e:any)=>e.story_id===s.id);
  const allowed=new Set(group.filter((e:any)=>e.allowed).map((e:any)=>e.id));
  return describeGroup(data,s,group,data.progress.find((p:any)=>p.position>0&&allowed.has(p.episode_id)));
}
function describeGroup(data:any,s:any,group:any[],progress:any){
  const list=orderedEpisodes(group,s.episode_sort);
  const latest=list.find(e=>e.id===progress?.episode_id);
  const complete=progress?.duration>0&&progress.position>=progress.duration-1;
  const next=complete?list[list.indexOf(latest)+1]:null;
  const trial=s.hasSample&&!list.some(e=>e.allowed);
  const hasOffer=(e:any)=>isLockedEpisode(e)&&(data.plan?.plans||[data.plan]).some((t:any)=>t?.selling);
  const ep=next||latest||list.find(e=>e.allowed)||list.find(e=>e.is_public)||list.find(hasOffer)||list[0];
  const resume=latest&&!complete?progress:null;
  const action=trial?'Nghe thử':resume?'Nghe tiếp tập '+ep.number:next?.allowed?'Nghe tập '+next.number:complete&&!next?'Nghe lại':ep?.allowed?'Nghe ngay':ep?.is_public?'Đăng nhập để nghe':hasOffer(ep)?'Xem gói hội viên':ep?'Xem quyền nghe':'Chưa có tập';
  const updated=list.reduce((n,e)=>e.published===0?n:Math.max(n,e.audio_activity??e.created??0),0);
  return {list,updated,views:s.view_count||0,audioUpdated:audioUpdatedAt(list),changed:lastUpdate(s,list),ep,action,trial,resume,complete,progress};
}
function Meta({d,showDate=false}:any){
  const date=showDate&&d.updated>0?new Date(d.updated):null;
  return <div className="cc-meta">
    <span><Headphones aria-hidden="true"/>{d.list.length} tập</span>
    {date&&<span className="cc-date">
      <CalendarDays aria-hidden="true"/>
      <span className="cc-date-label">Tập mới nhất</span>
      <time dateTime={date.toISOString()}>{date.toLocaleDateString('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Asia/Ho_Chi_Minh'})}</time>
    </span>}
    <ViewCount value={d.views} full={showDate}/>
  </div>
}
function Listen({s,d,actions}:any){
  return <button className="button cc-listen" disabled={!d.ep&&!d.trial} onClick={()=>d.trial?actions.sample(s):actions.request(d.ep)}>
    {d.trial||d.ep?.allowed?<Play size={16} fill="currentColor"/>:<Headphones size={17}/>}{d.action}
  </button>
}
export function QuickSearch({data,go,query,setQuery}:any){
  const [focus,setFocus]=useState(false);
  const hits=query.trim()?data.stories.filter((s:any)=>matches(query,s.title)).slice(0,5):[];
  function submit(){setFocus(false);go('/thu-vien')}
  return <div className="cc-search" role="search" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocus(false)}}>
    <input type="search" aria-label="Tìm nhanh" placeholder="Tìm truyện" value={query} onFocus={()=>setFocus(true)}
      onChange={e=>{setQuery(e.target.value);setFocus(true)}} onKeyDown={e=>{
        if(e.key==='Escape')setFocus(false);
        if(e.key==='Enter'&&!e.nativeEvent.isComposing)submit();
      }}/>
    <button type="button" className="cc-submit" aria-label="Tìm kiếm" onClick={submit}><Search size={19}/></button>
    {focus&&query.trim()&&<div className="cc-hits">
      {hits.map((s:any)=>{const d=describe(data,s);return <button key={s.id} onClick={()=>{setFocus(false);go(storyPath(s))}}>
        <Cover story={s} small/><span>{s.title}<small>{d.list.length} tập · {d.action}</small></span></button>})}
      <button onClick={submit}>{hits.length?'Xem tất cả kết quả':'Tìm trong thư viện'}</button>
    </div>}
  </div>
}
export function Detail({s,data,actions}:any){
  const writer=s.writer?.trim();
  const d=React.useMemo(()=>describe(data,s),[s,data.episodes,data.progress,data.plan]),saved=data.favorites.includes(s.id),admin=data.user?.role==='admin';
  return <section className="cc-detail panel">
    <div className="cc-book"><Cover story={s}/></div>
    <div className="cc-summary">
      <div className="cc-identity">
        <h1>{s.title}</h1>
        <div className="cc-line">
          <StoryStatus status={s.status}/>
          {genresOf(s).map((genre,i)=><span className="cc-genre" key={i}>{genre}</span>)}
          {admin&&<span className="cc-access">{s.visibility==='private'?<><LockKeyhole size={15}/>Riêng tư</>:<><Globe size={15}/>Công khai</>}</span>}
        </div>
        {writer&&<p className="cc-author"><PenLine size={16} aria-hidden="true"/><span>Tác giả <strong>{writer}</strong></span></p>}
      </div>
      <Meta d={d} showDate/>
      {s.rating!=null&&<span className="story-stars">★ {Number(s.rating).toFixed(1)}/5</span>}
    </div>
    <div className="cc-detail-tools">
      {admin&&(s.original_title||s.youtube_title)&&<dl className="desk-private-titles">
        {s.original_title&&<div><dt>Tên Gốc</dt><dd>{s.original_title}</dd></div>}
        {s.youtube_title&&<div><dt>Tên Youtube</dt><dd>{s.youtube_title}</dd></div>}
      </dl>}
      <div className="cc-buttons">
        <Listen s={s} d={d} actions={actions}/>
        {s.hasSample&&!d.trial&&<button className="button secondary" onClick={()=>actions.sample(s)}>Nghe thử</button>}
        <button className="button secondary" aria-pressed={saved} onClick={()=>actions.favorite(s)}><Heart size={17} fill={saved?'currentColor':'none'}/>{saved?'Đã yêu thích':'Yêu thích'}</button>
        <div className="cc-utility">
          <button className="text-button cc-donate" aria-haspopup="dialog" onClick={()=>actions.modal({type:'donate'})}><HandHeart size={18}/>Donate</button>
          <button className="text-button" onClick={()=>actions.copy(s)}><Share2 size={16}/>Chia sẻ</button>
          <button className="text-button" onClick={()=>actions.report(s,d.ep)}><Flag size={16}/>Báo lỗi</button>
          {admin&&<button className="icon-button outline-icon" aria-label="Sửa thông tin truyện" onClick={()=>actions.modal({type:'editStory',story:s})}><Settings size={18}/></button>}
        </div>
      </div>
    </div>
  </section>
}

function genresOf(story:any):string[]{
  return (story.genre||'').split(',').map((g:string)=>g.trim()).filter(Boolean);
}
function visibleGenres(stories:any[]){
  const unique=new Map<string,string>();
  for(const story of stories)for(const g of genresOf(story))unique.set(norm(g),g);
  return Array.from(unique.values()).sort((a,b)=>a.localeCompare(b,'vi'));
}

// Only score titles already returned to the current visitor. Never query hidden titles.
export function RelatedStories({story,data,link}:any){
  const genres=new Set(genresOf(story).map(norm));
  const by=norm(story.writer||'');
  const results=data.stories.filter((s:any)=>s.id!==story.id&&s.episode_count>0)
    .map((s:any)=>{
      const sameWriter=!!by&&norm(s.writer||'')===by;
      const common=genresOf(s).filter(g=>genres.has(norm(g)));
      return {s,reason:sameWriter?'Cùng tác giả':common[0],
        score:(sameWriter?4:0)+common.length*2};
    })
    .filter((hit:any)=>hit.score>0)
    .sort((a:any,b:any)=>b.score-a.score||b.s.created-a.s.created).slice(0,4);
  if(!results.length)return null;
  return <section className="cc-related">
    <h2>Có thể bạn cũng thích</h2>
    <div>{results.map(({s,reason}:any)=><a key={s.id} href={storyPath(s)} onClick={e=>link(e,storyPath(s))}>
      <Cover story={s} small/><span><strong>{s.title}</strong><small>{reason} · {s.episode_count} tập</small></span>
    </a>)}</div>
  </section>
}

export function RealmLibrary({data,view,query,setQuery,filters:f,setFilters,actions}:any){
  const [compact,setCompact]=useState(false);
  useEffect(()=>{try{setCompact(localStorage.getItem('ccg-layout')==='rows')}catch{}},[]);
  function layout(rows:boolean){
    setCompact(rows);
    storePreference('ccg-layout',rows?'rows':'grid');
  }
  const change=(patch:any)=>{
    setFilters({...f,count:24,...patch});
    if('status' in patch){
      const url=new URLSearchParams(location.search);
      if(patch.status)url.set('status',patch.status);else url.delete('status');
      historyAPI(url);
    }
  };
  function historyAPI(url:URLSearchParams){
    window.history.replaceState(window.history.state,'',location.pathname+(url.size?'?'+url:''));
  }
  const home=view==='discover';
  const canFilterPrivate=view==='library'&&data.user?.role==='admin';
  const status=f.status==='private'&&!canFilterPrivate?'':f.status;
  const {index,last}=React.useMemo(()=>buildShelfIndex(data),[data.episodes,data.stories,data.progress,data.plan]);
  const savedIds=React.useMemo(()=>new Set(data.favorites),[data.favorites]);
  const all=data.stories;
  const genres=React.useMemo(()=>visibleGenres(all),[all]);
  const since=Date.now()-7*86400000;
  const rows=React.useMemo(()=>all.filter((s:any)=>{
    const d=index.get(s.id);
    const matchStatus=inShelf(s,d,status);
    return matchStatus&&(!query||matches(query,s.title))&&
      (!f.genre||genresOf(s).some(g=>norm(g)===norm(f.genre)));
  }).sort((a:any,b:any)=>{
    const x=index.get(a.id),y=index.get(b.id);
    if(f.sort==='az')return a.title.localeCompare(b.title,'vi');
    if(f.sort==='episodes')return y.list.length-x.list.length;
    if(f.sort==='views'||status==='popular')return y.views-x.views||shelfOrder(a,b,index,status);
    return shelfOrder(a,b,index,status);
  }),[all,index,status,query,f.genre,f.sort]);
  const active=!!(query||status||f.genre);
  const feature=home&&!active&&(rows.find((s:any)=>index.get(s.id).resume===last&&last)||
    rows.find((s:any)=>s.recommended&&s.episode_count)||rows.find((s:any)=>s.hasSample)||rows.find((s:any)=>index.get(s.id).ep?.allowed)||rows.find((s:any)=>s.episode_count));
  const d=feature&&index.get(feature.id);
  const catalog=rows.filter((s:any)=>s!==feature);
  const clear=()=>{setQuery('');change(defaultFilters)};
  if(!all.length){
    const visitor=!data.user;
    const admin=data.user?.role==='admin';
    const intro='Đăng nhập để mở tủ truyện riêng và nghe tiếp từ vị trí đã lưu trên mọi thiết bị.';
    const empty=admin?'Tạo bộ truyện đầu tiên và thêm các tập audio.':'Tài khoản của bạn chưa có truyện. Liên hệ quản trị viên để được cấp quyền nghe.';
    return <><section className="cc-welcome"><div>
      <span className="cc-kicker"><AudioLines size={21}/>Thư viện truyện audio</span>
      <h1>{home?'Chung Cực Giới':'Thư viện audio'}</h1>
      <p>{visitor?intro:empty}</p>
      <div className="cc-buttons">
        {visitor?<><button className="button" onClick={()=>actions.auth()}><UserRound size={18}/>Đăng nhập</button>
          <button className="button cc-glass" onClick={()=>actions.auth('register')}>Tạo tài khoản</button></>
          :admin?<button className="button" onClick={()=>actions.go('/quan-tri/truyen')}>Quản lý truyện</button>
          :<button className="button" onClick={()=>actions.report()}>Liên hệ hỗ trợ</button>}
      </div>
    </div></section>
    {home&&<HomeShelves data={data} index={index} actions={actions}/>}</>
  }
  return <>
    {feature&&<section className="cc-feature">
      <a href={storyPath(feature)} className="cc-book" onClick={e=>actions.link(e,storyPath(feature))}><Cover story={feature}/></a>
      <div className="cc-copy">
        <span className="cc-kicker"><AudioLines size={18}/>{d.resume?'Đang nghe':'Truyện nổi bật'}</span>
        <h1><a href={storyPath(feature)} onClick={e=>actions.link(e,storyPath(feature))}>{feature.title}</a></h1>
        <div className="cc-line"><StoryStatus status={feature.status}/>{feature.genre}</div>
        <Meta d={d}/>
        {d.resume&&<div className="cc-track"><i style={{width:Math.min(100,d.resume.position/d.resume.duration*100)+'%'}}/></div>}
      </div>
      <div className="cc-buttons"><Listen s={feature} d={d} actions={actions}/><button className="text-button" onClick={()=>actions.openStory(feature,'audio')}><BookOpen size={17}/>Danh sách tập</button></div>
    </section>}
    {home&&!active?<HomeShelves data={data} index={index} actions={actions}/>:<section className="cc-library" id="catalog">
      <div className="cc-heading"><h2>{query.trim()?'Kết quả tìm kiếm':home?'Khám phá truyện':'Thư viện audio'} <small>{catalog.length}</small></h2>
        <div className="cc-views">
          {rows.length>1&&<button title="Chọn truyện ngẫu nhiên từ kết quả" aria-label="Chọn truyện ngẫu nhiên" onClick={()=>actions.go(storyPath(rows[Math.floor(Math.random()*rows.length)]))}><Shuffle size={18}/></button>}
          <button aria-label="Dạng thẻ" title="Dạng thẻ" aria-pressed={!compact} onClick={()=>layout(false)}><LayoutGrid size={18}/></button>
          <button aria-label="Dạng danh sách" title="Dạng danh sách" aria-pressed={compact} onClick={()=>layout(true)}><List size={20}/></button>
        <select aria-label="Sắp xếp truyện" value={status==='popular'?'views':f.sort}
          onChange={e=>change(status==='popular'?{status:'',sort:e.target.value}:{sort:e.target.value})}>
          <option value="new">Mặc định</option><option value="views">Xem nhiều nhất</option><option value="az">Tên A – Z</option><option value="episodes">Nhiều tập</option>
        </select></div>
      </div>
      <div className="cc-bar">
        <div className="filter-row" role="group" aria-label="Trạng thái truyện">
          {Object.entries({'':'Tất cả',ongoing:'Đang ra',completed:'Hoàn thành'}).map(([key,label])=><button key={key} aria-pressed={status===key} onClick={()=>change({status:key})}>{label}</button>)}
          {canFilterPrivate&&<button aria-pressed={status==='private'} onClick={()=>change({status:status==='private'?'':'private',sort:'new'})}><LockKeyhole size={16}/>Riêng tư</button>}
        </div>
        <div className="filter-row" role="group" aria-label="Khám phá truyện">
          <button aria-pressed={status==='recent'} onClick={()=>change({status:status==='recent'?'':'recent',sort:'new'})}><Clock3 size={16}/>Mới cập nhật</button>
          <button aria-pressed={status==='picks'} onClick={()=>change({status:status==='picks'?'':'picks',sort:'new'})}><Star size={16}/>Đề cử</button>
          <button aria-pressed={status==='popular'} onClick={()=>change({status:status==='popular'?'':'popular',sort:'new'})}><TrendingUp size={16}/>Xem nhiều</button>
        </div>
      </div>
      {(genres.length>0||f.genre)&&<div className="cc-genres" role="group" aria-label="Lọc theo thể loại">
        <button aria-pressed={!f.genre} onClick={()=>change({genre:''})}><Tags size={16}/>Mọi thể loại</button>
        {genres.map(g=><button key={g} aria-pressed={f.genre===g} onClick={()=>change({genre:f.genre===g?'':g})}>{g}</button>)}
      </div>}
      {active&&<div className="cc-results"><span role="status">{catalog.length} truyện{status==='popular'?' · Theo tổng lượt xem':''}{f.genre?' · '+f.genre:''}</span><button className="text-button" onClick={clear}><X size={15}/>Đặt lại</button></div>}
      <div className={compact?'cc-grid cc-rows':'cc-grid'}>{catalog.slice(0,f.count).map((s:any)=>{
        const metadata=[s.writer?.trim(),s.genre?.trim()].filter(Boolean).join(' · ');
        const item=index.get(s.id),saved=savedIds.has(s.id);
        return <article key={s.id} className="cc-item">
          <a className="cc-book" href={storyPath(s)} onClick={e=>actions.link(e,storyPath(s))}><Cover story={s} lazy/></a>
          <div className="cc-item-body">
            <div className="cc-line"><StoryStatus status={s.status}/>{canFilterPrivate&&s.visibility==='private'&&<small>Riêng tư</small>}</div>
            <h3><a href={storyPath(s)} onClick={e=>actions.link(e,storyPath(s))}>{s.title}</a></h3>
            {metadata&&<p>{metadata}</p>}
            {status==='recent'?<small className="cc-recent"><Clock3 size={15}/>{updateLabel(item.audioUpdated)}</small>:item.updated>=since&&<small className="cc-recent"><Radio size={15}/>Tập mới · {new Date(item.updated).toLocaleDateString('vi-VN',{day:'numeric',month:'numeric',timeZone:'Asia/Ho_Chi_Minh'})}</small>}
            <Meta d={item}/>
            <div className="cc-item-actions"><button className="text-button" onClick={()=>item.trial?actions.sample(s):item.ep?actions.request(item.ep):actions.go(storyPath(s))}>
              <Headphones size={16}/>{item.resume?item.action:item.ep?.allowed?'Có thể nghe':item.ep||item.trial?item.action:'Xem truyện'}
            </button>
            <button className="icon-button" aria-label={(saved?'Bỏ lưu ':'Lưu ')+s.title} onClick={()=>actions.favorite(s)}><Bookmark fill={saved?'currentColor':'none'} size={18}/></button></div>
          </div>
        </article>
      })}</div>
      {catalog.length>f.count&&<button className="button secondary" onClick={()=>setFilters({...f,count:f.count+24})}>Xem thêm truyện</button>}
      {!catalog.length&&<div className="empty-state"><Search/><h3>Không tìm thấy truyện phù hợp</h3><button className="text-button" onClick={clear}>Xóa tìm kiếm và bộ lọc</button></div>}
    </section>}
  </>
}
