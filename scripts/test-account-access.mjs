import assert from 'node:assert/strict';

export async function testAccountAccess({admin, db, bucket, request, expect, extractCookie, checks}) {
  const password='Isolated-Listener-48239';
  let n=0;
  function registration(email) {
    const i=++n;
    return {method:'POST',headers:{'CF-Connecting-IP':'192.0.2.'+i},data:{username:'account_qa_'+i,email,password}};
  }
  const state=async cookie=>(await expect('state',200,{cookie})).json();
  for(const email of ['a..b@example.test','.a@example.test','a.@example.test','é@bad..test','a@-example.test',
    'a@d-.test','a@abc.123','ab@a.b','a b@example.test','a'.repeat(65)+'@example.test',
    'a@nomail.test','a@missing.test','a@nullmx.test']) {
    await expect('auth/register',400,registration(email));
  }
  await expect('auth/register',503,registration('abc@unavailable.test'));
  await expect('auth/register',409,registration('  LISTENER@EXAMPLE.TEST '));
  checks.push('Reject malformed and duplicate addresses, negative and null mail records, retryable DNS failures');

  const races=await Promise.all(['  QA+Inbox@Fallback.test  ','qa+inbox@fallback.test'].map(email=>
    request('auth/register',registration(email))));
  assert.deepEqual(races.map(r=>r.status).sort(),[200,409]);
  const cookie=extractCookie(races.find(r=>r.status===200));
  const {user}=await state(cookie);
  assert.equal(user.email,'qa+inbox@fallback.test');
  await expect('account',409,{cookie,method:'PUT',data:{email:' OTHER@example.test ',current:password}});
  await expect('account',400,{cookie,method:'PUT',data:{email:'xy@missing.test',current:password}});
  const login=()=>({method:'POST',headers:{'CF-Connecting-IP':'192.0.2.140'},data:{username:user.email,password}});
  const second=extractCookie(await expect('auth/login',200,login()));
  checks.push('One winner for simultaneous case/whitespace variants, alternate resolver, unique email on profile edits');

  const userId=user.id,storyId='demo-mien-an-nhien',episodeId='demo-ep-1';
  await expect('admin/stories/'+storyId,200,{cookie:admin,method:'PUT',data:{visibility:'private'}});
  await expect('admin/users/'+userId+'/attention',200,{cookie:admin,method:'PUT',data:{attention:true}});
  await db.prepare('INSERT INTO grants(id,user_id,story_id,episode_id) VALUES(?,?,?,?)').bind(crypto.randomUUID(),userId,storyId,episodeId).run();
  const before=await state(cookie);
  assert(!before.stories.some(s=>s.id===storyId));
  const events=await expect('events?heartbeat=slow',200,{cookie});
  const reader=events.body.getReader();
  const nextRevision=async minimum=>{
    let buffer='';
    const end=Date.now()+6500;
    while(Date.now()<end) {
      const part=await reader.read();
      assert(!part.done);
      buffer+=new TextDecoder().decode(part.value);
      const value=Array.from(buffer.matchAll(/event: revision\ndata: (\d+)\n\n/g)).map(m=>Number(m[1])).find(v=>v>=minimum);
      if(value!==undefined)return value;
    }
    throw new Error('Timed out waiting for updated catalog revision');
  };
  const viewers='admin/stories/'+storyId+'/viewers',grant={cookie:admin,method:'PUT',data:{userId,allowed:true}};
  try {
    await nextRevision(before.revision);
    await expect(viewers,200,grant);
    const revision=await nextRevision(before.revision+1);
    const now=await state(cookie);
    assert.equal(now.revision,revision);
    assert.equal(now.revision,before.revision+1);
    assert(now.stories.some(s=>s.id===storyId));
    assert(now.episodes.some(e=>e.id===episodeId&&e.allowed));
    assert(now.episodes.some(e=>e.id==='demo-ep-2'&&!e.allowed));
    await expect('media/'+episodeId,200,{method:'HEAD',cookie});
    await expect(viewers,200,{...grant,data:{...grant.data,allowed:false}});
    await nextRevision(revision+1);
    assert(!(await state(cookie)).stories.some(s=>s.id===storyId));
    await expect('media/'+episodeId,404,{method:'HEAD',cookie});
  } finally { await reader.cancel(); }
  checks.push('An open listener event stream receives admin grants and revocations with one atomic revision per change');

  await expect(viewers,200,grant);
  await expect('favorite',200,{method:'POST',cookie,data:{storyId,active:true}});
  await expect('listening',200,{method:'POST',cookie,data:{device:'test-client-archive',episodeId,playing:true,position:7}});
  await db.prepare('INSERT INTO progress(user_id,episode_id,position,duration,updated) VALUES(?,?,7,30,?)').bind(userId,episodeId,Date.now()).run();
  const trash='admin/users/'+userId;
  const remove={cookie:admin,method:'DELETE',data:{confirm:userId}};
  await expect(trash,403,{...remove,cookie});
  await expect(trash,400,{...remove,data:{confirm:'wrong'}});
  await expect('admin/users/administrator',403,{...remove,data:{confirm:'administrator'}});
  await expect(trash,200,remove);
  const panel=await state(admin);
  assert(!panel.people.some(p=>p.id===userId));
  assert(!panel.allGrants.some(g=>g.user_id===userId));
  assert(!panel.storyViewers.some(v=>v.user_id===userId));
  assert(panel.trashedUsers.some(p=>p.id===userId&&p.archived_at&&!('password' in p)));
  assert.equal((await state()).trashedUsers.length,0);
  assert(!(await(await expect('admin/listening',200,{cookie:admin})).json()).items.some(p=>p.user_id===userId));
  for (const old of [cookie,second]){
    assert.equal((await state(old)).user,null);
    await expect('media/'+episodeId,401,{method:'HEAD',cookie:old});
  }
  await expect('auth/login',401,login());
  await expect('auth/register',409,registration(user.email));
  await expect(viewers,404,grant);
  await expect(trash+'/restore',200,{...remove,method:'POST'});
  assert.equal((await state(second)).user,null);
  const purge=trash+'/purge';
  const stamp=panel.trashedUsers.find(p=>p.id===userId).archived_at;
  const confirmed={...remove,data:{confirm:userId,archivedAt:stamp}};
  await expect(purge,409,confirmed);
  await expect('admin/users/administrator/purge',403,{...confirmed,data:{...confirmed.data,confirm:'administrator'}});
  const fresh=extractCookie(await expect('auth/login',200,login()));
  const restored=await state(fresh);
  assert(restored.episodes.some(e=>e.id===episodeId&&e.allowed));
  assert(restored.favorites.includes(storyId));
  assert(restored.progress.some(p=>p.episode_id===episodeId&&p.position===7));
  checks.push('Trash denies all sessions and login, protects admin, reserves identity, restores grants, favorites and progress without reviving sessions');
  await expect(purge,403,{...confirmed,cookie:fresh});
  const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6nTcAAAAASUVORK5CYII=','base64');
  await expect('account/avatar',200,{method:'PUT',cookie:fresh,raw:image});
  const key=await db.prepare('SELECT avatar_key FROM users WHERE id=?').bind(userId).first('avatar_key');
  assert(key.startsWith('avatars/'));
  assert(await bucket.head(key));
  await expect('account',403,{...remove,cookie:fresh,data:{confirm:userId,current:'wrong'}});
  await expect('account',403,{...remove,cookie:fresh,data:{confirm:userId,current:password}});
  assert.equal((await state(fresh)).user.id,userId);
  await expect(trash,200,remove);
  assert.equal((await state(fresh)).user,null);
  assert((await state(admin)).trashedUsers.some(u=>u.id===userId));
  checks.push('Self-removal is forbidden even with the current password. Only an admin can move listeners to trash');

  const activeTrash=(await state(admin)).trashedUsers.find(p=>p.id===userId);
  const final={...confirmed,data:{confirm:userId,archivedAt:activeTrash.archived_at}};
  await expect(purge,401,{...final,cookie:undefined});
  await expect(purge,405,{...final,method:'POST'});
  await expect(purge,403,{...final,headers:{Origin:'https://wrong.test'}});
  await expect(purge,400,{...final,data:{...final.data,confirm:'someone-else'}});
  await expect(purge,400,remove);
  await expect(purge,409,confirmed);
  assert(await bucket.head(key));
  assert.equal((await state(admin)).trashedUsers.find(p=>p.id===userId).archived_at,activeTrash.archived_at);
  checks.push('Purge rejects non-admin, active, mismatched, wrong-origin and stale requests without touching the avatar');

  await expect(purge,200,final);
  assert.equal(await bucket.head(key),null);
  assert.equal(await db.prepare('SELECT id FROM users WHERE id=?').bind(userId).first(),null);
  for(const table of ['sessions','grants','story_viewers','favorites','progress','reading_progress','comments','notification_reads','admin_aliases','listening_presence','playback_ownership','password_resets','google_challenges']) {
    assert.equal(await db.prepare('SELECT 1 FROM '+table+' WHERE user_id=?').bind(userId).first(),null,table);
  }
  await expect(purge,404,final);
  await expect(trash+'/restore',404,{...remove,method:'POST'});
  assert(!(await state(admin)).trashedUsers.some(u=>u.id===userId));
  assert((await state(admin)).episodes.some(e=>e.id===episodeId));
  assert((await state(admin)).people.some(p=>p.username==='other_listener'));
  const reuse=registration(user.email);reuse.data.username=user.username;
  const newCookie=extractCookie(await expect('auth/register',200,reuse));
  const clean=await state(newCookie);
  assert.notEqual(clean.user.id,userId);
  assert.equal(clean.progress.length+clean.favorites.length+clean.grants.length,0);
  assert(!clean.stories.some(s=>s.id===storyId));
  checks.push('Permanent deletion removes user data and avatar, preserves stories and other people, and releases email and username');

  const simple='admin/users/'+clean.user.id;
  const requestDelete={...remove,data:{confirm:clean.user.id}};
  await expect(simple,200,requestDelete);
  const archivedAt=(await state(admin)).trashedUsers.find(u=>u.id===clean.user.id).archived_at;
  await expect(simple+'/purge',200,{...requestDelete,data:{...requestDelete.data,archivedAt}});
  assert.equal((await state(newCookie)).user,null);
  assert.equal(await db.prepare('SELECT id FROM users WHERE id=?').bind(clean.user.id).first(),null);

  const pending='user-interrupted';
  const pendingKey='avatars/partial-purge';
  await db.prepare("INSERT INTO users (id,username,password,created,archived_at,avatar_key) VALUES(?,?,'test-only',1,-32,?)").bind(pending,pending,pendingKey).run();
  const path='admin/users/'+pending;
  await expect(path+'/restore',409,{cookie:admin,method:'POST',data:{confirm:pending}});
  await expect(path+'/purge',200,{cookie:admin,method:'DELETE',data:{confirm:pending,archivedAt:32}});
  assert.equal(await db.prepare('SELECT id FROM users WHERE id=?').bind(pending).first(),null);
  checks.push('Accounts without uploads are deleted directly and interrupted avatar cleanup can finish but cannot be restored');
}
