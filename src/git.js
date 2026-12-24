'use strict';
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs/promises');
const path = require('node:path');
const exec = promisify(execFile);

const CONFLICTS = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU']);
const PRIORITY = { neutral: 0, ignored: 1, clean: 2, staged: 3, added: 4, renamed: 5, untracked: 6, modified: 7, mixed: 8, deleted: 9, conflict: 10, error: 11 };
const CHANGED = new Set(['staged', 'added', 'renamed', 'untracked', 'modified', 'mixed', 'deleted', 'conflict']);

function parseIndex(raw) {
  const entries = new Map();
  for (const line of raw.split('\0')) {
    if (!line) continue;
    const match = /^([0-7]+) [0-9a-f]+ ([0-3])\t([\s\S]+)$/u.exec(line);
    if (!match) throw new Error('Unexpected git ls-files output');
    const [, mode, stage, name] = match;
    if (!entries.has(name) || stage === '0') {
      entries.set(name, { path: name, state: stage === '0' ? 'clean' : 'conflict',
        xy: stage === '0' ? '  ' : 'UU', kind: mode === '160000' ? 'submodule' : 'file' });
    }
  }
  return entries;
}

function classify(xy) {
  if (CONFLICTS.has(xy) || xy.includes('U') && xy !== '??') return 'conflict';
  if (xy === '??') return 'untracked';
  if (xy === '!!') return 'ignored';
  const [x, y] = xy;
  if (x === 'D' || y === 'D') return 'deleted';
  if (x === 'R' || y === 'R' || x === 'C' || y === 'C') return 'renamed';
  if (x !== ' ' && y !== ' ') return 'mixed';
  if (y !== ' ') return 'modified';
  if (x === 'A') return 'added';
  if (x !== ' ') return 'staged';
  return 'clean';
}

function parseStatus(raw) {
  const records = raw.split('\0');
  const result = [];
  for (let i = 0; i < records.length; i++) {
    const line = records[i];
    if (!line) continue;
    if (line.length < 4 || line[2] !== ' ') throw new Error('Unexpected git status output');
    const xy = line.slice(0, 2);
    const name = line.slice(3);
    let oldPath;
    if (xy.includes('R') || xy.includes('C')) {
      oldPath = records[++i];
      if (!oldPath) throw new Error('Missing original path in rename/copy');
    }
    result.push({ path: name, oldPath, xy, state: classify(xy) });
  }
  return result;
}

function mergeEntries(index, changes, ignoredRaw = '') {
  const entries = new Map(index);
  for (const change of changes) {
    // In porcelain -z format, the new name precedes the old name.
    if (change.oldPath && change.xy.includes('R')) entries.delete(change.oldPath);
    const isDirectory = change.path.endsWith('/');
    const name = isDirectory ? change.path.slice(0, -1) : change.path;
    const prior = entries.get(name);
    entries.set(name, { ...prior, ...change, path: name,
      kind: prior?.kind || (isDirectory ? 'opaqueDirectory' : 'file') });
  }
  for (const ignored of ignoredRaw.split('\0')) {
    if (!ignored) continue;
    const isDirectory = ignored.endsWith('/');
    const name = isDirectory ? ignored.slice(0, -1) : ignored;
    if (!entries.has(name)) entries.set(name, { path: name, xy: '!!', state: 'ignored',
      kind: isDirectory ? 'opaqueDirectory' : 'file' });
  }
  return [...entries.values()].sort((a, b) => a.path.localeCompare(b.path));
}

async function runGit(gitPath, cwd, args) {
  const { stdout } = await exec(gitPath || 'git', ['-c', 'core.fsmonitor=false', ...args], {
    cwd, encoding: 'utf8', timeout: 30000, maxBuffer: 64 * 1024 * 1024, windowsHide: true,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' }
  });
  return stdout;
}

// Git does not index empty directories. Discover actual folders separately,
// pruning ignored directories, submodules, symlinks and .git metadata.
// Non-Git workspace roots are browsable too. Never descend into a detected
// nested Git repository; it is represented by a separate repository root.
async function readPlainSnapshot(cwd, prunePaths=[], limit=20000) {
  const canonical=p=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
  const blocked=new Set(prunePaths.map(canonical));
  const entries=[], queue=[''];
  let cursor=0;
  while(cursor<queue.length&&entries.length<limit){
    const batch=queue.slice(cursor,cursor+12);cursor+=batch.length;
    const groups=await Promise.all(batch.map(async rel=>{
      try{return [rel,await fs.readdir(path.join(cwd,...rel.split('/').filter(Boolean)),{withFileTypes:true})];}
      catch{return [rel,[]];}
    }));
    for(const [relative,items] of groups)for(const item of items){
      if(entries.length>=limit)break;
      if(item.name.toLowerCase()==='.git')continue;
      const rel=relative?relative+'/'+item.name:item.name;
      if(blocked.has(canonical(path.join(cwd,...rel.split('/')))))continue;
      const directory=item.isDirectory();
      entries.push({path:rel,kind:directory?'directory':'file',state:'neutral'});
      if(directory)queue.push(rel);
    }
  }
  return entries;
}
async function discoverDirectories(cwd, entries, ignoredRaw, limit = 12000) {
  const prune = new Set(ignoredRaw.split('\0').filter(p=>p.endsWith('/')).map(p=>p.slice(0,-1)));
  for (const e of entries) if (e.kind === 'submodule' || e.kind === 'opaqueDirectory') prune.add(e.path);
  const dirs = [];
  const queue = [''];
  let cursor = 0;
  while (cursor < queue.length && cursor < limit) {
    const batch = queue.slice(cursor, Math.min(cursor + 12, limit));
    cursor += batch.length;
    const children = await Promise.all(batch.map(async relative => {
      try { return [relative, await fs.readdir(path.join(cwd, ...relative.split('/').filter(Boolean)), {withFileTypes:true})]; }
      catch { return [relative, []]; }
    }));
    for (const [relative, list] of children) for (const d of list) {
      if (!d.isDirectory() || d.name.toLowerCase() === '.git') continue;
      const rel = relative ? relative + '/' + d.name : d.name;
      if (prune.has(rel) || queue.length >= limit) continue;
      dirs.push({path:rel,kind:'directory',state:'neutral'});
      queue.push(rel);
    }
  }
  return dirs;
}
async function readSnapshot(gitPath, cwd, showIgnored = false, includeDirectories = false) {
  const raw = await Promise.all([
    runGit(gitPath, cwd, ['ls-files', '--cached', '--stage', '-z']),
    runGit(gitPath, cwd, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignore-submodules=none', '--renames']),
    (showIgnored || includeDirectories) ? runGit(gitPath, cwd, ['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z']) : ''
  ]);
  const entries = mergeEntries(parseIndex(raw[0]), parseStatus(raw[1]), showIgnored ? raw[2] : '');
  if (includeDirectories) {
    const dirs = await discoverDirectories(cwd, entries, raw[2]);
    // Keep neutral folder records separate from Git entries, including a path
    // which is currently a folder but was a deleted file in HEAD.
    return [...entries, ...dirs].sort((a,b)=>a.path.localeCompare(b.path)||a.kind.localeCompare(b.kind));
  }
  return entries;
}

function emptyCounts() { return Object.fromEntries(Object.keys(PRIORITY).map(k => [k, 0])); }
function aggregate(counts) {
  let selected = 'neutral';
  for (const key of Object.keys(PRIORITY)) {
    if (counts[key] > 0 && PRIORITY[key] > PRIORITY[selected]) selected = key;
  }
  return selected;
}
function sumChanged(counts) { return [...CHANGED].reduce((sum, key) => sum + counts[key], 0); }
function makeFolder(path = '', name = '') {
  return { path, name, kind: 'directory', children: new Map(), counts: emptyCounts(), state: 'neutral' };
}
function buildTree(entries, changesOnly = false) {
  const root = makeFolder();
  for (const entry of entries) {
    if (changesOnly && !CHANGED.has(entry.state)) continue;
    // Git paths are slash-separated even on Windows.
    const parts = entry.path.split('/');
    if (parts.some(s => !s || s === '.' || s === '..')) continue;
    let current = root;
    if (entry.kind === 'directory') {
      for (let i=0;i<parts.length;i++) {
        const name=parts[i], key='dir:' + name;
        if (!current.children.has(key)) current.children.set(key,makeFolder(parts.slice(0,i+1).join('/'),name));
        current=current.children.get(key);
      }
      continue;
    }
    current.counts[entry.state]++;
    for (let i = 0; i < parts.length - 1; i++) {
      const name = parts[i], key = 'dir:' + name;
      if (!current.children.has(key)) current.children.set(key, makeFolder(parts.slice(0, i + 1).join('/'), name));
      current = current.children.get(key);
      current.counts[entry.state]++;
    }
    const name = parts.at(-1);
    const key = 'entry:' + name;
    current.children.set(key, { ...entry, name });
  }
  function finish(folder) {
    folder.state = aggregate(folder.counts);
    folder.children = [...folder.children.values()].sort((a, b) => {
      const order = node => ['directory', 'opaqueDirectory', 'submodule'].includes(node.kind) ? 0 : 1;
      return order(a) - order(b) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });
    for (const child of folder.children) if (child.kind === 'directory') finish(child);
  }
  finish(root);
  return root;
}
module.exports = { CONFLICTS, PRIORITY, CHANGED, parseIndex, classify, parseStatus, mergeEntries, runGit, readSnapshot, emptyCounts, aggregate, sumChanged, buildTree, discoverDirectories, readPlainSnapshot };
