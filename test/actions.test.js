'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Actions, validateName, inside, safeMoveTarget, MIME, CONTENT_SCHEME } = require('../src/actions');
const { fileType } = require('../src/file-icons');

class Uri {
  constructor(fsPath,scheme='file',query='') {Object.assign(this,{fsPath,scheme,authority:'',query,path:fsPath});}
  toString(){return this.scheme+'://'+this.fsPath;}
  static joinPath(uri,...parts){return new Uri(path.join(uri.fsPath,...parts),uri.scheme);}
  static from({scheme,path:pathname,query}){return new Uri(pathname,scheme,query);}
}
async function fixture(t) {
  const dir=await fs.mkdtemp(path.join(__dirname,'.actions-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe'],env:{...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null'}});
  git('init','-b','main');git('config','user.email','test@example.invalid');git('config','user.name','Test User');
  git('config','commit.gpgsign','false');git('config','core.hooksPath',path.join(dir,'.git','no-hooks'));
  await fs.writeFile(path.join(dir,'a.txt'),'base\n');
  await fs.writeFile(path.join(dir,'b.txt'),'base b\n');
  await fs.mkdir(path.join(dir,'target'));
  git('add','--all');git('commit','-m','initial');
  const uri=new Uri(dir);
  let statusCalls=0,schedules=0,pushArgs,pullCalls=0;
  const repo={rootUri:uri,state:{HEAD:{name:'main',upstream:{remote:'origin',name:'main'}}},
    status:async()=>{statusCalls++;},push:async(...args)=>{pushArgs=args;},pull:async()=>{pullCalls++;}};
  const root={kind:'repository',key:uri.toString(),name:'repo',repo,path:'',state:'clean'};
  const provider={roots:[root],repositories:new Map([[root.key,{repo}]]),api:{git:{path:'git'}},schedule(){schedules++;}};
  const inputs=[],confirmations=[],openDialogs=[],executed=[],clipboard=[],logs=[],quickPicks=[];
  const vcs={
    Uri,DataTransferItem:class{constructor(value){this.value=value;}},
    workspace:{fs:{
      stat:async u=>{try{return await fs.stat(u.fsPath);}catch(e){throw e;}},
      createDirectory:u=>fs.mkdir(u.fsPath),
      rename:async(a,b,options)=>{assert.equal(options.overwrite,false);await assert.rejects(fs.stat(b.fsPath),{code:'ENOENT'});await fs.rename(a.fsPath,b.fsPath);},
      copy:async(a,b,options)=>{assert.equal(options.overwrite,false);await fs.cp(a.fsPath,b.fsPath,{recursive:true,force:false,errorOnExist:true});},
      delete:async(u,options)=>fs.rm(u.fsPath,{recursive:options.recursive,force:false})
    },getConfiguration:()=>({get:(_k,fallback)=>fallback})},
    window:{
      showInputBox:async()=>inputs.shift(),
      showWarningMessage:async(_message,_opts,label)=>confirmations.shift()?label:undefined,
      showOpenDialog:async()=>openDialogs.shift(),
      showQuickPick:async options=>{quickPicks.push(options);return options[0];},
      showInformationMessage:()=>{},showErrorMessage:m=>logs.push(m),
      createTerminal:()=>({show(){}})
    },
    commands:{executeCommand:async(...a)=>executed.push(a)},
    env:{clipboard:{writeText:async v=>clipboard.push(v)}}
  };
  const a=new Actions(vcs,provider,{appendLine:m=>logs.push(m)},(_cn,en)=>en);
  const node=(name,state='clean',kind='file')=>({path:name,name:path.basename(name),state,kind,root});
  return {a,dir,git,node,root,repo,provider,inputs,confirmations,openDialogs,executed,clipboard,quickPicks,
    statusCalls:()=>statusCalls,schedules:()=>schedules,pushArgs:()=>pushArgs,pullCalls:()=>pullCalls};
}
test('file name validation, protected directory and self-move guards, icon classification',()=>{
  for(const name of ['','../x','a/b','a\\b','.git','..',' x','a\0b'])assert.ok(validateName(name),name);
  assert.equal(validateName('hello 世界.yaml'),undefined);
  const base=path.resolve(__dirname,'a');
  assert.equal(inside(base,path.join(base,'b')),true);
  assert.equal(inside(base,base+'-sibling'),false);
  assert.equal(safeMoveTarget(new Uri(base),new Uri(path.join(base,'b'))),false);
  assert.equal(safeMoveTarget(new Uri(base),new Uri(path.join(base,'..','c'))),true);
  assert.equal(fileType('kustomization.yaml'),'data');
  assert.equal(fileType('redis.sh'),'shell');
  assert.equal(fileType('main.go'),'code');
  assert.equal(fileType('README.md'),'markdown');
});
test('create, rename, copy, move, and delete use safe explicit operations with actual files',async t=>{
  const f=await fixture(t);
  f.inputs.push('new-folder');
  await f.a.newItem(f.root,true);
  assert.ok((await fs.stat(path.join(f.dir,'new-folder'))).isDirectory());
  const folder=f.node('new-folder','neutral','directory');
  f.inputs.push('notes.txt');
  await f.a.newItem(folder,false);
  const original=path.join(f.dir,'new-folder','notes.txt');
  assert.equal(await fs.readFile(original,'utf8'),'');
  f.inputs.push('notes.txt');
  await assert.rejects(f.a.newItem(folder,false),/already exists/);
  f.inputs.push('renamed.txt');
  await f.a.rename(f.node('new-folder/notes.txt','untracked'));
  await assert.rejects(fs.stat(original),{code:'ENOENT'});
  const renamed=f.node('new-folder/renamed.txt','untracked');
  f.openDialogs.push([new Uri(path.join(f.dir,'target'))]);
  await f.a.transfer(renamed,false);
  assert.equal(await fs.readFile(path.join(f.dir,'target','renamed.txt'),'utf8'),'');
  f.openDialogs.push([new Uri(path.join(f.dir,'target'))]);
  await assert.rejects(f.a.transfer(renamed,false),/exists/);
  f.openDialogs.push([new Uri(f.dir)]);f.confirmations.push(true);
  await f.a.transfer(renamed,true);
  assert.equal(await fs.readFile(path.join(f.dir,'renamed.txt'),'utf8'),'');
  f.confirmations.push(false);
  await f.a.delete(f.node('renamed.txt','untracked'));
  assert.ok(await fs.stat(path.join(f.dir,'renamed.txt')));
  f.confirmations.push(true);
  await f.a.delete(f.node('renamed.txt','untracked'));
  await assert.rejects(fs.stat(path.join(f.dir,'renamed.txt')),{code:'ENOENT'});
  await assert.rejects(f.a.delete(f.root),/cannot be moved/);
  await f.a.copyPath(f.node('a.txt'),true);
  assert.deepEqual(f.clipboard,['a.txt']);
});
test('dragging a file to a folder requires confirmation, rejects existing targets and does not stage',async t=>{
  const f=await fixture(t);
  const target=f.node('target','neutral','directory');
  const item=f.node('a.txt');
  f.confirmations.push(false);
  await f.a.dragMove([item],target);
  assert.ok(await fs.stat(path.join(f.dir,'a.txt')));
  f.confirmations.push(true);
  const data=new Map();
  f.a.dragAndDropController.handleDrag([item],data);
  assert.ok(data.has(MIME));
  await f.a.dragAndDropController.handleDrop(target,data,{isCancellationRequested:false});
  assert.ok(await fs.stat(path.join(f.dir,'target','a.txt')));
  assert.equal(f.git('diff','--cached','--name-only'),'');
  assert.match(f.git('status','--short'),/ D a.txt/);
  assert.ok(f.schedules()>0);
});
test('selected path staging, index-only unstage, staged-only commit, history, diff and remote confirmation',async t=>{
  const f=await fixture(t);
  await fs.writeFile(path.join(f.dir,'a.txt'),'change a\n');
  await fs.writeFile(path.join(f.dir,'b.txt'),'change b\n');
  await f.a.stage(f.node('a.txt','modified'),false);
  assert.equal(f.git('diff','--cached','--name-only').trim(),'a.txt');
  await f.a.stage(f.node('a.txt','staged'),true);
  assert.equal(f.git('diff','--cached','--name-only'),'');
  assert.equal(await fs.readFile(path.join(f.dir,'a.txt'),'utf8'),'change a\n');
  await f.a.stage(f.node('a.txt','modified'),false);
  f.inputs.push('commit a');f.confirmations.push(true);
  await f.a.commit(f.root);
  assert.equal(f.git('log','-1','--format=%s').trim(),'commit a');
  assert.match(f.git('status','--short'),/ M b.txt/);
  assert.equal(f.git('diff','--cached','--name-only'),'');
  await f.a.diff(f.node('b.txt','modified'));
  const cmd=f.executed.at(-1);
  assert.equal(cmd[0],'vscode.diff');
  assert.equal(cmd[1].scheme,CONTENT_SCHEME);
  assert.equal(await f.a.provideContent(cmd[1]),'base b\n');
  await f.a.history(f.node('a.txt'));
  assert.equal(f.quickPicks.at(-1).length,2);
  assert.equal(await f.a.provideContent(f.executed.at(-1)[1]),'change a\n');
  f.confirmations.push(false);
  await f.a.sync(f.root,true);
  assert.equal(f.pushArgs(),undefined);
  f.confirmations.push(true);
  await f.a.sync(f.root,true);
  assert.deepEqual(f.pushArgs(),['origin','HEAD:refs/heads/main',false]);
  f.confirmations.push(true);
  await f.a.sync(f.root,false);
  assert.equal(f.pullCalls(),1);
});

test('multi-select clipboard copies, cuts and pastes with no-overwrite and safe duplicate naming',async t=>{
  const f=await fixture(t), target=f.node('target','neutral','directory');
  const selected=[f.node('a.txt'),f.node('b.txt')];
  await f.a.setClipboard(selected,false);
  await f.a.paste(target);
  assert.equal(await fs.readFile(path.join(f.dir,'target','a.txt'),'utf8'),'base\n');
  assert.equal(await fs.readFile(path.join(f.dir,'target','b.txt'),'utf8'),'base b\n');
  await assert.rejects(f.a.paste(target),/Destination exists/);
  await f.a.duplicate(selected);
  assert.equal(await fs.readFile(path.join(f.dir,'a copy.txt'),'utf8'),'base\n');
  await f.a.duplicate([selected[0]]);
  assert.ok(await fs.stat(path.join(f.dir,'a copy 2.txt')));
  await f.a.setClipboard([f.node('a copy.txt','untracked'),f.node('b copy.txt','untracked')],true);
  f.confirmations.push(false);
  await f.a.paste(target);
  assert.ok(await fs.stat(path.join(f.dir,'a copy.txt')));
  f.confirmations.push(true);
  await f.a.paste(target);
  assert.ok(await fs.stat(path.join(f.dir,'target','a copy.txt')));
  await assert.rejects(fs.stat(path.join(f.dir,'a copy.txt')),{code:'ENOENT'});
  assert.equal(f.a.clipboard,undefined);
  assert.equal(f.git('diff','--cached','--name-only'),'');
});

test('batch delete is confirmed; parent/child selections deduplicate; batch index stage is scoped',async t=>{
 const f=await fixture(t);
 await fs.writeFile(path.join(f.dir,'a.txt'),'changed a');
 await fs.writeFile(path.join(f.dir,'b.txt'),'changed b');
 await fs.writeFile(path.join(f.dir,'new.txt'),'new');
 f.confirmations.push(true);
 await f.a.stageBatch([f.node('a.txt','modified'),f.node('b.txt','modified')],false);
 assert.equal(f.git('diff','--cached','--name-only').trim(),'a.txt\nb.txt');
 f.confirmations.push(true);
 await f.a.stageBatch([f.node('a.txt','staged'),f.node('b.txt','staged')],true);
 assert.equal(f.git('diff','--cached','--name-only'),'');
 assert.equal(await fs.readFile(path.join(f.dir,'a.txt'),'utf8'),'changed a');
 await fs.writeFile(path.join(f.dir,'target','child.txt'),'child');
 const parent=f.node('target','neutral','directory'), child=f.node('target/child.txt','untracked');
 assert.equal(f.a.sources([parent,child]).length,1);
 f.confirmations.push(false);
 await f.a.deleteBatch([parent,f.node('new.txt','untracked')]);
 assert.ok(await fs.stat(path.join(f.dir,'target','child.txt')));
 f.confirmations.push(true);
 await f.a.deleteBatch([parent,f.node('new.txt','untracked')]);
 await assert.rejects(fs.stat(path.join(f.dir,'target')),{code:'ENOENT'});
 await assert.rejects(fs.stat(path.join(f.dir,'new.txt')),{code:'ENOENT'});
});

test('external byte-only drop requires confirmation and never overwrites a target',async t=>{
  const f=await fixture(t),target=f.node('target','neutral','directory');
  const drop=new Map([['file',{asFile:()=>({name:'imported.txt',data:async()=>Buffer.from('drop data')})}]]);
  f.confirmations.push(false);
  await f.a.importDrop(target,drop);
  await assert.rejects(fs.stat(path.join(f.dir,'target','imported.txt')),{code:'ENOENT'});
  f.confirmations.push(true);
  await f.a.importDrop(target,drop);
  assert.equal(await fs.readFile(path.join(f.dir,'target','imported.txt'),'utf8'),'drop data');
  await assert.rejects(f.a.importDrop(target,drop),/Destination exists/);
});
