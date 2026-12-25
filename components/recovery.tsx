import {useState} from 'react';
import {api} from './shared';

export function Recovery({issue,back,done}:{issue:boolean,back:()=>void,done:()=>void}){
  const [code,setCode]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    setBusy(true);setError('');
    try{
      const values=Object.fromEntries(new FormData(event.currentTarget));
      if(!issue&&values.password!==values.confirm)throw new Error('Mật khẩu nhập lại chưa khớp.');
      const result=await api('recovery/'+(issue?'issue':'redeem'),issue?{current:values.current}:{code:values.code,password:values.password});
      if(issue)setCode(result.code);else done();
    }catch(e:any){setError(e.message)}finally{setBusy(false)}
  }
  return <>
    <h2>{issue?'Mã dự phòng':'Đặt lại mật khẩu bằng mã dự phòng'}</h2>
    <p>{code?'Lưu mã này ở nơi an toàn trước khi đóng. Mã chỉ hiện một lần. Ai có mã đều có thể đặt lại mật khẩu.':issue?'Xác nhận mật khẩu để tạo mã dùng một lần. Mã cũ sẽ hết hiệu lực ngay khi tạo mã mới.':'Dùng mã bạn đã lưu từ hồ sơ. Khi đổi mật khẩu, mọi thiết bị sẽ đăng xuất.'}</p>
    {code?<textarea readOnly aria-label="Mã dự phòng" rows={4} value={code} onFocus={e=>e.target.select()}/>:<form className="stack-form" onSubmit={submit}>
      {issue?<label>Mật khẩu hiện tại<input type="password" required autoComplete="current-password" name="current" maxLength={128}/></label>:<>
        <label>Mã dự phòng<input name="code" type="password" required autoComplete="off" minLength={64} maxLength={64}/></label>
        <label>Mật khẩu mới<input name="password" type="password" required autoComplete="new-password" minLength={12} maxLength={128}/></label>
        <label>Nhập lại mật khẩu<input name="confirm" type="password" required autoComplete="new-password" minLength={12} maxLength={128}/></label>
      </>}
      {error&&<p role="alert" className="form-error">{error}</p>}
      <button disabled={busy} type="submit" className="button full">{issue?'Tạo mã mới':'Đổi mật khẩu'}</button>
    </form>}
    <button className="text-button" disabled={busy} onClick={back}>{code?'Đã lưu mã':'Quay lại'}</button>
  </>;
}
