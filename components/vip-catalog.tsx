'use client';
import React,{useEffect,useRef,useState} from 'react';
import {Check,Copy,Crown,Download,Landmark,RefreshCw,ShieldCheck,Timer,Upload,X} from 'lucide-react';
import {requestJSON} from '../lib/request-json';
import {discountPercent,refundPolicy} from '../lib/vip-offer';
import {api} from './shared';

export const planTitle=(name:string)=>/^(?:VIP\s*[123]|Hội viên\s+\d+\s+ngày)$/i.test(name?.trim())?'Hội viên':name;
export const money=(n:number)=>n.toLocaleString('vi-VN')+' đ';
export const checkoutPath=(id:string)=>'/hoi-vien/thanh-toan/'+id;
const scopeNote='Các gói chỉ khác nhau về thời hạn. Hội viên nghe được mọi tập đã khóa trong các truyện có quyền xem.';
export function PlanPrice({original,amount}:{original:number,amount:number}){
  const discount=discountPercent(original,amount);
  return <div className="vip-price">
    {discount&&<del aria-label={'Giá gốc '+money(original)}>{money(original)}</del>}
    <strong>{money(amount)}</strong>
    {discount&&<b>Giảm {discount}</b>}
  </div>
}

function TierEditor({tier:p,index:i}:any){
  const [price,setPrice]=useState(String(p.price)),[sale,setSale]=useState(String(p.salePrice??''));
  const [required,setRequired]=useState(!!p.requireCode),[code,setCode]=useState<string>(p.code||'');
  const valid=Number(sale)>=1000&&Number(sale)<Number(price)&&Number.isInteger(Number(sale));
  function generate(){
    const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    setCode('VIP-'+Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>alphabet[n%32]).join(''));
  }
  return <fieldset><legend>VIP {i+1}</legend>
    <label>Tên gói<input name={'name'+i} required maxLength={60} defaultValue={p.name}/></label>
    <label>Giá gốc (đồng)<input name={'price'+i} type="number" required min={1000} max={10000000} value={price} onChange={e=>setPrice(e.target.value)}/></label>
    <label>Giảm giá còn (đồng)<input name={'sale'+i} type="number" min={1000} max={Math.max(1000,Number(price)-1)} required={required}
      placeholder="Để trống nếu không giảm" value={sale} onChange={e=>setSale(e.target.value)}/></label>
    <div aria-live="polite">{valid?<PlanPrice original={Number(price)} amount={Number(sale)}/>:sale?<small>Nhập từ 1.000 đồng và thấp hơn giá gốc.</small>:null}</div>
    <label><input name={'requireCode'+i} type="checkbox" checked={required} onChange={e=>setRequired(e.target.checked)}/> Yêu cầu mã giảm giá</label>
    {required?<><label>Mã giảm giá<input name={'code'+i} value={code} required autoComplete="off" maxLength={40} placeholder="VD. VIP30" pattern="[A-Za-z0-9_\\-]+" onChange={e=>setCode(e.target.value.toUpperCase())}/></label>
      <div className="vip-code-tools"><button type="button" className="button secondary small" onClick={generate}><RefreshCw size={16}/>Tạo mã</button>
        {code&&<button type="button" className="text-button" onClick={async e=>{
          const btn=e.currentTarget;try{await navigator.clipboard.writeText(code);btn.textContent='Đã sao chép';setTimeout(()=>btn.textContent='Sao chép',2000)}catch{btn.textContent='Hãy chọn và sao chép mã'}
        }}>Sao chép</button>}</div>
      <small>Chỉ giảm khi nhập đúng mã. Mã dùng nhiều lần, không phân biệt chữ hoa và chữ thường.</small></>:<small>{sale?'Tự giảm cho mọi người mua gói này.':'Thêm giá ưu đãi để mở giảm giá.'}</small>}
    <label>Thời hạn (ngày)<input name={'days'+i} type="number" required min={1} max={3650} defaultValue={p.days}/></label>
    <label>Quyền lợi · mỗi dòng một mục<textarea name={'scope'+i} rows={6} maxLength={1200} required defaultValue={p.scope}/></label>
    <label><input type="checkbox" name={'active'+i} defaultChecked={p.active}/> Hiển thị gói</label>
  </fieldset>;
}
function WebhookSettings({ready}:{ready:boolean}){
  const [origin,setOrigin]=useState('');
  useEffect(()=>setOrigin(location.origin),[]);
  return <fieldset className="vip-hook"><legend>Thông báo thanh toán SePay</legend>
    <dl><CopyRow label="Đường dẫn webhook trên tên miền hiện tại" value={origin+'/api/payments/bank/webhook'}/></dl>
    <small>{ready?'Máy chủ đã có khóa ký. Vẫn cần thử nhận thông báo từ SePay.':'Chưa có khóa SEPAY_BANK_WEBHOOK_SECRET. Hiện chỉ có thể duyệt thủ công.'}</small>
    <small>Khi đổi tên miền, mở lại trang này trên miền mới. Sao chép URL vào webhook tiền vào của SePay, chọn HMAC-SHA256 và kiểm thử trước khi ngừng dùng miền cũ.</small>
  </fieldset>
}

export function Catalog({data,actions:a,pending,renew}:any){
  const p=data.plan;
  if(!p)return null;
  const plans=p.plans||[p],admin=data.user?.role==='admin';
  const choose=(tier:any)=>{
    if(admin)return a.go('/quan-tri/hoi-vien');
    const intent={type:'confirmPlan',version:tier.version,renew};
    if(!tier.selling||data.user)a.modal(intent);
    else a.auth('login',intent);
  };
  return <div className="vip-store">
    <header><span className="vip-kicker"><Crown size={19}/>Hội viên</span>
      <h1>Chọn thời hạn hội viên</h1>
      <p>{scopeNote}</p>
      <p>{p.selling?p.sandbox?'Chế độ thử nghiệm. Không chuyển tiền thật.':'Thanh toán một lần. Khi gia hạn, thời gian còn lại của bạn được giữ nguyên.':
        p.draft?'Giá dự kiến. Các gói chưa mở bán.':'Tạm ngừng nhận đơn mới. Quyền nghe đã cấp vẫn được giữ.'}</p>
    </header>
    {pending&&<div className="vip-pending"><span>{pending.state==='review'?'Đơn đang được đối soát':'Bạn có đơn đang chờ thanh toán'} · {money(pending.amount)}</span>
      <button className="button small" onClick={()=>a.go(checkoutPath(pending.id))}>Xem đơn hàng</button></div>}
    <div className="vip-plans">
      {plans.map((tier:any)=><article key={tier.version} className="vip-plan">
        <header><h2><Crown size={21}/><span>{tier.days} ngày</span></h2>{planTitle(tier.name)!=="Hội viên"&&<div>{planTitle(tier.name)}</div>}
          <PlanPrice original={tier.listPrice??tier.price} amount={tier.price}/>
          {tier.requireCode&&<small>Nhập mã để giảm {discountPercent(tier.price,tier.salePrice)} còn {money(tier.salePrice)}</small>}
        </header>
        <ul>{tier.scope.split('\n').map((line:string,i:number)=><li key={i}><Check size={18}/>{line}</li>)}</ul>
        <button className="button" disabled={!!pending&&!admin} onClick={()=>choose(tier)}>
          {admin?'Chỉnh sửa gói':pending?'Đang có đơn':tier.selling&&renew?'Gia hạn gói':tier.selling?'Đăng ký gói':'Xem chi tiết'}
        </button>
      </article>)}
    </div>
    {!p.sandbox&&<details className="vip-policy"><summary>Chính sách hoàn tiền</summary><p className="vip-scope">{p.policy||refundPolicy}</p></details>}
  </div>;
}

export function CatalogEditor({config,available,onSave}:any){
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[preview,setPreview]=useState('');
  const [removeQr,setRemove]=useState(false),fileRef=useRef<HTMLInputElement>(null);
  const payee=config.payee;
  const [dynamic,setDynamic]=useState(!!payee.dynamic),[test,setTest]=useState(''),[testing,setTesting]=useState(false);
  useEffect(()=>()=>{if(test)URL.revokeObjectURL(test)},[test]);
  async function testQR(form:HTMLFormElement){
    const f=new FormData(form);
    setTesting(true);setTest('');setError('');
    try{
      const r=await fetch('/api/admin/membership/preview-qr',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({bank:f.get('bank'),account:f.get('account')}),signal:AbortSignal.timeout(12000)});
      if(!r.ok||!r.headers.get('Content-Type')?.startsWith('image/'))throw new Error();
      setTest(URL.createObjectURL(await r.blob()));
    }catch{setError('Không tạo được mã mẫu. Kiểm tra tên ngân hàng, số tài khoản và kết nối.')}
    finally{setTesting(false)}
  }
  const url=preview||(!removeQr&&payee.qr?'/api/admin/membership/qr?v='+config.revision:'');
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview)},[preview]);
  async function save(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy)return;
    const f=new FormData(e.currentTarget),enabled=f.has('enabled');
    const plans=config.plans.map((_:any,i:number)=>({name:f.get('name'+i),price:Number(f.get('price'+i)),
      salePrice:f.get('sale'+i)?Number(f.get('sale'+i)):null,requireCode:f.has('requireCode'+i),code:f.get('code'+i),days:Number(f.get('days'+i)),scope:f.get('scope'+i),active:f.has('active'+i)}));
    const settings={plans,policy:f.get('policy'),dynamic:f.has('dynamic'),revision:config.revision,bank:f.get('bank'),account:f.get('account'),holder:f.get('holder'),auto:f.has('auto'),enabled,removeQr,confirmed:f.has('confirmed'),reason:f.get('reason')};
    if(enabled&&!window.confirm('Lưu cấu hình nhận chuyển khoản vào '+settings.bank+' · '+settings.account+' cho các đơn mới?'))return;
    const body=new FormData();body.set('settings',JSON.stringify(settings));
    if(fileRef.current?.files?.[0])body.set('qr',fileRef.current.files[0]);
    setBusy(true);setError('');
    try{
      await requestJSON('/api/admin/membership/catalog',{method:'POST',body},{timeoutMs:45000});
      await onSave();
    }catch(e:any){setError(e.message)}finally{setBusy(false)}
  }
  return <details className="vip-editor" open={config.revision==='draft'}>
    <summary>Gói VIP và thanh toán QR</summary>
    <p>{scopeNote} Các dòng quyền lợi là nội dung giới thiệu, không đổi quyền nghe từng tập.</p>
    <form onSubmit={save}>
      <div className="vip-fields">
        {config.plans.map((p:any,i:number)=><TierEditor key={i} tier={p} index={i}/>)}
      </div>
      <fieldset className="vip-bank-editor"><legend><Landmark size={18}/> Tài khoản nhận tiền</legend>
        <div>
          <label>Ngân hàng<input name="bank" disabled={testing} onChange={()=>setTest('')} maxLength={80} defaultValue={payee.bank} placeholder="Tên ngân hàng theo SePay"/></label>
          <label>Chủ tài khoản<input name="holder" maxLength={100} defaultValue={payee.holder}/></label>
          <label>Số tài khoản<input name="account" disabled={testing} onChange={()=>setTest('')} maxLength={34} autoComplete="off" defaultValue={payee.account}/></label>
        </div>
        <div>
          {url&&<><img src={url} width="150" height="150" alt="Mã QR nhận tiền"/>
            <button type="button" className="text-button danger" onClick={()=>{
              if(!window.confirm('Gỡ ảnh QR khỏi Donate và các đơn hội viên mới?'))return;
              if(fileRef.current)fileRef.current.value='';setRemove(true);setPreview('');
            }}><X size={16}/>Gỡ ảnh QR</button></>}
          <label><span><Upload size={16}/> Ảnh QR ngân hàng</span>
            <input type="file" ref={fileRef} accept="image/png,image/jpeg,image/webp" onChange={ev=>{
              const f=ev.target.files?.[0];setError('');
              if(f&&f.size>2*1024*1024){ev.target.value='';setError('Ảnh QR tối đa 2 MB.');setPreview('');return}
              setPreview(f?URL.createObjectURL(f):'');if(f)setRemove(false);
            }}/>
          </label>
          <small>Ảnh QR này cũng hiển thị công khai khi bấm Donate trên trang truyện, kể cả khi tạm ngừng bán VIP. Dùng QR tĩnh không ghi sẵn số tiền hoặc nội dung. PNG, JPG, WebP tối đa 2 MB.</small>
        </div>
      </fieldset>
      <label><input type="checkbox" name="dynamic" checked={dynamic} disabled={testing} onChange={e=>{setDynamic(e.target.checked);setTest('')}}/> Tạo VietQR động theo từng đơn</label>
      <small>Khi bật, máy chủ gửi ngân hàng, số tài khoản nhận, số tiền và mã đơn đến vietqr.app của SePay để tạo ảnh. Nhập tên ngân hàng khớp trường gateway của SePay. Ảnh tải lên vẫn dùng cho Donate.</small>
      {dynamic&&<div className="vip-test-qr">
        <button className="button secondary small" type="button" disabled={testing||busy} onClick={e=>testQR(e.currentTarget.form!)}>{testing?'Đang tạo…':'Tạo QR để quét thử'}</button>
        {test&&<><img src={test} width={210} height={210} alt="QR mẫu 1.000 đồng, chỉ quét thử"/>
          <strong>Chỉ quét để đối chiếu, không xác nhận chuyển tiền.</strong>
          <small>Kiểm tra đúng người nhận, 1.000 đồng và nội dung CCGTEST. Mã mẫu không tạo đơn hay cấp VIP.</small></>}
      </div>}
      <WebhookSettings ready={config.webhookReady}/>
      <label><input type="checkbox" name="auto" disabled={!config.webhookReady&&!payee.auto} defaultChecked={payee.auto}/> Tự xác nhận qua SePay</label>
      <label>Chính sách hoàn tiền<textarea name="policy" required rows={6} minLength={5} maxLength={2000} defaultValue={config.policy||refundPolicy}/></label>
      <label><input type="checkbox" name="enabled" defaultChecked={config.enabled}/> Mở bán và nhận chuyển khoản thật</label>
      {!available&&<p>Cần phát hành ít nhất một tập audio đã khóa trong truyện công khai để nhận đơn.</p>}
      <label><input type="checkbox" name="confirmed"/> Tôi đã quét thử QR và kiểm tra đúng người nhận, giá, quyền lợi trước khi mở bán.</label>
      <label>Ghi chú thay đổi<input name="reason" required minLength={5} maxLength={300} placeholder="Nội dung lưu vào nhật ký"/></label>
      {error&&<p className="form-error" role="alert">{error}</p>}
      <button className="button" disabled={busy||testing}>{busy?'Đang lưu…':'Lưu gói và thanh toán'}</button>
    </form>
  </details>;
}

function CopyRow({label,value}:{label:string,value:string}){
  const [status,setStatus]=useState('');
  return <div className="vip-copy"><div><dt>{label}</dt><dd>{value}</dd></div>
    <button className="icon-button" aria-label={'Sao chép '+label.toLowerCase()} onClick={async()=>{
      try{await navigator.clipboard.writeText(value);setStatus('Đã sao chép')}catch{setStatus('Chọn dòng chữ để sao chép')}
    }}>{status==='Đã sao chép'?<Check size={18}/>:<Copy size={18}/>}</button>{status&&<small role="status">{status}</small>}
  </div>;
}

export function Transfer({order:o,policy,bank,actions:a,check,busy,error}:any){
  const [now,setNow]=useState(Date.now),[failure,setFailure]=useState(''),[stopping,setStopping]=useState(false);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[]);
  const left=Math.max(0,Math.ceil((o.expires-now)/1000));
  const due=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0');
  async function cancel(){
    if(!window.confirm('Hủy đơn '+o.id+'? Chỉ hủy nếu bạn chưa chuyển tiền.'))return;
    setStopping(true);
    try{await api('orders/'+o.id+'/cancel',{});a.go('/hoi-vien')}catch(e:any){setFailure(e.message)}finally{setStopping(false)}
  }
  return <div className="vip-checkout">
    <button className="text-button" onClick={()=>a.go('/hoi-vien')}>Quay lại Hội viên</button>
    <div className="vip-checkout-grid">
      <section className="panel">
        <h2>Thông tin đơn hàng</h2>
        <dl><dt>Mã đơn hàng</dt><dd>{o.id}</dd><dt>Gói hội viên</dt><dd>{planTitle(o.name)} · {o.days} ngày</dd>
          {o.label&&<><dt>Audio</dt><dd>{o.label}</dd></>}
          {o.listPrice>o.amount&&<><dt>Giá gốc</dt><dd><del>{money(o.listPrice)}</del> · Giảm {discountPercent(o.listPrice,o.amount)}</dd></>}
          <dt>Số tiền</dt><dd className="vip-amount">{money(o.amount)}</dd>
        </dl>
        <p className="vip-timer"><Timer size={18}/>{left?'Còn '+due+' để thanh toán':'Đã hết hạn thanh toán'}</p>
        <p>{bank?.auto?'Trang tự cập nhật khi nhận được xác nhận từ SePay.':'Quản trị viên kiểm tra sao kê trước khi cấp VIP.'}</p>
        <button className="button secondary" disabled={busy||stopping} onClick={check}><RefreshCw size={16}/>Kiểm tra trạng thái</button>
        <button className="text-button" onClick={()=>a.report(null,null,o.id)}>Liên hệ hỗ trợ</button>
        <details className="vip-policy"><summary>Chính sách hoàn tiền</summary><p className="vip-scope">{policy||refundPolicy}</p></details>
        {(failure||error)&&<p role="alert" className="form-error">{failure||error}</p>}
      </section>
      <section className="panel">
        {bank&&left>0?<><h1>Quét QR để thanh toán</h1>
          <p>{bank.dynamic?'QR đã điền sẵn số tiền và mã đơn. Đối chiếu thông tin trong ứng dụng ngân hàng trước khi xác nhận.':'Quét bằng ứng dụng ngân hàng. Nhập đúng số tiền và nội dung bên dưới.'}</p>
          <div className="vip-qr"><img src={bank.qr} alt="Mã QR chuyển khoản" width="220" height="220" onError={()=>setFailure('Không hiện được QR. Hãy kiểm tra lại với quản trị viên.')}/></div>
          <a className="text-button" download={'QR-'+o.id} href={bank.qr}><Download size={16}/>Tải mã QR</a>
          <h3><Landmark size={18}/>{bank.bank}</h3>
          <dl><dt>Chủ tài khoản</dt><dd>{bank.holder}</dd>
            <CopyRow label="Số tài khoản" value={bank.account}/>
            <CopyRow label="Số tiền (đồng)" value={String(o.amount)}/>
            <CopyRow label="Nội dung chuyển khoản" value={o.id}/>
          </dl>
          <p className="vip-note"><ShieldCheck size={18}/>Kiểm tra tên người nhận. Nếu đã chuyển tiền, vui lòng không chuyển lại.</p>
          <button className="text-button danger" disabled={busy||stopping} onClick={cancel}><X size={16}/>Hủy giao dịch</button></>:
          <><h2>Đơn không còn nhận thanh toán</h2><p>Nếu đã chuyển khoản, vui lòng giữ mã đơn và liên hệ hỗ trợ. Không chuyển lại.</p></>}
      </section>
    </div>
  </div>
}
