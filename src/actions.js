'use strict';
const path = require('node:path');
const fs = require('node:fs/promises');
const { runGit } = require('./git');

const MIME = 'application/vnd.code.tree.gitstatustree.files';
const EXPLORER_MIME = 'application/vnd.code.tree.gitstatustree.explorer';
const CONTENT_SCHEME = 'git-status-tree-content';
const FOLDERS = new Set(['repository','directory','opaqueDirectory','submodule']);
const isFolder = node => FOLDERS.has(node?.kind);
const rootOf = node => node?.kind === 'repository' ? node : node?.root;
const normalized = p => process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p);
function inside(parent, target) {
  const rel = path.relative(normalized(parent), normalized(target));
  return rel === '' || (rel !== '..' && !rel.startsWith('..'+path.sep) && !path.isAbsolute(rel));
}
function validateName(name) {
  if (!name || name !== name.trim() || name === '.' || name === '..' || name.toLowerCase() === '.git' || /[\/\\\x00-\x1f]/u.test(name)) {
    return 'Invalid name: enter a single file or folder name, not a path.';
  }
  if (process.platform==='win32' && (/[:*?"<>|]/u.test(name)||/[. ]$/.test(name)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name))) return 'Invalid Windows file name.';
  return undefined;
}
function isProtectedPath(value) {
  return value.split(/[\\/]/).some(part => part.toLowerCase() === '.git');
}
function sameLocation(a,b) {
  return a.scheme===b.scheme && a.authority===b.authority && normalized(a.fsPath)===normalized(b.fsPath);
}
function safeMoveTarget(source,target) {
  if (source.scheme!==target.scheme || source.authority!==target.authority) return false;
  return !inside(source.fsPath,target.fsPath) && !isProtectedPath(target.fsPath);
}

class Actions {
  constructor(vscode,provider,output,tr) {
    this.vscode=vscode; this.provider=provider; this.output=output; this.tr=tr;
    this.busy=false;
    this.clipboard=undefined;
    this.dragAndDropController={
      dragMimeTypes:[MIME,EXPLORER_MIME,'text/uri-list'],dropMimeTypes:[MIME,EXPLORER_MIME,'text/uri-list','files'],
      handleDrag:(sources,transfer)=> {
        const nodes=sources.filter(n=>this.canMutate(n));
        if(nodes.length){
          transfer.set(MIME,new vscode.DataTransferItem(nodes));
          transfer.set(EXPLORER_MIME,new vscode.DataTransferItem(nodes));
          transfer.set('text/uri-list',new vscode.DataTransferItem(nodes.map(n=>this.uri(n).toString()).join('\r\n')));
        }
      },
      handleDrop:(target,transfer,token)=>this.guard(async()=>{
        if(token?.isCancellationRequested)return;
        const sources=(transfer.get(MIME)||transfer.get(EXPLORER_MIME))?.value;
        if(!target)return;
        if(Array.isArray(sources)&&sources.length){await this.dragMove(sources,target);return;}
        await this.importDrop(target,transfer);
      })
    };
    this.contentProvider={provideTextDocumentContent:uri=>this.provideContent(uri)};
  }
  async guard(fn) {
    try { await fn(); }
    catch(err) {
      const message=err?.message||String(err);
      this.output.appendLine('[Action] '+message);
      this.vscode.window.showErrorMessage('Git Status Tree: '+message);
    }
  }
  async exclusive(fn) {
    if(this.busy) throw new Error(this.tr('正在执行另一个文件或 Git 操作。','Another file or Git action is running.'));
    this.busy=true;
    try { return await fn(); }
    finally { this.busy=false; this.provider.schedule(true); }
  }
  requireNode(node) {
    const root=rootOf(node);
    if(!root || !this.provider.repositories.has(root.key)) throw new Error(this.tr('请在 Git 文件树中选择一个有效项目。','Select a valid item in the Git file tree.'));
    if(node.path && node.path.split('/').some(p=>!p||p==='.'||p==='..'||p.toLowerCase()==='.git')) throw new Error('Invalid repository path.');
    return root;
  }
  uri(node) {
    const root=this.requireNode(node);
    return this.vscode.Uri.joinPath(root.repo.rootUri,...(node.path||'').split('/').filter(Boolean));
  }
  parentUri(node) {
    const u=this.uri(node);
    return isFolder(node)?u:this.vscode.Uri.joinPath(u,'..');
  }
  canMutate(node) {
    return !!node && node.kind!=='repository' && node.kind!=='submodule' && !(node.kind==='opaqueDirectory' && node.state==='untracked')
      && !(node.kind==='file' && node.state==='deleted') && !!node.path;
  }
  requireMutable(node) {
    this.requireNode(node);
    if(!this.canMutate(node))throw new Error(this.tr('该项目不能执行文件移动、复制或删除操作。','This item cannot be moved, copied or deleted.'));
    return this.uri(node);
  }
  async pickRoot(node,gitOnly=false) {
    if(node){const root=this.requireNode(node);if(gitOnly&&root.isGit===false)throw new Error(this.tr('当前目录不是 Git 仓库。','This is not a Git repository.'));return root;}
    if(!this.provider.roots.length && typeof this.provider.refresh==='function')await this.provider.refresh(true);
    const roots=this.provider.roots.filter(r=>!gitOnly||r.isGit!==false);
    if(roots.length===1)return roots[0];
    if(!roots.length)throw new Error(this.tr('未检测到 Git 仓库。','No Git repository detected.'));
    return (await this.vscode.window.showQuickPick(roots.map(r=>({label:r.name,description:r.branch,detail:r.repo.rootUri.fsPath,root:r})),{placeHolder:this.tr('选择 Git 仓库','Select a Git repository')}))?.root;
  }
  async inputName(initial,folder) {
    return this.vscode.window.showInputBox({
      title:folder?this.tr('文件夹名称','Folder name'):this.tr('文件名称','File name'),
      value:initial||'',ignoreFocusOut:true,
      validateInput:v=>validateName(v)
    });
  }
  async exists(uri) {
    try { await this.vscode.workspace.fs.stat(uri); return true; }
    catch(err) { if(err?.code==='FileNotFound'||err?.code==='ENOENT')return false; throw err; }
  }
  async confirm(message,label,detail) {
    return (await this.vscode.window.showWarningMessage(message,{modal:true,detail},label))===label;
  }
  async newItem(node,folder) {
    const target=node?this.parentUri(node):(await this.pickRoot())?.repo.rootUri;
    if(!target)return;
    const name=await this.inputName('',folder);
    if(name===undefined)return;
    if(validateName(name))throw new Error(validateName(name));
    const dest=this.vscode.Uri.joinPath(target,name);
    if(isProtectedPath(dest.fsPath)||await this.exists(dest))throw new Error(this.tr('目标已存在或不可访问。','The destination already exists or is protected.'));
    await this.exclusive(async()=>{
      if(folder) await this.vscode.workspace.fs.createDirectory(dest);
      else {
        // Exclusive creation prevents overwriting an existing file, even if
        // another process creates it between the stat and the operation.
        const file=await fs.open(dest.fsPath,'wx');
        await file.close();
        await this.vscode.commands.executeCommand('vscode.open',dest);
      }
    });
  }
  async rename(node) {
    const source=this.requireMutable(node);
    const name=await this.inputName(path.basename(source.fsPath),isFolder(node));
    if(name===undefined||name===path.basename(source.fsPath))return;
    if(validateName(name))throw new Error(validateName(name));
    const dest=this.vscode.Uri.joinPath(source,'..',name);
    if(!sameLocation(source,dest)&&await this.exists(dest))throw new Error(this.tr('目标名称已存在。','The destination name already exists.'));
    if(isProtectedPath(dest.fsPath))throw new Error('Protected Git path.');
    // Case-only renames may require an intermediate name on some file systems.
    await this.exclusive(()=>this.vscode.workspace.fs.rename(source,dest,{overwrite:false}));
  }
  async delete(node) {
    const uri=this.requireMutable(node);
    const folder=isFolder(node);
    const useTrash=this.vscode.workspace.getConfiguration('files',uri).get('enableTrash',true);
    const detail=(folder?this.tr('目录及其全部内容。','The folder and all contents.'):node.name)+'\n'+
      (useTrash?this.tr('使用系统废纸篓（若文件系统支持）。','Use system trash if supported.'):this.tr('永久删除，无法通过废纸篓恢复。','Permanent deletion; cannot be recovered from trash.'))+'\n'+this.tr('不会自动执行 Git 暂存。','Nothing will be staged automatically.');
    if(!await this.confirm(this.tr('确定删除 '+node.name+'？','Delete '+node.name+'?'),this.tr('删除','Delete'),detail))return;
    await this.exclusive(()=>this.vscode.workspace.fs.delete(uri,{recursive:folder,useTrash}));
  }
  async transfer(node,move) {
    const source=this.requireMutable(node);
    const targets=await this.vscode.window.showOpenDialog({canSelectFiles:false,canSelectFolders:true,canSelectMany:false,
      defaultUri:this.vscode.Uri.joinPath(source,'..'),openLabel:move?this.tr('移动到此目录','Move to this folder'):this.tr('复制到此目录','Copy to this folder')});
    if(!targets?.length)return;
    const destFolder=targets[0];
    let name=path.basename(source.fsPath);
    let dest=this.vscode.Uri.joinPath(destFolder,name);
    if(sameLocation(source,dest)){
      if(move)return;
      name=await this.inputName(name,isFolder(node));
      if(name===undefined)return;
      if(validateName(name))throw new Error(validateName(name));
      dest=this.vscode.Uri.joinPath(destFolder,name);
    }
    if(!safeMoveTarget(source,dest))throw new Error(this.tr('不能复制或移动到自身、子目录或不同文件系统。','Cannot transfer into itself, its descendants or another file system.'));
    if(await this.exists(dest))throw new Error(this.tr('目标已存在，不会覆盖。','The destination exists; it will not be overwritten.'));
    if(move&&!await this.confirm(this.tr('移动 '+node.name+'？','Move '+node.name+'?'),this.tr('移动','Move'),dest.fsPath))return;
    await this.exclusive(()=>move?this.vscode.workspace.fs.rename(source,dest,{overwrite:false}):this.vscode.workspace.fs.copy(source,dest,{overwrite:false}));
  }
  async dragMove(nodes,target) {
    const folder=this.parentUri(target);
    const all=nodes.filter(n=>this.canMutate(n)).map(n=>({node:n,source:this.requireMutable(n)}));
    const sources=all.filter((a,i)=>!all.some((b,j)=>i!==j&&inside(b.source.fsPath,a.source.fsPath)&&!sameLocation(a.source,b.source)));
    const plans=[];
    for(const {node,source} of sources){
      const dest=this.vscode.Uri.joinPath(folder,path.basename(source.fsPath));
      if(sameLocation(source,dest))continue;
      if(!safeMoveTarget(source,dest)||await this.exists(dest)||plans.some(p=>sameLocation(p.dest,dest)))throw new Error(this.tr('拖拽目标冲突、已存在或位于自身内部。','Drop destination conflicts, exists, or is inside the source.'));
      plans.push({node,source,dest});
    }
    if(!plans.length)return;
    if(!await this.confirm(this.tr('移动 '+plans.length+' 个项目？','Move '+plans.length+' item(s)?'),this.tr('移动','Move'),folder.fsPath))return;
    await this.exclusive(async()=>{
      let completed=0;
      try{for(const p of plans){await this.vscode.workspace.fs.rename(p.source,p.dest,{overwrite:false});completed++;}}
      catch(err){throw new Error(this.tr('已移动 '+completed+' 项，后续操作失败：','Moved '+completed+' item(s); the next operation failed: ')+err.message);}
    });
  }
  selection(first, selected) {
    if(!first)return this.provider.getSelection?.()||[];
    if(!Array.isArray(selected)||!selected.length)return [first];
    const id=n=>rootOf(n)?.key+'\0'+(n.path||'');
    return selected.some(n=>id(n)===id(first))?selected:[first];
  }
  sources(nodes) {
    if(!nodes.length)throw new Error(this.tr('请先选择文件或目录。','Select one or more files or folders.'));
    const all=[];
    for(const node of nodes){
      const source=this.requireMutable(node);
      if(!all.some(x=>sameLocation(x.source,source)))all.push({node,source,folder:isFolder(node)});
    }
    return all.filter((a,i)=>!all.some((b,j)=>i!==j&&b.folder&&inside(b.source.fsPath,a.source.fsPath)&&!sameLocation(a.source,b.source)));
  }
  async setClipboard(nodes,cut) {
    const items=this.sources(nodes);
    this.clipboard={cut,items};
    await this.vscode.commands.executeCommand('setContext','gitStatusTree.hasClipboard',true);
    this.vscode.window.showInformationMessage((cut?this.tr('已剪切 ','Cut '):this.tr('已复制 ','Copied '))+items.length+this.tr(' 个项目',' item(s)'));
  }
  async uniqueCopy(folder,source,isDir,reserved) {
    const original=path.basename(source.fsPath), ext=isDir?'':path.extname(original), base=original.slice(0,original.length-ext.length);
    for(let i=1;i<=10000;i++){
      const name=base+' copy'+(i===1?'':' '+i)+ext;
      const candidate=this.vscode.Uri.joinPath(folder,name);
      if(!reserved.some(p=>sameLocation(p,candidate))&&!await this.exists(candidate))return candidate;
    }
    throw new Error('Unable to generate an unused copy name.');
  }
  async makePlans(items,folder,move,duplicate=false) {
    const plans=[];
    for(const item of items){
      const source=item.source;
      if(!await this.exists(source))throw new Error(this.tr('源文件不存在：','Source no longer exists: ')+source.fsPath);
      const targetFolder=duplicate?this.vscode.Uri.joinPath(source,'..'):folder;
      let dest=this.vscode.Uri.joinPath(targetFolder,path.basename(source.fsPath));
      if(sameLocation(source,dest)){
        if(move)continue;
        dest=await this.uniqueCopy(targetFolder,source,item.folder,plans.map(p=>p.dest));
      }
      if(!safeMoveTarget(source,dest)||await this.exists(dest)||plans.some(p=>sameLocation(p.dest,dest)))throw new Error(this.tr('目标已存在、冲突或位于源目录内部：','Destination exists, conflicts or is inside the source: ')+dest.fsPath);
      plans.push({...item,dest});
    }
    return plans;
  }
  async runPlans(plans,move) {
    if(!plans.length)return true;
    return this.exclusive(async()=>{
      let completed=0;
      try{for(const p of plans){
        if(move)await this.vscode.workspace.fs.rename(p.source,p.dest,{overwrite:false});
        else await this.vscode.workspace.fs.copy(p.source,p.dest,{overwrite:false});
        completed++;
      }}catch(e){const err=new Error(this.tr('已完成 '+completed+' 项；后续失败：','Completed '+completed+' item(s); subsequent operation failed: ')+e.message);err.completed=completed;throw err;}
      return true;
    });
  }
  async paste(target) {
    const data=this.clipboard;
    if(!data?.items.length)throw new Error(this.tr('剪贴板为空，请先剪切或复制。','The file clipboard is empty. Cut or copy first.'));
    const folder=target?this.parentUri(target):(await this.pickRoot())?.repo.rootUri;
    if(!folder)return;
    const plans=await this.makePlans(data.items,folder,data.cut);
    if(data.cut&&plans.length&&!await this.confirm(this.tr('移动 '+plans.length+' 个项目？','Move '+plans.length+' item(s)?'),this.tr('移动','Move'),folder.fsPath))return;
    try{await this.runPlans(plans,data.cut);}
    catch(e){
      if(data.cut&&e.completed>0){
        const done=plans.slice(0,e.completed);
        data.items=data.items.filter(x=>!done.some(p=>sameLocation(p.source,x.source)));
      }
      throw e;
    }
    if(data.cut){this.clipboard=undefined;await this.vscode.commands.executeCommand('setContext','gitStatusTree.hasClipboard',false);}
  }
  async duplicate(nodes) {
    const items=this.sources(nodes);
    await this.runPlans(await this.makePlans(items,null,false,true),false);
  }
  async deleteBatch(nodes) {
    const items=this.sources(nodes);
    if(items.length===1)return this.delete(items[0].node);
    const plans=items.map(item=>({...item,useTrash:this.vscode.workspace.getConfiguration('files',item.source).get('enableTrash',true)}));
    const preview=plans.slice(0,10).map(p=>p.source.fsPath).join('\n');
    const warn=plans.some(p=>!p.useTrash)?this.tr('有项目将永久删除。','Some items will be permanently deleted.'):this.tr('使用废纸篓（文件系统支持时）。','Use trash if supported.');
    if(!await this.confirm(this.tr('删除 '+plans.length+' 个项目？','Delete '+plans.length+' item(s)?'),this.tr('删除','Delete'),preview+'\n'+warn))return;
    await this.exclusive(async()=>{
      let count=0;
      try{for(const p of plans){await this.vscode.workspace.fs.delete(p.source,{recursive:p.folder,useTrash:p.useTrash});count++;}}
      catch(e){throw new Error(this.tr('已删除 '+count+' 项；后续失败：','Deleted '+count+' item(s); subsequent operation failed: ')+e.message);}
    });
  }
  async transferBatch(nodes,move) {
    const items=this.sources(nodes);
    if(items.length===1)return this.transfer(items[0].node,move);
    const dest=await this.vscode.window.showOpenDialog({canSelectFiles:false,canSelectFolders:true,canSelectMany:false,defaultUri:this.vscode.Uri.joinPath(items[0].source,'..')});
    if(!dest?.length)return;
    const plans=await this.makePlans(items,dest[0],move);
    if(move&&plans.length&&!await this.confirm(this.tr('移动 '+plans.length+' 个项目？','Move '+plans.length+' item(s)?'),this.tr('移动','Move'),dest[0].fsPath))return;
    await this.runPlans(plans,move);
  }
  async importDrop(target,transfer) {
    const folder=this.parentUri(target),uris=[],files=[];
    const list=transfer.get('text/uri-list');
    if(list&&typeof list.asString==='function'){
      for(const line of (await list.asString()).split(/\r?\n/)){
        if(!line||line.startsWith('#'))continue;
        try{uris.push(this.vscode.Uri.parse(line));}catch{}
      }
    }
    if(typeof transfer[Symbol.iterator]==='function')for(const [,item] of transfer){
      const file=item.asFile?.();
      if(file?.uri)uris.push(file.uri);
      else if(file&&typeof file.data==='function')files.push(file);
    }
    const items=[];
    for(const uri of uris){
      if(!['file','vscode-remote'].includes(uri.scheme)||isProtectedPath(uri.fsPath)||items.some(p=>sameLocation(p.source,uri)))continue;
      const stat=await this.vscode.workspace.fs.stat(uri);
      items.push({source:uri,folder:!!(stat.type&2)});
    }
    const plans=await this.makePlans(items,folder,false);
    const bytePlans=[];
    for(const file of files){
      if(validateName(file.name))throw new Error('Invalid dropped file name.');
      const dest=this.vscode.Uri.joinPath(folder,file.name);
      if(isProtectedPath(dest.fsPath)||await this.exists(dest)||[...plans,...bytePlans].some(p=>sameLocation(p.dest,dest)))throw new Error(this.tr('目标已存在，不会覆盖：','Destination exists; no overwrite: ')+dest.fsPath);
      bytePlans.push({file,dest});
    }
    if(!plans.length&&!bytePlans.length)return;
    const count=plans.length+bytePlans.length;
    if(!await this.confirm(this.tr('导入 '+count+' 个项目？','Import '+count+' item(s)?'),this.tr('复制','Copy'),folder.fsPath))return;
    await this.runPlans(plans,false);
    if(bytePlans.length)await this.exclusive(async()=>{
      for(const {file,dest} of bytePlans){
        const bytes=await file.data();
        const handle=await fs.open(dest.fsPath,'wx');
        try{await handle.writeFile(bytes);}catch(e){await handle.close();await fs.rm(dest.fsPath,{force:true});throw e;}
        await handle.close();
      }
    });
  }
  async copyPaths(nodes,relative) {
    if(!nodes.length)return;
    await this.vscode.env.clipboard.writeText(nodes.map(node=>relative?(node.path||'.'):this.uri(node).fsPath).join('\n'));
  }
  async openToSide(node) {
    if(!node||isFolder(node)||node.state==='deleted')return;
    await this.vscode.commands.executeCommand('vscode.open',this.uri(node),this.vscode.ViewColumn.Beside);
  }
  async showInOS(node) {
    await this.vscode.commands.executeCommand('revealFileInOS',this.uri(node));
  }
  async findInFolder(node) {
    const folder=this.parentUri(node);
    const workspace=this.vscode.workspace.getWorkspaceFolder(folder);
    let include=folder.fsPath;
    if(workspace){const rel=path.relative(workspace.uri.fsPath,folder.fsPath).split(path.sep).join('/');
      const prefix=(this.vscode.workspace.workspaceFolders?.length||0)>1?workspace.name+'/':'';
      include='./'+prefix+rel;}
    await this.vscode.commands.executeCommand('workbench.action.findInFiles',{filesToInclude:include,triggerSearch:false});
  }
  async stageBatch(nodes,unstage) {
    if(!nodes.length)return;
    if(nodes.length===1)return this.stage(nodes[0],unstage);
    const groups=new Map();
    for(const node of nodes){
      const root=this.requireNode(node);
      if(node.state==='ignored')throw new Error(this.tr('选择中包含忽略文件。','Selection includes ignored paths.'));
      if(!groups.has(root.key))groups.set(root.key,{root,paths:new Set()});
      groups.get(root.key).paths.add(node.path||'.');
      if(node.oldPath&&(unstage||node.xy?.[1]==='R'))groups.get(root.key).paths.add(node.oldPath);
    }
    const label=unstage?this.tr('取消暂存','Unstage'):this.tr('暂存','Stage');
    if(!await this.confirm(label+' '+nodes.length+this.tr(' 个选中项目？',' selected item(s)?'),label,this.tr('仅更新指定路径的 Git 暂存区。','Updates only the selected Git index paths.')))return;
    await this.exclusive(async()=>{for(const {root,paths} of groups.values()){await this.git(root,unstage?['--literal-pathspecs','reset','--',...paths]:['--literal-pathspecs','add','-A','--',...paths]);await root.repo.status?.();}});
  }
  async fetch(node) {
    const root=await this.pickRoot(node,true);if(!root)return;
    if(!await this.confirm(this.tr('获取远程更新？','Fetch remote updates?'),this.tr('获取','Fetch'),root.name))return;
    await this.exclusive(async()=>{await root.repo.fetch();await root.repo.status?.();});
  }
  async copyPath(node,relative) {
    const uri=this.uri(node);
    await this.vscode.env.clipboard.writeText(relative?(node.path||'.'):uri.fsPath);
  }
  terminal(node) {
    const folder=this.parentUri(node);
    this.vscode.window.createTerminal({name:'Git Status Tree',cwd:folder.fsPath}).show();
  }
  git(root,args) { if(root.isGit===false)throw new Error(this.tr('当前目录不是 Git 仓库。','This is not a Git repository.'));return runGit(this.provider.api?.git?.path||'git',root.repo.rootUri.fsPath,args); }
  async stage(node,unstage) {
    const root=this.requireNode(node), rel=node.path||'.';
    if(node.state==='ignored')throw new Error(this.tr('忽略文件不会被强制暂存。','Ignored files will not be force-staged.'));
    if(isFolder(node)&&!await this.confirm(unstage?this.tr('取消暂存该目录所有已暂存变更？','Unstage all staged changes in this folder?'):this.tr('暂存该目录所有 Git 变更？','Stage all Git changes in this folder?'),unstage?this.tr('取消暂存','Unstage'):this.tr('暂存','Stage'),this.uri(node).fsPath))return;
    const paths=[rel];
    if(node.oldPath&&(unstage||node.xy?.[1]==='R'))paths.push(node.oldPath);
    await this.exclusive(async()=>{
      await this.git(root,unstage?['--literal-pathspecs','reset','--',...paths]:['--literal-pathspecs','add','-A','--',...paths]);
      await root.repo.status?.();
    });
  }
  async commit(node) {
    const root=await this.pickRoot(node,true); if(!root)return;
    const indexFingerprint=await this.git(root,['diff','--cached','--raw','-z']);
    const staged=(await this.git(root,['diff','--cached','--name-only','-z'])).split('\0').filter(Boolean);
    if(!staged.length)throw new Error(this.tr('没有已暂存文件，请先暂存需要提交的变更。','No staged files. Stage the intended changes first.'));
    if((await this.git(root,['diff','--name-only','--diff-filter=U','-z'])).length)throw new Error(this.tr('请先解决合并冲突。','Resolve merge conflicts first.'));
    const message=await this.vscode.window.showInputBox({title:this.tr('Git 提交信息','Git commit message'),ignoreFocusOut:true,validateInput:v=>v.trim()?undefined:this.tr('请输入提交信息','Enter a commit message')});
    if(message===undefined||!message.trim())return;
    if(!await this.confirm(this.tr('提交 '+staged.length+' 个已暂存文件？','Commit '+staged.length+' staged file(s)?'),this.tr('提交','Commit'),root.name+' · '+message))return;
    await this.exclusive(async()=>{
      // Refuse if staged content changed while the confirmation was open.
      if(await this.git(root,['diff','--cached','--raw','-z'])!==indexFingerprint)throw new Error(this.tr('暂存区发生变化，请重新确认提交。','The index changed. Review and confirm the commit again.'));
      // No -a, no amend, no implicit push or post-commit command.
      await this.git(root,['commit','-m',message.trim()]);
      await root.repo.status?.();
    });
  }
  async sync(node,push) {
    const root=await this.pickRoot(node,true); if(!root)return;
    const head=root.repo.state.HEAD;
    if(!head?.upstream)throw new Error(this.tr('当前分支没有配置上游，请先在 Git 中设置上游。','The branch has no upstream. Configure an upstream first.'));
    const destination=head.upstream.remote+'/'+head.upstream.name;
    const action=push?this.tr('推送','Push'):this.tr('拉取','Pull');
    if(!await this.confirm(action+' '+root.name+'？',action,(head.name||'HEAD')+' ↔ '+destination+'\n'+(push?this.tr('仅普通推送，不使用 force。','Normal push only, no force.'):this.tr('按当前 Git 配置拉取，可能合并或变基。','Uses current Git configuration; may merge or rebase.'))))return;
    await this.exclusive(async()=>{
      if(push) await root.repo.push(head.upstream.remote,'HEAD:refs/heads/'+head.upstream.name,false);
      else await root.repo.pull();
      await root.repo.status?.();
    });
  }
  contentUri(root,relative,ref) {
    return this.vscode.Uri.from({scheme:CONTENT_SCHEME,path:'/'+relative,query:JSON.stringify({key:root.key,relative,ref})});
  }
  async provideContent(uri) {
    const q=JSON.parse(uri.query);
    const root=this.provider.roots.find(r=>r.key===q.key);
    if(!root)throw new Error('Repository no longer available.');
    if(typeof q.relative!=='string'||q.relative.split('/').some(x=>!x||x==='.'||x==='..'||x.toLowerCase()==='.git'))throw new Error('Invalid Git file path.');
    if(q.ref==='EMPTY')return '';
    if(q.ref!=='HEAD'&&!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(q.ref))throw new Error('Invalid Git revision.');
    const text=await this.git(root,['show',q.ref+':'+q.relative]);
    if(text.includes('\0'))throw new Error(this.tr('暂不支持二进制文件的文本比较。','Binary file text comparison is not supported.'));
    return text;
  }
  async diff(node) {
    const root=this.requireNode(node);
    if(root.isGit===false)throw new Error(this.tr('当前文件不属于 Git 仓库。','This file is not part of a Git repository.'));
    if(isFolder(node))throw new Error(this.tr('请选择文件而非目录。','Select a file, not a folder.'));
    const empty=node.state==='untracked'||node.state==='added'||node.xy?.[0]==='A';
    const left=this.contentUri(root,node.oldPath||node.path,empty?'EMPTY':'HEAD');
    const right=node.state==='deleted'?this.contentUri(root,node.path,'EMPTY'):this.uri(node);
    await this.vscode.commands.executeCommand('vscode.diff',left,right,node.name+' · HEAD ↔ '+this.tr('工作区','Working tree'));
  }
  async history(node) {
    const root=this.requireNode(node);
    if(isFolder(node))throw new Error(this.tr('请选择文件。','Select a file.'));
    const raw=await this.git(root,['--literal-pathspecs','log','-50','--format=%H%x00%h%x00%an%x00%as%x00%s%x00','--',node.path]);
    const fields=raw.split('\0'), commits=[];
    for(let i=0;i+4<fields.length;i+=5){
      const hash=fields[i].trim(); if(!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(hash))continue;
      commits.push({label:fields[i+4]||'(no message)',description:fields[i+1]+' · '+fields[i+3],detail:fields[i+2],hash});
    }
    if(!commits.length){this.vscode.window.showInformationMessage(this.tr('该文件没有提交历史。','No commit history for this file.'));return;}
    const choice=await this.vscode.window.showQuickPick(commits,{title:this.tr('文件提交历史','File commit history')+' · '+node.name,matchOnDescription:true,matchOnDetail:true});
    if(!choice)return;
    const file=this.contentUri(root,node.path,choice.hash);
    await this.vscode.commands.executeCommand('vscode.open',file);
  }
  register(context,register) {
    const single={
      newFile:n=>this.newItem(n,false),newFolder:n=>this.newItem(n,true),rename:n=>this.rename(n),
      terminal:n=>this.terminal(n),commit:n=>this.commit(n),pull:n=>this.sync(n,false),push:n=>this.sync(n,true),
      diff:n=>this.diff(n),history:n=>this.history(n),paste:n=>this.paste(n),openToSide:n=>this.openToSide(n),
      showInOS:n=>this.showInOS(n),findInFolder:n=>this.findInFolder(n),fetch:n=>this.fetch(n)
    };
    const multi={delete:n=>this.deleteBatch(n),copyTo:n=>this.transferBatch(n,false),moveTo:n=>this.transferBatch(n,true),
      copyPath:n=>this.copyPaths(n,false),copyRelativePath:n=>this.copyPaths(n,true),stage:n=>this.stageBatch(n,false),
      unstage:n=>this.stageBatch(n,true),copy:n=>this.setClipboard(n,false),cut:n=>this.setClipboard(n,true),duplicate:n=>this.duplicate(n)};
    for(const [id,fn] of Object.entries(single))context.subscriptions.push(register(id,(first,selected)=>this.guard(()=>fn(first||this.selection(undefined,selected)[0]))));
    for(const [id,fn] of Object.entries(multi))context.subscriptions.push(register(id,(first,selected)=>this.guard(()=>fn(this.selection(first,selected)))));
    context.subscriptions.push(this.vscode.workspace.registerTextDocumentContentProvider(CONTENT_SCHEME,this.contentProvider));

  }
}
module.exports={Actions,validateName,inside,sameLocation,safeMoveTarget,isProtectedPath,MIME,CONTENT_SCHEME};
