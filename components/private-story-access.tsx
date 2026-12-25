'use client';
import React,{useState} from 'react';
import {ShieldCheck,Search,Eye,UserPlus,UserMinus,Loader2,Star} from 'lucide-react';
import {api,matches} from './shared';
import {Avatar} from './image-input';
export default function PrivateStoryAccess({story,data,reload,notify}:{story:any,data:any,reload:()=>Promise<any>,notify:(s:string)=>void}){
 const [query,setQuery]=useState(''),[busy,setBusy]=useState(''),[error,setError]=useState('');
 const [scope,choose]=useState('all'),[limit,show]=useState(25);
 const permitted=new Set((data.storyViewers||[]).filter((v:any)=>v.story_id===story.id).map((v:any)=>v.user_id));
 async function toggle(u:any){
   setBusy(u.id);setError('');
   try{
     await api('admin/stories/'+story.id+'/viewers',{userId:u.id,allowed:!permitted.has(u.id)},'PUT');
     await reload();notify((permitted.has(u.id)?'Đã thu hồi quyền xem của ':'Đã cấp quyền xem cho ')+u.username+'.');
   }catch(e:any){setError(e.message)}finally{setBusy('')}
 }
 const people=data.people.filter((u:any)=>u.role==='user'&&(scope==='all'||(scope==='allowed'?permitted.has(u.id):u.attention))
   &&matches(query,u.admin_alias,u.full_name,u.username,u.email)).sort((a:any,b:any)=>
     Number(permitted.has(b.id))-Number(permitted.has(a.id))||Number(!!b.attention)-Number(!!a.attention));
 return <details className="panel private-access-panel">
  <summary><ShieldCheck size={20}/><span>Quyền xem truyện riêng tư</span><small>{permitted.size} người được xem</small></summary>
  <div className="private-access-content">
    <p>Quyền này chỉ áp dụng cho “{story.title}”. Người được thêm có thể nghe các tập đã mở. Hội viên còn hạn nghe được cả các tập đã khóa.</p>
    <div className="section-heading">
      <label className="search-box"><Search size={16}/><input aria-label="Tìm người được xem truyện" placeholder="Tìm tên hoặc email…" value={query} onChange={e=>{setQuery(e.target.value);show(25)}}/></label>
      <select aria-label="Lọc quyền xem" value={scope} onChange={e=>{choose(e.target.value);show(25)}}>
        <option value="all">Tất cả người nghe</option><option value="allowed">Đã cấp quyền</option><option value="marked">Chú ý</option>
      </select>
    </div>
    {error&&<p className="form-error" role="alert">{error}</p>}
    <div className="private-viewers-list">
      {people.slice(0,limit).map((u:any)=><div className="user-row" key={u.id}>
        <Avatar person={u}/><div className="row-grow"><strong>{u.admin_alias||u.full_name||u.username} {!!u.attention&&<Star size={14} aria-label="Chú ý"/>}</strong>
        <small>@{u.username}{u.email?' · '+u.email:''}</small></div>
        {permitted.has(u.id)&&<span className="pill"><Eye size={12}/>Được xem</span>}
        <button className={'button small '+(permitted.has(u.id)?'secondary':'')} disabled={!!busy} onClick={()=>toggle(u)}>
          {busy===u.id?<Loader2 className="spin" size={14}/>:permitted.has(u.id)?<UserMinus size={14}/>:<UserPlus size={14}/>}
          {permitted.has(u.id)?'Thu hồi':'Thêm quyền xem'}</button>
      </div>)}
      {!people.length&&<div className="empty-state"><h3>Không có người dùng phù hợp</h3></div>}
      {limit<people.length&&<button className="text-button" onClick={()=>show(n=>n+25)}>Xem thêm người nghe</button>}
    </div>
  </div>
 </details>
}
