'use strict';
const path = require('node:path');
function fileType(name) {
  const base=path.basename(name).toLowerCase(), ext=path.extname(base);
  if (/^dockerfile(?:\.|$)/.test(base)||base==='makefile'||base==='.gitignore'||['.ini','.conf','.toml','.env','.properties'].includes(ext)) return 'config';
  if (['.yaml','.yml','.json','.xml'].includes(ext)) return 'data';
  if (['.sh','.bash','.zsh','.ps1','.bat','.cmd'].includes(ext)) return 'shell';
  if (['.go','.js','.jsx','.ts','.tsx','.py','.rs','.java','.c','.cpp','.h','.cs','.rb','.php','.vue','.html','.css','.sql'].includes(ext)) return 'code';
  if (['.md','.markdown','.rst'].includes(ext)) return 'markdown';
  if (['.png','.jpg','.jpeg','.gif','.webp','.svg','.ico','.bmp'].includes(ext)) return 'image';
  if (['.zip','.gz','.tgz','.7z','.tar','.rar'].includes(ext)) return 'archive';
  return 'file';
}
module.exports={fileType};
