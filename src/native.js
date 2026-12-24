'use strict';
const path = require('node:path');
const { PRIORITY } = require('./git');

// Stable public VS Code FileDecoration API accepts short strings, not image files.
// All of these are single UTF-16 code units, with no emoji presentation selector.
const BADGES = Object.freeze({
  clean:'✓', modified:'!', mixed:'≋', staged:'●', added:'⊕',
  conflict:'⊗', untracked:'?', deleted:'⊖', renamed:'→', ignored:'−', error:'!'
});
// Use built-in workbench theme color IDs by default. They are available even
// when a custom extension contribution is not applied by the current theme.
const BUILTIN_COLORS = Object.freeze({
  clean:'charts.green', modified:'charts.yellow', mixed:'charts.orange',
  staged:'charts.blue', added:'charts.blue', conflict:'charts.red',
  untracked:'descriptionForeground', deleted:'charts.red',
  renamed:'charts.purple', ignored:'disabledForeground', error:'errorForeground'
});
// Optional colored emoji fallback, each no more than two UTF-16 code units
// (the limit enforced by FileDecoration on VS Code).
const EMOJI_BADGES = Object.freeze({
  clean:'✅', modified:'⚠️', mixed:'🟠', staged:'🔵', added:'🟦',
  conflict:'❌', untracked:'❔', deleted:'⛔', renamed:'🟣', ignored:'➖', error:'❗'
});

function identity(uri) {
  return (uri.scheme || 'file') + '\0' + (uri.authority || '');
}
function normalizeName(value) {
  if (process.platform === 'win32') return value.toLowerCase();
  if (process.platform === 'darwin') return value.normalize('NFC');
  return value;
}
function normalizeFsPath(uri) {
  return normalizeName(path.resolve(uri.fsPath));
}
function key(relative) { return normalizeName(relative); }
function record(map, relative, state, folder, xy) {
  const k = key(relative), prev = map.get(k);
  if (!prev || PRIORITY[state] > PRIORITY[prev.state]) {
    map.set(k, { state, folder: folder || !!prev?.folder, xy });
  } else if (folder && !prev.folder) {
    map.set(k, { ...prev, folder: true });
  }
}

/**
 * Build status lookup from the complete Git snapshot, never from the filtered
 * independent tree. Each repository owns its paths; deepest repo wins.
 */
function buildDecorationIndex(roots) {
  return roots.map(root => {
    const uri = root.repo.rootUri;
    const map = new Map();
    record(map, '', root.state, true);
    for (const entry of root.entries || []) {
      const parts = entry.path.split('/');
      if (parts.some(p => !p || p === '.' || p === '..')) continue;
      const folder = entry.kind === 'submodule' || entry.kind === 'opaqueDirectory' || entry.kind === 'directory';
      record(map, entry.path, entry.state, folder, entry.xy);
      for (let i = 1; i < parts.length; i++) {
        record(map, parts.slice(0, i).join('/'), entry.state, true);
      }
    }
    return { id:identity(uri), root:normalizeFsPath(uri), map };
  }).sort((a,b) => b.root.length - a.root.length);
}
function lookupStatus(index, uri) {
  if (!uri?.fsPath || !['file','vscode-remote'].includes(uri.scheme || 'file')) return undefined;
  const id = identity(uri);
  const absolute = normalizeFsPath(uri);
  for (const item of index) {
    if (item.id !== id) continue;
    const relative = path.relative(item.root, absolute);
    if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) continue;
    // Do not fall back to a parent repository once the deepest owner is found.
    return item.map.get(key(relative.split(path.sep).join('/')));
  }
  return undefined;
}

class NativeDecorations {
  constructor(vscode, getConfig, labels) {
    this.vscode = vscode;
    this.getConfig = getConfig;
    this.labels = labels;
    this.index = [];
    this.emitter = new vscode.EventEmitter();
    this.onDidChangeFileDecorations = this.emitter.event;
    this.disposed = false;
  }
  update(roots) {
    if (this.disposed) return;
    this.index = buildDecorationIndex(roots);
    this.invalidate();
  }
  invalidate() {
    if (!this.disposed) this.emitter.fire(undefined);
  }
  provideFileDecoration(uri) {
    const config = this.getConfig();
    if (!config.get('nativeDecorations.enabled', false)) return undefined;
    const entry = lookupStatus(this.index, uri);
    if (!entry || !BADGES[entry.state]) return undefined;
    if (entry.folder && !config.get('nativeDecorations.showFolders', true)) return undefined;
    if (entry.state === 'clean' && !config.get('nativeDecorations.showClean', true)) return undefined;
    const tooltip = 'Git Status Tree: ' + this.labels[entry.state] +
      (entry.xy && entry.xy !== '  ' ? ' (Git XY: ' + JSON.stringify(entry.xy) + ')' : '');
    const style = config.get('nativeDecorations.badgeStyle', 'symbol');
    const source = config.get('nativeDecorations.colorSource', 'vscode');
    const badge = style === 'emoji' ? EMOJI_BADGES[entry.state] : BADGES[entry.state];
    const colorId = source === 'custom' ? 'gitStatusTree.' + entry.state : BUILTIN_COLORS[entry.state];
    const decoration = new this.vscode.FileDecoration(badge, tooltip, new this.vscode.ThemeColor(colorId));
    // Folder badges are computed directly so clean status cannot propagate to
    // ancestors outside the repository and conflict priority remains accurate.
    decoration.propagate = false;
    return decoration;
  }
  dispose() {
    this.disposed = true;
    this.index = [];
    this.emitter.dispose();
  }
}
module.exports = { BADGES, BUILTIN_COLORS, EMOJI_BADGES, buildDecorationIndex, lookupStatus, NativeDecorations };
