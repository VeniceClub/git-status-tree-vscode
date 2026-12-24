'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const Module = require('node:module');

class EventEmitter {
  constructor() {
    this.listeners = new Set();
    this.event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; };
  }
  fire(event) { for (const listener of [...this.listeners]) listener(event); }
  dispose() { this.listeners.clear(); }
}
class Uri {
  constructor(p) { this.fsPath = p; this.scheme='file'; this.authority=''; }
  toString() { return 'file://' + this.fsPath; }
  static joinPath(uri,...parts) { return new Uri(path.join(uri.fsPath,...parts)); }
}
function noopEvent() { return {dispose(){}}; }
async function eventually(predicate) {
  for (let i=0;i<120;i++) {
    if (predicate()) return;
    await new Promise(resolve=>setTimeout(resolve,25));
  }
  assert.fail('timed out waiting for refresh');
}
async function makeRepo(base,name) {
  const root=path.join(base,name);
  await fs.mkdir(root);
  const git=(...args)=>execFileSync('git',args,{cwd:root,stdio:'pipe',env:{...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null'}});
  git('init','-b','main');git('config','user.email','a@example.invalid');git('config','user.name','Test User');
  git('config','commit.gpgsign','false');git('config','core.hooksPath',path.join(root,'.git','no-hooks'));
  await fs.mkdir(path.join(root,'src'));
  await fs.writeFile(path.join(root,'src','app.js'),'initial\n');
  git('add','--all');git('commit','-m','initial');
  const stateEvent=new EventEmitter();
  return {rootUri:new Uri(root),state:{HEAD:{name:'main',upstream:{name:'main'},ahead:1,behind:0},onDidChange:stateEvent.event},stateEvent};
}

test('VS Code API mock: native activation while custom tree hidden, multiple repos, refresh, toggles and SVG tree',async t=>{
  const base=await fs.mkdtemp(path.join(__dirname,'.host-'));
  t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const repos=[await makeRepo(base,'one'),await makeRepo(base,'two')];
  const openEvent=new EventEmitter(),closeEvent=new EventEmitter(),visibilityEvent=new EventEmitter(),configEvent=new EventEmitter(),workspaceEvent=new EventEmitter();
  const api={repositories:repos,git:{path:'git'},onDidOpenRepository:openEvent.event,onDidCloseRepository:closeEvent.event};
  const commands=new Map(),state=new Map(),settings=new Map([['nativeDecorations.enabled',true]]);
  let provider,view,nativeProvider,contentProvider;
  const treeViews=new Map();
  const workspaceFolders=[];let revealed;
  const mock={
    EventEmitter,Uri,env:{language:'zh-cn'},TreeItemCollapsibleState:{None:0,Collapsed:1,Expanded:2},
    TreeItem:class {constructor(label,collapsibleState){Object.assign(this,{label,collapsibleState});}},
    FileDecoration:class {constructor(badge,tooltip,color){Object.assign(this,{badge,tooltip,color});}},
    ThemeColor:class {constructor(id){this.id=id;}},
    workspace:{
      workspaceFolders,
      getConfiguration:()=>({get:(key,fallback)=>settings.has(key)?settings.get(key):fallback}),
      registerTextDocumentContentProvider:(_scheme,p)=>{contentProvider=p;return {dispose(){}};},
      onDidSaveTextDocument:noopEvent,onDidCreateFiles:noopEvent,onDidDeleteFiles:noopEvent,
      onDidRenameFiles:noopEvent,onDidChangeWorkspaceFolders:workspaceEvent.event,onDidChangeConfiguration:configEvent.event
    },
    window:{
      createOutputChannel:()=>({appendLine(){},dispose(){}}),
      registerFileDecorationProvider:provider=>{nativeProvider=provider; return {dispose(){}};},
      createTreeView:(id,options)=>{provider=options.treeDataProvider;view={visible:false,onDidChangeVisibility:visibilityEvent.event,onDidChangeSelection:noopEvent,selection:[],reveal:async(n,opts)=>{revealed={node:n,opts};},dispose(){},options};treeViews.set(id,view);return view;},
      onDidChangeWindowState:noopEvent,onDidChangeActiveTextEditor:noopEvent,showQuickPick:async()=>{}
    },
    commands:{registerCommand:(id,fn)=>{commands.set(id,fn);return {dispose(){}};},executeCommand:async()=>{}},
    extensions:{getExtension:()=>({activate:async()=>({enabled:true,getAPI:()=>api})})}
  };
  const originalLoad=Module._load;
  let ext;
  try{
    Module._load=function(name,...args){return name==='vscode'?mock:originalLoad.call(this,name,...args);};
    ext=require('../src/extension');
  }finally{Module._load=originalLoad;}
  const context={extensionUri:new Uri(path.resolve(__dirname,'..')),subscriptions:[],
    workspaceState:{get:(k,fallback)=>state.has(k)?state.get(k):fallback,update:async(k,v)=>state.set(k,v)}};
  t.after(()=>{for(const sub of context.subscriptions.reverse())sub.dispose();});
  await ext.activate(context);
  assert.equal(treeViews.size,2);
  assert.equal(treeViews.get('gitStatusTree.explorer').options.treeDataProvider,provider);
  assert.equal(treeViews.get('gitStatusTree.files').options.treeDataProvider,provider);
  assert.ok(treeViews.get('gitStatusTree.explorer').options.dragAndDropController);
  assert.ok(contentProvider);
  assert.ok(commands.has('gitStatusTree.newFile'));
  assert.ok(commands.has('gitStatusTree.commit'));
  assert.ok(commands.has('gitStatusTree.copy'));
  assert.ok(commands.has('gitStatusTree.paste'));
  assert.ok(commands.has('gitStatusTree.searchFiles'));
  // No manual refresh and no custom view opened: native badges must load on startup.
  await eventually(()=>provider.getChildren().length===2);
  const uri=new Uri(path.join(repos[0].rootUri.fsPath,'src','app.js'));
  const folderUri=new Uri(path.join(repos[0].rootUri.fsPath,'src'));
  const secondUri=new Uri(path.join(repos[1].rootUri.fsPath,'src','app.js'));
  assert.equal(nativeProvider.provideFileDecoration(uri).badge,'✓');
  assert.equal(nativeProvider.provideFileDecoration(folderUri).badge,'✓');
  assert.equal(nativeProvider.provideFileDecoration(uri).color.id,'charts.green');
  settings.set('nativeDecorations.colorSource','custom');
  assert.equal(nativeProvider.provideFileDecoration(uri).color.id,'gitStatusTree.clean');
  settings.set('nativeDecorations.colorSource','vscode');
  settings.set('nativeDecorations.badgeStyle','emoji');
  assert.equal(nativeProvider.provideFileDecoration(uri).badge,'✅');
  settings.set('nativeDecorations.badgeStyle','symbol');
  assert.equal(nativeProvider.provideFileDecoration(new Uri(path.join(base,'unknown'))),undefined);
  let root=provider.getChildren()[0];
  assert.equal(root.name,'one');
  assert.match(provider.getTreeItem(root).description,/main.*↑1/);
  let file=provider.getChildren(provider.getChildren(root)[0])[0];
  const item=provider.getTreeItem(file);
  assert.match(item.iconPath.fsPath,/clean\.svg$/);
  settings.set('fileIconStyle','combined');
  assert.match(provider.getTreeItem(file).iconPath.fsPath,/file-code-clean\.svg$/);
  settings.set('fileIconStyle','status');
  assert.equal(item.command.command,'vscode.open');
  assert.match(item.tooltip,/已提交/);
  const id=item.id;
  await fs.writeFile(path.join(repos[0].rootUri.fsPath,'src','app.js'),'changed\n');
  repos[0].stateEvent.fire();
  await eventually(()=>provider.getChildren()[0].state==='modified');
  root=provider.getChildren()[0];
  file=provider.getChildren(provider.getChildren(root)[0])[0];
  assert.match(provider.getTreeItem(file).iconPath.fsPath,/modified\.svg$/);
  assert.equal(nativeProvider.provideFileDecoration(uri).badge,'!');
  assert.equal(nativeProvider.provideFileDecoration(uri).color.id,'charts.yellow');
  settings.set('nativeDecorations.badgeStyle','emoji');
  assert.equal(nativeProvider.provideFileDecoration(uri).badge,'⚠️');
  settings.set('nativeDecorations.badgeStyle','symbol');
  assert.equal(nativeProvider.provideFileDecoration(folderUri).badge,'!');
  assert.equal(nativeProvider.provideFileDecoration(secondUri).badge,'✓');
  assert.equal(provider.getTreeItem(file).id,id);
  await commands.get('gitStatusTree.toggleChanges')();
  assert.equal(provider.getChildren(provider.getChildren()[1]).length,0);
  assert.match(view.description,/仅显示变更/);
  // Independent changes-only filter never hides native clean decorations.
  assert.equal(nativeProvider.provideFileDecoration(secondUri).badge,'✓');
  await commands.get('gitStatusTree.toggleIgnored')();
  assert.equal(provider.getChildren(provider.getChildren()[1]).length,1);
  assert.equal(state.get('gitStatusTree.showIgnoredOverride'),true);
  assert.equal(state.get('gitStatusTree.changesOnly'),false);
  settings.set('nativeDecorations.showFolders',false);
  assert.equal(nativeProvider.provideFileDecoration(folderUri),undefined);
  assert.equal(nativeProvider.provideFileDecoration(uri).badge,'!');
  settings.set('nativeDecorations.showClean',false);
  assert.equal(nativeProvider.provideFileDecoration(secondUri),undefined);
  settings.set('nativeDecorations.enabled',false);
  configEvent.fire({affectsConfiguration:()=>true});
  assert.equal(nativeProvider.provideFileDecoration(uri),undefined);
  settings.set('nativeDecorations.enabled',true);
  settings.set('nativeDecorations.showFolders',true);
  settings.set('nativeDecorations.showClean',true);
  configEvent.fire({affectsConfiguration:()=>true});
  await eventually(()=>nativeProvider.provideFileDecoration(uri)?.badge==='!');
  assert.equal(nativeProvider.provideFileDecoration(secondUri).badge,'✓');
  // Closing one repo must remove its native decorations.
  repos.splice(1,1);
  closeEvent.fire();
  await eventually(()=>nativeProvider.provideFileDecoration(secondUri)===undefined);
  visibilityEvent.fire({visible:true});
  await provider.revealActive({document:{uri}},true);
  assert.equal(revealed.node.path,'src/app.js');
  assert.equal(revealed.opts.select,true);
  const plain=path.join(base,'ordinary');await fs.mkdir(plain);await fs.writeFile(path.join(plain,'note.txt'),'hello');
  workspaceFolders.push({name:'ordinary',uri:new Uri(plain)});workspaceEvent.fire();
  await eventually(()=>provider.getChildren().some(n=>n.name==='ordinary'));
  const plainRoot=provider.getChildren().find(n=>n.name==='ordinary');
  assert.equal(plainRoot.isGit,false);
  assert.equal(provider.getTreeItem(provider.getChildren(plainRoot)[0]).contextValue,'plainFile');
  assert.equal(nativeProvider.provideFileDecoration(new Uri(path.join(plain,'note.txt'))),undefined);
});
