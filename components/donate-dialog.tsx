'use client';

import React,{useState} from 'react';
import {Download,HandHeart,RefreshCw} from 'lucide-react';

type Props = {
  available?: boolean;
  admin: boolean;
  actions: { go: (path:string)=>void };
};

export function DonateDialog({available,admin,actions}:Props){
  const [state,setState]=useState<'loading'|'ready'|'error'>('loading');
  const [attempt,setAttempt]=useState(0);
  const qr='/api/donate/qr';
  return <div className="donate-dialog">
    <span className="donate-mark"><HandHeart size={24} aria-hidden="true"/></span>
    <h2>Ủng hộ Chung Cực Giới</h2>
    {available?<><p><strong>Các bạn có thể ủng hộ để giúp website có chi phí duy trì. Xin cảm ơn!</strong></p>
      {state==='error'?<div role="alert">
        <p>Chưa tải được mã QR. Vui lòng thử lại.</p>
        <button className="button secondary" onClick={()=>{setState('loading');setAttempt(n=>n+1)}}><RefreshCw size={16}/>Thử lại</button>
      </div>:<>
        <div className="vip-qr" aria-busy={state==='loading'}>
          {state==='loading'&&<span role="status">Đang tải mã QR…</span>}
          <img key={attempt} src={qr} width="248" height="248" alt="Mã QR ủng hộ Chung Cực Giới"
            onLoad={()=>setState('ready')} onError={()=>setState('error')}/>
        </div>
        {state==='ready'&&<a className="button secondary" download="Chung-Cuc-Gioi-Donate" href={qr}><Download size={17}/>Tải mã QR</a>}
      </>}
    </>:<>
      <p>Chung Cực Giới chưa có mã QR nhận ủng hộ. Cảm ơn bạn đã quan tâm!</p>
      {admin&&<button className="button secondary" onClick={()=>actions.go('/quan-tri/hoi-vien')}>Cập nhật QR hội viên</button>}
    </>}
  </div>;
}
