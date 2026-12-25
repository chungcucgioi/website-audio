'use client';
import React,{useEffect,useRef,useState} from 'react';
import {Lock,LockOpen,Trash2} from 'lucide-react';
import {audioBatchSize,type AudioAction,type AudioTarget} from '../lib/audio-trash';
import {api} from './shared';

type Props={
  selection:{story:{id:string,title:string},action:AudioAction,targets:AudioTarget[],allSelected:boolean,hiddenCount:number};
  busy:boolean;
  setBusy:(busy:boolean)=>void;
  onMoved:(batch:AudioTarget[])=>void;
  reload:()=>Promise<unknown>;
  onCancel:()=>void;
  onDone:(message:string)=>void;
};

export default function BulkAudioDialog({selection,busy,setBusy,onMoved,reload,onCancel,onDone}:Props){
  const {story,action,targets,allSelected,hiddenCount}=selection;
  const permanent=action==='purge',unlock=action==='unlock',total=targets.length;
  const lock=action==='lock',access=lock||unlock;
  const scope=allSelected?(total===1?'1 tập':'tất cả '+total+' tập'):total+' tập đã chọn';
  const [ack,setAck]=useState(false),[completed,setCompleted]=useState(0),[error,setError]=useState('');
  const running=useRef(false),mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);

  async function applyBatch(){
    if(!total||busy||running.current||error||(permanent&&!ack))return;
    running.current=true;
    setBusy(true);
    let done=0;
    try{
      while(done<total&&mounted.current){
        const episodes=targets.slice(done,done+audioBatchSize[action]);
        const result=await api(access?'admin/audio-'+action:'admin/audio-trash',{
          storyId:story.id,action,confirm:action+':'+story.id,episodes
        },access?'PUT':'DELETE',{timeoutMs:60000});
        if(result.count!==episodes.length)throw new Error('Chưa xác nhận được số tập đã xử lý.');
        done+=result.count;
        if(action==='trash')onMoved(episodes);
        if(mounted.current)setCompleted(done);
      }
      await reload();
      if(mounted.current)onDone(access?(lock?'Đã khóa ':'Đã mở khóa ')+done+' tập audio.':permanent?
        'Đã xóa vĩnh viễn '+done+' tập audio.':
        'Đã chuyển '+done+' tập audio vào Tệp đã xóa.');
    }catch(e:any){
      const reason=e.status===408?'Máy chủ chưa phản hồi kịp.':e.message;
      if(mounted.current)setError(done===total?'Đã xử lý xong. Hãy tải lại trang để cập nhật danh sách.':
        'Đã xác nhận '+done+'/'+total+' tập. '+reason+' Kiểm tra lại danh sách trước khi tiếp tục.');
      if(done<total)await reload().catch(()=>{});
    }finally{
      running.current=false;
      setBusy(false);
    }
  }

  return <div className="bulk-audio-dialog">
    {access?<span className="modal-logo">{lock?<Lock size={26}/>:<LockOpen size={26}/>}</span>:<span className="modal-logo danger"><Trash2 size={26}/></span>}
    <span className="eyebrow">{permanent?'TỆP ĐÃ XÓA · AUDIO':'MỤC LỤC AUDIO'}</span>
    <h2>{lock?'Khóa '+total+' tập đang mở?':unlock?'Mở khóa '+total+' tập đang khóa?':permanent?'Xóa vĩnh viễn '+scope+'?':'Chuyển '+scope+' vào thùng rác?'}</h2>
    <p><strong>{story.title}</strong></p>
    <p>{lock?
      'Sau khi khóa, hội viên còn hạn và tài khoản được cấp quyền nghe riêng vẫn nghe được các tập đã phát hành nếu có quyền xem truyện.':unlock?
      'Các tài khoản đã đăng nhập có quyền xem truyện sẽ nghe được các tập này sau khi phát hành. Các tập được chọn sẽ không yêu cầu hội viên. Trạng thái phát hành và các tập đã mở vẫn giữ nguyên.':permanent?
      'Chỉ xóa audio trong thùng rác của truyện này, cùng tiến độ và quyền nghe riêng của các tập đó. Tệp nguồn còn dùng trong tập ghép khác sẽ được giữ lại.':
      (allSelected?'Toàn bộ tập audio của truyện trên mọi trang sẽ được chuyển vào thùng rác.':'Chỉ các tập bạn đã chọn sẽ được chuyển vào thùng rác.')+
      ' Bạn có thể khôi phục từng tập trong mục “Tệp đã xóa · Audio”.'}</p>
    {hiddenCount>0&&<p className="danger">Có {hiddenCount} tập nằm ngoài kết quả tìm kiếm.</p>}
    {permanent&&<label className="checkbox-row"><input type="checkbox" checked={ack}
      disabled={busy||!!error} onChange={e=>setAck(e.target.checked)}/>
      <span>Tôi hiểu rằng không thể khôi phục các tập này.</span></label>}
    {busy&&<div role="status" aria-live="polite">
      Đang xử lý {completed}/{total} tập…
      <progress aria-label="Tiến độ xử lý audio" value={completed} max={total}/>
    </div>}
    {error&&<p className="form-error" role="alert">{error}</p>}
    <div className="button-row modal-actions">
      <button className="button secondary" disabled={busy} onClick={onCancel}>{error?'Đóng':'Hủy'}</button>
      {!error&&<button className={access?'button':'button danger-button'} onClick={applyBatch} disabled={busy||(permanent&&!ack)}>
        {busy?'Đang xử lý…':lock?'Khóa '+total+' tập':unlock?'Mở khóa '+total+' tập':permanent?'Xóa vĩnh viễn '+total+' tập':'Chuyển '+total+' tập vào thùng rác'}
      </button>}
    </div>
  </div>;
}
