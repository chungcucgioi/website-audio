// One independently readable JSON record per line keeps large catalogues off the Worker heap.
export const archiveFormat = 'nghe-audio/stories';
export const maxCoverBytes = 8 * 1024 * 1024;
export const maxRecordBytes = 12 * 1024 * 1024;

export type StoryRecord = {
  original_title?: string, youtube_title?: string, recommended?: boolean,
  status?: 'ongoing' | 'completed', writer?: string, narrator?: string, synopsis?: string,
  id: string, title: string, genres: string[], realms: string,
  visibility: 'public' | 'private', color: string, art: number, created: number,
  coverUrl: string | null, cover: {mime: string, base64: string} | null
};

function invalid(message = 'Thông tin truyện trong tệp không hợp lệ.'): never {
  throw Object.assign(new Error(message), {status: 400});
}

export function coverMime(bytes: Uint8Array) {
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) return 'image/png';
  if (String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'image/webp';
  return '';
}

export function encodeCover(bytes: Uint8Array) {
  let base64 = '';
  for (let i = 0; i < bytes.length; i += 24576)
    base64 += btoa(String.fromCharCode(...bytes.subarray(i, i + 24576)));
  return {mime: coverMime(bytes), base64};
}

export function validateRecord(row: StoryRecord): Uint8Array<ArrayBuffer> | null {
  const short = (v: unknown, max: number) => typeof v === 'string' && !!v.trim() && v.length <= max;
  if (!row || !short(row.id, 100) || !/^[a-zA-Z0-9_-]+$/.test(row.id) ||
      !short(row.title, 160) || typeof row.realms !== 'string' || row.realms.length > 20000 ||
      !Array.isArray(row.genres) || !row.genres.length || row.genres.length > 30 ||
      row.genres.some(g => !short(g, 60) || g.includes(',')) ||
      !['private','public'].includes(row.visibility) || !short(row.color,7) || !/^#[\da-f]{6}$/i.test(row.color) ||
      !Number.isInteger(row.art) || row.art < 0 || row.art > 3 ||
      !Number.isSafeInteger(row.created) || row.created < 0) invalid();
  // Older admin archives may contain a discontinued status.
  if ((row as {status?:unknown}).status==='paused') row.status='ongoing';
  if (row.status !== undefined && !['ongoing','completed'].includes(row.status)) invalid();
  if (row.recommended!==undefined && typeof row.recommended!=='boolean') invalid();
  for (const title of [row.original_title,row.youtube_title]) {
    if(title!==undefined&&(typeof title!=='string'||title.length>300)) invalid();
  }
  for (const key of ['writer','narrator','synopsis'] as const) {
    const value=row[key];
    if (value !== undefined && (typeof value !== 'string' || value.length > (key==='synopsis' ? 6000 : 160))) invalid();
  }
  if (row.coverUrl !== null) {
    let url: URL;
    try { url = new URL(row.coverUrl); } catch { invalid(); }
    if (typeof row.coverUrl !== 'string' || row.coverUrl.length > 2048 || url.protocol !== 'https:' || url.username || url.password) invalid();
  }
  if (row.cover === null) return null;
  if (!row.cover || row.coverUrl !== null || typeof row.cover.base64 !== 'string' ||
      !row.cover.base64.length || row.cover.base64.length > 4 * Math.ceil(maxCoverBytes / 3)) invalid();
  let raw: string;
  try { raw = atob(row.cover.base64); } catch { invalid('Dữ liệu ảnh bìa bị hỏng.'); }
  if (!raw.length || raw.length > maxCoverBytes) invalid();
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = raw.charCodeAt(i);
  if (!coverMime(bytes) || coverMime(bytes) !== row.cover.mime) invalid('Định dạng ảnh bìa không khớp.');
  return bytes;
}

export function archiveHeader(count: number) {
  return {format: archiveFormat, version: 1, count};
}

export async function* archiveStories(file: Blob): AsyncGenerator<StoryRecord> {
  let declared: number | undefined, pending: string[] = [], length = 0;
  const ids = new Set<string>();
  function parse(line: string): StoryRecord | undefined {
    let row;
    try { row = JSON.parse(line); } catch { invalid('Tệp truyện có dòng JSON không hợp lệ.'); }
    if (declared === undefined) {
      if (row?.format !== archiveFormat || row.version !== 1 || !Number.isSafeInteger(row.count) || row.count < 0)
        invalid('Hãy chọn tệp đã xuất từ tab Xuất Nhập Truyện (phiên bản 1).');
      declared = row.count;
      return;
    }
    validateRecord(row);
    if (ids.has(row.id) || ids.size >= declared) invalid('Tệp có mã truyện trùng hoặc thừa truyện.');
    ids.add(row.id);
    return row;
  }
  const reader = file.stream().getReader(), decoder = new TextDecoder('utf-8', {fatal:true});
  try {
    for (;;) {
      const {value, done} = await reader.read();
      const lines = decoder.decode(value, {stream: !done}).split('\n');
      for (const [i,fragment] of lines.entries()) {
        length += fragment.length;
        if (length > maxRecordBytes) invalid();
        pending.push(fragment);
        if (i < lines.length-1 || (done && length)) {
          const row = parse(pending.join(''));
          pending = []; length = 0;
          if (row) yield row;
        }
      }
      if (done) break;
    }
    if (declared !== ids.size) invalid('Tệp chưa đầy đủ. Hãy xuất lại từ web nguồn.');
  } finally { await reader.cancel(); reader.releaseLock(); }
}
