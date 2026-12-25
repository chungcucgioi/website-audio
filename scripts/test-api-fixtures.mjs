// Isolated Miniflare test support. This module is never imported by the Worker.
import { Miniflare } from 'miniflare';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

export async function applyApiMigrations(db) {
  for (const name of (await fs.readdir('drizzle')).filter(n => n.endsWith('.sql')).sort()) {
    const sql = await fs.readFile('drizzle/' + name, 'utf8');
    for (const statement of sql.split('--> statement-breakpoint'))
      if (statement.trim()) await db.prepare(statement).run();
  }
}

// Historical regression cases deliberately use these records. A fresh website
// does not insert them, generate sample content, or ship a usable password.
export async function seedApiFixtures(db, testHash) {
  const now = Date.now();
  const stories = [
    ['demo-mien-an-nhien','Miền an nhiên','Nghe Audio Studio','Một hành trình chậm qua những miền ký ức, nơi bình yên bắt đầu từ những điều nhỏ bé. Đây là truyện minh họa giao diện; các tập mẫu sử dụng âm thanh thư giãn tự tạo.','Chữa lành','#526b5c',0],
    ['demo-ben-kia-mua','Bên kia mùa hạ','Nghe Audio Studio','Có những mùa hạ ở lại rất lâu, trong một lá thư chưa gửi và một lời hẹn ngày trở về. Nội dung minh họa, đang chờ admin tải audio.','Tản văn','#b67e5e',1],
    ['demo-dau-chan','Dấu chân trên mây','Nghe Audio Studio','Đi qua những dãy núi xanh, tìm lại nhịp thở bình yên giữa cuộc sống thường ngày. Nội dung minh họa, đang chờ admin tải audio.','Phiêu lưu','#6b7f8c',2],
    ['demo-den-khuya','Đèn khuya còn sáng','Nghe Audio Studio','Một thành phố ngủ muộn, những câu chuyện rất khẽ và những con người tìm thấy nhau. Nội dung minh họa, đang chờ admin tải audio.','Đời sống','#7e7188',3]
  ];
  await db.batch([
    db.prepare("INSERT INTO users(id,username,email,password,role,created) VALUES('administrator','admin',NULL,?,'admin',?)").bind(testHash, now),
    ...stories.map(story => db.prepare('INSERT INTO stories(id,title,author,description,genre,color,art,demo,created) VALUES(?,?,?,?,?,?,?,1,?)').bind(...story, now)),
    ...[1,2,3].map(n => db.prepare("INSERT INTO episodes(id,story_id,title,number,object_key,duration,bytes,mime,created) VALUES(?, 'demo-mien-an-nhien',?,?,?,30,480044,'audio/wav',?)").bind('demo-ep-' + n, ['Khoảng lặng đầu ngày','Một nhịp thở bình yên','Chậm lại một chút'][n - 1], n, 'demo:' + n, now))
  ]);
}

export async function testInitialAdmin(workerOptions, bootstrapPassword, bootstrapHash) {
  const checks = [];
  async function fresh(configuredHash, test) {
    const mf = new Miniflare({
      ...workerOptions,
      ...(configuredHash === undefined ? {} : {bindings: {NGHE_BOOTSTRAP_ADMIN_PASSWORD_HASH: configuredHash}})
    });
    try {
      const db = await mf.getD1Database('DB');
      await applyApiMigrations(db);
      const origin = 'https://nghe-bootstrap.test';
      async function expect(path, status, {method = 'GET', data, cookie} = {}) {
        const response = await mf.dispatchFetch(origin + '/api/' + path, {
          method,
          headers: {Origin: origin, ...(cookie ? {Cookie: cookie} : {}), ...(data ? {'Content-Type': 'application/json'} : {})},
          body: data ? JSON.stringify(data) : undefined
        });
        assert.equal(response.status, status, path + ': ' + (response.status === status ? status : await response.text()));
        return response;
      }
      await test({db, mf, expect});
    } finally {
      await mf.dispose();
    }
  }
  const login = password => ({method: 'POST', data: {username: 'admin', password}});
  const cookieOf = response => response.headers.get('set-cookie').split(';')[0];
  const adminCount = async db => (await db.prepare("SELECT count(*) AS n FROM users WHERE role='admin'").first()).n;

  await fresh(undefined, async ({db, mf, expect}) => {
    const state = await (await expect('state', 200)).json();
    assert.deepEqual(state.stories, []);
    assert.deepEqual(state.episodes, []);
    assert.deepEqual(state.people, []);
    assert.equal(state.user, null);
    assert.equal((await db.prepare('SELECT count(*) AS n FROM users').first()).n, 0);
    assert.equal((await (await mf.getR2Bucket('BUCKET')).list()).objects.length, 0);
    await expect('auth/login', 401, login(bootstrapPassword));
    assert.equal(await adminCount(db), 0);
    const registered = await expect('auth/register', 200, {method: 'POST', data: {
      username: 'first_listener', email: 'first@example.test', password: 'First-Listener-Test-9271', role: 'admin'
    }});
    const listenerCookie = cookieOf(registered);
    const listener = await (await expect('state', 200, {cookie: listenerCookie})).json();
    assert.equal(listener.user.role, 'user');
    await expect('admin/stories', 403, {method: 'POST', cookie: listenerCookie, data: {title: 'Forbidden'}});
    await expect('auth/register', 400, {method: 'POST', data: {
      username: 'admin', email: 'reserved@example.test', password: 'Reserved-Name-Test-9271', role: 'admin'
    }});
    assert.equal(await adminCount(db), 0);
    assert.equal((await db.prepare('SELECT count(*) AS n FROM stories').first()).n, 0);
  });
  checks.push('A fresh database serves an empty catalog without sample media or a bootstrap secret; first registration cannot acquire admin privileges');

  // A trailing newline must not pass merely because `$` matches before a final
  // newline in JavaScript regular expressions.
  await fresh(bootstrapHash + '\n', async ({db, expect}) => {
    assert.deepEqual((await (await expect('state', 200)).json()).stories, []);
    await expect('auth/login', 401, login(bootstrapPassword));
    assert.equal((await db.prepare('SELECT count(*) AS n FROM users').first()).n, 0);
  });
  checks.push('An invalid bootstrap hash fails closed without creating an unusable administrator');

  await fresh(bootstrapHash, async ({db, expect}) => {
    const results = await Promise.all(Array.from({length: 8}, () => expect('state', 200)));
    for (const response of results) {
      const state = await response.json();
      assert.deepEqual(state.stories, []);
      assert.deepEqual(state.episodes, []);
      assert.equal(state.user, null);
    }
    const rows = (await db.prepare('SELECT id,username,role,password FROM users').all()).results;
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0], {id: 'administrator', username: 'admin', role: 'admin', password: bootstrapHash});
    const signedIn = await expect('auth/login', 200, login(bootstrapPassword));
    const adminCookie = cookieOf(signedIn);
    assert.equal((await (await expect('state', 200, {cookie: adminCookie})).json()).user.role, 'admin');
    const changedPassword = 'Changed-Only-In-Isolated-Tests-5821';
    await expect('auth/password', 200, {method: 'POST', cookie: adminCookie, data: {current: bootstrapPassword, password: changedPassword}});
    const changedHash = (await db.prepare("SELECT password FROM users WHERE id='administrator'").first()).password;
    assert.notEqual(changedHash, bootstrapHash);
    await Promise.all(Array.from({length: 4}, () => expect('state', 200)));
    assert.equal((await db.prepare("SELECT password FROM users WHERE id='administrator'").first()).password, changedHash);
    await expect('auth/login', 401, login(bootstrapPassword));
    await expect('auth/login', 200, login(changedPassword));
    assert.equal(await adminCount(db), 1);
  });
  checks.push('Concurrent first requests provision exactly one administrator; its own password change survives later bootstrap attempts');

  await fresh(bootstrapHash, async ({db, expect}) => {
    await db.prepare("INSERT INTO users(id,username,password,role,created) VALUES('existing-owner','existing_admin',?,'admin',1)").bind(bootstrapHash).run();
    await expect('state', 200);
    assert.equal(await adminCount(db), 1);
    assert.equal(await db.prepare("SELECT id FROM users WHERE id='administrator'").first(), null);
    assert.equal((await db.prepare("SELECT password FROM users WHERE id='existing-owner'").first()).password, bootstrapHash);
    await expect('auth/login', 401, login(bootstrapPassword));
    await expect('auth/login', 200, {method: 'POST', data: {username: 'existing_admin', password: bootstrapPassword}});
  });
  checks.push('An existing administrator with another ID is preserved without creating or replacing an admin account');

  for (const [id, username] of [['administrator', 'existing_listener'], ['existing-listener', 'admin']]) {
    await fresh(bootstrapHash, async ({db, expect}) => {
      await db.prepare("INSERT INTO users(id,username,password,role,created) VALUES(?,?,?,'user',1)").bind(id, username, bootstrapHash).run();
      await Promise.all(Array.from({length: 4}, () => expect('state', 200)));
      const row = await db.prepare('SELECT username,password,role FROM users WHERE id=?').bind(id).first();
      assert.deepEqual(row, {username, password: bootstrapHash, role: 'user'});
      assert.equal(await adminCount(db), 0);
      assert.equal((await db.prepare('SELECT count(*) AS n FROM users').first()).n, 1);
      if (username !== 'admin') await expect('auth/login', 401, login(bootstrapPassword));
      const signedIn = await expect('auth/login', 200, {method: 'POST', data: {username, password: bootstrapPassword}});
      const cookie = cookieOf(signedIn);
      assert.equal((await (await expect('state', 200, {cookie})).json()).user.role, 'user');
      await expect('admin/stories', 403, {method: 'POST', cookie, data: {title: 'Forbidden'}});
    });
  }
  checks.push('Conflicting ordinary account IDs or usernames remain unchanged and cannot be promoted by bootstrap');
  return checks;
}
