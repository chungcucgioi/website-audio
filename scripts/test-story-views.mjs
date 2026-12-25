import assert from 'node:assert/strict';

// Miniflare only. Use server-issued tickets, the real D1 batch, and a real elapsed interval.
export async function testStoryViews({db,expect,checks,admin,listener,listenerId}){
  const id='demo-mien-an-nhien',other='demo-dau-chan';
  const view=(cookie,ticket='start',status=200,story=id,headers={})=>
    expect('stories/'+story+'/view',status,{method:'POST',cookie,headers:{'X-Story-Visit':ticket,'User-Agent':'Mozilla/5.0','Sec-Fetch-Site':'same-origin',...headers}});
  const data=async(cookie,ticket,story)=> (await view(cookie,ticket,200,story)).json();
  const row=()=>db.prepare('SELECT view_count,updated FROM stories WHERE id=?').bind(id).first();
  const before=await row(),rev=(await(await expect('sync',200)).json()).revision;
  assert.equal(before.view_count,0);
  assert.equal((await data(admin)).ignored,true);
  assert.equal((await(await view(undefined,'start',200,id,{'User-Agent':'ExampleBot'})).json()).ignored,true);
  await view(listener,'start',403,id,{Origin:'https://unrelated.test'});
  await view(listener,'bad ticket',400);
  await view(listener,'start',404,'missing-story');
  await db.prepare("UPDATE stories SET visibility='private' WHERE id=?").bind(other).run();
  await view(listener,'start',404,other);
  await db.prepare('INSERT INTO story_viewers(story_id,user_id,created) VALUES(?,?,?)').bind(other,listenerId,Date.now()).run();
  const privateTicket=(await data(listener,'start',other)).ticket;
  await db.prepare('DELETE FROM story_viewers WHERE story_id=? AND user_id=?').bind(other,listenerId).run();
  const first=await data(listener),another=await data(listener);
  const guestStart=await view(undefined),guestCookie=guestStart.headers.get('set-cookie')?.split(';')[0];
  const guest=await guestStart.json();
  assert(first.ticket&&another.ticket&&guest.ticket&&privateTicket);
  assert.equal(first.views,0);
  await view(listener,first.ticket,409);
  assert.deepEqual(await row(),before);
  await new Promise(resolve=>setTimeout(resolve,8100));
  await view(listener,privateTicket,404,other);
  await view(listener,first.ticket,403,other);
  await view(guestCookie,first.ticket,403);
  await view(listener,first.ticket.slice(0,-1)+(first.ticket.endsWith('0')?'1':'0'),403);
  const race=await Promise.all([data(listener,first.ticket),data(listener,another.ticket),data(listener,first.ticket)]);
  assert.equal(race.filter(r=>r.counted).length,1);
  assert(race.every(r=>r.views===1));
  assert.deepEqual(await data(listener),{views:1});
  assert.equal((await data(guestCookie,guest.ticket)).views,2);
  assert.deepEqual(await data(guestCookie),{views:2});
  assert.equal((await row()).updated,before.updated);
  const state=await(await expect('state',200,{cookie:listener})).json();
  assert.equal(state.revision,rev);
  assert.equal(state.stories.find(s=>s.id===id).view_count,2);
  assert(!JSON.stringify(state).includes('view_signing_v1'));
  await expect('rankings',404,{cookie:admin});
  await expect('support',401);
  await expect('admin/reading-history',401);
  await expect('admin/reading-history',403,{cookie:listener});
  assert(Array.isArray((await(await expect('admin/reading-history',200,{cookie:admin})).json()).items));
  assert(Array.isArray((await(await expect('support',200,{cookie:listener})).json()).items));
  checks.push('Rankings endpoint removed. Account logs require ownership or admin access');
  const keys=(await db.prepare('SELECT viewer FROM story_view_windows').all()).results;
  assert.equal(keys.length,2);assert(keys.every(r=>/^[0-9a-f]{64}$/.test(r.viewer)));
  await db.prepare('UPDATE story_view_windows SET seen=seen-1800001').run();
  assert((await data(listener)).ticket);
  await db.prepare("UPDATE stories SET visibility='public' WHERE id=?").bind(other).run();
  checks.push('Timed story views ignore admin, bots, early replies, replays, concurrent tabs and revoked private permissions. Time and revision are stable');
}
