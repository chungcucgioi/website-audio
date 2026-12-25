'use client';
import React,{useState} from 'react';
import {Check,Loader2} from 'lucide-react';
import {api} from './shared';
export function EpisodeEditor({episode,reload,onSave}:{episode:any,reload:()=>Promise<any>,onSave:()=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 return <><span className="eyebrow">THÔNG TIN TẬP AUDIO</span><h2>Chỉnh sửa tập</h2><form onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');const f:any=Object.fromEntries(new FormData(e.currentTarget));f.number=Number(f.number);f.duration=Number(f.duration);try{await api('admin/episodes/'+episode.id,f,'PUT');await reload();onSave()}catch(e:any){setError(e.message)}finally{setBusy(false)}}}><label>Tên tập<input name="title" defaultValue={episode.title} required maxLength={255}/></label><div className="form-columns"><label>Số tập<input name="number" type="number" defaultValue={episode.number} min={1} max={100000} required/></label><label>Thời lượng (giây)<input name="duration" type="number" step="0.01" defaultValue={episode.duration} min={0} max={31536000} readOnly={!!episode.segments?.length}/></label></div><p className="form-hint">Số tập dùng để sắp xếp bé đến lớn. Tên dạng “Tập 1 (2820 - 2828)” tự rút gọn thành “Tập 1”.</p>{error&&<p className="form-error" role="alert">{error}</p>}<button className="button full" disabled={busy}>{busy?<Loader2 className="spin" size={16}/>:<Check size={16}/>}Lưu thông tin tập</button></form></>
}
