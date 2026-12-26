import currentWorker from './index';
import { ensureInitialAdmin } from '../lib/initial-admin';

// Separate entry point for an explicitly commissioned, empty site.
// Restored installations continue to use standalone.ts and migrationTargetGate.
type FreshEnv = Cloudflare.Env & { NGHE_INIT_ADMIN_V1?: string };
export default {
  async fetch(request: Request, env: FreshEnv, ctx: Parameters<typeof currentWorker.fetch>[2]) {
    const db = env.DB;
    const state = await db?.prepare(`
      SELECT value AS phase, EXISTS(
        SELECT 1 FROM users WHERE id='administrator' AND role='admin'
          AND archived_at IS NULL AND password_set=1 AND length(password)=97
      ) AS owner_ok
      FROM app_meta WHERE key='nghe_fresh_v1'
        AND NOT EXISTS (SELECT 1 FROM app_meta WHERE key='migration_verified')
    `).first<{phase: number, owner_ok: number}>().catch(() => null);
    if (state?.phase === 1 && state.owner_ok === 1) {
      return currentWorker.fetch(request, env, ctx);
    }
    // No input from an Internet client can supply the owner account or password.
    if (db && state?.phase === 0 && !state.owner_ok && env.NGHE_INIT_ADMIN_V1 &&
        request.method === 'GET' && new URL(request.url).pathname === '/api/state' &&
        !(await db.prepare('SELECT 1 FROM users LIMIT 1').first())) {
      await ensureInitialAdmin(db, env.NGHE_INIT_ADMIN_V1);
    }
    return Response.json({error: 'Đang khởi tạo website mới.'}, {
      status: 503, headers: {'Cache-Control':'no-store','Retry-After':'15','X-Nghe-Init':'pending-v1'}
    });
  }
};
