import {env} from 'cloudflare:workers';
import {commitCatalogChange} from './catalog-revision';

const activeListener = "SELECT id FROM users WHERE id=? AND role='user' AND archived_at IS NULL";
// Called only after checking the session and the admin role for /admin/* routes.
export async function accountAccess(req: Request, actor: any, ctx: any) {
  const {json,fail,str} = ctx;
  const path = new URL(req.url).pathname;
  const db = env.DB!;
  if (path === '/api/account' && req.method === 'DELETE') return fail('Chỉ quản trị viên có quyền xóa tài khoản.', 403);
  const manage = path.match(/^\/api\/admin\/users\/([^/]+)(\/restore|\/purge)?$/);
  const viewers = path.match(/^\/api\/admin\/stories\/([^/]+)\/viewers$/);
  const attention = path.match(/^\/api\/admin\/users\/([^/]+)\/attention$/);
  if (path === '/api/admin/grants') return fail('Quyền nghe được xác định theo gói hội viên.',410);
  if (!manage && !viewers && !attention) return null;
  if (actor.role !== 'admin') fail('Chỉ quản trị viên được thực hiện thao tác này.', 403);

  if (manage) {
    const id = manage[1];
    const restore = manage?.[2] === '/restore';
    if (req.method !== (restore ? 'POST' : 'DELETE')) fail('Phương thức không hợp lệ.', 405);
    const body = await req.json().catch(() => null) as any;
    if (body?.confirm !== id) fail('Vui lòng xác nhận đúng tài khoản.');
    const target = await db.prepare('SELECT role,archived_at,avatar_key FROM users WHERE id=?')
      .bind(id).first<{role:string, archived_at:number|null, avatar_key:string|null}>();
    if (!target) return fail('Không tìm thấy tài khoản.', 404);
    if (target.role !== 'user') fail('Không thể xóa tài khoản quản trị viên.', 403);
    if (manage?.[2] === '/purge') {
      // Bind confirmation to this trip to the trash. An older dialog cannot
      // purge a restored account, even if it has subsequently been trashed again.
      const stamp = body.archivedAt;
      if (!Number.isSafeInteger(stamp) || stamp <= 0) return fail('Thiếu xác nhận lần xóa tài khoản.');
      if (target.archived_at === null || Math.abs(target.archived_at) !== stamp)
        return fail('Tài khoản không còn trong Thùng Rác hoặc đã thay đổi. Hãy kiểm tra lại.', 409);

      const key = target.avatar_key;
      if (key) {
        // Negative archived_at reserves an irreversible purge across D1 and R2.
        // A retry can finish an interrupted deletion, but restore cannot race it.
        const [reserved] = await commitCatalogChange([db.prepare(
          "UPDATE users SET archived_at=? WHERE id=? AND role='user' AND archived_at IN (?,?) AND avatar_key=?"
        ).bind(-stamp, id, stamp, -stamp, key)]);
        if (!reserved.meta.changes) return fail('Tài khoản đã thay đổi. Hãy kiểm tra lại.', 409);
        if (key.startsWith('avatars/') && !await db.prepare(
          'SELECT 1 FROM users WHERE avatar_key=? AND id<>? LIMIT 1'
        ).bind(key,id).first()) {
          try { await env.BUCKET!.delete(key); }
          catch { return fail('Chưa xóa được ảnh đại diện. Hãy chọn Xóa vĩnh viễn lần nữa để hoàn tất.', 503); }
        }
      }
      // All account-owned records have ON DELETE CASCADE foreign keys to users.
      const [deleted] = await commitCatalogChange([db.prepare(
        "DELETE FROM users WHERE id=? AND role='user' AND archived_at=? AND avatar_key IS ?"
      ).bind(id, key ? -stamp : stamp, key)]);
      if (!deleted.meta.changes) return fail('Tài khoản đã thay đổi. Hãy kiểm tra lại.', 409);
      return json({ok:true});
    }
    if (restore) {
      if (!target.archived_at || target.archived_at < 0)
        return fail('Tài khoản không còn trong Thùng Rác hoặc đang bị xóa vĩnh viễn.',409);
      const [restored] = await commitCatalogChange([db.prepare(
        "UPDATE users SET archived_at=NULL WHERE id=? AND role='user' AND archived_at=?"
      ).bind(id, target.archived_at)]);
      if (!restored.meta.changes) fail('Tài khoản không còn trong Thùng Rác.', 409);
      return json({ok:true});
    }
    if (target.archived_at !== null) fail('Tài khoản đã ở trong Thùng Rác.', 409);
    const now = Date.now();
    const archived = "SELECT id FROM users WHERE id=? AND role='user' AND archived_at=?";
    const [removed] = await commitCatalogChange([
      db.prepare("UPDATE users SET archived_at=? WHERE id=? AND role='user' AND archived_at IS NULL").bind(now, id),
      db.prepare('DELETE FROM sessions WHERE user_id IN ('+archived+')').bind(id, now),
      db.prepare('DELETE FROM listening_presence WHERE user_id IN ('+archived+')').bind(id, now),
      // Fence old players without resetting the progress epoch to zero.
      db.prepare("UPDATE playback_ownership SET token='',epoch=epoch+1,sequence=0,updated=? WHERE user_id IN ("+archived+')')
        .bind(now, id, now)
    ]);
    if (!removed.meta.changes) fail('Tài khoản đã ở trong Thùng Rác.', 409);
    return json({ok:true});
  }

  if (req.method !== 'PUT') fail('Phương thức không hợp lệ.', 405);
  const b = await req.json() as any;
  if (attention) {
    if (typeof b.attention !== 'boolean') fail('Kiểm tra dấu chú ý.');
    const [change]=await commitCatalogChange([db.prepare(
      'UPDATE users SET attention=? WHERE id IN ('+activeListener+')'
    ).bind(+b.attention,attention[1])]);
    if (!change.meta.changes) fail('Không tìm thấy người nghe.',404);
    return json({ok:true});
  }
  const userId=str(b.userId), storyId=viewers![1];
  if (typeof b.allowed!=='boolean') fail('Quyền xem chưa hợp lệ.');
  const target=await db.prepare("SELECT id FROM users WHERE id=? AND role='user' AND archived_at IS NULL").bind(userId).first();
  if (!target) return fail('Không tìm thấy người nghe.',404);
  const visible="SELECT id FROM stories WHERE id=? AND archived=0 AND visibility='private'";
  // Recheck both records inside the write. Attention is an organizational flag, independent of viewing rights.
  const [changed]=await commitCatalogChange([b.allowed
    ? db.prepare("INSERT OR IGNORE INTO story_viewers(story_id,user_id,created) SELECT s.id,u.id,? FROM ("+visible+") s, ("+activeListener+") u")
        .bind(Date.now(),storyId,userId)
    : db.prepare("DELETE FROM story_viewers WHERE story_id IN ("+visible+") AND user_id IN ("+activeListener+")").bind(storyId,userId)]);
  if (!changed.meta.changes) {
    const row=await db.prepare('SELECT id FROM ('+visible+') WHERE EXISTS(SELECT 1 FROM story_viewers WHERE story_id=? AND user_id=?)=?')
      .bind(storyId,storyId,userId,+b.allowed).first();
    if(!row) return fail('Truyện hoặc tài khoản đã thay đổi. Hãy tải lại danh sách.',409);
  }
  return json({ok:true});
}
