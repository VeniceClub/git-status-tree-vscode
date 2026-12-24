# Git Status Tree

**See the Git status of every file at a glance.**

Git Status Tree is a Git-aware file explorer for Visual Studio Code, developed by Viper Tools. It combines colorful status icons, folder-level status summaries, everyday file management and Git operations in one tree. Use it inside the Explorer sidebar or as a dedicated activity-bar view.

## Features

- **Colorful Git icons** — clean, modified, staged, added, untracked, conflicted, deleted, renamed and ignored files, with aggregated folder status.
- **Two views, one state** — open **Git Files · SVG** in the Explorer or **Git Status Tree** from the activity bar.
- **File management** — create, rename, copy, cut, paste, duplicate, move and delete files or folders, with multi-selection, drag and drop and no-overwrite guards.
- **Navigation** — filter by file name or relative path, sort, show or hide dotfiles, use compact folders, reveal the active file, open to the side and find in a folder.
- **Git actions** — stage, unstage, commit staged changes, fetch, pull, push, compare the working tree with HEAD, and browse recent file history.
- **Flexible appearance** — original SVG status icons, combined file-type and status icons, or optional native Explorer character badges.
- **Multiple repositories and ordinary folders** — browse non-Git workspaces using neutral icons.
- **English and Chinese interface labels** — no separate account required.

## Get started

1. Install **Git Status Tree** by **Viper Tools** from the Extensions view. If installing manually, use **Extensions: Install from VSIX** in the Command Palette.
2. Open a local project in a trusted workspace. For Git features, ensure Git and VS Code's built-in Git extension are enabled.
3. Expand **Git Files · SVG** under Explorer, or click the **Git Status Tree** activity-bar icon.
4. Use the tree toolbar for refresh and filtering. Right-click an item for file management and Git commands.

The extension adds a custom view; it does not replace the native Explorer internals. You can collapse the native file list while continuing to use Open Editors, Outline and Timeline.

**Upgrading from the earlier local VSIX:** the Marketplace identity is `viper-tools.git-status-tree`. Uninstall the earlier `local-status-tools.git-status-tree` extension before installing this one to avoid duplicate views. Existing `gitStatusTree.*` user settings may be retained.

## Status legend

| Symbol | Meaning |
| --- | --- |
| 🟢 | Clean, tracked and unchanged relative to local HEAD |
| 🟡 | Modified, unstaged |
| 🟠 | Both staged and unstaged changes |
| 🔵 | Staged or newly added |
| ⚪ | Untracked |
| 🔴 | Merge conflict or deleted file (distinct icons in the tree) |
| 🟣 | Renamed or copied |
| ⚫ | Ignored (hidden by default) |

The tree uses actual SVG status graphics; the symbols in this table are a textual guide. A green clean icon does **not** mean the file is pushed to a remote. Repository ahead/behind counts reflect the local upstream reference.

## File management shortcuts

These shortcuts apply only when the extension's file tree has focus.

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| Copy | Cmd+C | Ctrl+C |
| Cut | Cmd+X | Ctrl+X |
| Paste | Cmd+V | Ctrl+V |
| Duplicate | Cmd+D | Ctrl+D |
| Rename | F2 | F2 |
| Delete | Cmd+Backspace | Delete |
| Filter files | Cmd+F | Ctrl+F |

The file clipboard is internal to this extension. The standard editor text clipboard and file manager clipboard are not replaced.

## Recommended settings

The colorful SVG style is on by default. Merge these settings into your existing VS Code settings if desired:

```json
{
  "gitStatusTree.fileIconStyle": "status",
  "gitStatusTree.nativeDecorations.enabled": false,
  "gitStatusTree.compactFolders": true,
  "gitStatusTree.autoReveal": true,
  "gitStatusTree.showHiddenFiles": true,
  "gitStatusTree.sortOrder": "foldersFirst"
}
```

Use `"combined"` for file-type icons with Git status overlays. To enable optional native Explorer character badges, set `gitStatusTree.nativeDecorations.enabled` to `true`. Native badges use VS Code's decoration API and theme colors, so they cannot display the same custom SVG graphics as the dedicated tree.

## Privacy, safety and scope

- No account, telemetry, analytics, or extension-operated backend. Status scanning uses local Git and the workspace filesystem. Git Fetch, Pull and Push only run when explicitly requested and confirmed, using the repository's existing Git configuration and authentication.
- The extension does not automatically stage, commit, push, resolve conflicts, or change VS Code settings. Destructive and remote operations prompt for confirmation; file transfers reject existing destinations rather than overwriting them.
- Requires desktop VS Code 1.85 or newer and an accessible workspace. Git features require Git. Virtual/web workspaces are not supported; remote workspace behavior is not verified.
- Large workspaces have bounded scanning. Ignored directories are loaded on demand when shown. Deleted files cannot be opened as live files, and historical comparisons are text-only.
- Custom views cannot inherit every internal Explorer feature or third-party Explorer context menu. Finder/external drag interoperability and keyboard behavior depend on the operating system and VS Code.
- 26 automated tests cover real temporary repositories and files, plus mocked VS Code API behavior. Desktop GUI testing and real remote operations have not yet been completed.

---

# 中文介绍 · Git 状态文件树

**让文件的 Git 状态一目了然。** Git Status Tree 在资源管理器中提供独立的彩色文件树，也支持活动栏独立视图。

### 主要功能

- 彩色状态图标：已提交、已修改、已暂存、新增、未跟踪、冲突、删除、重命名和忽略；目录自动汇总子项状态。
- 文件管理：新建、重命名、剪切、复制、粘贴、创建副本、移动、删除，多选和拖放。
- 快速定位：文件名或路径筛选、排序、紧凑目录、隐藏文件开关、自动定位当前文件。
- Git 操作：暂存、取消暂存、提交已暂存文件、获取、拉取、推送、Diff、文件历史。
- 原始彩色 SVG 图标或文件类型叠加状态图标；也可选择原生资源管理器字符徽标。
- 普通非 Git 工作区使用中性图标，不会误标为已提交。

### 使用方式

1. 安装由 Viper Tools 发布的 Git Status Tree。
2. 打开工作区，在 Explorer 中展开 **Git Files · SVG（Git 文件树 · SVG）**；也可以使用左侧活动栏独立图标。
3. 右键文件或目录使用文件管理和 Git 操作；工具栏提供刷新、筛选及显示设置。
4. 若安装过旧版临时 VSIX，请先卸载 `local-status-tools.git-status-tree`，再安装正式版，避免同时显示两份文件树。

默认使用独立 SVG 文件树，不自动修改原生 Explorer 配色。Mac 快捷键在插件文件树获得焦点时生效。内部文件剪贴板不与 Finder 或原生 Explorer 自动互通。

绿色对勾只表示相对本地 HEAD 没有修改，不表示已推送远程。插件不提供自动解决冲突或强制推送。隐私、平台及测试限制见上文。

## Development and publishing

This project uses JavaScript and the VS Code Extension API with no third-party runtime dependencies. Use Node.js 22 and Git for development.

```bash
npm run check
npm test
npm run package
```

Open the source folder in VS Code and press F5 to launch an Extension Development Host. The GitHub-ready source includes a CI workflow that tests and packages each change, a separate manually triggered Marketplace Trusted Publishing workflow, and detailed guides in `docs/GITHUB.md`, `docs/PUBLISHING.md` and `docs/README.zh-CN.md`.

The Marketplace extension identifier is `viper-tools.git-status-tree`. Keep the publisher and name unchanged for future versions. The actual GitHub repository URL and publishing policy must be configured by the repository owner.
