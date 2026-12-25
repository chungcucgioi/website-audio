'use client';
import UserDirectory from './user-directory';
import React,{useState} from 'react';
import {BookOpen,Users,Trash2,Search,RotateCcw} from 'lucide-react';
import StoryTransferPanel from './story-transfer-panel';
import GenresManager from './genres-manager';
import {Avatar} from './image-input';
import {Cover} from './covers';
import {api,matches} from './shared';
export default function AdminHub({data,reload,notify,tab,setModal}:{data:any,reload:()=>Promise<any>,notify:(s:string)=>void,tab:string,setModal:(m:any)=>void}){
 const [query,setQuery]=useState(''),[busy,setBusy]=useState('');
 async function restore(s:any){setBusy(s.id);try{await api('admin/trash/'+s.id,{});await reload();notify('Đã khôi phục truyện và các tập audio.')}catch(e:any){notify(e.message)}finally{setBusy('')}}
 async function restoreUser(person:any){
  setBusy(person.id);
  try {
   await api('admin/users/'+person.id+'/restore',{confirm:person.id});
   await reload();
   notify('Đã khôi phục tài khoản '+person.username+'. Người nghe có thể đăng nhập lại.');
  }catch(e:any){notify(e.message)}finally{setBusy('')}
 }
 const trashedUsers=data.trashedUsers||[];
 const foundUsers=trashedUsers.filter((x:any)=>matches(query,x.username,x.email,x.full_name,x.admin_alias));

 if(tab==='users')return <UserDirectory data={data} reload={reload} notify={notify} setModal={setModal}/>;
 const list=tab==='trash'?data.trash.filter((x:any)=>matches(query,x.title)):[];
 return <>
 {tab==='transfer'?<StoryTransferPanel reload={reload}/>:tab==='genres'?<section className="panel admin-panel"><GenresManager data={data} reload={reload} notify={notify}/></section>:<section className="panel admin-panel"><div className="section-heading"><div><p className="muted">{tab==='trash'?'Bạn có thể khôi phục hoặc xóa vĩnh viễn từng tài khoản và truyện.':list.length+' kết quả'}</p></div><label className="search-box"><Search size={16}/><input aria-label="Tìm truyện hoặc tài khoản trong Thùng Rác" placeholder="Tìm truyện, tên hoặc email…" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
 {tab==='trash'&&foundUsers.length>0&&<>
  <h3 className="trash-heading"><Users size={17}/>Tài khoản <span className="count-chip">{foundUsers.length}</span></h3>
  {foundUsers.map((person:any)=><div className="user-row" key={'user-'+person.id}>
   <Avatar person={{username:person.username}}/>
   <div className="row-grow"><strong>{person.admin_alias||person.full_name||person.username}</strong>
    <small>{person.username} · {person.email||'Chưa có email'}</small>
    <small>{person.archived_at<0?'Đang xóa vĩnh viễn · Chọn lại để hoàn tất':'Đã xóa ngày '+new Date(person.archived_at).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</small>
   </div>
   <div className="button-row user-actions trash-user-actions">
    {person.archived_at>0&&<button className="button secondary small" disabled={!!busy} aria-label={'Khôi phục tài khoản '+person.username} onClick={()=>restoreUser(person)}>
     <RotateCcw size={15}/>Khôi phục
    </button>}
    <button type="button" className="button secondary small danger" disabled={!!busy} aria-label={'Xóa vĩnh viễn tài khoản '+person.username} onClick={()=>setModal({type:'purgeUser',person})}>
     <Trash2 size={15}/>{person.archived_at<0?'Hoàn tất xóa':'Xóa vĩnh viễn'}
    </button>
   </div>
  </div>)}
 </>}
 {tab==='trash'&&list.length>0&&<h3 className="trash-heading"><BookOpen size={17}/>Truyện <span className="count-chip">{list.length}</span></h3>}
 {list.map((x:any)=><div className="table-row" key={x.id}><Cover story={x} small/><div className="row-grow"><strong>{x.title}</strong><small>{x.episode_count} tập {x.visibility&&<span className="pill admin-visibility">{x.visibility==='private'?'Riêng tư':'Công khai'}</span>}</small></div><div className="button-row"><button className="button secondary small" disabled={!!busy} onClick={()=>restore(x)}><RotateCcw size={15}/>Khôi phục</button><button className="icon-button danger" disabled={!!busy} aria-label={'Xóa vĩnh viễn '+x.title} onClick={()=>setModal({type:'purge',story:x})}><Trash2 size={18}/></button></div></div>)}
 {!list.length&&!(tab==='trash'&&foundUsers.length)&&<div className="empty-state"><Search size={28}/><h3>Chưa có kết quả</h3><p>{query?'Thử tìm bằng tên hoặc từ khóa khác.':tab==='trash'?'Thùng rác đang trống.':'Hãy thêm một bộ truyện mới.'}</p></div>}</section>}</>
}
