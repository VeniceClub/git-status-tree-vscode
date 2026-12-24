'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { classify, parseIndex, parseStatus, mergeEntries, readSnapshot, buildTree, sumChanged } = require('../src/git');

test('porcelain XY classification including all unresolved merge pairs', () => {
  for (const xy of ['DD','AU','UD','UA','DU','AA','UU']) assert.equal(classify(xy), 'conflict');
  const cases = {'  ':'clean',' M':'modified','M ':'staged','MM':'mixed','A ':'added','AM':'mixed',
    '??':'untracked','!!':'ignored',' D':'deleted','D ':'deleted','R ':'renamed',' T':'modified'};
  for (const [xy,status] of Object.entries(cases)) assert.equal(classify(xy),status,xy);
});

test('NUL parser supports spaces, newlines, Unicode, copies and renames', () => {
  const entries = parseStatus(' M src/hello world.txt\0R  new 名字.txt\0old 名字.txt\0?? line\nname.txt\0C  copied.txt\0a.txt\0');
  assert.deepEqual(entries.map(e => [e.path,e.oldPath,e.state]), [
    ['src/hello world.txt',undefined,'modified'],['new 名字.txt','old 名字.txt','renamed'],
    ['line\nname.txt',undefined,'untracked'],['copied.txt','a.txt','renamed']
  ]);
  const index = parseIndex('100644 aabbcc 0\tfile.txt\0' + '160000 bbccdd 0\tsubmodule\0' +
    '100644 aa 1\tconflicted.txt\0' + '100644 bb 2\tconflicted.txt\0');
  assert.equal(index.get('file.txt').state,'clean');
  assert.equal(index.get('submodule').kind,'submodule');
  assert.equal(index.get('conflicted.txt').state,'conflict');
});

test('tree aggregation prioritizes conflicts and supports changes-only', () => {
  const entries = [{path:'src/clean.js',state:'clean',kind:'file'},{path:'src/dirty.js',state:'modified',kind:'file'},
    {path:'src/nested/conflict.js',state:'conflict',kind:'file'},{path:'readme.md',state:'clean',kind:'file'}];
  const tree = buildTree(entries);
  assert.equal(tree.state,'conflict');
  assert.equal(tree.children[0].state,'conflict');
  assert.equal(tree.children[0].children[0].name,'nested');
  assert.equal(sumChanged(tree.counts),2);
  const filtered = buildTree(entries,true);
  assert.equal(filtered.children.length,1);
  assert.deepEqual(filtered.children[0].children.map(x=>x.name),['nested','dirty.js']);
  assert.equal(filtered.counts.clean,0);
});

test('directory/file collision stays visible and ignores paths do not override tracked files', () => {
  const index = parseIndex('100644 aaaa 0\tx\0');
  const entries = mergeEntries(index,parseStatus(' D x\0?? x/new.txt\0'),'x\0cache/\0');
  const tree = buildTree(entries);
  assert.equal(tree.counts.deleted,1);
  assert.equal(tree.counts.untracked,1);
  assert.equal(tree.counts.ignored,1);
  assert.equal(tree.children.filter(x=>x.name==='x').length,2);
});

async function repo(t) {
  const dir = await fs.mkdtemp(path.join(__dirname,'.repo-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  function git(...args) {
    return execFileSync('git',['-c','core.hooksPath='+path.join(dir,'.no-hooks'),...args],{
      cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe'],
      env:{...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null'}
    });
  }
  git('init','-b','main');
  git('config','user.name','Test User');
  git('config','user.email','test@example.invalid');
  git('config','commit.gpgsign','false');
  async function write(rel,content='content\n') {
    const f=path.join(dir,rel);
    await fs.mkdir(path.dirname(f),{recursive:true});
    await fs.writeFile(f,content);
  }
  async function snapshot(ignored=false) {
    return new Map((await readSnapshot('git',dir,ignored)).map(x=>[x.path,x]));
  }
  return {dir,git,write,snapshot};
}

test('actual repo: committed, modified, staged, mixed, added, untracked, deleted, renamed, ignored; commit refresh', async t=>{
  const r=await repo(t);
  const initial=['src/clean.js','src/dirty.js','staged.js','mixed.js','delete.js','old 名字.txt','.gitignore'];
  for (const file of initial) await r.write(file,file==='.gitignore'?'cache/\n':('initial '+file+'\n'));
  r.git('add','--all'); r.git('commit','-m','initial');
  let s=await r.snapshot();
  assert.equal(s.size,initial.length);
  assert.ok([...s.values()].every(e=>e.state==='clean'));
  await r.write('src/dirty.js','edited\n');
  await r.write('staged.js','staged\n'); r.git('add','staged.js');
  await r.write('mixed.js','staged\n'); r.git('add','mixed.js'); await r.write('mixed.js','further edit\n');
  await r.write('new.js'); r.git('add','new.js');
  await r.write('untracked space.txt');
  await fs.rm(path.join(r.dir,'delete.js'));
  r.git('mv','old 名字.txt','new 名字.txt');
  await r.write('cache/generated.dat');
  s=await r.snapshot(true);
  const states={'src/clean.js':'clean','src/dirty.js':'modified','staged.js':'staged','mixed.js':'mixed',
    'new.js':'added','untracked space.txt':'untracked','delete.js':'deleted','new 名字.txt':'renamed','cache':'ignored'};
  for (const [name,state] of Object.entries(states)) assert.equal(s.get(name)?.state,state,name);
  assert.equal(s.get('new 名字.txt').oldPath,'old 名字.txt');
  assert.equal(s.has('old 名字.txt'),false);
  assert.equal(s.get('cache').kind,'opaqueDirectory');
  assert.equal((await r.snapshot()).has('cache'),false);
  r.git('add','--all'); r.git('commit','-m','second');
  s=await r.snapshot();
  assert.ok([...s.values()].every(e=>e.state==='clean'));
  assert.equal(s.has('delete.js'),false);
});

test('actual repo: merge conflict dominates folders and turns clean when resolved and committed', async t=>{
  const r=await repo(t);
  await r.write('src/conflict.txt','base\n');r.git('add','--all');r.git('commit','-m','base');
  r.git('checkout','-b','side');await r.write('src/conflict.txt','side\n');r.git('commit','-am','side');
  r.git('checkout','main');await r.write('src/conflict.txt','main\n');r.git('commit','-am','main');
  assert.throws(()=>r.git('merge','side'));
  let s=await r.snapshot();
  assert.equal(s.get('src/conflict.txt').state,'conflict');
  assert.equal(buildTree([...s.values()]).state,'conflict');
  await r.write('src/conflict.txt','resolved\n');r.git('add','--all');r.git('commit','-m','resolve');
  s=await r.snapshot();
  assert.equal(s.get('src/conflict.txt').state,'clean');
});

test('actual repo: unborn branch has no false clean entries and staged add is not committed', async t=>{
  const r=await repo(t);
  assert.equal((await r.snapshot()).size,0);
  await r.write('fresh.txt');
  assert.equal((await r.snapshot()).get('fresh.txt').state,'untracked');
  r.git('add','fresh.txt');
  assert.equal((await r.snapshot()).get('fresh.txt').state,'added');
});

test('actual repo: rename then recreate old path preserves new untracked path', async t=>{
  const r=await repo(t);
  await r.write('old.txt');r.git('add','--all');r.git('commit','-m','base');
  r.git('mv','old.txt','new.txt');
  await r.write('old.txt','new content\n');
  const s=await r.snapshot();
  assert.equal(s.get('new.txt').state,'renamed');
  assert.equal(s.get('old.txt').state,'untracked');
});

test('actual repo: neutral empty directories are shown, ignored directories pruned, and counts stay file-only',async t=>{
  const r=await repo(t);
  await r.write('.gitignore','cache/\nignored-empty/\n');
  await r.write('src/tracked.txt');r.git('add','--all');r.git('commit','-m','base');
  await fs.mkdir(path.join(r.dir,'src','empty','nested'),{recursive:true});
  await fs.mkdir(path.join(r.dir,'ignored-empty'));
  await r.write('cache/generated.txt');
  const entries=await readSnapshot('git',r.dir,false,true);
  const tree=buildTree(entries);
  const src=tree.children.find(e=>e.name==='src');
  const empty=src.children.find(e=>e.name==='empty');
  assert.equal(src.state,'clean');
  assert.equal(empty.state,'neutral');
  assert.equal(empty.children[0].name,'nested');
  assert.equal(tree.counts.clean,2);
  assert.equal(tree.children.some(e=>e.name==='cache'||e.name==='ignored-empty'),false);
  const withIgnored=buildTree(await readSnapshot('git',r.dir,true,true));
  assert.equal(withIgnored.children.find(e=>e.name==='ignored-empty').state,'ignored');
});

test('non-Git workspace snapshot includes files and empty folders, prunes nested Git roots and metadata',async t=>{
  const dir=await fs.mkdtemp(path.join(__dirname,'.plain-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  await fs.mkdir(path.join(dir,'empty','child'),{recursive:true});
  await fs.mkdir(path.join(dir,'nested-repo'),{recursive:true});
  await fs.mkdir(path.join(dir,'.git'),{recursive:true});
  await fs.writeFile(path.join(dir,'notes.txt'),'plain');
  await fs.writeFile(path.join(dir,'nested-repo','secret.txt'),'nested');
  const {readPlainSnapshot}=require('../src/git');
  const snapshot=await readPlainSnapshot(dir,[path.join(dir,'nested-repo')]);
  assert.ok(snapshot.some(n=>n.path==='notes.txt'&&n.state==='neutral'));
  assert.ok(snapshot.some(n=>n.path==='empty/child'&&n.kind==='directory'));
  assert.equal(snapshot.some(n=>n.path.startsWith('.git')||n.path.startsWith('nested-repo')),false);
});
