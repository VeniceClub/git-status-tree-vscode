'use strict';
const path=require('node:path');
const {PRIORITY}=require('./git');
const isFolder=n=>['repository','directory','opaqueDirectory','submodule'].includes(n.kind);
const nameCompare=(a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'});
function compareNodes(a,b,sort='foldersFirst'){
  const af=isFolder(a),bf=isFolder(b);
  if(sort==='foldersFirst'&&af!==bf)return af?-1:1;
  if(sort==='filesFirst'&&af!==bf)return af?1:-1;
  if(sort==='status')return (PRIORITY[b.state]||0)-(PRIORITY[a.state]||0)||Number(bf)-Number(af)||nameCompare(a,b);
  if(sort==='type'){
    if(af!==bf)return af?-1:1;
    if(!af){const ext=path.extname(a.name).localeCompare(path.extname(b.name));if(ext)return ext;}
  }
  return nameCompare(a,b);
}
function pathKey(root,pathName){
  const norm=process.platform==='win32'?pathName.toLowerCase():process.platform==='darwin'?pathName.normalize('NFC'):pathName;
  return root.key+'\0'+norm;
}
function hiddenPath(p){return p.split('/').some(s=>s.startsWith('.'));}
function projectRoots(roots,options={}){
  const result=[],index=new Map();
  const query=(options.filter||'').trim().toLowerCase();
  function project(n){
    if(!options.showHidden&&hiddenPath(n.path))return null;
    const ownMatch=!query||n.name.toLowerCase().includes(query)||n.path.toLowerCase().includes(query);
    const children=(n.children||[]).map(project).filter(Boolean).sort((a,b)=>compareNodes(a,b,options.sort));
    if(!ownMatch&&!children.length)return null;
    let result={...n,children};
    if(options.compact&&n.kind==='directory'&&children.length===1&&children[0].kind==='directory'){
      const child=children[0];
      result={...child,name:n.name+'/'+child.name,compactPaths:[n.path,...(child.compactPaths||[child.path])]};
    }
    return result;
  }
  function attach(n,root,parent){
    if(n.kind!=='repository')n.root=root;
    n.parent=parent;
    index.set(pathKey(root,n.path||''),n);
    for(const compact of n.compactPaths||[])index.set(pathKey(root,compact),n);
    for(const child of n.children||[])attach(child,root,n);
  }
  for(const root of roots){
    const children=root.children.map(project).filter(Boolean).sort((a,b)=>compareNodes(a,b,options.sort));
    // Keep repository root visible even if no matching descendants.
    const viewRoot={...root,children};
    attach(viewRoot,viewRoot,undefined);
    result.push(viewRoot);
  }
  return {roots:result,index};
}
function relativeToRoot(root,uri){
  if(root.repo.rootUri.scheme!==undefined&&uri.scheme!==root.repo.rootUri.scheme)return null;
  if((root.repo.rootUri.authority||'')!==(uri.authority||''))return null;
  const rel=path.relative(root.repo.rootUri.fsPath,uri.fsPath);
  if(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))return null;
  return rel.split(path.sep).join('/');
}
module.exports={compareNodes,projectRoots,pathKey,relativeToRoot,hiddenPath};
