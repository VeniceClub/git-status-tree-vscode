'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {buildTree}=require('../src/git');
const {projectRoots,pathKey,relativeToRoot,compareNodes}=require('../src/tree-view');
const ent=(path,state='clean',kind='file')=>({path,state,kind});
function fixture() {
 const tree=buildTree([ent('apps/api/base/config.yaml'),ent('apps/api/base/deploy.yml','modified'),
  ent('docs/README.md'),ent('.gitignore'),ent('.hidden/a.txt'),ent('main.go','conflict'),ent('z.sh','untracked'),ent('empty','neutral','directory')]);
 return {...tree,kind:'repository',key:'repo-key',name:'repo',path:'',repo:{rootUri:{fsPath:path.resolve(__dirname,'repo'),scheme:'file',authority:''}}};
}
test('projection filters by file name/path and retains ancestors without modifying full snapshot',()=>{
 const root=fixture(),view=projectRoots([root],{filter:'config.YAML',showHidden:true,sort:'foldersFirst',compact:false});
 let node=view.roots[0].children[0];
 assert.equal(node.name,'apps');
 node=node.children[0].children[0];
 assert.equal(node.name,'base');
 assert.deepEqual(node.children.map(n=>n.name),['config.yaml']);
 assert.equal(node.children[0].parent,node);
 assert.equal(node.children[0].root,view.roots[0]);
 assert.equal(root.children.some(n=>n.name==='main.go'),true);
 const filtered=projectRoots([root],{showHidden:false,filter:'',compact:false});
 assert.equal(filtered.roots[0].children.some(n=>n.name.startsWith('.')),false);
});
test('compact directory chains retain deepest path, ancestors resolve to compact entry, and parent links work',()=>{
 const root=fixture(),view=projectRoots([root],{showHidden:true,compact:true,sort:'foldersFirst'});
 const node=view.roots[0].children.find(n=>n.name==='apps/api/base');
 assert.equal(node.path,'apps/api/base');
 assert.equal(view.index.get(pathKey(view.roots[0],'apps')),node);
 assert.equal(view.index.get(pathKey(view.roots[0],'apps/api')),node);
 const file=view.index.get(pathKey(view.roots[0],'apps/api/base/config.yaml'));
 assert.equal(file.parent,node);
 assert.equal(node.parent,view.roots[0]);
});
test('sorting modes and URI ownership use supported file paths',()=>{
 const root=fixture();
 let view=projectRoots([root],{showHidden:true,sort:'status'});
 assert.equal(view.roots[0].children[0].name,'main.go');
 view=projectRoots([root],{showHidden:true,sort:'filesFirst'});
 assert.equal(view.roots[0].children[0].kind,'file');
 assert.equal(compareNodes({name:'x.go',kind:'file'},{name:'a.yaml',kind:'file'},'type')<0,true);
 assert.equal(relativeToRoot(root,{fsPath:path.join(root.repo.rootUri.fsPath,'apps','x'),scheme:'file',authority:''}),'apps/x');
 assert.equal(relativeToRoot(root,{fsPath:root.repo.rootUri.fsPath+'-other',scheme:'file',authority:''}),null);
});
