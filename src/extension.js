'use strict';
const vscode = require('vscode');
const path = require('node:path');
const { readSnapshot, buildTree, emptyCounts, sumChanged, readPlainSnapshot } = require('./git');
const { NativeDecorations } = require('./native');
const { Actions } = require('./actions');
const { fileType } = require('./file-icons');
const { projectRoots, pathKey, relativeToRoot } = require('./tree-view');
const fs = require('node:fs/promises');

const zh = vscode.env.language.toLowerCase().startsWith('zh');
const tr = (cn, en) => zh ? cn : en;
const LABELS = {
  neutral: tr('空目录 · 未被 Git 跟踪', 'Empty directory · not tracked by Git'), clean: tr('已提交 · 无本地修改', 'Committed · no local changes'),
  modified: tr('未提交 · 已修改', 'Modified · unstaged'), mixed: tr('暂存后又修改', 'Staged and unstaged'),
  staged: tr('已暂存 · 待提交', 'Staged · not committed'), added: tr('已暂存 · 新增', 'Added · staged'),
  untracked: tr('未跟踪', 'Untracked'), conflict: tr('合并冲突', 'Merge conflict'),
  deleted: tr('已删除 · 待提交', 'Deleted · not committed'), renamed: tr('重命名或复制 · 待提交', 'Renamed or copied · not committed'),
  ignored: tr('已忽略', 'Ignored'), error: tr('状态读取失败', 'Status unavailable')
};
const statusOrder = ['conflict','mixed','modified','deleted','untracked','added','staged','renamed','clean','ignored'];
const viewId = 'gitStatusTree.files';
const explorerViewId = 'gitStatusTree.explorer';
function config() { return vscode.workspace.getConfiguration('gitStatusTree'); }
function descriptionCounts(counts) {
  return statusOrder.filter(s => counts[s]).map(s => LABELS[s] + ': ' + counts[s]).join('\n');
}
function rootInfo(repo) {
  const head = repo.state.HEAD;
  if (!head) return tr('未创建提交', 'No HEAD');
  const branch = head.name || (head.commit ? head.commit.substring(0, 7) : tr('未命名分支', 'Unnamed branch'));
  let detail = branch;
  if (head.upstream) detail += '  ↑' + (head.ahead || 0) + ' ↓' + (head.behind || 0);
  return detail;
}

class StatusProvider {
  constructor(context, output, native) {
    this.context = context;
    this.output = output;
    this.native = native;
    this.emitter = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.emitter.event;
    this.repositories = new Map();
    this.plainRepos = new Map();
    this.roots = [];
    this.viewRoots = [];
    this.nodeIndex = new Map();
    this.filter = '';
    this.lastView = undefined;
    this.pendingReveal=false;
    this.fingerprint = '';
    this.timer = undefined;
    this.running = false;
    this.pending = false;
    this.visible = false;
    this.views = new Map();
    this.disposed = false;
    this.changesOnly = context.workspaceState.get('gitStatusTree.changesOnly', false);
    this.ignoredOverride = context.workspaceState.get('gitStatusTree.showIgnoredOverride');
    this.api = undefined;
    this.apiSubscriptions = [];
    this.message = tr('正在连接内置 Git 扩展…', 'Connecting to the built-in Git extension…');
  }
  setView(view) {
    this.views.set(view, view.visible);
    if(view.visible){this.lastView=view;this.pendingReveal=true;}
    this.visible = [...this.views.values()].some(Boolean);
    this.updateView();
  }
  nativeEnabled() {
    return config().get('nativeDecorations.enabled', false);
  }
  needsBackgroundRefresh() {
    return this.visible || this.nativeEnabled();
  }
  getShowIgnored() {
    return this.ignoredOverride ?? config().get('showIgnored', false);
  }
  updateView() {
    for (const view of this.views.keys()) {
      view.description = this.changesOnly ? tr('仅显示变更', 'Changes only') : (this.getShowIgnored() ? tr('全部 Git 文件 · 含忽略项', 'All Git files · incl. ignored') : tr('全部 Git 文件', 'All Git files'));
      if(this.filter)view.description += ' · 🔍 '+this.filter;
      view.message = this.message || undefined;
    }
  }
  attach(api) {
    this.api = api;
    this.syncRepositories();
    this.apiSubscriptions.push(api.onDidOpenRepository(() => this.syncRepositories()),
      api.onDidCloseRepository(() => this.syncRepositories()));
  }
  detach() {
    this.apiSubscriptions.splice(0).forEach(x => x.dispose());
    for (const value of this.repositories.values()) value.subscription.dispose();
    this.repositories.clear();
    this.api = undefined;
    this.roots = [];
    this.rebuildPresentation(false);
    this.fingerprint = '';
    this.native.update([]);
    this.emitter.fire();
  }
  syncRepositories() {
    if (this.disposed || !this.api) return;
    const gitRepos=this.api.repositories||[];
    const current = new Map(gitRepos.map(repo => [repo.rootUri.toString(), repo]));
    for(const folder of vscode.workspace.workspaceFolders||[]){
      const uri=folder.uri;
      if(!['file','vscode-remote'].includes(uri.scheme))continue;
      const covered=gitRepos.some(repo=>relativeToRoot({repo},uri)!==null);
      if(covered)continue;
      const key=uri.toString();
      if(!this.plainRepos.has(key))this.plainRepos.set(key,{rootUri:uri,isPlain:true,workspaceName:folder.name,state:{onDidChange:()=>({dispose(){}})}});
      current.set(key,this.plainRepos.get(key));
    }
    for(const key of this.plainRepos.keys())if(!current.has(key))this.plainRepos.delete(key);
    for (const [key, entry] of this.repositories) {
      if (!current.has(key) || current.get(key) !== entry.repo) {
        entry.subscription.dispose();
        this.repositories.delete(key);
      }
    }
    for (const [key, repo] of current) {
      if (!this.repositories.has(key)) {
        this.repositories.set(key, { repo, subscription: repo.state.onDidChange(() => this.schedule()) });
      }
    }
    this.message = current.size ? '' : tr('请打开一个工作区文件夹。', 'Open a workspace folder.');
    this.updateView();
    this.schedule(true);
  }
  schedule(immediate = false) {
    if (this.disposed) return;
    this.pending = true;
    clearTimeout(this.timer);
    if (!this.needsBackgroundRefresh()) return;
    this.timer = setTimeout(() => { void this.refresh(); }, immediate ? 0 : 450);
  }
  async refresh(force = false) {
    if (this.disposed) return;
    if (force) this.fingerprint = '';
    this.pending = true;
    if (this.running || !this.api || (!this.needsBackgroundRefresh() && !force)) return;
    this.running = true;
    this.pending = false;
    clearTimeout(this.timer);
    const api = this.api, repoEntries = [...this.repositories.entries()];
    try {
      for (const view of this.views.keys()) view.description = tr('正在刷新…', 'Refreshing…');
      const showIgnored = this.getShowIgnored();
      const only = this.changesOnly;
      const roots = [];
      // At most three repositories simultaneously, two or three Git commands each.
      for (let offset = 0; offset < repoEntries.length; offset += 3) {
        const group = await Promise.all(repoEntries.slice(offset, offset + 3).map(async ([key, { repo }]) => {
          const base = { kind: 'repository', key, repo, path: '', isGit:!repo.isPlain, name: repo.workspaceName||path.basename(repo.rootUri.fsPath) || repo.rootUri.fsPath,
            branch: repo.isPlain?tr('非 Git 工作区','Non-Git workspace'):rootInfo(repo) };
          try {
            const entries = repo.isPlain?await readPlainSnapshot(repo.rootUri.fsPath,repoEntries.filter(([,v])=>!v.repo.isPlain).map(([,v])=>v.repo.rootUri.fsPath)):await readSnapshot(api.git?.path || 'git', repo.rootUri.fsPath, showIgnored, this.visible || force);
            const all = buildTree(entries);
            const tree = only ? buildTree(entries, true) : all;
            return { ...base, state: all.state, counts: all.counts, children: tree.children, entries };
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            this.output.appendLine('[' + base.name + '] ' + message);
            return { ...base, state: 'error', error: message, counts: emptyCounts(), children: [] };
          }
        }));
        roots.push(...group);
      }
      if (this.disposed || this.api !== api) return;
      // If a repo was opened or closed during Git commands, refresh the current set again.
      if (repoEntries.length !== this.repositories.size || repoEntries.some(([key, val]) => this.repositories.get(key) !== val) || only !== this.changesOnly || showIgnored !== this.getShowIgnored()) {
        this.pending = true;
        return;
      }
      roots.sort((a, b) => a.name.localeCompare(b.name));
      const fingerprint = JSON.stringify([only, showIgnored, roots.map(r => [r.key, r.branch, r.error, r.entries])]);
      this.roots = roots;
      if (fingerprint !== this.fingerprint) {
        this.fingerprint = fingerprint;
        this.native.update(roots.filter(r=>r.isGit!==false));
        this.rebuildPresentation();
        if(this.visible&&this.pendingReveal){this.pendingReveal=false;void this.revealActive();}
      }
      this.message = roots.length ? '' : tr('请打开一个工作区文件夹。', 'Open a workspace folder.');
      this.updateView();
    } catch (e) {
      this.output.appendLine(String(e));
      this.fingerprint = '';
      this.native.update([]);
      this.roots = [];
      this.rebuildPresentation();
      this.message = tr('刷新失败，请查看 Git Status Tree 输出。', 'Refresh failed. See the Git Status Tree output.');
      this.updateView();
    } finally {
      this.running = false;
      this.updateView();
      if (this.pending && !this.disposed) this.schedule();
    }
  }
  setVisible(view, visible) {
    this.views.set(view, visible);
    this.visible = [...this.views.values()].some(Boolean);
    if (visible) { this.lastView=view; this.pendingReveal=true; this.schedule(true); }
    else if (!this.needsBackgroundRefresh()) clearTimeout(this.timer);
  }
  async toggleChanges() {
    this.changesOnly = !this.changesOnly;
    await this.context.workspaceState.update('gitStatusTree.changesOnly', this.changesOnly);
    this.updateView();
    await this.refresh(true);
  }
  async toggleIgnored() {
    this.ignoredOverride = !this.getShowIgnored();
    if (this.ignoredOverride) {
      this.changesOnly = false;
      await this.context.workspaceState.update('gitStatusTree.changesOnly', false);
    }
    await this.context.workspaceState.update('gitStatusTree.showIgnoredOverride', this.ignoredOverride);
    this.updateView();
    await this.refresh(true);
  }
  rebuildPresentation(fire=true) {
    const c=config();
    const projection=projectRoots(this.roots,{filter:this.filter,sort:c.get('sortOrder','foldersFirst'),
      showHidden:c.get('showHiddenFiles',true),compact:c.get('compactFolders',false)});
    this.viewRoots=projection.roots;this.nodeIndex=projection.index;
    if(fire)this.emitter.fire();
    this.updateView();
  }
  getSelection() {
    const views=[this.lastView,...this.views.keys()].filter(Boolean);
    for(const view of views) if(view.selection?.length)return [...view.selection];
    return [];
  }
  setSelectionView(view){ this.lastView=view; }
  async setFilter() {
    const value=await vscode.window.showInputBox({title:tr('筛选文件名或路径','Filter file names or paths'),
      value:this.filter,placeHolder:tr('例如 deployment.yaml 或 apps/','e.g. deployment.yaml or apps/'),ignoreFocusOut:true});
    if(value===undefined)return;
    this.filter=value.trim();
    this.rebuildPresentation();
  }
  clearFilter(){this.filter='';this.rebuildPresentation();}
  getChildren(element) {
    if (!element) return this.viewRoots;
    if (element.kind==='opaqueDirectory'&&element.state==='ignored') return this.readIgnoredChildren(element);
    return element.children||[];
  }
  getParent(element) { return element?.parent; }
  async readIgnoredChildren(element) {
    // Ignored contents are only enumerated when an ignored folder is expanded.
    try {
      const folder=path.join(element.root.repo.rootUri.fsPath,...element.path.split('/'));
      const contents=await fs.readdir(folder,{withFileTypes:true});
      const showHidden=config().get('showHiddenFiles',true);
      const rows=contents.filter(d=>d.name.toLowerCase()!=='.git'&&(showHidden||!d.name.startsWith('.')))
        .sort((a,b)=>Number(b.isDirectory())-Number(a.isDirectory())||a.name.localeCompare(b.name,undefined,{numeric:true}));
      const children=rows.slice(0,3000).map(d=>({kind:d.isDirectory()?'opaqueDirectory':'file',name:d.name,path:element.path+'/'+d.name,state:'ignored',root:element.root,parent:element,children:[]}));
      if(rows.length>3000)this.output.appendLine('Ignored folder has more than 3000 children: '+element.path);
      return children;
    } catch(err){this.output.appendLine(String(err));return [];}
  }
  async revealActive(editor=vscode.window.activeTextEditor,focus=false) {
    if(!editor?.document?.uri)return;
    if(!focus&&!config().get('autoReveal',true))return;
    const uri=editor.document.uri;
    const roots=[...this.viewRoots].sort((a,b)=>b.repo.rootUri.fsPath.length-a.repo.rootUri.fsPath.length);
    for(const root of roots){
      const relative=relativeToRoot(root,uri);
      if(relative===null)continue;
      const node=this.nodeIndex.get(pathKey(root,relative));
      if(!node)return;
      const view=(this.lastView&&this.views.get(this.lastView)?this.lastView:[...this.views].find(([,visible])=>visible)?.[0]);
      if(view?.reveal)try{await view.reveal(node,{select:true,focus,expand:false});}catch{}
      return;
    }
  }
  icon(node) {
    const folder = ['repository','directory','opaqueDirectory','submodule'].includes(node.kind);
    const iconName = folder ? 'folder-' + node.state : config().get('fileIconStyle','status') === 'combined' ? 'file-' + fileType(node.name) + '-' + node.state : node.state;
    return vscode.Uri.joinPath(this.context.extensionUri, 'media', iconName + '.svg');
  }
  getTreeItem(node) {
    const collapsible = node.kind === 'repository'
      ? vscode.TreeItemCollapsibleState.Expanded
      : (node.kind === 'directory'||(node.kind==='opaqueDirectory'&&node.state==='ignored')) ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None;
    const item = new vscode.TreeItem(node.name, collapsible);
    const root = node.kind === 'repository' ? node : node.root;
    item.id = JSON.stringify([root.key, node.kind, node.path]);
    item.iconPath = this.icon(node);
    let detail = root.isGit===false&&node.state==='neutral'?tr('非 Git 工作区项目','Non-Git workspace item'):LABELS[node.state];
    if (node.kind === 'repository') {
      item.description = node.branch + (node.error?' · '+LABELS.error:node.isGit===false?'':' · '+sumChanged(node.counts)+tr(' 项变更',' changes'));
      item.contextValue = node.isGit===false?'plainRepository':'repository';
      item.tooltip = root.repo.rootUri.fsPath + '\n' + node.branch + '\n' + (node.error || descriptionCounts(node.counts) || LABELS.neutral);
      return item;
    }
    if (node.kind === 'directory') {
      const n = sumChanged(node.counts);
      if (n) item.description = n + tr(' 项变更', ' changes');
      detail += '\n' + descriptionCounts(node.counts);
    } else if (config().get('showStatusText', false)) {
      item.description = LABELS[node.state];
    }
    if (node.kind === 'submodule') detail += '\n' + tr('Git 子模块；进入子模块仓库查看内部状态。', 'Git submodule; inspect its repository to see contents.');
    if (node.kind === 'opaqueDirectory') detail += '\n' + tr('目录已折叠，仅显示整体 Git 状态。', 'Directory shown as one Git entry.');
    if (node.xy) detail += '\nGit XY: ' + JSON.stringify(node.xy);
    if (node.oldPath) detail += '\n' + tr('原路径：', 'Original path: ') + node.oldPath;
    const uri = vscode.Uri.joinPath(root.repo.rootUri, ...node.path.split('/'));
    item.tooltip = node.path + '\n' + detail;
    item.contextValue = root.isGit===false?(node.kind==='file'?'plainFile':'plainFolder'):node.kind === 'file' ? (node.state === 'deleted' ? 'deletedFile' : 'file') : node.kind === 'submodule' || (node.kind === 'opaqueDirectory' && node.state === 'untracked') ? 'specialFolder' : 'folder';
    if (node.kind === 'file' && node.state !== 'deleted') {
      item.command = { command: 'vscode.open', title: tr('打开文件', 'Open File'), arguments: [uri] };
    }
    return item;
  }
  dispose() {
    this.disposed = true;
    clearTimeout(this.timer);
    this.detach();
    this.emitter.dispose();
  }
}

async function activate(context) {
  const output = vscode.window.createOutputChannel('Git Status Tree');
  const native = new NativeDecorations(vscode, config, LABELS);
  const provider = new StatusProvider(context, output, native);
  const actions = new Actions(vscode, provider, output, tr);
  const register = (id, fn) => vscode.commands.registerCommand('gitStatusTree.' + id, fn);
  const viewOptions = {treeDataProvider:provider, showCollapseAll:true, canSelectMany:true, dragAndDropController:actions.dragAndDropController};
  const views = [vscode.window.createTreeView(viewId, viewOptions), vscode.window.createTreeView(explorerViewId, viewOptions)];
  for (const view of views) provider.setView(view);
  context.subscriptions.push(output, native, provider, ...views,
    vscode.window.registerFileDecorationProvider(native),
    ...views.map(view => view.onDidChangeVisibility(e => provider.setVisible(view,e.visible))),
    ...views.map(view => view.onDidChangeSelection(e=>provider.setSelectionView(view))),
    register('refresh', () => provider.refresh(true)),
    register('searchFiles',()=>provider.setFilter()),
    register('clearFilter',()=>provider.clearFilter()),
    register('revealActive',()=>provider.revealActive(vscode.window.activeTextEditor,true)),
    register('toggleHidden',async()=>{await config().update('showHiddenFiles',!config().get('showHiddenFiles',true),vscode.ConfigurationTarget.Global);provider.rebuildPresentation();}),
    register('toggleCompact',async()=>{await config().update('compactFolders',!config().get('compactFolders',false),vscode.ConfigurationTarget.Global);provider.rebuildPresentation();}),
    register('sortFiles',async()=>{const choices=[['foldersFirst',tr('文件夹优先','Folders first')],['filesFirst',tr('文件优先','Files first')],['name',tr('名称','Name')],['type',tr('文件类型','Type')],['status',tr('Git 状态','Git status')]];const pick=await vscode.window.showQuickPick(choices.map(([value,label])=>({value,label})),{title:tr('文件排序','File sorting')});if(pick){await config().update('sortOrder',pick.value,vscode.ConfigurationTarget.Global);provider.rebuildPresentation();}}),
    register('toggleFileIcons', async () => {
      const current = config().get('fileIconStyle', 'status');
      await config().update('fileIconStyle',current === 'status' ? 'combined' : 'status',vscode.ConfigurationTarget.Global);
      provider.emitter.fire();
    }),
    register('toggleChanges', () => provider.toggleChanges()),
    register('toggleIgnored', () => provider.toggleIgnored()),
    register('legend', async () => {
      const icons = {clean:'🟢 ✓',modified:'🟡 !',mixed:'🟠 ≋',staged:'🔵 ●',added:'🟦 +',conflict:'🔴 ×',
        untracked:'⚪ ?',deleted:'🔴 −',renamed:'🟣 →',ignored:'⚫ −'};
      await vscode.window.showQuickPick(statusOrder.map(s => ({ label: icons[s] + '  ' + LABELS[s] })), {
        title: tr('Git 状态图例（绿色仅表示本地无修改，不保证已推送）', 'Git status legend (green is local, not proof of push)')
      });
    }),
    register('reveal', async node => {
      if (!node || !node.root) return;
      const uri = vscode.Uri.joinPath(node.root.repo.rootUri, ...node.path.split('/'));
      await vscode.commands.executeCommand('revealInExplorer', uri);
    }),
    vscode.workspace.onDidSaveTextDocument(() => provider.schedule()),
    vscode.workspace.onDidCreateFiles(() => provider.schedule()),
    vscode.workspace.onDidDeleteFiles(() => provider.schedule()),
    vscode.workspace.onDidRenameFiles(() => provider.schedule()),
    vscode.workspace.onDidChangeWorkspaceFolders(() => provider.syncRepositories()),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('gitStatusTree')) {
        provider.fingerprint = '';
        provider.rebuildPresentation();
        if (!provider.nativeEnabled()) native.update([]);
        else native.invalidate();
        provider.schedule(true);
      }
    }),
    vscode.window.onDidChangeActiveTextEditor(editor=>{void provider.revealActive(editor);}),
    vscode.window.onDidChangeWindowState(state => { if (state.focused) provider.schedule(true); })
  );
  actions.register(context,register);
  if(typeof vscode.workspace.createFileSystemWatcher==='function'){
    const watcher=vscode.workspace.createFileSystemWatcher('**/*',false,true,false);
    const changed=uri=>{if(!uri.path.split('/').some(p=>p.toLowerCase()==='.git'))provider.schedule();};
    context.subscriptions.push(watcher,watcher.onDidCreate(changed),watcher.onDidDelete(changed));
  }
  const noGitApi={repositories:[],onDidOpenRepository:()=>({dispose(){}}),onDidCloseRepository:()=>({dispose(){}})};
  const git = vscode.extensions.getExtension('vscode.git');
  if (!git) {
    provider.message = tr('未找到内置 Git 扩展，请启用 Git 扩展。', 'Built-in Git extension is missing. Please enable it.');
    provider.attach(noGitApi);
    return;
  }
  try {
    const exports = await git.activate();
    function connect() {
      provider.detach();
      if (exports.enabled === false) {
        provider.message = tr('内置 Git 扩展已禁用。请启用 Git 后重新打开侧边栏。', 'Built-in Git is disabled. Enable Git and reopen the view.');
        provider.attach(noGitApi);
        return;
      }
      try { provider.attach(exports.getAPI(1)); } catch (err) {
        output.appendLine(String(err));
        provider.message = tr('无法连接 Git 扩展，请查看输出。', 'Could not connect to Git. See output.');
        provider.attach(noGitApi);
      }
    }
    connect();
    if (typeof exports.onDidChangeEnablement === 'function') context.subscriptions.push(exports.onDidChangeEnablement(connect));
  } catch (err) {
    output.appendLine(String(err));
    provider.message = tr('Git 扩展启动失败，请查看输出。', 'Git activation failed. See output.');
    provider.attach(noGitApi);
  }
}
module.exports = { activate, deactivate() {} };
