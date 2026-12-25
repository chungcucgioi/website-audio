import {env} from 'cloudflare:workers';
import {encodeCover, maxCoverBytes, maxRecordBytes, validateRecord, type StoryRecord} from './story-transfer';

export async function storyTransferRoute(req: Request, ctx: any) {
  const url = new URL(req.url), path = url.pathname.split('/');
  if (path[1] !== 'api' || path[2] !== 'admin' || path[3] !== 'story-transfer') return null;
  const {required, fail, json, genreKey} = ctx;
  await required(req, true);
  const db = env.DB!, bucket = env.BUCKET!;
  if (req.method === 'GET' && path.length === 4) {
    const result = await db.prepare('SELECT id FROM stories WHERE archived=0 ORDER BY created,id').all<{id:string}>();
    return json({ids:result.results.map(r => r.id)});
  }
  if (req.method === 'GET' && path.length === 5) {
    const row = await db.prepare('SELECT id,title,genre,realms,status,writer,narrator,synopsis,original_title,youtube_title,recommended,visibility,color,art,created,cover_key,cover_url FROM stories WHERE id=? AND archived=0').bind(path[4]).first<any>();
    if (!row) return fail('Truyện đã thay đổi. Hãy xuất lại danh mục.', 409);
    let cover = null;
    if (row.cover_key) {
      const obj = await bucket.get(row.cover_key);
      if (!obj || obj.size > maxCoverBytes) return fail('Không đọc được ảnh bìa của ' + row.title, 409);
      cover = encodeCover(new Uint8Array(await obj.arrayBuffer()));
      if (!cover.mime) return fail('Ảnh bìa không hợp lệ trong ' + row.title, 409);
    }
    if(row.status!=='completed')row.status='ongoing';
    const internal=row.original_title||row.youtube_title||row.recommended?
      {original_title:row.original_title||'',youtube_title:row.youtube_title||'',recommended:!!row.recommended}:{};
    const extra=row.status==='ongoing'&&!row.writer&&!row.narrator&&!row.synopsis?{}:
      {status:row.status,writer:row.writer||'',narrator:row.narrator||'',synopsis:row.synopsis||''};
    return json({...internal,...extra,id:row.id,title:row.title,genres:row.genre.split(',').map((g:string)=>g.trim()),realms:row.realms,
      visibility:row.visibility,color:row.color,art:row.art,created:row.created,coverUrl:cover?null:row.cover_url,cover});
  }
  if (req.method !== 'POST' || path.length !== 4) return fail('Không tìm thấy chức năng.', 404);
  const reader = req.body?.getReader();
  if (!reader) return fail('Thiếu dữ liệu truyện.');
  let received = 0;
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    received += value.length;
    if (received > maxRecordBytes) { await reader.cancel(); return fail('Dữ liệu truyện quá lớn.', 413); }
    chunks.push(value as Uint8Array<ArrayBuffer>);
  }
  let row: StoryRecord;
  try { row = JSON.parse(await new Blob(chunks).text()); } catch { return fail('Dữ liệu JSON không hợp lệ.'); }
  const bytes = validateRecord(row);
  const old = await db.prepare('SELECT updated,archived,cover_key,status,writer,narrator,synopsis,original_title,youtube_title,recommended FROM stories WHERE id=?').bind(row.id).first<any>();
  if (old && (old.archived || url.searchParams.get('existing') !== 'update')) return json({result:'skipped'});
  const key = bytes ? 'covers/' + crypto.randomUUID() : null;
  if (key && bytes) await bucket.put(key, bytes, {httpMetadata:{contentType:row.cover!.mime}});
  const names = new Map(row.genres.map(name => [genreKey(name), name.trim()]));
  const keys = JSON.stringify([...names.keys()]);
  // Resolve the destination's spelling of each genre in the same transaction as the story.
  const genre = "(SELECT group_concat(name, ', ') FROM (SELECT g.name FROM json_each(?) j JOIN genres g ON g.key=j.value ORDER BY CAST(j.key AS INTEGER)))";
  const stamp = Math.max(Date.now(), (old?.updated || 0) + 1);
  const args = [row.status??(old?.status==='completed'?'completed':'ongoing'),row.writer??old?.writer??null,row.narrator??old?.narrator??null,row.synopsis??old?.synopsis??null,
    row.original_title??old?.original_title??null,row.youtube_title??old?.youtube_title??null,
    Number(row.recommended??old?.recommended??false),row.title,keys,row.realms,row.visibility,row.color,row.art,row.coverUrl,key,stamp];
  const write = old
    ? db.prepare('UPDATE stories SET status=?,writer=?,narrator=?,synopsis=?,original_title=?,youtube_title=?,recommended=?,title=?,genre='+genre+',realms=?,visibility=?,color=?,art=?,cover_url=?,cover_key=?,updated=? WHERE id=? AND archived=0 AND updated=? AND cover_key IS ?').bind(...args,row.id,old.updated,old.cover_key)
    : db.prepare("INSERT INTO stories(status,writer,narrator,synopsis,original_title,youtube_title,recommended,title,genre,realms,visibility,color,art,cover_url,cover_key,updated,id,created,author,description) VALUES(?,?,?,?,?,?,?,?,"+genre+",?,?,?,?,?,?,?,?,?,'','') ON CONFLICT(id) DO NOTHING").bind(...args,row.id,row.created);
  try {
    const results = await db.batch([...Array.from(names, ([k,v])=>db.prepare('INSERT OR IGNORE INTO genres(key,name) VALUES(?,?)').bind(k,v)),write]);
    if (!results.at(-1)?.meta.changes) {
      if (key) await bucket.delete(key);
      if (old) return fail('Truyện vừa thay đổi. Hãy nhập lại.',409);
      return json({result:'skipped'});
    }
  } catch (err) {
    // A failed response can follow a committed transaction. Check ownership before cleanup.
    if (key && !await db.prepare('SELECT id FROM stories WHERE cover_key=?').bind(key).first()) await bucket.delete(key);
    throw err;
  }
  if (old?.cover_key) await bucket.delete(old.cover_key);
  return json({result:old?'updated':'created'});
}
