import assert from 'node:assert/strict';

export async function testAudioTrash({db,bucket,admin,listener,expect,checks}) {
 const path='admin/audio-trash';
 const post=(storyId,action,episodes)=>({method:'DELETE',cookie:admin,data:{storyId,action,episodes,confirm:action+':'+storyId}});
 const target=(id,updated=0)=>({id,updated});
 const story='batch-a',other='batch-b';
 for(const id of [story,other])await db.prepare("INSERT INTO stories(id,title,author,description,genre,color,created) VALUES(?,?,'','','Khác','#000',1)").bind(id,id).run();
 const insert=(s,id,n,key,segments='[]',deleted=0)=>db.prepare(
  "INSERT INTO episodes(id,story_id,title,number,object_key,bytes,mime,created,segments,deleted) VALUES(?,?,?,?,?,4,'audio/wav',1,?,?)"
 ).bind(id,s,id,n,key,segments,deleted);
 const segment=key=>JSON.stringify([{object_key:key,bytes:4,duration:1,mime:'audio/wav',title:'Nguồn'}]);
 const key='audio/bulk-shared',unshared='audio/bulk-unused';
 await bucket.put(key,'keep');await bucket.put(unshared,'drop');
 await db.batch([insert(story,'bulk-1',1,key),insert(story,'bulk-2',2,unshared),
  insert(other,'other-1',1,'audio/other'),insert(story,'older-trash',3,'audio/trash','[]',1)]);
 const chapKey='chapters/bulk-safe';
 await bucket.put(chapKey,'Chap');
 await db.prepare("INSERT INTO chapters(id,story_id,title,number,object_key,bytes,search_key,created) VALUES('safe-chap',?,'Chap',1,?,4,'chap',1)").bind(story,chapKey).run();
 const snapshot=[target('bulk-1'),target('bulk-2')];
 const trash=post(story,'trash',snapshot);
 const status=async id=>(await db.prepare('SELECT deleted FROM episodes WHERE id=?').bind(id).first())?.deleted;
 const state=async()=>await(await expect('state',200,{cookie:admin})).json();
 for(const action of ['trash','purge']){
  const req=post(story,action,snapshot);
  for(const cookie of [undefined,listener])await expect(path,cookie?403:401,{...req,cookie});
  await expect(path,403,{...req,headers:{Origin:'https://other.test'}});
  await expect(path,400,{...req,data:{...req.data,confirm:'wrong'}});
  await expect(path,400,post(story,action,[]));
  await expect(path,400,post(story,action,[snapshot[0],snapshot[0]]));
  await expect(path,400,post(story,action,Array.from({length:201},(_,i)=>target('item-'+i))));
 }
 await expect(path,405,{cookie:admin,method:'POST',data:trash.data});
 await expect(path,409,post(story,'purge',snapshot));
 await expect(path,409,post(story,'trash',[snapshot[0],target('other-1')]));
 await expect(path,409,post(story,'trash',[snapshot[0],target('bulk-2',89)]));
 await db.prepare('UPDATE stories SET archived=1 WHERE id=?').bind(story).run();
 await expect(path,409,trash);
 await db.prepare('UPDATE stories SET archived=0 WHERE id=?').bind(story).run();
 assert.equal(await status('bulk-1'),0);assert.equal(await status('other-1'),0);
 assert.equal(await db.prepare('SELECT id FROM story_events WHERE story_id=?').bind(story).first(),null);
 checks.push('Bulk audio enforces admin, origin, method, confirmation, batch bounds, active story, exact membership and timestamps before mutation');

 const unlock='admin/audio-unlock';
 const open=episodes=>({...post(other,'unlock',episodes),method:'PUT'});
 const batch=open([target('other-1')]);
 await expect(unlock,403,{...batch,cookie:listener});
 await expect(unlock,405,{...batch,method:'DELETE'});
 await expect(path,400,{...batch,method:'DELETE'});
 await expect(unlock,400,{...batch,data:{...batch.data,action:'trash'}});
 await expect(unlock,409,open([target('other-1'),target('bulk-1')]));
 await expect(unlock,409,open([target('other-1',3)]));
 await db.prepare("UPDATE episodes SET vip=1,is_public=0,published=0 WHERE id='other-1'").run();
 const beforeUnlock=await state();
 assert.equal((await(await expect(unlock,200,batch)).json()).count,1);
 assert((await state()).revision>beforeUnlock.revision);
 assert.deepEqual(await db.prepare("SELECT is_public,vip,published,deleted FROM episodes WHERE id='other-1'").first(),
  {is_public:1,vip:1,published:0,deleted:0});
 await expect(unlock,409,batch);
 checks.push('Admin unlock rejects stale or cross-story selections, preserves unused legacy metadata and publication status');

 const lock='admin/audio-lock';
 const close=episodes=>({...post(other,'lock',episodes),method:'PUT'});
 const latestTarget=async()=>target('other-1',(await db.prepare("SELECT updated FROM episodes WHERE id='other-1'").first()).updated);
 const opened=await latestTarget(),lockOne=close([opened]);
 for(const cookie of [undefined,listener])await expect(lock,cookie?403:401,{...lockOne,cookie});
 await expect(lock,405,{...lockOne,method:'DELETE'});
 await expect(lock,400,batch);
 await expect(lock,400,{...lockOne,data:{...lockOne.data,confirm:'wrong'}});
 await expect(unlock,400,lockOne);
 await expect(path,400,{...lockOne,method:'DELETE'});
 await expect(lock,409,close([opened,target('bulk-1')]));
 await expect(lock,409,close([target('other-1',opened.updated-1)]));
 const beforeLock=await state();
 assert.equal((await(await expect(lock,200,lockOne)).json()).count,1);
 assert((await state()).revision>beforeLock.revision);
 assert.deepEqual(await db.prepare("SELECT is_public,vip,published,deleted FROM episodes WHERE id='other-1'").first(),
  {is_public:0,vip:1,published:0,deleted:0});
 await expect(lock,409,close([await latestTarget()]));
 assert.equal((await(await expect(unlock,200,open([await latestTarget()]))).json()).count,1);
 checks.push('Admin lock checks route, permission, confirmation, state, revision and story, preserves drafts and supports unlocking again');

 // A newly uploaded playlist was not in the confirmation.
 await insert(story,'late-merge',4,'composite:late',segment(key)).run();
 const before=await state();
 assert.equal((await(await expect(path,200,trash)).json()).count,2);
 const after=await state();assert(after.revision>before.revision);
 assert.equal(await status('late-merge'),0);assert.equal(await status('older-trash'),1);
 assert(await bucket.head(unshared));
 const trashed=after.deletedEpisodes.filter(x=>snapshot.some(y=>y.id===x.id)).map(x=>target(x.id,x.updated));
 assert.equal(trashed.length,2);assert(trashed.every(t=>t.updated>0));
 await expect(path,409,trash);
 assert.equal((await db.prepare("SELECT count(*) n FROM story_events WHERE story_id=? AND kind='removed'").bind(story).first()).n,0);
 await expect('admin/episodes/bulk-2/restore',200,{method:'POST',cookie:admin,data:{}});
 await expect(path,409,post(story,'purge',trashed));assert.equal(await status('bulk-1'),1);
 assert.equal(await status('bulk-2'),0);assert(await bucket.head(unshared));
 checks.push('Move-to-trash preserves bytes, notifies once per episode, excludes later uploads and honours intervening restores');

 await expect('admin/episodes/bulk-2',200,{method:'DELETE',cookie:admin});
 const current=(await state()).deletedEpisodes.filter(x=>x.id==='bulk-1'||x.id==='bulk-2').map(x=>target(x.id,x.updated));
 await db.prepare("UPDATE episodes SET deleted=2 WHERE id='bulk-1'").run();
 await expect(path,409,post(story,'purge',[target('older-trash'),target('bulk-2',1)]));
 assert.equal(await status('older-trash'),1);
 await expect(path,200,post(story,'purge',current));
 for(const t of current)assert.equal(await status(t.id),undefined);
 assert.equal(await status('older-trash'),1);assert.equal(await status('other-1'),0);
 assert.equal(await status('late-merge'),0);assert(await bucket.head(key));
 assert.equal(await bucket.head(unshared),null);assert(await bucket.head(chapKey));
 assert(await db.prepare("SELECT id FROM chapters WHERE id='safe-chap'").first());
 assert.equal(await db.prepare("SELECT id FROM story_events WHERE story_id=?").bind(story).first(),null);
 checks.push('Bulk purge resumes tombstones, clears events and unused R2 bytes, protects shared media, unrelated trash, other stories and Chap');

 // Exercise full batches with many more items than the 100-row display limit.
 const many=Array.from({length:200},(_,i)=>target('batch-'+i));
 for(let i=0;i<many.length;i+=40)await db.batch(many.slice(i,i+40).map(({id},j)=>insert(story,id,100+i+j,'audio/'+id)));
 assert.equal((await(await expect(path,200,post(story,'trash',many))).json()).count,200);
 const gone=(await state()).deletedEpisodes.filter(x=>x.id.startsWith('batch-')).map(x=>target(x.id,x.updated));
 assert.equal(gone.length,200);
 for(let i=0;i<gone.length;i+=25)await expect(path,200,post(story,'purge',gone.slice(i,i+25)));
 assert.equal((await state()).deletedEpisodes.filter(x=>x.id.startsWith('batch-')).length,0);
 checks.push('Full batches move and permanently remove 200 episodes beyond the first page');
}
