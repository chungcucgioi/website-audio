'use client';
import React,{useEffect,useState} from 'react';
import {Search,Star,Users,Crown,ChevronDown,Trash2,Headphones} from 'lucide-react';
import {Avatar} from './image-input';
import {useListeningAdmin,ListeningStatus} from './listening-admin';
import AdminAlias from './admin-alias';
import {api,matches} from './shared';

const pageSize=25;
const date=(n:number)=>new Date(n).toLocaleDateString('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Asia/Ho_Chi_Minh'});
export default function UserDirectory({data,reload,notify,setModal}:any){
  const [watch,setWatch]=useState(false),[query,search]=useState(''),[filter,select]=useState('all');
  const [order,sort]=useState('new'),[page,setPage]=useState(0),[pending,setPending]=useState('');
  const [expanded,expand]=useState(''),[now,tick]=useState(()=>Date.now());
  useEffect(()=>{const t=setInterval(()=>tick(Date.now()),30000);return()=>clearInterval(t)},[]);
  const listening=useListeningAdmin(true);
  const activeIds=new Set(listening.items.filter(i=>i.playing).map(i=>i.user_id));
  const marked=data.people.filter((p:any)=>!!p.attention).length;
  const active=(p:any)=>p.role==='user'&&!!p.isMember&&p.memberUntil>now;
  const expiring=(p:any)=>active(p)&&p.memberUntil<=now+7*86400000;
  const users=data.people.filter((p:any)=>{
    if(!!p.attention!==watch||!matches(query,p.full_name,p.username,p.admin_alias,p.email))return false;
    if(filter==='all')return true;
    if(filter==='listening')return activeIds.has(p.id);
    if(p.role!=='user')return false;
    if(filter==='vip')return active(p);
    if(filter==='soon')return expiring(p);
    if(filter==='expired')return !!p.memberUntil&&p.memberUntil<=now;
    if(filter==='free')return !active(p);
    return active(p)&&p.vipTier===Number(filter);
  }).sort((a:any,b:any)=>{
    if(order==='name')return (a.admin_alias||a.full_name||a.username).localeCompare(b.admin_alias||b.full_name||b.username,'vi');
    if(order==='expiry')return (active(a)?a.memberUntil:Infinity)-(active(b)?b.memberUntil:Infinity)||b.created-a.created;
    return order==='old'?a.created-b.created:b.created-a.created;
  });
  const pages=Math.max(1,Math.ceil(users.length/pageSize)),current=Math.min(page,pages-1);
  const visible=users.slice(current*pageSize,(current+1)*pageSize);
  function reset(){setPage(0);expand('')}
  function switchGroup(next:boolean){
    if(next===watch)return;
    setWatch(next);search('');select('all');reset();
  }
  async function mark(p:any){
    if(pending)return;
    setPending(p.id);
    try{
      await api('admin/users/'+p.id+'/attention',{attention:!p.attention},'PUT');
      await reload();expand('');
      notify('Đã chuyển '+p.username+' sang '+(p.attention?'Mọi người':'Chú ý')+'.');
    }catch(e:any){notify(e.message)}finally{setPending('')}
  }
  return <section className="panel user-book" aria-label="Danh sách người dùng">
    <div className="user-groups" role="group" aria-label="Nhóm người dùng">
      <button aria-pressed={!watch} aria-label="Mọi người" onClick={()=>switchGroup(false)}><Users size={18}/>Mọi người <span>{data.people.length-marked}</span></button>
      <button aria-pressed={watch} aria-label="Chú ý" onClick={()=>switchGroup(true)}><Star size={18} fill={watch?'currentColor':'none'}/>Chú ý <span>{marked}</span></button>
    </div>
    <div className="user-tools">
      <label><Search size={18}/><input type="search" aria-label="Tìm người dùng" placeholder="Tìm tên, email hoặc tên ghi nhớ…" value={query} onChange={e=>{search(e.target.value);reset()}}/></label>
      <select aria-label="Lọc người dùng" value={filter} onChange={e=>{select(e.target.value);reset()}}>
        <option value="all">Tất cả trạng thái</option><option value="vip">VIP còn hạn</option>
        {[1,2,3].map(n=><option key={n} value={n}>VIP {n}</option>)}
        <option value="soon">Hết hạn trong 7 ngày</option><option value="expired">Đã hết hạn</option>
        <option value="free">Miễn phí</option><option value="listening">Đang nghe</option>
      </select>
      <select aria-label="Sắp xếp người dùng" value={order} onChange={e=>{sort(e.target.value);reset()}}>
        <option value="new">Mới tham gia</option><option value="old">Cũ nhất</option>
        <option value="name">Tên A – Z</option><option value="expiry">Sắp hết hạn</option>
      </select>
    </div>
    {listening.error&&<p className="form-error" role="alert">{listening.error}</p>}
    <div className="user-grid user-columns" aria-hidden="true"><span>Tài khoản</span><span>Hội viên</span><span>Ngày tham gia</span><span>Thao tác</span></div>
    {visible.map((p:any)=>{
      const admin=p.role==='admin',isVip=active(p),open=expanded===p.id;
      const alias=p.admin_alias||p.full_name||p.username;
      const status=admin?'Quản trị viên':isVip?p.vipTier?'VIP '+p.vipTier:'Hội viên':p.memberUntil?'Đã hết hạn':'Miễn phí';
      const title=p.attention?'Bỏ chú ý':'Đánh dấu chú ý';
      return <article className="user-item" key={p.id}>
        <div className="user-grid">
          <div className="user-identity">
            <Avatar person={p}/>
            <div><strong>{alias}</strong>{activeIds.has(p.id)&&<Headphones size={15} aria-label="Đang nghe"/>}
              <small>{p.email||'@'+p.username}</small></div>
          </div>
          <div className="user-status">
            <span className={isVip?'is-vip':admin?'is-admin':''}>{isVip&&<Crown size={14}/>}{status}</span>
            {!!p.memberUntil&&<small className={expiring(p)?'expires-soon':''}>{expiring(p)?'Còn '+Math.ceil((p.memberUntil-now)/86400000)+' ngày · ':isVip?'Đến ':''}{date(p.memberUntil)}</small>}
          </div>
          <span className="user-joined">{p.created?date(p.created):'—'}</span>
          <div className="user-ops">
            {!admin&&<>
              <button disabled={!!pending} title={title} aria-label={title+' cho '+p.username} aria-pressed={!!p.attention}
                className="icon-button user-star" onClick={()=>mark(p)}><Star size={19} fill={p.attention?'currentColor':'none'}/></button>
              <button className="button small secondary vip-open" disabled={pending===p.id}
                onClick={()=>setModal({type:'manualVip',person:p})}><Crown size={16}/>{isVip?'Quản lý VIP':'Cấp VIP'}</button>
            </>}
            <button className="icon-button" aria-label={'Chi tiết '+p.username} aria-expanded={open} onClick={()=>expand(open?'':p.id)}>
              <ChevronDown size={19} style={{transform:open?'rotate(180deg)':undefined}}/>
            </button>
          </div>
        </div>
        {open&&<div className="user-extra">
          <div><strong>{p.full_name||p.username}</strong> · @{p.username}{!!p.created&&' · Tham gia '+date(p.created)}
            <ListeningStatus items={listening.items} userId={p.id}/>
          </div>
          <AdminAlias person={p} reload={reload} notify={notify}/>
          {!admin&&<button className="text-button danger" aria-label={'Xóa tài khoản '+p.username} onClick={()=>setModal({type:'trashUser',person:p})}><Trash2 size={15}/>Chuyển vào thùng rác</button>}
        </div>}
      </article>
    })}
    {!users.length&&<div className="empty-state">
      {query||filter!=='all'?<><Search size={26}/><h3>Không có kết quả</h3>
        <button className="text-button" onClick={()=>{search('');select('all');reset()}}>Xóa bộ lọc</button></>:
        watch?<><Star size={28}/><h3>Chưa có tài khoản chú ý</h3><p>Bấm ngôi sao cạnh tài khoản trong Mọi người để chuyển sang đây.</p></>:<h3>Chưa có tài khoản trong nhóm này</h3>}
    </div>}
    <footer className="user-foot">
      <span role="status">{users.length} tài khoản</span>
      {pages>1&&<div><button className="text-button" disabled={!current} onClick={()=>setPage(current-1)}>Trước</button>
        {current+1} / {pages}<button className="text-button" disabled={current+1===pages} onClick={()=>setPage(current+1)}>Sau</button></div>}
      <span><Star size={14}/>{watch?'Bấm sao để chuyển về Mọi người':'Bấm sao để chuyển sang Chú ý'}</span>
    </footer>
  </section>
}
