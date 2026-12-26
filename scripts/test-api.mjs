import {testStoryViews} from './test-story-views.mjs';
import {testAccountAccess} from './test-account-access.mjs';
import {testAudioTrash} from './test-audio-trash.mjs';
import { Miniflare } from 'miniflare';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {pbkdf2Sync,createHash} from 'node:crypto';
import {applyApiMigrations,seedApiFixtures,testInitialAdmin} from './test-api-fixtures.mjs';
const adminPassword='Only-For-Isolated-Local-Tests-4821';
const salt='abcdef0123456789abcdef0123456789';const testHash=salt+':'+pbkdf2Sync(adminPassword,Buffer.from(salt,'hex'),100000,32,'sha256').toString('hex');
await fs.mkdir('outputs',{recursive:true});
execFileSync('./node_modules/.bin/esbuild',['scripts/api-test-worker.ts','--bundle','--format=esm','--platform=browser','--external:cloudflare:workers','--outfile=outputs/test-api-worker.mjs'],{stdio:'pipe'});
async function mockDNS(request) {
 const url=new URL(request.url), domain=url.searchParams.get('name');
 if(!['cloudflare-dns.com','dns.google'].includes(url.hostname)||url.searchParams.get('type')!=='MX'||!domain||domain.includes('@'))return new Response('No external network in tests',{status:403});
 if(domain==='unavailable.test'||(domain==='fallback.test'&&url.hostname==='cloudflare-dns.com'))return new Response('',{status:503});
 if(domain==='missing.test')return Response.json({Status:3});
 if(domain==='nullmx.test')return Response.json({Status:0,Answer:[{type:15,data:'0 .'}]});
 if(domain==='nomail.test')return Response.json({Status:0});
 return Response.json({Status:0,Answer:[{type:15,data:'10 mx.example.test.'}]});
}
const workerOptions={cf:{botManagement:{score:95,verifiedBot:false}},outboundService:mockDNS,modules:true,scriptPath:'outputs/test-api-worker.mjs',compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],log:undefined};
const checks=await testInitialAdmin(workerOptions,adminPassword,testHash);
const mf=new Miniflare(workerOptions);
const base='https://nghe.test';
async function request(path,{method='GET',data,cookie,headers={},raw}={}){const r=await mf.dispatchFetch(base+'/api/'+path,{method,headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(data?{'Content-Type':'application/json'}:{}),...headers},body:raw||data&&JSON.stringify(data)});return r}
async function expect(path,status,opts){const r=await request(path,opts);assert.equal(r.status,status,`${path}: ${r.status} ${r.status===status?'':await r.text()}`);return r}
const extractCookie=r=>r.headers.get('set-cookie').split(';')[0];
async function claim(cookie,episodeId,expectedEpoch,token=crypto.randomUUID()){
 if(expectedEpoch===undefined)expectedEpoch=(await(await expect('playback',200,{cookie})).json()).epoch;
 return (await(await expect('playback/claim',200,{method:'POST',cookie,data:{episodeId,expectedEpoch,token}})).json());
}
async function saveOwned(cookie,data){const lease=await claim(cookie,data.episodeId);return expect('progress',200,{method:'POST',cookie,data:{...data,...lease,sequence:lease.sequence+1,mediaVersion:1}})}

try{
 const db=await mf.getD1Database('DB');
 async function legacyAccess({userId,storyId,whole,episodes}){
  if(storyId==='*')return db.prepare('UPDATE users SET all_access=? WHERE id=?').bind(+whole,userId).run();
  await db.prepare('DELETE FROM grants WHERE user_id=? AND story_id=?').bind(userId,storyId).run();
  for(const id of whole?[null]:episodes)await db.prepare('INSERT INTO grants(id,user_id,story_id,episode_id) VALUES(?,?,?,?)').bind(crypto.randomUUID(),userId,storyId,id).run();
 }
await applyApiMigrations(db);await seedApiFixtures(db,testHash);
 let r=await expect('state',200);let state=await r.json();assert.equal(state.stories.length,4);assert.equal(state.user,null);assert.equal(state.people.length,0);assert(state.episodes.every(e=>!e.allowed&&!('object_key' in e)));checks.push('Guest metadata contains no media keys or private user data');
 await expect('media/demo-ep-1',401);await expect('admin/stories',401,{method:'POST',data:{title:'Blocked'}});checks.push('Anonymous admin and media requests rejected');
 r=await expect('auth/login',200,{method:'POST',data:{username:'admin',password:adminPassword}});const admin=extractCookie(r);assert.match(r.headers.get('set-cookie'),/HttpOnly.*Secure.*SameSite=Lax/);
 r=await expect('auth/register',200,{method:'POST',data:{username:'listener_test',email:'listener@example.test',password:'Test-Listener-28371',role:'admin'}});const listener=extractCookie(r);
 r=await expect('state',200,{cookie:listener});state=await r.json();assert.equal(state.user.role,'user');assert.equal(state.people.length,0);assert(state.episodes.every(e=>!e.allowed));const listenerId=state.user.id;

 const day=86400000,oldStart=Date.now()-400*day;
 await db.prepare('UPDATE sessions SET started=?,expires=? WHERE user_id=?').bind(oldStart,Date.now()+day,listenerId).run();
 assert((await (await expect('state',200,{cookie:listener})).json()).renewAfter<Date.now());
 const extended=await expect('auth/renew',200,{method:'POST',cookie:listener});
 assert.equal(extractCookie(extended),listener);
 assert.match(extended.headers.get('set-cookie'),/HttpOnly.*Secure.*SameSite=Lax.*Max-Age=31536000/);
 assert((await (await expect('state',200,{cookie:listener})).json()).renewAfter>Date.now());
 assert.equal((await expect('auth/renew',200,{method:'POST',cookie:listener})).headers.get('set-cookie'),null);
 await expect('auth/renew',403,{method:'POST',cookie:admin});
 await expect('auth/renew',401,{method:'POST'});
 checks.push('An active listener renews past one year, once per day. Admin cannot use listener renewal');
 await testStoryViews({db,expect,checks,admin,listener,listenerId});
 // The old brand photo is no longer returned or editable even if a stored value exists.
 assert(!('siteAvatar' in state));
 await expect('site-avatar',404);
 await expect('admin/site-avatar',404,{cookie:admin,method:'PUT',raw:Buffer.from('disabled')});
 await expect('admin/site-avatar',404,{cookie:admin,method:'DELETE'});
 checks.push('Retired brand photo API does not expose or change the old image');

 // Exercise a portable story on a distinctly keyed destination and verify a byte-for-byte re-export.
 const transfer='admin/story-transfer', originStory='demo-ben-kia-mua';
 for(const cookie of [undefined,listener]){
  for(const path of [transfer,transfer+'/'+originStory])await expect(path,cookie?403:401,{cookie});
  await expect(transfer,cookie?403:401,{cookie,method:'POST',data:{}});
 }
 const sourceRecord=await(await expect(transfer+'/'+originStory,200,{cookie:admin})).json();
 assert.deepEqual(Object.keys(sourceRecord).sort(),['id','title','genres','realms','visibility','color','art','created','coverUrl','cover'].sort());
 const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6nTcAAAAASUVORK5CYII=','base64');
 const imported={...sourceRecord,id:'transfer-test',title:'Truyện nhập',genres:['Thể loại chuyển','Tiên hiệp'],realms:'Tầng một\nTầng hai',visibility:'private',cover:{mime:'image/png',base64:image.toString('base64')}};
 const importOpts={method:'POST',cookie:admin,data:imported};
 assert.equal((await(await expect(transfer,200,importOpts)).json()).result,'created');
 assert.deepEqual(await(await expect(transfer+'/transfer-test',200,{cookie:admin})).json(),imported);
 const coverResponse=await expect('covers/transfer-test',200,{cookie:admin});
 const coverTag=coverResponse.headers.get('ETag');
 assert(coverTag);
 const backupBytes=Buffer.from(await coverResponse.arrayBuffer());
 await expect('covers/transfer-test',304,{cookie:admin,headers:{'If-None-Match':coverTag}});
 await expect('covers/transfer-test',404,{cookie:listener,headers:{'If-None-Match':coverTag}});
 checks.push('Conditional cover requests recheck private permissions before returning 304');
 assert.deepEqual(backupBytes,image);
 await expect('covers/transfer-test',404,{cookie:listener});
 const changed={...imported,title:'Đổi tên',cover:null,coverUrl:'https://images.example/cover.webp'};
 assert.equal((await(await expect(transfer,200,{...importOpts,data:changed})).json()).result,'skipped');
 await db.prepare("INSERT INTO episodes(id,story_id,title,number,object_key,bytes,mime,created) VALUES('transfer-test-ep','transfer-test','Tập 1',1,'audio/test',1,'audio/mpeg',1)").run();
 assert.equal((await(await expect(transfer+'?existing=update',200,{...importOpts,data:changed})).json()).result,'updated');
 assert.deepEqual(await(await expect(transfer+'/transfer-test',200,{cookie:admin})).json(),changed);
 assert(await db.prepare("SELECT id FROM episodes WHERE id='transfer-test-ep'").first());
 for(const bad of [{...imported,cover:{mime:'image/png',base64:'YXVkaW8='}},{...changed,visibility:'typo'},{...changed,coverUrl:'file:///x'}])
  await expect(transfer+'?existing=update',400,{...importOpts,data:bad});
 await db.prepare("DELETE FROM stories WHERE id='transfer-test'").run();
 await db.prepare("DELETE FROM genres WHERE name='Thể loại chuyển'").run();
 checks.push('Story transfer round-trips every creation field and uploaded cover bytes, merges custom genres, preserves audio on conflicts and requires admin');
 // Private text chapters: exercise the real Worker, D1 and R2 authorization boundary.
 const chapterParams=(number=1,title='Bản thảo kín',filename='chuong.txt')=>'admin/chapters?'+new URLSearchParams({storyId:'demo-mien-an-nhien',number:String(number),title,filename});
 const chapterBody='Dòng đầu tiếng Việt.\n\n<script>alert("text only")</script>\nDòng cuối.';
 const chapterUpload={method:'POST',raw:chapterBody,headers:{'Content-Type':'text/plain; charset=utf-8'}};
 await expect(chapterParams(),401,chapterUpload);await expect(chapterParams(),403,{...chapterUpload,cookie:listener});
 r=await expect(chapterParams(),201,{...chapterUpload,cookie:admin});const chapterId=(await r.json()).id;
 r=await expect('admin/chapters/'+chapterId,200,{cookie:admin});let chapterData=await r.json();assert.equal(chapterData.chapter.body,chapterBody);assert.equal(chapterData.previous,null);assert.equal(chapterData.next,null);assert.equal(r.headers.get('cache-control'),'private, no-store');assert.equal(r.headers.get('vary'),'Cookie');
 const chapterRow=await db.prepare('SELECT object_key FROM chapters WHERE id=?').bind(chapterId).first();const chapterObject=await (await mf.getR2Bucket('BUCKET')).get(chapterRow.object_key);assert.equal(await chapterObject.text(),chapterBody);
 for(const cookie of [undefined,listener])for(const method of ['GET','HEAD']){await expect('admin/chapters/'+chapterId,cookie?403:401,{cookie,method});await expect('admin/chapters?storyId=demo-mien-an-nhien',cookie?403:401,{cookie,method})}
 await db.prepare('UPDATE users SET all_access=1 WHERE id=?').bind(listenerId).run();await expect('admin/chapters/'+chapterId,403,{cookie:listener});await db.prepare('UPDATE users SET all_access=0 WHERE id=?').bind(listenerId).run();
 for(const cookie of [undefined,listener,admin]){const publicState=await (await expect('state',200,{cookie})).text();assert(!publicState.includes(chapterId));assert(!publicState.includes(chapterBody));assert(!publicState.includes(chapterRow.object_key));assert(!publicState.includes('chapter_count'))}
 checks.push('Chap bytes persist in private R2; guests, listeners and all-access users cannot list/read/HEAD/upload; public state contains no Chap data');
 const readPath='admin/chapters/'+chapterId+'/progress';
 assert.equal((await(await expect(readPath,200,{cookie:admin})).json()).progress,null);
 for(const cookie of [undefined,listener]){await expect(readPath,cookie?403:401,{cookie});await expect(readPath,cookie?403:401,{cookie,method:'PUT',data:{page:0,revision:0}})}
 let readSaved=await(await expect(readPath,200,{cookie:admin,method:'PUT',data:{page:0,revision:0}})).json();assert.equal(readSaved.revision,1);
 await expect(readPath,409,{cookie:admin,method:'PUT',data:{page:0,revision:0}});
 const bookmark={offset:14,top:-2.5,scrollY:680,fontSize:21};
 readSaved=await(await expect(readPath,200,{cookie:admin,method:'PUT',data:{page:0,bookmark,revision:1}})).json();assert.equal(readSaved.revision,2);
 await expect(readPath,400,{cookie:admin,method:'PUT',data:{page:1,revision:2}});
 const stored=(await(await expect(readPath,200,{cookie:admin})).json()).progress;assert.equal(stored.revision,2);assert.deepEqual(stored.bookmark,bookmark);
 await expect(readPath,400,{cookie:admin,method:'PUT',data:{page:0,revision:2,bookmark:{...bookmark,offset:-1}}});
 checks.push('Reading progress is admin-only, page-bounded, persistent and revision-fenced against older tabs');

 await expect(chapterParams(),409,{...chapterUpload,cookie:admin});assert.equal((await db.prepare('SELECT count(*) AS n FROM chapters').first()).n,1);
 await expect(chapterParams(2,'Khởi đầu','binary.bin'),400,{...chapterUpload,cookie:admin});await expect(chapterParams(2),400,{...chapterUpload,cookie:admin,raw:new Uint8Array([0xff,0xfe])});await expect(chapterParams(2),400,{...chapterUpload,cookie:admin,raw:'  \n'});await expect(chapterParams(2),400,{...chapterUpload,cookie:admin,raw:'abc\u0000def'});await expect(chapterParams(2),413,{...chapterUpload,cookie:admin,raw:'a'.repeat(2*1024*1024+1)});await expect(chapterParams(2),403,{...chapterUpload,cookie:admin,headers:{...chapterUpload.headers,Origin:'https://evil.test'}});
 checks.push('Duplicate numbers, non-text, invalid UTF-8, empty/binary/oversized files and cross-origin uploads are rejected');
 r=await expect(chapterParams(2,'Khởi đầu'),201,{...chapterUpload,cookie:admin});const secondChapter=(await r.json()).id;
 r=await expect('admin/chapters?storyId=demo-mien-an-nhien&q=khoi%20dau',200,{cookie:admin});chapterData=await r.json();assert.equal(chapterData.total,1);assert.equal(chapterData.items[0].id,secondChapter);assert(!('object_key' in chapterData.items[0]));assert.equal(chapterData.nextNumber,3);
 r=await expect('admin/chapters?storyId=demo-mien-an-nhien&order=desc',200,{cookie:admin});assert.deepEqual((await r.json()).items.map(c=>c.number),[2,1]);r=await expect('admin/chapters/'+chapterId,200,{cookie:admin});assert.equal((await r.json()).next.id,secondChapter);r=await expect('admin/chapters/'+secondChapter,200,{cookie:admin});assert.equal((await r.json()).previous.id,chapterId);
 await expect('admin/chapters?storyId=demo-mien-an-nhien&page=-1',400,{cookie:admin});await expect('admin/chapters/missing',404,{cookie:admin});
 await db.prepare("UPDATE stories SET archived=1 WHERE id='demo-mien-an-nhien'").run();await expect('admin/chapters/'+chapterId,404,{cookie:admin});await expect(chapterParams(3),404,{...chapterUpload,cookie:admin});await db.prepare("UPDATE stories SET archived=0 WHERE id='demo-mien-an-nhien'").run();await expect('admin/chapters/'+chapterId,200,{cookie:admin});

 for(let n=3;n<=53;n++)await db.prepare('INSERT INTO chapters(id,story_id,title,number,object_key,bytes,search_key,created) VALUES(?,?,?,?,?,?,?,?)').bind('page-chap-'+n,'demo-mien-an-nhien','Page '+n,n,chapterRow.object_key,100,'page '+n,1).run();
 r=await expect('admin/chapters?storyId=demo-mien-an-nhien&page=1',200,{cookie:admin});chapterData=await r.json();assert.equal(chapterData.total,53);assert.deepEqual(chapterData.items.map(c=>c.number),[51,52,53]);await db.prepare("DELETE FROM chapters WHERE id LIKE 'page-chap-%'").run();
 await expect('chapters/'+chapterId,404,{cookie:listener});
 // Real line boundaries and lossless random access, including CRLF and decomposed Vietnamese.
 const readerText='\uFEFF'+('Dòng nguyên vẹn: có thể không mất chữ 🌿.\r\n').repeat(1900)+'Đích tìm kiếm ở trang sau e\u0302\u0301.\n'+('Dòng cuối bình yên.\n').repeat(1200);
 const readerBytes=Buffer.from(readerText),readerKey='chapters/reader-regression.txt';
 await(await mf.getR2Bucket('BUCKET')).put(readerKey,readerBytes);
 await db.prepare('INSERT INTO chapters(id,story_id,title,number,object_key,bytes,search_key,created) VALUES(?,?,?,?,?,?,?,?)').bind('reader-regression','demo-mien-an-nhien','Reader fixture',3,readerKey,readerBytes.length,'reader fixture',1).run();
 let joined='',readerPages=0;
 do{const data=await(await expect('admin/chapters/reader-regression?page='+readerPages,200,{cookie:admin})).json();assert.equal(data.start,Buffer.byteLength(joined));joined+=data.chapter.body;assert.equal(data.end,Buffer.byteLength(joined));if(data.page<data.pages-1)assert(data.chapter.body.endsWith('\n'));readerPages++;if(readerPages===data.pages)break}while(true);
 assert.equal(joined,readerText);assert(readerPages>2);
 const tailQuery='dich tim kiem o trang sau e',tailSearch=await(await expect('admin/chapters/reader-regression/search?q='+encodeURIComponent(tailQuery),200,{cookie:admin})).json();
 assert.equal(tailSearch.items.length,1);const hit=tailSearch.items[0];assert.equal(readerBytes.subarray(hit.offset,hit.end).toString(),'Đích tìm kiếm ở trang sau e\u0302\u0301');
 const target=await(await expect('admin/chapters/reader-regression?at='+hit.offset,200,{cookie:admin})).json();assert(target.page>0);assert(hit.offset>=target.start&&hit.offset<target.end);assert(target.chapter.body.includes('Đích tìm kiếm'));
 const literal=await(await expect('admin/chapters/'+chapterId+'/search?q='+encodeURIComponent('<script>'),200,{cookie:admin})).json();assert.equal(literal.items[0].match,'<script>');
 for(const cookie of [undefined,listener])for(const method of ['GET','HEAD'])await expect('admin/chapters/reader-regression/search?q=dong',cookie?403:401,{cookie,method});
 for(const suffix of ['search?q=','search?q=dong&cursor=-1','search?q=dong&limit=999','?at=-1','?at='+readerBytes.length])await expect('admin/chapters/reader-regression'+(suffix.startsWith('?')?'':'/')+suffix,400,{cookie:admin});
 await db.prepare("UPDATE stories SET archived=1 WHERE id='demo-mien-an-nhien'").run();await expect('admin/chapters/reader-regression/search?q=dong',404,{cookie:admin});await db.prepare("UPDATE stories SET archived=0 WHERE id='demo-mien-an-nhien'").run();
 await db.prepare("DELETE FROM chapters WHERE id='reader-regression'").run();await(await mf.getR2Bucket('BUCKET')).delete(readerKey);
 // A match across the search window is returned once, and a late-file match is found by continuation.
 const scanSize=256*1024,scanText='x'.repeat(scanSize-5)+'Đích xuyên cửa sổ 🌿\n'+'y'.repeat(scanSize)+'Tận cuối file';
 const scanBytes=Buffer.from(scanText),scanKey='chapters/scan-regression.txt';await(await mf.getR2Bucket('BUCKET')).put(scanKey,scanBytes);
 await db.prepare('INSERT INTO chapters(id,story_id,title,number,object_key,bytes,search_key,created) VALUES(?,?,?,?,?,?,?,?)').bind('scan-regression','demo-mien-an-nhien','Scan fixture',3,scanKey,scanBytes.length,'scan fixture',1).run();
 let cursor=0,scanHits=[],scanRequests=0;
 do{const result=await(await expect('admin/chapters/scan-regression/search?'+new URLSearchParams({q:'dich xuyen cua so',cursor:String(cursor)}),200,{cookie:admin})).json();scanHits.push(...result.items);cursor=result.nextCursor;scanRequests++}while(cursor!==null);
 assert.equal(scanHits.length,1);assert(scanRequests>=2);assert.equal(scanBytes.subarray(scanHits[0].offset,scanHits[0].end).toString(),'Đích xuyên cửa sổ');
 cursor=0;scanHits=[];do{const result=await(await expect('admin/chapters/scan-regression/search?'+new URLSearchParams({q:'tan cuoi file',cursor:String(cursor)}),200,{cookie:admin})).json();scanHits.push(...result.items);cursor=result.nextCursor}while(cursor!==null);assert.equal(scanHits.length,1);
 await db.prepare("DELETE FROM chapters WHERE id='scan-regression'").run();await(await mf.getR2Bucket('BUCKET')).delete(scanKey);
 checks.push('Reader pages preserve complete CRLF lines and every UTF-8 byte; accent-insensitive search spans windows, finds late-file text and seeks the exact page; admin access enforced');
 checks.push('Chapter search ignores Vietnamese accents; numeric ordering, previous/next and archived-story access work');
 // Large text uploads keep per-request buffers bounded and preserve UTF-8 across part/page boundaries.
 r=await expect('admin/stories',200,{method:'POST',cookie:admin,data:{title:'Large Chap fixtures',genre:'Khác',color:'#526b5c',art:0}});const textStory=(await r.json()).id;
 const chunkBytes=8*1024*1024,maxText=100*1024*1024;
 const initText=(number,size,title='Large text')=>({method:'POST',cookie:admin,data:{storyId:textStory,title,number,filename:'large.txt',size,fingerprint:'large:'+number+':'+size}});
 await expect('admin/chapter-uploads',401,{...initText(1,100),cookie:undefined});await expect('admin/chapter-uploads',403,{...initText(1,100),cookie:listener});
 await expect('admin/chapter-uploads',413,initText(1,maxText+1));r=await expect('admin/chapter-uploads',200,initText(1,maxText));const maxSession=(await r.json()).id;await expect('admin/chapter-uploads/'+maxSession,200,{method:'DELETE',cookie:admin});
 const big=Buffer.alloc(24*1024*1024+1);
 big.fill(0x61);for(const boundary of [65536,chunkBytes,2*chunkBytes,3*chunkBytes])Buffer.from('🌿').copy(big,boundary-3);
 const bounds=[0];for(let off=chunkBytes;off<big.length;off+=chunkBytes)bounds.push(off);bounds.push(big.length);
 r=await expect('admin/chapter-uploads',200,initText(1,big.length));const largeSession=(await r.json()).id;
 for(const method of ['GET','PUT','POST','DELETE','HEAD'])await expect('admin/chapter-uploads/'+largeSession,403,{method,cookie:listener,raw:method==='PUT'?'a':undefined});
 const sendTextPart=async(part,raw)=>expect('admin/chapter-uploads/'+largeSession+'?part='+part,200,{method:'PUT',cookie:admin,raw,headers:{'X-Text-SHA256':createHash('sha256').update(raw).digest('hex')}});
 const firstPart=big.subarray(bounds[0],bounds[1]);await expect('admin/chapter-uploads/'+largeSession+'?part=1',422,{method:'PUT',cookie:admin,raw:firstPart,headers:{'X-Text-SHA256':'0'.repeat(64)}});await sendTextPart(1,firstPart);
 r=await expect('admin/chapter-uploads',200,initText(1,big.length));const resumedText=await r.json();assert.equal(resumedText.id,largeSession);assert.equal(resumedText.parts.length,1);assert.equal(resumedText.parts[0].bytes,firstPart.length);
 await expect('admin/chapter-uploads/'+largeSession,400,{method:'POST',cookie:admin,data:{}});
 for(let i=1;i<bounds.length;i++)await sendTextPart(i,big.subarray(bounds[i-1],bounds[i]));
 r=await expect('admin/chapter-uploads/'+largeSession,200,{method:'POST',cookie:admin,data:{}});const largeChapter=(await r.json()).id;r=await expect('admin/chapter-uploads/'+largeSession,200,{method:'POST',cookie:admin,data:{}});assert.equal((await r.json()).id,largeChapter);assert.equal((await db.prepare('SELECT count(*) AS n FROM chapters WHERE story_id=?').bind(textStory).first()).n,1);
 const largeRow=await db.prepare('SELECT object_key FROM chapters WHERE id=?').bind(largeChapter).first(),largeObject=await(await mf.getR2Bucket('BUCKET')).get(largeRow.object_key);assert.equal(createHash('sha256').update(Buffer.from(await largeObject.arrayBuffer())).digest('hex'),createHash('sha256').update(big).digest('hex'));
 const reconstructed=createHash('sha256');let pageCount=0,totalRead=0;do{r=await expect('admin/chapters/'+largeChapter+'?page='+pageCount,200,{cookie:admin});const data=await r.json();assert(Buffer.byteLength(data.chapter.body)<=98307);reconstructed.update(data.chapter.body);totalRead= data.pages;pageCount++;assert.equal(data.page,pageCount-1)}while(pageCount<totalRead);assert.equal(reconstructed.digest('hex'),createHash('sha256').update(big).digest('hex'));
 await expect('admin/chapters/'+largeChapter+'?page='+totalRead,400,{cookie:admin});await expect('admin/chapters/'+largeChapter+'?page=1',403,{cookie:listener});
 checks.push('100 MB metadata limit; a 24 MB UTF-8 file resumes by part, finalizes idempotently, retains exact bytes and reads in bounded pages without splitting/loss');
 r=await expect('admin/chapter-uploads',200,initText(2,4));const invalidSession=(await r.json()).id;const binary=Buffer.from([0xff,0x00,0x00,0x00]);await expect('admin/chapter-uploads/'+invalidSession+'?part=1',400,{method:'PUT',cookie:admin,raw:binary,headers:{'X-Text-SHA256':createHash('sha256').update(binary).digest('hex')}});await expect('admin/chapter-uploads/'+invalidSession,200,{method:'DELETE',cookie:admin});await expect('admin/chapter-uploads/'+invalidSession,404,{method:'POST',cookie:admin,data:{}});
 // Purging only this isolated fixture must also discard unfinished text multipart sessions.
 r=await expect('admin/chapter-uploads',200,initText(2,100));const unfinishedText=(await r.json()).id;await expect('admin/stories/'+textStory,200,{method:'DELETE',cookie:admin});await expect('admin/trash/'+textStory,200,{method:'DELETE',cookie:admin,data:{confirm:textStory}});assert.equal(await db.prepare('SELECT id FROM chapter_uploads WHERE id=?').bind(unfinishedText).first(),null);assert.equal(await(await mf.getR2Bucket('BUCKET')).head(largeRow.object_key),null);
 checks.push('Text upload sessions enforce admin access on every method; invalid UTF-8 and incomplete finalize fail; cancellation and story purge clean up sessions');

 await expect('admin/stories',403,{method:'POST',cookie:listener,data:{title:'Blocked'}});await expect('media/demo-ep-1',403,{cookie:listener});checks.push('Registration cannot elevate role; new users have no audio permission');
 await legacyAccess({userId:listenerId,storyId:'demo-mien-an-nhien',whole:false,episodes:['demo-ep-1']});
 r=await expect('media/demo-ep-1',206,{cookie:listener,headers:{Range:'bytes=0-43'}});assert.equal((await r.arrayBuffer()).byteLength,44);assert.equal(r.headers.get('content-range'),'bytes 0-43/480044');await expect('media/demo-ep-2',403,{cookie:listener});await expect('media/demo-ep-1',416,{cookie:listener,headers:{Range:'bytes=999999999-'}});checks.push('Episode grant, byte-range seeking and locked adjacent episode verified');
 await saveOwned(listener,{episodeId:'demo-ep-1',position:12.5,duration:30});r=await expect('state',200,{cookie:listener});state=await r.json();assert.equal(state.progress[0].position,12.5);await expect('playback/claim',403,{method:'POST',cookie:listener,data:{episodeId:'demo-ep-2',expectedEpoch:0,token:crypto.randomUUID()}});checks.push('Listening progress persists only for authorized episodes');
 // Claims are explicit, CAS-guarded, account-wide and independent of browser identity.
 const old=await claim(listener,'demo-ep-1'),save=(lease,sequence,position,id='demo-ep-1',cookie=listener)=>request('progress',{method:'POST',cookie,data:{...lease,sequence,episodeId:id,position,duration:30,mediaVersion:1}});
 assert.equal((await save(old,1,17)).status,200);
 for(let i=0;i<3;i++){const opened=await(await expect('playback',200,{cookie:listener})).json();assert.equal(opened.epoch,old.epoch)}
 const latest=await claim(listener,'demo-ep-1');assert.equal(latest.progress.position,17);assert(latest.epoch>old.epoch);
 assert.equal((await save(old,99999,1)).status,409);assert.equal((await save(latest,2,25)).status,200);assert.equal((await save(latest,1,4)).status,200);assert.equal((await save(latest,2,3)).status,200);
 assert.equal((await(await expect('playback?episodeId=demo-ep-1',200,{cookie:listener})).json()).progress.position,25);
 const staleClaim=await request('playback/claim',{method:'POST',cookie:listener,data:{token:crypto.randomUUID(),expectedEpoch:old.epoch,episodeId:'demo-ep-1'}});assert.equal(staleClaim.status,409);
 const retried=await claim(listener,'demo-ep-1',latest.epoch-1,latest.token);assert.equal(retried.epoch,latest.epoch);assert.equal(retried.sequence,2);
 const raceEpoch=latest.epoch;const races=await Promise.all(Array.from({length:4},()=>request('playback/claim',{method:'POST',cookie:listener,data:{token:crypto.randomUUID(),expectedEpoch:raceEpoch,episodeId:'demo-ep-1'}})));assert.equal(races.filter(x=>x.status===200).length,1);assert.equal(races.filter(x=>x.status===409).length,3);
 await expect('progress',409,{method:'POST',cookie:listener,data:{episodeId:'demo-ep-1',position:0,duration:30}});
 const adminLease=await claim(admin,'demo-ep-1');assert.equal((await save(adminLease,1,22,'demo-ep-1',listener)).status,409);assert.equal((await save(adminLease,1,22,'demo-ep-1',admin)).status,200);
 // A late write for a previous chapter cannot jump the history back after a transition.
 assert.equal((await save(adminLease,3,9,'demo-ep-2',admin)).status,200);assert.equal((await save(adminLease,2,29,'demo-ep-1',admin)).status,200);
 const adminHistory=(await(await expect('state',200,{cookie:admin})).json()).progress;assert.equal(adminHistory[0].episode_id,'demo-ep-2');assert.equal(adminHistory.find(p=>p.episode_id==='demo-ep-1').position,22);
 const follow=await(await expect('playback/claim',200,{method:'POST',cookie:admin,data:{episodeId:'demo-ep-1',expectedEpoch:adminLease.epoch,token:crypto.randomUUID(),followStory:true}})).json();assert.equal(follow.progress.episode_id,'demo-ep-2');assert.equal(follow.progress.position,9);
 await expect('progress',409,{method:'POST',cookie:admin,data:{...adminLease,sequence:4,episodeId:'demo-ep-1',position:0,duration:30,mediaVersion:999}});
 checks.push('Opening tabs does not claim; explicit CAS transfer is idempotent, concurrent claims have one winner, old sessions/late sequences/cross-account/media versions cannot corrupt progress');

 await legacyAccess({userId:listenerId,storyId:'demo-mien-an-nhien',whole:false,episodes:[]});await expect('media/demo-ep-1',403,{cookie:listener});checks.push('Revoked grant blocks previously accessible media');
 await expect('admin/grants',410,{method:'PUT',cookie:admin,data:{userId:listenerId,storyId:'demo-ben-kia-mua',whole:false,episodes:['demo-ep-1']}});await expect('admin/stories',403,{method:'POST',cookie:admin,data:{title:'CSRF'},headers:{Origin:'https://evil.test'}});checks.push('Cross-story grant tampering and cross-origin writes rejected');
 r=await expect('admin/stories',200,{method:'POST',cookie:admin,data:{title:'Integration audio',author:'Test',description:'Runtime test',genre:'Khác',color:'#526b5c',art:0}});const storyId=(await r.json()).id;
 await legacyAccess({userId:listenerId,storyId,whole:true,episodes:[]});
 await db.prepare('UPDATE stories SET demo=1 WHERE id=?').bind(storyId).run();
 const payload=new Uint8Array(8*1024*1024+5000);for(let i=0;i<payload.length;i++)payload[i]=i%251;
 r=await expect('admin/uploads',200,{method:'POST',cookie:admin,data:{storyId,title:'Uploaded audio',number:1,filename:'test.wav',size:payload.length,duration:30}});const upload=await r.json(),parts=[];
 for(let i=0;i<payload.length;i+=upload.chunkSize){r=await expect('admin/uploads/'+upload.id+'?part='+(parts.length+1),200,{method:'PUT',cookie:admin,raw:payload.slice(i,i+upload.chunkSize)});parts.push(await r.json())}
 r=await expect('admin/uploads/'+upload.id,200,{method:'POST',cookie:admin,data:{parts}});const episodeId=(await r.json()).id;assert.equal((await db.prepare('SELECT demo FROM stories WHERE id=?').bind(storyId).first()).demo,0);
 r=await expect('media/'+episodeId,206,{cookie:listener,headers:{Range:'bytes=8388600-8388620'}});assert.deepEqual(new Uint8Array(await r.arrayBuffer()),payload.slice(8388600,8388621));r=await expect('media/'+episodeId,200,{method:'HEAD',cookie:listener});assert.equal(Number(r.headers.get('content-length')),payload.length);checks.push('Multipart R2 upload and range spanning parts verified; whole-story grant covers new episodes');
 await expect('admin/genres',409,{method:'POST',cookie:admin,data:{name:'TIÊN HIỆP'}});await expect('admin/genres',409,{method:'POST',cookie:admin,data:{name:'tien hiep'}});await expect('admin/genres',200,{method:'POST',cookie:admin,data:{name:'Tu chân mới'}});await expect('admin/genres',409,{method:'POST',cookie:admin,data:{name:'Tu chân mới'}});await expect('admin/genres',403,{method:'POST',cookie:listener,data:{name:'Blocked genre'}});
 await expect('admin/stories/'+storyId,200,{method:'PUT',cookie:admin,data:{title:'Integration audio',genres:['Tiên hiệp','Hệ thống','Tu chân mới']}});r=await expect('state',200,{cookie:admin});state=await r.json();assert.equal(state.stories.find(s=>s.id===storyId).genre,'Tiên hiệp, Hệ thống, Tu chân mới');checks.push('Multi-genre stories, accent/case duplicate rejection and genre authorization verified');
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');await expect('admin/covers/'+storyId,200,{method:'PUT',cookie:admin,raw:png,headers:{'Content-Type':'image/png'}});r=await expect('covers/'+storyId,200);assert.equal(r.headers.get('content-type'),'image/png');assert.deepEqual(Buffer.from(await r.arrayBuffer()),png);await expect('admin/covers/'+storyId,400,{method:'PUT',cookie:admin,raw:Buffer.from('<svg></svg>'),headers:{'Content-Type':'image/svg+xml'}});checks.push('Cover upload and serving verified; active-content image formats rejected');
 await expect('media/'+episodeId,401);await expect('admin/episodes/'+episodeId,200,{method:'PUT',cookie:admin,data:{isPublic:true}});await expect('media/'+episodeId,401,{headers:{Range:'bytes=0-9'}});await expect('media/'+episodeId,206,{cookie:listener,headers:{Range:'bytes=0-9'}});r=await expect('state',200);assert((await r.json()).episodes.every(e=>!e.allowed));await expect('admin/episodes/'+episodeId,403,{method:'PUT',cookie:listener,data:{isPublic:false}});await expect('admin/episodes/'+episodeId,200,{method:'PUT',cookie:admin,data:{isPublic:false}});await expect('media/'+episodeId,401);checks.push('Open episodes still require sign-in; relocking and non-admin protection verified');
 await legacyAccess({userId:listenerId,storyId:'*',whole:true,episodes:[]});await expect('media/demo-ep-2',200,{method:'HEAD',cookie:listener});r=await expect('state',200,{cookie:listener});state=await r.json();assert.equal(state.user.all_access,1);assert(state.episodes.every(e=>e.allowed));
 r=await expect('admin/uploads',200,{method:'POST',cookie:admin,data:{storyId,title:'',number:2,filename:'02 - Filename fallback.mp3',size:10}});const fallback=await r.json();r=await expect('admin/uploads/'+fallback.id+'?part=1',200,{method:'PUT',cookie:admin,raw:new Uint8Array(10)});const fallbackPart=await r.json();r=await expect('admin/uploads/'+fallback.id,200,{method:'POST',cookie:admin,data:{parts:[fallbackPart]}});const futureEpisode=(await r.json()).id;await expect('media/'+futureEpisode,200,{method:'HEAD',cookie:listener});r=await expect('state',200,{cookie:listener});state=await r.json();assert.equal(state.episodes.find(e=>e.id===futureEpisode).title,'02 - Filename fallback.mp3');
 await legacyAccess({userId:listenerId,storyId:'*',whole:false,episodes:[]});await expect('media/demo-ep-2',403,{cookie:listener});await expect('media/'+futureEpisode,200,{method:'HEAD',cookie:listener});checks.push('Global grant includes every story and future episode; revocation preserves independent grants; blank title uses filename');
 // Profile privacy, editing and image sources.
 await expect('account',200,{method:'PUT',cookie:listener,data:{fullName:'Người nghe kiểm thử',phone:'+84 901 234 567',avatarUrl:'https://example.com/avatar.png',role:'admin'}});
 r=await expect('state',200,{cookie:listener});state=await r.json();assert.equal(state.user.full_name,'Người nghe kiểm thử');assert.equal(state.user.phone,'+84 901 234 567');assert.equal(state.user.role,'user');assert.equal(state.user.avatar_url,'https://example.com/avatar.png');
 await expect('account',400,{method:'PUT',cookie:listener,data:{avatarUrl:'javascript:alert(1)'}});await expect('account',401,{method:'PUT',cookie:listener,data:{email:'changed@example.test'}});
 await expect('account/avatar',200,{method:'PUT',cookie:listener,raw:png});r=await expect('avatars/'+listenerId,200);assert.deepEqual(Buffer.from(await r.arrayBuffer()),png);
 await expect('account',200,{method:'PUT',cookie:listener,data:{removeImage:true}});await expect('avatars/'+listenerId,404);checks.push('Profile editing, password gate for identity changes, public avatar upload and safe image URL validation verified');
 await expect('admin/stories/'+storyId,200,{method:'PUT',cookie:admin,data:{title:'Integration audio',genres:['Tiên hiệp','Hệ thống','Tu chân mới'],coverUrl:'https://example.com/cover.webp'}});r=await expect('state',200);state=await r.json();assert.equal(state.stories.find(s=>s.id===storyId).cover_url,'https://example.com/cover.webp');await expect('admin/stories/'+storyId,400,{method:'PUT',cookie:admin,data:{title:'Blocked',coverUrl:'javascript:alert(1)'}});await expect('admin/covers/'+storyId,200,{method:'PUT',cookie:admin,raw:png});checks.push('Story cover can switch between HTTPS URL and uploaded/pasted raster image');
 // Genre mutations update linked records and do not resurrect deleted defaults.
 await expect('admin/genres/tu%20chan%20moi',200,{method:'PUT',cookie:admin,data:{name:'Tu chân sửa'}});r=await expect('state',200);state=await r.json();assert(state.stories.find(s=>s.id===storyId).genre.includes('Tu chân sửa'));assert(!state.genres.includes('Tu chân mới'));
 await expect('admin/genres/tu%20chan%20sua',409,{method:'PUT',cookie:admin,data:{name:'Tiên hiệp'}});await expect('admin/genres/tu%20chan%20sua',200,{method:'DELETE',cookie:admin,data:{}});await expect('admin/genres/vo%20hiep',200,{method:'DELETE',cookie:admin,data:{}});r=await expect('state',200);state=await r.json();assert(!state.genres.includes('Võ hiệp'));assert(!state.stories.find(s=>s.id===storyId).genre.includes('Tu chân sửa'));checks.push('Genre rename propagates to stories; deleted categories remain deleted on subsequent reads');
 // The retired comment API exposes neither historical content nor write operations.
 for(const cookie of [undefined,listener,admin])for(const path of ['comments','comments/old','admin/comments','admin/comments/old'])for(const method of ['GET','HEAD','POST','PUT','DELETE'])await expect(path,404,{cookie,method,...(['POST','PUT'].includes(method)?{data:{storyId,body:'Removed'}}:{})});
 r=await expect('state',200,{cookie:admin});assert(!(await r.json()).stories.some(s=>'comment_count' in s));
 checks.push('Retired comment URLs do not expose archived posts');
 r=await expect('sync',200);const initialRevision=(await r.json()).revision;
 r=await expect('auth/register',200,{method:'POST',data:{username:'other_listener',email:'other@example.test',password:'Other-Test-Password-4821'}});const other=extractCookie(r);r=await expect('state',200,{cookie:other});const otherId=(await r.json()).user.id;
 await expect('admin/users/'+listenerId+'/alias',200,{method:'PUT',cookie:admin,data:{alias:'Người nghe thân quen'}});await expect('admin/users/'+listenerId+'/alias',403,{method:'PUT',cookie:listener,data:{alias:'Blocked'}});r=await expect('state',200,{cookie:admin});assert.equal((await r.json()).people.find(p=>p.id===listenerId).admin_alias,'Người nghe thân quen');r=await expect('state',200,{cookie:listener});const aliasState=await r.json();assert.equal(aliasState.user.full_name,'Người nghe kiểm thử');assert(!('admin_alias' in aliasState.user));checks.push('Admin aliases persist privately without changing the user profile or public profile identity');
 r=await expect('sync',200);const latestRevision=(await r.json()).revision;assert(latestRevision>initialRevision);await expect('sync',304,{headers:{'If-None-Match':'"'+latestRevision+'"'}});
 r=await expect('events',200);assert.match(r.headers.get('content-type'),/text\/event-stream/);const eventReader=r.body.getReader();let received='';while(!received.includes('event: revision')){const part=await eventReader.read();assert(!part.done);received+=new TextDecoder().decode(part.value)}await eventReader.cancel();checks.push('Catalog revision, conditional synchronization and live SSE revision notifications verified');
 // Names and deterministic sort modes.
 await expect('admin/stories/'+storyId+'/order',400,{method:'PUT',cookie:admin,data:{mode:'created'}});
 await expect('admin/episodes/'+episodeId,200,{method:'PUT',cookie:admin,data:{title:'Tập 10 (2820 - 2828)',number:10}});r=await expect('state',200,{cookie:admin});state=await r.json();assert.equal(state.episodes.find(e=>e.id===episodeId).title,'Tập 10');
 await expect('admin/stories/'+storyId+'/order',200,{method:'PUT',cookie:admin,data:{mode:'manual',ids:[episodeId,futureEpisode]}});r=await expect('state',200,{cookie:admin});state=await r.json();assert.equal(state.stories.find(s=>s.id===storyId).episode_sort,'manual');assert.equal(state.episodes.find(e=>e.id===episodeId).manual_order,1);assert.equal(state.episodes.find(e=>e.id===futureEpisode).manual_order,2);await expect('admin/stories/'+storyId+'/order',409,{method:'PUT',cookie:admin,data:{mode:'manual',ids:[episodeId,episodeId]}});await expect('admin/stories/'+storyId+'/order',403,{method:'PUT',cookie:listener,data:{mode:'number'}});checks.push('Episode title normalization, editable numbering and validated persistent manual ordering verified');
 const lastAudioEdit=state.episodes.find(e=>e.id===episodeId).updated;
 await expect('admin/episodes/'+episodeId,200,{method:'PUT',cookie:admin,data:{title:'Tập 10',number:10}});
 const afterNoOp=await (await expect('state',200,{cookie:admin})).json();
 assert.equal(afterNoOp.episodes.find(e=>e.id===episodeId).updated,lastAudioEdit);
 // Upload parts out of order and resume after an interrupted upload.
 const large=new Uint8Array(16*1024*1024+17);for(let i=0;i<large.length;i++)large[i]=i%199;
 const init={storyId,title:'Tập 3 (40 - 50).mp3',number:3,filename:'Tập 3 (40 - 50).mp3',size:large.length,fingerprint:'large:123'};r=await expect('admin/uploads',200,{method:'POST',cookie:admin,data:init});const resumable=await r.json();
 const uploadOne=async part=>{const start=(part-1)*resumable.chunkSize;const rr=await expect('admin/uploads/'+resumable.id+'?part='+part,200,{method:'PUT',cookie:admin,raw:large.slice(start,start+resumable.chunkSize)});return rr.json()};
 await Promise.all([uploadOne(3),uploadOne(1)]);await expect('admin/uploads/'+resumable.id,400,{method:'POST',cookie:admin,data:{}});r=await expect('admin/uploads',200,{method:'POST',cookie:admin,data:{...init,resumeId:resumable.id}});const resumed=await r.json();assert.equal(resumed.id,resumable.id);assert.deepEqual(resumed.parts.map(p=>p.partNumber),[1,3]);await uploadOne(2);
 r=await expect('admin/uploads/'+resumable.id,200,{method:'POST',cookie:admin,data:{duration:15}});const resumedEpisode=(await r.json()).id;r=await expect('admin/uploads/'+resumable.id,200,{method:'POST',cookie:admin,data:{}});assert.equal((await r.json()).id,resumedEpisode);r=await expect('state',200,{cookie:admin});state=await r.json();assert.equal(state.episodes.find(e=>e.id===resumedEpisode).title,'Tập 3');r=await expect('media/'+resumedEpisode,206,{cookie:admin,headers:{Range:'bytes=8388590-8388620'}});assert.deepEqual(new Uint8Array(await r.arrayBuffer()),large.slice(8388590,8388621));checks.push('Parallel out-of-order multipart upload, persisted resume, filename cleanup and idempotent completion verified');
 // Exercise old playlists without exposing an endpoint that creates new ones.
 async function legacyPlaylist(id,number,ids,hide=false){
  const rows=await Promise.all(ids.map(source=>db.prepare('SELECT id AS source_id,number AS source_number,object_key,duration,bytes,mime,title FROM episodes WHERE id=?').bind(source).first()));
  if(hide)await db.prepare('UPDATE episodes SET deleted=1 WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).run();
  await db.prepare("INSERT INTO episodes(id,story_id,title,number,object_key,duration,bytes,mime,segments,created) VALUES(?,?,?,?,?,?,?,'application/x-nghe-playlist',?,?)")
   .bind(id,storyId,id,number,'composite:'+id,rows.reduce((n,r)=>n+r.duration,0),rows.reduce((n,r)=>n+r.bytes,0),JSON.stringify(rows),Date.now()).run();
  return id;
 }
 await expect('admin/episodes/'+futureEpisode,200,{method:'PUT',cookie:admin,data:{duration:12}});
 await expect('admin/episodes/merge',410,{method:'POST',cookie:admin,data:{ids:[episodeId,futureEpisode],title:'Tập ghép mới',number:11}});
 const mergedEpisode=await legacyPlaylist('legacy-mix',11,[futureEpisode,episodeId]);
 await legacyAccess({userId:otherId,storyId,whole:false,episodes:[episodeId]});await expect('media/'+mergedEpisode,403,{cookie:other});r=await expect('media/'+mergedEpisode+'?segment=0',206,{cookie:listener,headers:{Range:'bytes=0-43'}});assert.deepEqual(new Uint8Array(await r.arrayBuffer()),new Uint8Array(10));await expect('media/'+mergedEpisode+'?segment=1',200,{cookie:listener});await expect('media/'+mergedEpisode+'?segment=2',404,{cookie:listener});r=await expect('state',200,{cookie:listener});state=await r.json();assert.equal(state.episodes.find(e=>e.id===mergedEpisode).duration,42);assert(state.episodes.find(e=>e.id===mergedEpisode).segments.every(p=>!('object_key'in p)));checks.push('Merged episode timeline, per-segment streaming, authorization and hidden storage keys verified');
 await saveOwned(listener,{episodeId,position:20,duration:30});
 await expect('admin/uploads',409,{method:'POST',cookie:admin,data:{storyId,title:'Tập 10 mới',number:10,filename:'replacement.mp3',size:57,replaceEpisodeId:episodeId}});
 r=await expect('media/'+episodeId,206,{cookie:other,headers:{Range:'bytes=0-43'}});
 assert.deepEqual(new Uint8Array(await r.arrayBuffer()),payload.slice(0,44));
 state=await(await expect('state',200,{cookie:listener})).json();
 assert(state.progress.some(p=>p.episode_id===episodeId&&p.position===20));
 assert.equal(state.episodes.find(e=>e.id===episodeId).media_version,1);
 r=await expect('media/'+mergedEpisode+'?segment=1',206,{cookie:listener,headers:{Range:'bytes=0-43'}});
 assert.deepEqual(new Uint8Array(await r.arrayBuffer()),payload.slice(0,44));
 checks.push('Retired merge and unversioned replacement requests preserve existing files, progress, grants and media versions');
 await expect('admin/episodes/'+episodeId,200,{method:'DELETE',cookie:admin});await expect('media/'+episodeId,404,{cookie:admin});await expect('media/'+mergedEpisode+'?segment=0',200,{method:'HEAD',cookie:listener});r=await expect('state',200,{cookie:admin});state=await r.json();assert(state.deletedEpisodes.some(e=>e.id===episodeId));assert(!state.episodes.some(e=>e.id===episodeId));await expect('admin/episodes/'+episodeId+'/restore',200,{method:'POST',cookie:admin,data:{number:20}});await expect('media/'+episodeId,200,{method:'HEAD',cookie:other});checks.push('Deleted episodes are recoverable; deleting a source does not break existing merged episodes');
 const hiddenMerge=await legacyPlaylist('legacy-hidden',2,[futureEpisode,resumedEpisode],true);await expect('media/'+futureEpisode,404,{cookie:admin});await expect('admin/episodes/'+futureEpisode+'/restore',409,{method:'POST',cookie:admin,data:{number:2}});await expect('admin/episodes/'+futureEpisode+'/restore',200,{method:'POST',cookie:admin,data:{number:200}});await expect('media/'+hiddenMerge+'?segment=1',200,{method:'HEAD',cookie:listener});checks.push('Legacy hidden originals survive; restore rejects numbering conflicts and supports a new number');
 await expect('favorite',200,{method:'POST',cookie:listener,data:{storyId,active:true}});r=await expect('state',200,{cookie:listener});state=await r.json();assert(state.favorites.includes(storyId));checks.push('Favorites persist per user');
 // Defaults, notifications and visibility are exercised against the real Worker routes.
 r=await expect('admin/stories',200,{method:'POST',cookie:admin,data:{title:'Default author and mode'}});const defaultStory=(await r.json()).id;
 r=await expect('state',200,{cookie:admin});state=await r.json();assert(!('author' in state.stories.find(s=>s.id===defaultStory)));assert(!('description' in state.stories.find(s=>s.id===defaultStory)));assert.equal(state.stories.find(s=>s.id===defaultStory).visibility,'public');
 await expect('admin/stories/'+defaultStory,200,{method:'PUT',cookie:admin,data:{author:'   ',realms:'Luyện Khí\nTrúc Cơ\nKim Đan'}});r=await expect('state',200);state=await r.json();assert.equal(state.stories.find(s=>s.id===defaultStory).realms,'Luyện Khí\nTrúc Cơ\nKim Đan');assert(!('visibility' in state.stories[0]));
 await expect('admin/stories/'+defaultStory,200,{method:'DELETE',cookie:admin});await expect('admin/trash/'+defaultStory,200,{method:'DELETE',cookie:admin,data:{confirm:defaultStory}});checks.push('Author and introduction are omitted; public visibility and editable realms are preserved');
 r=await expect('notifications',200,{cookie:listener});assert.equal((await r.json()).items.length,0);await expect('notifications',401);
 r=await expect('admin/uploads',200,{method:'POST',cookie:admin,data:{storyId,title:'',number:300,filename:'Tập 300 (2820 - 2828).wav',size:16,duration:10}});const notifiedUpload=await r.json();await expect('admin/uploads/'+notifiedUpload.id+'?part=1',200,{method:'PUT',cookie:admin,raw:new Uint8Array(16)});r=await expect('admin/uploads/'+notifiedUpload.id,200,{method:'POST',cookie:admin,data:{}});const notifiedEpisode=(await r.json()).id;
 await expect('admin/uploads/'+notifiedUpload.id,200,{method:'POST',cookie:admin,data:{}});r=await expect('notifications',200,{cookie:listener});let notices=await r.json();assert.equal(notices.items.length,1);assert.equal(notices.items[0].title,'Tập 300');assert.equal(notices.items[0].kind,'new');assert.equal(notices.unread,1);const newNotice=notices.items[0].id;
 r=await expect('notifications',200,{cookie:other});assert.equal((await r.json()).items.length,0);await expect('notifications/'+newNotice,404,{method:'POST',cookie:other,data:{}});await expect('notifications/'+newNotice,200,{method:'POST',cookie:listener,data:{}});r=await expect('state',200,{cookie:listener});assert.equal((await r.json()).notificationUnread,0);
 await expect('favorite',200,{method:'POST',cookie:other,data:{storyId,active:true}});await expect('admin/episodes/'+notifiedEpisode,200,{method:'PUT',cookie:admin,data:{title:'Tập 301 (30 - 40).MP3',number:301,isPublic:true}});r=await expect('notifications?q='+encodeURIComponent('Tập 301'),200,{cookie:listener});notices=await r.json();assert.equal(notices.items.length,0);assert.equal(notices.unread,0);
 await expect('notifications/read-all',200,{method:'POST',cookie:listener,data:{until:Date.now()}});r=await expect('notifications',200,{cookie:other});assert.equal((await r.json()).unread,0);r=await expect('notifications',200,{cookie:listener});assert.equal((await r.json()).unread,0);checks.push('Only current followers receive an event on first release; search, per-user unread/read-all and recipient isolation verified');
 // All-access and public audio never bypass private story visibility.
 await legacyAccess({userId:listenerId,storyId:'*',whole:true,episodes:[]});await expect('admin/stories/'+storyId,200,{method:'PUT',cookie:admin,data:{visibility:'private',realms:'Cảnh giới chỉ người được cấp quyền xem mới đọc được'}});
 for(const cookie of [undefined,listener,other]){r=await expect('state',200,{cookie});state=await r.json();assert(!state.stories.some(s=>s.id===storyId));assert(!state.episodes.some(e=>e.story_id===storyId));assert(!state.grants.some(g=>g.story_id===storyId));assert(!state.favorites.includes(storyId));assert(!state.progress.some(p=>p.episode_id===episodeId));assert.equal(state.storyViewers.length,0);await expect('covers/'+storyId,404,{cookie});await expect('media/'+notifiedEpisode,cookie?404:401,{cookie});await expect('comments?storyId='+storyId,404,{cookie});if(cookie){await expect('favorite',404,{method:'POST',cookie,data:{storyId,active:true}});await expect('comments',404,{method:'POST',cookie,data:{storyId,body:'Blocked by visibility'}});r=await expect('notifications',200,{cookie});assert.equal((await r.json()).items.length,0)}}
 for(const id of [listenerId,otherId]){
   await expect('admin/stories/'+storyId+'/viewers',200,{method:'PUT',cookie:admin,data:{userId:id,allowed:true}});
   assert((await (await expect('state',200,{cookie:admin})).json()).storyViewers.some(v=>v.story_id===storyId&&v.user_id===id));
   await expect('admin/stories/'+storyId+'/viewers',200,{method:'PUT',cookie:admin,data:{userId:id,allowed:false}});
   await expect('admin/users/'+id+'/attention',403,{method:'PUT',cookie:listener,data:{attention:true}});
   await expect('admin/users/'+id+'/attention',200,{method:'PUT',cookie:admin,data:{attention:true}});
 }
 await expect('admin/stories/'+storyId+'/viewers',403,{method:'PUT',cookie:listener,data:{userId:listenerId,allowed:true}});await expect('admin/stories/'+storyId+'/viewers',200,{method:'PUT',cookie:admin,data:{userId:listenerId,allowed:true}});
 r=await expect('state',200,{cookie:listener});state=await r.json();assert(state.stories.some(s=>s.id===storyId));assert(!('visibility' in state.stories.find(s=>s.id===storyId)));assert.equal(state.stories.find(s=>s.id===storyId).realms,'Cảnh giới chỉ người được cấp quyền xem mới đọc được');await expect('media/'+episodeId,200,{method:'HEAD',cookie:listener});await expect('covers/'+storyId,200,{cookie:listener});
 await expect('admin/stories/'+storyId+'/viewers',200,{method:'PUT',cookie:admin,data:{userId:otherId,allowed:true}});await expect('media/'+notifiedEpisode,200,{method:'HEAD',cookie:other});await expect('media/'+mergedEpisode,403,{cookie:other});await expect('media/'+episodeId,200,{method:'HEAD',cookie:other});r=await expect('notifications',200,{cookie:listener});assert.equal((await r.json()).items.length,1);
 await expect('admin/stories/'+storyId+'/viewers',200,{method:'PUT',cookie:admin,data:{userId:listenerId,allowed:false}});await expect('media/'+notifiedEpisode,404,{cookie:listener});await expect('comments?storyId='+storyId,404,{cookie:listener});r=await expect('state',200,{cookie:admin});state=await r.json();assert(state.stories.some(s=>s.id===storyId));assert(state.storyViewers.some(v=>v.user_id===otherId&&v.story_id===storyId));checks.push('Private stories, covers, public audio, grants, progress, favorites and notifications stay hidden even from all-access users; explicit viewers and revocation enforced');
 await expect('admin/stories/'+storyId,200,{method:'PUT',cookie:admin,data:{visibility:'public'}});await legacyAccess({userId:listenerId,storyId:'*',whole:false,episodes:[]});await expect('favorite',200,{method:'POST',cookie:other,data:{storyId,active:false}});r=await expect('notifications',200,{cookie:other});assert.equal((await r.json()).items.length,0);
 // A real WAV container and its PCM data survive upload, storage and streaming unchanged.
 const samples=48000*2,wav=Buffer.alloc(44+samples*4);wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22);wav.writeUInt32LE(48000,24);wav.writeUInt32LE(48000*4,28);wav.writeUInt16LE(4,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);for(let i=0;i<samples;i++){wav.writeInt16LE(Math.round(.95*32767*Math.sin(i*.079)),44+i*4);wav.writeInt16LE(Math.round(.2*32767*Math.cos(i*.061)),46+i*4)}
 r=await expect('admin/uploads',200,{method:'POST',cookie:admin,data:{storyId,title:'',number:400,filename:'Tập 400 (1 - 2).wav',size:wav.length,duration:2}});const originalUpload=await r.json(),originalHash=createHash('sha256').update(wav).digest('hex');await expect('admin/uploads/'+originalUpload.id+'?part=1',422,{method:'PUT',cookie:admin,raw:wav,headers:{'X-Audio-SHA256':'0'.repeat(64)}});r=await expect('admin/uploads/'+originalUpload.id,200,{cookie:admin});assert.equal((await r.json()).parts.length,0);r=await expect('admin/uploads/'+originalUpload.id+'?part=1',200,{method:'PUT',cookie:admin,raw:wav,headers:{'X-Audio-SHA256':originalHash}});assert.equal((await r.json()).sha256,originalHash);r=await expect('admin/uploads/'+originalUpload.id,200,{method:'POST',cookie:admin,data:{}});const originalEpisode=await r.json();assert.equal(originalEpisode.integrityVerified,true);r=await expect('media/'+originalEpisode.id,200,{cookie:listener});const storedWav=Buffer.from(await r.arrayBuffer());assert.deepEqual(storedWav,wav);assert.equal(createHash('sha256').update(storedWav).digest('hex'),originalHash);r=await expect('admin/uploads/'+originalUpload.id,200,{method:'POST',cookie:admin,data:{}});assert.equal((await r.json()).integrityVerified,true);checks.push('WAV header, stereo PCM and SHA-256 survive upload/stream byte-for-byte; mismatched chunks are rejected before storage');
 // Internal audio cache is shared only after the current request passes auth and visibility checks.
 r=await expect('media/'+notifiedEpisode,206,{cookie:other,headers:{Range:'bytes=0-15'}});assert.equal((await r.arrayBuffer()).byteLength,16);r=await expect('media/'+notifiedEpisode,206,{cookie:listener,headers:{Range:'bytes=0-15'}});assert.equal(r.headers.get('x-audio-cache'),'HIT');await r.arrayBuffer();await expect('media/'+notifiedEpisode,401,{method:'HEAD'});await expect('media/'+notifiedEpisode,401,{headers:{Range:'bytes=0-15'}});await expect('admin/episodes/'+notifiedEpisode,200,{method:'PUT',cookie:admin,data:{isPublic:false}});await expect('media/'+notifiedEpisode,403,{cookie:other,headers:{Range:'bytes=0-15'}});await expect('admin/episodes/'+notifiedEpisode,200,{method:'PUT',cookie:admin,data:{isPublic:true}});checks.push('Shared edge audio cache never bypasses sign-in or revoked listening permissions');
 r=await expect('media/'+hiddenMerge+'?segment=1',206,{cookie:listener,headers:{Range:'bytes=0-'}});assert.equal(Number(r.headers.get('content-length')),2*1024*1024);assert.equal((await r.arrayBuffer()).byteLength,2*1024*1024);await expect('media/'+hiddenMerge+'?segment=1',416,{cookie:listener,headers:{Range:'bytes=-0'}});checks.push('Open-ended large audio reads are bounded to 2 MB; malformed suffix ranges are rejected');
 // A deliberately scrambled selection and nested merge must retain ascending source numbers.
 await expect('admin/episodes/merge',410,{method:'POST',cookie:admin,data:{ids:[mergedEpisode,notifiedEpisode],title:'Nested ascending test',number:500}});
 assert.equal(await db.prepare("SELECT id FROM episodes WHERE number=500 AND story_id=?").bind(storyId).first(),null);
 const parallelStart=performance.now(),concurrency=24;
 const parallel=await Promise.all(Array.from({length:concurrency},async(_,i)=>{const rr=await expect('media/'+hiddenMerge+'?segment=1',206,{cookie:i%2?listener:admin,headers:{Range:'bytes=0-65535'}});assert.equal((await rr.arrayBuffer()).byteLength,65536);const sr=await expect('state',200,{cookie:i%2?listener:admin});assert((await sr.json()).stories.some(s=>s.id===storyId));return true}));assert.equal(parallel.length,concurrency);console.log(JSON.stringify({isolatedConcurrentClients:concurrency,rangeBytesPerRead:65536,elapsedMs:Math.round(performance.now()-parallelStart)}));checks.push('Twenty-four concurrent isolated streaming/state clients complete without permission leaks or API failures');
 // A listener's progress, explicit grant and place in the list belong to the episode.
 const currentFile=()=>db.prepare('SELECT * FROM episodes WHERE id=?').bind(originalEpisode.id).first();
 const initialFile=await currentFile();
 await expect('admin/episode-labels/'+storyId,200,{method:'PUT',cookie:admin,data:{
   youtube:true,episodes:[{id:originalEpisode.id,updated:initialFile.updated}]}});
 await db.prepare('UPDATE episodes SET manual_order=7 WHERE id=?').bind(originalEpisode.id).run();
 const beforeFile=await currentFile();
 assert.equal(beforeFile.on_youtube,1);
 assert.equal(beforeFile.audio_activity,initialFile.audio_activity);
 await legacyAccess({userId:listenerId,storyId,whole:false,episodes:[beforeFile.id]});
 await saveOwned(listener,{episodeId:beforeFile.id,position:1.5,duration:2});
 const beforeNotices=(await (await expect('notifications',200,{cookie:listener})).json());
 assert.equal(beforeNotices.unread,1);
 const wave2=Buffer.from(wav);wave2.fill(0,44);
 const newHash=createHash('sha256').update(wave2).digest('hex');
 const replaceRequest={storyId,number:400,replaceEpisodeId:beforeFile.id,mediaVersion:beforeFile.media_version,
   updated:beforeFile.updated,filename:'Tập 999.wav',title:'Should not rename',size:wave2.length,fingerprint:'wave-2'};
 const beginReplace=async(data=replaceRequest,code=200,cookie=admin)=>
   (await expect('admin/uploads',code,{method:'POST',cookie,data})).json();
 await beginReplace(replaceRequest,403,listener);
 await beginReplace({...replaceRequest,updated:initialFile.updated},409);
 const cancelled=await beginReplace();
 await expect('admin/uploads/'+cancelled.id,200,{method:'DELETE',cookie:admin});
 assert.deepEqual(await currentFile(),beforeFile);
 const swap=await beginReplace(),swapRoute='admin/uploads/'+swap.id;
 await expect(swapRoute+'?part=1',422,{method:'PUT',cookie:admin,raw:wave2});
 const part=await (await expect(swapRoute+'?part=1',200,{method:'PUT',cookie:admin,raw:wave2,headers:{'X-Audio-SHA256':newHash}})).json();
 assert.equal((await beginReplace({...replaceRequest,resumeId:swap.id})).parts[0].sha256,newHash);
 const finishSwap={method:'POST',cookie:admin,data:{parts:[part],duration:2}};
 await expect(swapRoute,422,{...finishSwap,data:{parts:[part],duration:0}});
 assert.deepEqual(await currentFile(),beforeFile);
 for(let attempt=0;attempt<2;attempt++){
   const receipt=await (await expect(swapRoute,200,finishSwap)).json();
   assert.equal(receipt.id,beforeFile.id);assert(receipt.integrityVerified);
 }
 const afterFile=await currentFile();
 for(const k of ['id','number','story_id','title','manual_order','created','on_youtube','is_public','published'])
   assert.equal(afterFile[k],beforeFile[k],k);
 assert.equal(afterFile.media_version,beforeFile.media_version+1);
 assert(afterFile.audio_activity>beforeFile.audio_activity);
 assert.notEqual(afterFile.object_key,beforeFile.object_key);
 assert.deepEqual(Buffer.from(await (await expect('media/'+afterFile.id,200,{cookie:listener})).arrayBuffer()),wave2);
 assert.equal((await db.prepare('SELECT position FROM progress WHERE user_id=? AND episode_id=?').bind(listenerId,afterFile.id).first()).position,1.5);
 await beginReplace(replaceRequest,409);
 // Hiding and restoring a published episode must not create another release.
 for(const published of [false,true]){
   await expect('admin/release/'+afterFile.id,200,{method:'PUT',cookie:admin,data:{published}});
   assert.equal((await currentFile()).audio_activity,afterFile.audio_activity);
 }
 const afterNotices=await (await expect('notifications',200,{cookie:listener})).json();
 assert.deepEqual(afterNotices.items.map(n=>n.id),beforeNotices.items.map(n=>n.id));
 assert.equal(afterNotices.unread,beforeNotices.unread);
 const concurrent=await beginReplace({...replaceRequest,mediaVersion:afterFile.media_version,updated:(await currentFile()).updated});
 const part2=await (await expect('admin/uploads/'+concurrent.id+'?part=1',200,{method:'PUT',cookie:admin,raw:wave2,headers:{'X-Audio-SHA256':newHash}})).json();
 await expect('admin/episodes/'+afterFile.id,200,{method:'PUT',cookie:admin,data:{title:'Sửa thông tin tập'}});
 await expect('admin/uploads/'+concurrent.id,409,{...finishSwap,data:{parts:[part2],duration:2}});
 await expect('admin/uploads/'+concurrent.id,200,{method:'DELETE',cookie:admin});
 assert.equal((await currentFile()).audio_activity,afterFile.audio_activity);
 for(const active of [false,true]){
   await expect('favorite',200,{method:'POST',cookie:listener,data:{storyId,active}});
   assert.equal((await (await expect('notifications',200,{cookie:listener})).json()).items.length,0);
 }
 checks.push('Replace preserves order, title, grants, label and progress, changes bytes once, rejects conflicting edits and never rings the bell. Refollow does not replay events');
 await expect('auth/google/challenge',503,{method:'POST',data:{}});
 await expect('admin/google',403,{method:'PUT',cookie:listener,data:{clientId:''}});
 checks.push('Google login fails closed until configured by admin');
 await expect('auth/login',401,{method:'POST',data:{username:'listener_test',password:'WrongPassword12'}});await expect('auth/logout',200,{method:'POST',cookie:listener,data:{}});await expect('media/'+episodeId,401,{cookie:listener});await expect('auth/renew',401,{method:'POST',cookie:listener});checks.push('Incorrect credentials and invalidated sessions rejected');
 await expect('admin/stories/'+storyId,200,{method:'DELETE',cookie:admin});await expect('media/'+episodeId,404,{cookie:admin});checks.push('Archived stories no longer expose audio');
 r=await expect('state',200,{cookie:admin});state=await r.json();assert(state.trash.some(s=>s.id===storyId));assert(!state.stories.some(s=>s.id===storyId));await expect('covers/'+storyId,401);await expect('admin/trash/'+storyId,200,{method:'POST',cookie:admin,data:{}});await expect('media/'+episodeId,200,{method:'HEAD',cookie:admin});await expect('covers/'+storyId,200);r=await expect('state',200,{cookie:admin});state=await r.json();assert.equal(state.episodes.find(e=>e.id===episodeId).is_public,0);checks.push('Trash hides stories and media; restore preserves covers, episodes and access state');
 r=await expect('admin/chapters?'+new URLSearchParams({storyId,number:'1',title:'Purge fixture',filename:'purge.txt'}),201,{...chapterUpload,cookie:admin});const purgeChapter=(await r.json()).id;
 await expect('admin/trash/'+storyId,404,{method:'DELETE',cookie:admin,data:{confirm:storyId}});await expect('admin/stories/'+storyId,200,{method:'DELETE',cookie:admin});await expect('admin/trash/'+storyId,400,{method:'DELETE',cookie:admin,data:{confirm:'wrong'}});await expect('admin/trash/'+storyId,200,{method:'DELETE',cookie:admin,data:{confirm:storyId}});await expect('covers/'+storyId,404);await expect('media/'+episodeId,404,{cookie:admin});const storage=await mf.getR2Bucket('BUCKET');assert.deepEqual((await storage.list()).objects.map(o=>o.key).sort(),(await db.prepare('SELECT object_key FROM chapters').all()).results.map(c=>c.object_key).sort());assert.equal(await db.prepare('SELECT id FROM episodes WHERE story_id=?').bind(storyId).first(),null);assert.equal(await db.prepare('SELECT id FROM grants WHERE story_id=?').bind(storyId).first(),null);assert.equal(await db.prepare('SELECT id FROM chapters WHERE id=?').bind(purgeChapter).first(),null);checks.push('Permanent deletion requires trash and confirmation, removes that story’s Chap/audio objects and dependent rows, preserves other stories');
 // Retired endpoints cannot be invoked through old UI, bookmarked links or direct API calls.
 const before=await db.prepare('SELECT id,username,password FROM users ORDER BY id').all();
 for(const cookie of [undefined,admin,other])for(const [path,method] of [['auth/forgot','POST'],['auth/reset/verify','POST'],['auth/reset','POST'],['admin/email','GET'],['admin/drive/status','GET'],['admin/drive/connect','POST'],['admin/drive/callback?code=old','GET'],['admin/drive/files','GET'],['admin/drive/import','POST'],['admin/drive/disconnect','POST'],['admin/accounts/export','POST'],['admin/accounts/import','POST'],['admin/users/'+otherId+'/password','PUT']])await expect(path,404,{method,cookie,data:method==='GET'?undefined:{password:'Must-Not-Be-Applied-4821'}});
 assert.deepEqual((await db.prepare('SELECT id,username,password FROM users ORDER BY id').all()).results,before.results);
 await expect('auth/login',200,{method:'POST',data:{username:'other_listener',password:'Other-Test-Password-4821'}});checks.push('Removed reset, Drive and account-transfer endpoints return 404 without modifying accounts');
 const legacy=await db.prepare("SELECT author,description FROM stories WHERE id='demo-mien-an-nhien'").first();
 await expect('admin/stories/demo-mien-an-nhien',200,{method:'PUT',cookie:admin,data:{title:'Renamed legacy story',author:'Ignored',description:'Ignored'}});
 assert.deepEqual(await db.prepare("SELECT author,description FROM stories WHERE id='demo-mien-an-nhien'").first(),legacy);checks.push('Editing stories preserves legacy metadata in storage while omitting it from the website');
 await legacyAccess({userId:otherId,storyId:'demo-mien-an-nhien',whole:true,episodes:[]});
 await expect('listening',200,{method:'POST',cookie:other,data:{device:'isolated-device-123',episodeId:'demo-ep-1',position:12,playing:true}});
 await expect('admin/listening',403,{cookie:other});const presence=await(await expect('admin/listening',200,{cookie:admin})).json();assert.equal(presence.items[0].episode_id,'demo-ep-1');await expect('listening',200,{method:'POST',cookie:other,data:{device:'isolated-device-123',closed:true}});assert.equal((await(await expect('admin/listening',200,{cookie:admin})).json()).items.length,0);checks.push('Listening administration still records and closes authorized sessions');
 const longEmail='listener.'+'x'.repeat(50)+'@'+'d'.repeat(35)+'.example.test';await expect('auth/register',200,{method:'POST',data:{username:'long_email_listener',email:longEmail,password:'Long-Email-Password-48271'}});await expect('auth/login',200,{method:'POST',data:{username:longEmail,password:'Long-Email-Password-48271'}});checks.push('Registered email addresses longer than 80 characters can also sign in');
 { // File lifecycle tests use isolated objects and rows only.
 const listener=extractCookie(await expect('auth/login',200,{method:'POST',data:{username:'listener_test',password:'Test-Listener-28371'}}));
 const filesStory=(await(await expect('admin/stories',200,{method:'POST',cookie:admin,data:{title:'File lifecycle fixtures',genre:'Khác',color:'#526b5c',art:0}})).json()).id;
 const filesBucket=await mf.getR2Bucket('BUCKET');
 const oldChap=(await(await expect('admin/chapters?'+new URLSearchParams({storyId:filesStory,number:'1',title:'Original',filename:'original.txt'}),201,{...chapterUpload,cookie:admin})).json()).id;
 const oldKey=(await db.prepare('SELECT object_key FROM chapters WHERE id=?').bind(oldChap).first()).object_key;
 await expect('admin/chapters/'+oldChap+'/progress',200,{method:'PUT',cookie:admin,data:{page:0,revision:0}});
 for(const cookie of [undefined,listener])for(const [suffix,method] of [['','DELETE'],['/restore','POST'],['/purge','DELETE']])await expect('admin/chapters/'+oldChap+suffix,cookie?403:401,{method,cookie,data:{confirm:oldChap}});
 await expect('admin/chapters/'+oldChap+'/purge',409,{method:'DELETE',cookie:admin,data:{confirm:oldChap}});
 const replacementBytes=Buffer.from('Bản mới giữ nguyên UTF-8. 🌿\r\n');
 const replacementRequest={method:'POST',cookie:admin,data:{storyId:filesStory,title:'Replaced',number:1,filename:'new.txt',size:replacementBytes.length,fingerprint:'replacement-fixture',replaceChapterId:oldChap}};
 const replaceSession=(await(await expect('admin/chapter-uploads',200,replacementRequest)).json()).id;
 assert.equal((await(await expect('admin/chapters/'+oldChap,200,{cookie:admin})).json()).chapter.body,chapterBody);
 await expect('admin/chapter-uploads/'+replaceSession,400,{method:'POST',cookie:admin,data:{}});
 await expect('admin/chapter-uploads/'+replaceSession+'?part=1',200,{method:'PUT',cookie:admin,raw:replacementBytes,headers:{'X-Text-SHA256':createHash('sha256').update(replacementBytes).digest('hex')}});
 const replaced=(await(await expect('admin/chapter-uploads/'+replaceSession,200,{method:'POST',cookie:admin,data:{}})).json()).id;
 assert.notEqual(replaced,oldChap);assert.equal((await(await expect('admin/chapters/'+replaced,200,{cookie:admin})).json()).chapter.body,replacementBytes.toString());
 assert.equal((await(await expect('admin/chapter-uploads',200,replacementRequest)).json()).completedChapterId,replaced);
 await expect('admin/chapter-uploads/'+replaceSession,200,{method:'POST',cookie:admin,data:{}});
 for(const suffix of ['','/search?q=dong','/progress'])await expect('admin/chapters/'+oldChap+suffix,404,{cookie:admin});
 await expect('admin/chapters/'+oldChap+'/progress',404,{method:'PUT',cookie:admin,data:{page:0,revision:1}});
 assert.equal((await(await expect('admin/chapters?storyId='+filesStory,200,{cookie:admin})).json()).items[0].id,replaced);
 assert.equal((await(await expect('admin/chapters?storyId='+filesStory+'&deleted=1',200,{cookie:admin})).json()).items[0].id,oldChap);
 await expect('admin/chapters/'+oldChap+'/restore',409,{method:'POST',cookie:admin,data:{number:1}});
 await expect('admin/chapters/'+oldChap+'/restore',200,{method:'POST',cookie:admin,data:{number:2}});
 await expect('admin/chapters/'+oldChap,200,{method:'DELETE',cookie:admin});
 await expect('admin/chapters/'+oldChap+'/purge',400,{method:'DELETE',cookie:admin,data:{confirm:'wrong'}});
 await expect('admin/chapters/'+oldChap+'/purge',200,{method:'DELETE',cookie:admin,data:{confirm:oldChap}});
 assert.equal(await filesBucket.head(oldKey),null);assert.equal(await db.prepare('SELECT * FROM reading_progress WHERE chapter_id=?').bind(oldChap).first(),null);
 assert.equal(await db.prepare('SELECT * FROM chapter_uploads WHERE id=?').bind(replaceSession).first(),null);
 assert.equal(await db.prepare('SELECT * FROM chapter_upload_parts WHERE upload_id=?').bind(replaceSession).first(),null);
 await expect('admin/chapters/'+replaced,200,{cookie:admin});
 checks.push('Chap overwrite keeps the old file until verified finalize, swaps atomically and idempotently, archives old text and fences stale reader writes; restore conflicts and confirmed purge clean R2, receipts, parts and reading progress');
 // Purge a target while its replacement upload is pending: the late finalize cannot revive it.
 const pendingRequest={...replacementRequest,data:{...replacementRequest.data,replaceChapterId:replaced,fingerprint:'pending-replacement'}};
 const pendingReplace=(await(await expect('admin/chapter-uploads',200,pendingRequest)).json()).id;
 await expect('admin/chapter-uploads/'+pendingReplace+'?part=1',200,{method:'PUT',cookie:admin,raw:replacementBytes,headers:{'X-Text-SHA256':createHash('sha256').update(replacementBytes).digest('hex')}});
 const replacedKey=(await db.prepare('SELECT object_key FROM chapters WHERE id=?').bind(replaced).first()).object_key;
 await expect('admin/chapters/'+replaced,200,{method:'DELETE',cookie:admin});
 await db.prepare('UPDATE chapters SET deleted=2 WHERE id=?').bind(replaced).run();
 await expect('admin/chapters/'+replaced+'/restore',409,{method:'POST',cookie:admin,data:{number:1}});
 await expect('admin/chapters/'+replaced+'/purge',200,{method:'DELETE',cookie:admin,data:{confirm:replaced}});
 await expect('admin/chapter-uploads/'+pendingReplace,404,{method:'POST',cookie:admin,data:{}});assert.equal(await filesBucket.head(replacedKey),null);
 checks.push('An interrupted Chap purge stays un-restorable and retryable; purge removes pending replacements so late finalization cannot recreate deleted content');
 const audioKey='audio/purge-source.wav';await filesBucket.put(audioKey,new Uint8Array([1,2,3,4]));
 await db.prepare("INSERT INTO episodes(id,story_id,title,number,object_key,duration,bytes,mime,created) VALUES('purge-audio',?,'Purge audio',1,?,30,4,'audio/wav',1)").bind(filesStory,audioKey).run();
 await db.prepare("INSERT INTO episodes(id,story_id,title,number,object_key,duration,bytes,mime,segments,created) VALUES('purge-composite',?,'Keep merged audio',2,'composite:purge-composite',30,4,'application/x-nghe-playlist',?,1)").bind(filesStory,JSON.stringify([{object_key:audioKey,duration:30,bytes:4,mime:'audio/wav',title:'Purge audio'}])).run();
 await legacyAccess({userId:listenerId,storyId:filesStory,whole:false,episodes:['purge-audio']});
 await saveOwned(listener,{episodeId:'purge-audio',position:12,duration:30});
 await expect('listening',200,{method:'POST',cookie:listener,data:{device:'purge-audio-presence',episodeId:'purge-audio',position:12,playing:true}});
 for(const cookie of [undefined,listener])await expect('admin/episodes/purge-audio/purge',cookie?403:401,{method:'DELETE',cookie,data:{confirm:'purge-audio'}});
 await expect('admin/episodes/purge-audio/purge',409,{method:'DELETE',cookie:admin,data:{confirm:'purge-audio'}});
 const pendingAudio=(await(await expect('admin/uploads',200,{method:'POST',cookie:admin,data:{storyId:filesStory,number:99,title:'Pending audio replacement',filename:'replacement.wav',size:4,duration:30,fingerprint:'pending-audio-purge'}})).json()).id;
 await expect('admin/uploads/'+pendingAudio+'?part=1',200,{method:'PUT',cookie:admin,raw:new Uint8Array([1,2,3,4])});
 await db.prepare("UPDATE uploads SET number=1,replace_episode_id='purge-audio' WHERE id=?").bind(pendingAudio).run();
 await expect('admin/uploads/'+pendingAudio,410,{method:'POST',cookie:admin,data:{}});
 await expect('admin/uploads/'+pendingAudio+'?part=1',410,{method:'PUT',cookie:admin,raw:new Uint8Array(4)});
 await expect('admin/episodes/purge-audio',200,{method:'DELETE',cookie:admin});
 await expect('admin/episodes/purge-audio/purge',400,{method:'DELETE',cookie:admin,data:{confirm:'wrong'}});
 await expect('admin/episodes/purge-audio/purge',200,{method:'DELETE',cookie:admin,data:{confirm:'purge-audio'}});
 await expect('admin/uploads/'+pendingAudio,404,{method:'POST',cookie:admin,data:{}});assert.equal(await db.prepare('SELECT * FROM upload_parts WHERE upload_id=?').bind(pendingAudio).first(),null);
 for(const table of ['progress','grants','listening_presence','story_events'])assert.equal(await db.prepare('SELECT * FROM '+table+' WHERE episode_id=?').bind('purge-audio').first(),null);
 assert(await filesBucket.head(audioKey));await expect('media/purge-composite?segment=0',200,{cookie:admin});
 await expect('admin/episodes/purge-composite',200,{method:'DELETE',cookie:admin});
 await db.prepare("UPDATE episodes SET deleted=2 WHERE id='purge-composite'").run();
 await expect('admin/episodes/purge-composite/restore',409,{method:'POST',cookie:admin,data:{number:2}});
 await expect('admin/episodes/purge-composite/purge',200,{method:'DELETE',cookie:admin,data:{confirm:'purge-composite'}});
 assert.equal(await filesBucket.head(audioKey),null);await expect('media/purge-composite?segment=0',404,{cookie:admin});
 checks.push('Confirmed Audio purge removes progress, episode grants, presence and events; shared bytes remain playable by a merged episode and disappear after its final reference is purged');
 await testAudioTrash({db,bucket:filesBucket,admin,listener,expect,checks});
 }
 await testAccountAccess({admin,db,bucket:await mf.getR2Bucket('BUCKET'),request,expect,extractCookie,checks});
 // A seeded limit checks only the application quota, using isolated test data.
 const limitKey=createHash('sha256').update('account:quota_test').digest('hex');
 await db.prepare('INSERT OR REPLACE INTO attempts (id,count,window) VALUES(?,?,?)').bind(limitKey,12,Date.now()).run();
 const limited=await expect('auth/login',429,{method:'POST',data:{username:'quota_test',password:'fixture-only'}});
 assert.equal(limited.headers.get('Retry-After'),'900');
 checks.push('Durable authentication quota stops the operation before password verification');
 console.log(JSON.stringify({passed:checks.length,checks},null,2));
}finally{await mf.dispose()}
