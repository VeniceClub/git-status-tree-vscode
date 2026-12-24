'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { buildDecorationIndex, lookupStatus, BADGES, BUILTIN_COLORS, EMOJI_BADGES } = require('../src/native');
const p = (...parts) => path.resolve(__dirname, 'fixtures', ...parts);
const uri = (fsPath,scheme='file',authority='') => ({fsPath,scheme,authority});
function root(name,state,entries,scheme='file',authority='') {
  return {repo:{rootUri:uri(p(name),scheme,authority)},state,entries};
}
const entry=(path,state,kind='file',xy='  ')=>({path,state,kind,xy});

test('native file decoration index includes clean, staged, modified and conflicts at every folder level',()=>{
  const index=buildDecorationIndex([root('r','conflict',[
    entry('src/main.js','clean'),entry('src/modified.js','modified','file',' M'),
    entry('src/nested/conflict.js','conflict','file','UU'),entry('staged.txt','staged','file','M '),
    entry('docs/guide.md','clean'),entry('cache','ignored','opaqueDirectory','!!')
  ])]);
  const get=name=>lookupStatus(index,uri(p('r',name)));
  assert.equal(get('src/main.js').state,'clean');
  assert.equal(get('src').state,'conflict');
  assert.equal(get('src/nested').state,'conflict');
  assert.equal(get('src/nested/conflict.js').xy,'UU');
  assert.equal(get('docs').state,'clean');
  assert.equal(get('docs').folder,true);
  assert.equal(get('staged.txt').state,'staged');
  assert.equal(get('cache').state,'ignored');
  assert.equal(get('cache').folder,true);
  assert.equal(get('').state,'conflict');
  assert.equal(get('unknown'),undefined);
  assert.equal(lookupStatus(index,uri(p('r2','src'))),undefined);
  assert.equal(lookupStatus(index,uri(p('r','src'),'git')),undefined);
});

test('deepest repository owns a path; never leak parent statuses into nested repository',()=>{
  const index=buildDecorationIndex([
    root('r','modified',[entry('nested/a.txt','modified'),entry('nested/parent-only.txt','clean')]),
    root('r/nested','clean',[entry('a.txt','clean')])
  ]);
  assert.equal(lookupStatus(index,uri(p('r','nested'))).state,'clean');
  assert.equal(lookupStatus(index,uri(p('r','nested','a.txt'))).state,'clean');
  assert.equal(lookupStatus(index,uri(p('r','nested','parent-only.txt'))),undefined);
});

test('remote URI authorities are distinct; incorrect authority has no badge',()=>{
  const index=buildDecorationIndex([
    root('r','clean',[entry('x.txt','clean')],'vscode-remote','ssh-remote+one'),
    root('r','conflict',[entry('x.txt','conflict')],'vscode-remote','ssh-remote+two')
  ]);
  assert.equal(lookupStatus(index,uri(p('r','x.txt'),'vscode-remote','ssh-remote+one')).state,'clean');
  assert.equal(lookupStatus(index,uri(p('r','x.txt'),'vscode-remote','ssh-remote+two')).state,'conflict');
  assert.equal(lookupStatus(index,uri(p('r','x.txt'),'vscode-remote','ssh-remote+three')),undefined);
});

test('repository error must not retain clean file marks, all badges fit single-character API',()=>{
  const index=buildDecorationIndex([root('r','error',undefined)]);
  assert.equal(lookupStatus(index,uri(p('r'))).state,'error');
  assert.equal(lookupStatus(index,uri(p('r','a'))),undefined);
  for(const badge of Object.values(BADGES)) assert.equal(badge.length,1);
});

test('built-in colors and fallback emoji cover every badge; emoji respect API length',()=>{
  assert.deepEqual(Object.keys(BUILTIN_COLORS).sort(),Object.keys(BADGES).sort());
  assert.deepEqual(Object.keys(EMOJI_BADGES).sort(),Object.keys(BADGES).sort());
  assert.equal(BUILTIN_COLORS.clean,'charts.green');
  assert.equal(BUILTIN_COLORS.conflict,'charts.red');
  assert.equal(EMOJI_BADGES.clean,'✅');
  assert.equal(EMOJI_BADGES.conflict,'❌');
  for(const badge of Object.values(EMOJI_BADGES)) assert.ok(badge.length >= 1 && badge.length <= 2);
});
