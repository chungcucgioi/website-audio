'use client';
import React, {useRef, useState} from 'react';
import {Download, Upload} from 'lucide-react';
import {archiveHeader, archiveStories, validateRecord} from '../lib/story-transfer';
import {requestJSON} from '../lib/request-json';

const endpoint = '/api/admin/story-transfer';

export default function StoryTransferPanel({reload}:{reload:()=>Promise<any>}) {
  const [file,setFile] = useState<File|null>(null), [update,setUpdate] = useState(false);
  const [busy,setBusy] = useState(false), [status,setStatus] = useState(''), [error,setError] = useState('');
  const lock = useRef(false);
  async function run(action:()=>Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(''); setStatus('');
    try { await action(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Không thể hoàn tất. Hãy thử lại.'); }
    finally { lock.current=false; setBusy(false); }
  }
  async function download() {
    const {ids} = await requestJSON(endpoint) as {ids:string[]};
    if (!ids.length) throw new Error('Chưa có truyện để xuất.');
    const parts: BlobPart[] = [JSON.stringify(archiveHeader(ids.length))+'\n'];
    for (const [i,id] of ids.entries()) {
      setStatus('Đang xuất truyện '+(i+1)+' / '+ids.length+'…');
      const row = await requestJSON(endpoint+'/'+encodeURIComponent(id), {}, {timeoutMs:90000});
      validateRecord(row);
      parts.push(new Blob([JSON.stringify(row),'\n']));
    }
    const url=URL.createObjectURL(new Blob(parts,{type:'application/x-ndjson'}));
    const link=document.createElement('a');
    link.href=url; link.download='nghe-audio-truyen-'+new Date().toISOString().slice(0,10)+'.jsonl';
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    setStatus('Đã xuất '+ids.length+' bộ truyện.');
  }
  async function restore() {
    if (!file) return;
    setStatus('Đang kiểm tra tệp…');
    let count=0, created=0, updated=0, skipped=0;
    for await (const _row of archiveStories(file)) count++;
    const summary=()=>created+' truyện mới · '+updated+' cập nhật · '+skipped+' bỏ qua';
    try {
      for await (const row of archiveStories(file)) {
        setStatus('Đang nhập '+(created+updated+skipped+1)+' / '+count+' · '+row.title);
        const result=await requestJSON(endpoint+(update?'?existing=update':''),{
          method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(row)
        },{timeoutMs:90000});
        if (result.result==='created') created++;
        else if (result.result==='updated') updated++;
        else if (result.result==='skipped') skipped++;
        else throw new Error('Máy chủ chưa xác nhận kết quả nhập.');
      }
      setStatus('Đã nhập xong. '+summary()+'.');
    } catch (err) { setStatus('Đã xử lý '+(created+updated+skipped)+' / '+count+' · '+summary()+'. Có thể nhập lại cùng tệp.'); throw err; }
    finally { if (created+updated) await reload(); }
  }
  return <section className="panel admin-panel story-transfer">
    <div><h2>Xuất Nhập Truyện</h2><p className="muted">Chuyển thông tin bộ truyện giữa hai web Nghe Audio. Tệp gồm các truyện trong thư viện, thể loại, thông tin truyện, chế độ hiển thị và bìa. Ảnh đã tải lên được đóng gói, ảnh dùng liên kết giữ nguyên URL. Audio và nội dung Chap được tải riêng.</p></div>
    <div className="transfer-actions"><section><h3>Xuất truyện</h3><p>Tệp bao gồm Tên Gốc và Tên Youtube. Chỉ chia sẻ với quản trị viên được phép.</p>
      <button className="button" disabled={busy} onClick={()=>run(download)}><Download size={17}/>Xuất tệp truyện</button></section>
    <section><h3>Nhập truyện</h3><label>Tệp truyện đã xuất<input type="file" accept=".jsonl,application/x-ndjson" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]||null);setError('');setStatus('')}}/></label>
      <label className="checkbox-row"><input type="checkbox" checked={update} disabled={busy} onChange={e=>setUpdate(e.target.checked)}/>Cập nhật thông tin và bìa của truyện trùng mã</label>
      <p>Mặc định bỏ qua truyện trùng mã. Truyện trong thùng rác luôn được bỏ qua.</p>
      <button className="button secondary" disabled={busy||!file} onClick={()=>run(restore)}><Upload size={17}/>Nhập tệp truyện</button></section></div>
    {status&&<p role="status">{status}</p>}{error&&<p className="form-error" role="alert">{error}</p>}
  </section>;
}
