#!/usr/bin/env python3
"""Inventory private, local restored backups. This script never exports a live Site."""
import argparse, base64, hashlib, json, os, sqlite3, stat
from pathlib import Path

REQUIRED = set('admin_aliases app_meta app_settings attempts comments episodes favorites genres google_challenges grants notification_reads password_resets progress sessions stories story_events story_viewers upload_parts uploads users'.split())
def ident(name): return '"' + name.replace('"', '""') + '"'
def digest_file(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda:f.read(1024*1024), b''): h.update(block)
    return h.hexdigest()
def canonical(row):
    values=[{'blob':base64.b64encode(v).decode()} if isinstance(v, bytes) else v for v in row]
    return json.dumps(values,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()
def inventory(database, objects):
    database=Path(database).resolve(strict=True);objects=Path(objects).resolve(strict=True)
    if not objects.is_dir(): raise ValueError('Object root must be a directory')
    con=sqlite3.connect(database.as_uri()+'?mode=ro',uri=True)
    con.execute('PRAGMA query_only=ON');con.execute('BEGIN')
    names={r[0] for r in con.execute("SELECT name FROM sqlite_schema WHERE type='table'")}
    if not REQUIRED<=names: raise ValueError('Missing application tables: '+', '.join(sorted(REQUIRED-names)))
    if con.execute('PRAGMA integrity_check').fetchone()[0]!='ok': raise ValueError('SQLite integrity check failed')
    fk_errors=len(con.execute('PRAGMA foreign_key_check').fetchall())
    if fk_errors: raise ValueError('Foreign-key violations: '+str(fk_errors))
    tables={}
    for name in sorted(n for n in names if not n.startswith(('sqlite_','_cf_'))):
        cols=[r[1] for r in con.execute('PRAGMA table_info('+ident(name)+')')]
        h=hashlib.sha256();count=0
        # Stable ordering by every value, independent of insertion/rowid order.
        order=','.join(ident(c)+' COLLATE BINARY' for c in cols)
        for row in con.execute('SELECT * FROM '+ident(name)+' ORDER BY '+order):
            value=canonical(row);h.update(len(value).to_bytes(8,'big'));h.update(value);count+=1
        schema=list(con.execute("SELECT type,name,sql FROM sqlite_schema WHERE tbl_name=? AND sql IS NOT NULL ORDER BY type,name",(name,)))
        tables[name]={'rows':count,'columns':cols,'sha256':h.hexdigest(),'schemaSha256':hashlib.sha256(canonical(schema)).hexdigest()}
    refs=set()
    for key,segments in con.execute('SELECT object_key,segments FROM episodes'):
        if key and not key.startswith(('demo:','composite:')): refs.add(key)
        parts=json.loads(segments or '[]')
        if not isinstance(parts,list): raise ValueError('Invalid episode segments')
        for p in parts:
            key=p.get('object_key')
            if key and not key.startswith('demo:'):refs.add(key)
    brand=con.execute("SELECT value FROM app_settings WHERE key='site_avatar'").fetchone()
    if brand and brand[0]!='default': refs.add('branding/'+brand[0])
    if 'chapters' in names: refs.update(r[0] for r in con.execute('SELECT object_key FROM chapters'))
    if 'sample_key' in [r[1] for r in con.execute('PRAGMA table_info(stories)')]:
        refs.update(r[0] for r in con.execute('SELECT sample_key FROM stories WHERE sample_key IS NOT NULL'))
    for table,col in [('stories','cover_key'),('users','avatar_key')]:
        refs.update(r[0] for r in con.execute('SELECT '+ident(col)+' FROM '+ident(table)+' WHERE '+ident(col)+" IS NOT NULL AND "+ident(col)+"<>''"))
    pending=con.execute('SELECT count(*) FROM uploads WHERE completed_episode_id IS NULL').fetchone()[0]
    if 'chapter_uploads' in names: pending+=con.execute('SELECT count(*) FROM chapter_uploads WHERE completed_chapter_id IS NULL').fetchone()[0]
    external=sum(con.execute("SELECT count(*) FROM "+ident(t)+" WHERE "+ident(c)+" IS NOT NULL AND "+ident(c)+"<>''").fetchone()[0] for t,c in [('stories','cover_url'),('users','avatar_url')])
    con.close()
    files={}
    for root,dirs,names in os.walk(objects,followlinks=False):
        for entry in [*(Path(root)/d for d in dirs),*(Path(root)/n for n in names)]:
            if entry.is_symlink():raise ValueError('Symlinks are not accepted in object backups')
        for name in sorted(names):
            f=Path(root)/name
            if not stat.S_ISREG(f.stat().st_mode):raise ValueError('Non-regular object file')
            key=f.relative_to(objects).as_posix();files[key]={'bytes':f.stat().st_size,'sha256':digest_file(f)}
    missing=sorted(refs-files.keys())
    if missing:raise ValueError('Referenced object files are missing; count='+str(len(missing)))
    return {'format':1,'tables':tables,'objects':files,'objectCount':len(files),'objectBytes':sum(f['bytes'] for f in files.values()),'referencedObjects':len(refs),'pendingUploads':pending,'externalImageUrls':external}
def compare(a,b):
    if a!=b:raise ValueError('Source and restored target inventories differ; no cutover permitted')
    if a['pendingUploads']:raise ValueError('Unfinished multipart uploads must be completed before cutover')
    if a['tables']['users']['rows']==0 or a['tables']['stories']['rows']==0:raise ValueError('Empty migration is not accepted')
def save_private(path,value):
    # Refuse overwrite and restrict mode before writing potentially sensitive object names/hashes.
    with os.fdopen(os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),'w') as f:json.dump(value,f,ensure_ascii=False,indent=2)
def main():
    p=argparse.ArgumentParser(description=__doc__);s=p.add_subparsers(dest='action',required=True)
    i=s.add_parser('inventory');i.add_argument('--database',required=True);i.add_argument('--objects',required=True);i.add_argument('--output',required=True)
    c=s.add_parser('compare');c.add_argument('--source',required=True);c.add_argument('--target',required=True)
    args=p.parse_args()
    try:
        if args.action=='inventory':
            result=inventory(args.database,args.objects);save_private(args.output,result)
            print(json.dumps({'inventorySaved':True,'tables':len(result['tables']),'objects':result['objectCount'],'bytes':result['objectBytes'],'pendingUploads':result['pendingUploads']}))
        else:
            compare(json.loads(Path(args.source).read_text()),json.loads(Path(args.target).read_text()))
            print(json.dumps({'dataMatch':True,'cutoverApproved':False,'next':'Run authenticated acceptance tests and review the cutover plan.'}))
    except (ValueError,OSError,sqlite3.DatabaseError) as e:
        # Do not emit row values, credentials or raw SQLite error statements.
        print(json.dumps({'ok':False,'error':str(e) if isinstance(e,ValueError) else 'Cannot read/verify backup; inspect private local files.'}));raise SystemExit(1)
if __name__=='__main__':main()
