# Git Status Tree · Git 状态文件树（详细中文使用手册）

一个保留原有精美 SVG 配色的 Git 文件资源管理插件。V2.0.0 同时提供原生 Explorer 面板中的自定义 SVG 文件树、独立 Git 文件树，以及可选的原生字符徽标。支持常用文件与 Git 操作；所有修改仅在用户主动执行命令时发生。无需登录账号，不上传源代码。

## 安装（VS Code 1.85 或更高版本）

1. 下载本项目提供的 `git-status-tree-2.0.0.vsix`。
2. 在 VS Code 打开扩展面板（Windows/Linux：Ctrl+Shift+X；macOS：Cmd+Shift+X）。
3. 点击扩展面板右上方的 `…`，选择 **从 VSIX 安装… / Install from VSIX…**，选中安装包。
4. 打开包含 Git 仓库的工作区；如有信任提示，请仅信任你了解的项目。
5. 点击原生 **Explorer（资源管理器）**，找到新增的 **Git Files · SVG / Git 文件树 · SVG** 区域，展开即可看到原始彩色 SVG 图标。它是 Explorer 面板中的自定义视图，不是对原生文件列表的 SVG 注入。
6. 可折叠上方原生文件列表，将 Git Files · SVG 拖到面板顶部。原来的独立 **Git Status Tree** 仍可使用。

也可通过命令行安装：

```bash
code --install-extension git-status-tree-2.0.0.vsix
```

正式发布者 ID 为 viper-tools。如果此前安装过 local-status-tools 发布的临时版，请先卸载临时版，再安装正式版，避免两个相同视图同时显示。已有 gitStatusTree.* 用户设置可保留。正式发布者下的后续版本可以直接更新。建议执行 **Developer: Reload Window** 重新加载窗口，并等待 Git 扩展完成仓库检测。

## V2.0.0：日常文件资源管理

保留原来 SVG 配色，升级为独立文件管理器。点击 Explorer 面板的 **Git Files · SVG** 或活动栏 **Git Status Tree**，两处视图共享文件状态和内部文件剪贴板。普通非 Git 工作区也可浏览和管理，未被 Git 跟踪的普通工作区文件用中性状态图标显示（不是绿色已提交）。

### Mac 快捷键

以下快捷键仅在本插件的文件树获得焦点时生效，不影响编辑器文本剪贴板：

| 操作 | Mac | Windows / Linux |
|---|---|---|
| 剪切 | Cmd+X | Ctrl+X |
| 复制 | Cmd+C | Ctrl+C |
| 粘贴 | Cmd+V | Ctrl+V |
| 创建副本 | Cmd+D | Ctrl+D |
| 重命名 | F2 | F2 |
| 删除 | Cmd+Backspace | Delete |
| 文件名或路径筛选 | Cmd+F | Ctrl+F |

用 Command/Control 或 Shift 在文件树选择多个条目后，可批量剪切、复制、粘贴、复制到、移动到、删除、复制路径及 Git 暂存/取消暂存。文件剪贴板是插件内部的文件引用，不等同于系统文本剪贴板；原生 Explorer、Finder 与插件间的系统剪贴板互通不保证。剪切只有实际粘贴并确认移动后才修改文件。复制到同一目录会自动生成 `name copy.ext` / `name copy 2.ext`，不覆盖现有数据。

### 搜索和视图设置

- 工具栏搜索按钮或 Cmd+F：按文件名或相对路径过滤，保留匹配项目的祖先目录；更多菜单清除筛选。
- **Find in Folder**：打开 VS Code 原生全文搜索，预填当前文件所在目录或选中目录的搜索范围。
- **Open to the Side**、**Reveal in Finder / File Manager**：调用 VS Code 编辑器分栏和文件管理器定位能力。
- **Sort Files**：文件夹优先、文件优先、名称、文件类型、Git 状态五种排序。
- **Toggle Compact Folders**：将连续的单子目录合并，同名链条的操作针对最深层目录。
- **Toggle Hidden Files**：切换点开头的隐藏文件/目录；与 Git 忽略项显示相互独立。开启忽略项后，大型忽略目录在展开时按需读取。
- **Reveal Active File in Git Tree**：定位当前编辑器文件，默认自动跟随激活的文本编辑器（可关闭）。
- 支持在插件树内拖动多个条目；可接受 VS Code 提供的外部 URI/文件数据，明确确认后复制导入；拖出文件路径可供支持 URI 的编辑器使用。具体 Finder / 原生 Explorer 拖拽互通取决于 VS Code、操作系统及可用数据，未经桌面实机验证。
- 新增 **Git > Fetch**，保留已实现的 Stage、Unstage、Commit、Pull、Push、Diff 与历史。

推荐设置：

```json
{
  "gitStatusTree.fileIconStyle": "status",
  "gitStatusTree.nativeDecorations.enabled": false,
  "gitStatusTree.showHiddenFiles": true,
  "gitStatusTree.compactFolders": true,
  "gitStatusTree.autoReveal": true,
  "gitStatusTree.sortOrder": "foldersFirst",
  "git.decorations.enabled": true
}
```

原生 Explorer 的 Open Editors、Outline、Timeline 等视图仍然可以保留使用。插件提供自己的文件管理操作与 SVG 图标，并不复制原生 Explorer 的所有内部接口、第三方扩展菜单或文件嵌套功能。

## SVG 文件管理器基础功能

默认显示原来的大号彩色状态图标，并且可以从 Explorer 面板直接使用。两个 SVG 文件树共享状态、过滤模式与自动刷新。

右键菜单：

- **新建文件 / 文件夹**：创建选中文件所在目录或选中目录下的项目，不会自动 Git Add。支持显示 Git 不跟踪的空文件夹。
- **重命名、复制到、移动到、删除**：文件与目录操作，不覆盖已有目标；删除前弹出确认，遵循 files.enableTrash，不能删除仓库根节点及受保护的 Git 元数据。
- **拖拽**：在自定义 Git 文件树内部拖动文件或目录到另一目录，支持多个选择。正式移动前会确认，不会自动暂存。
- **复制路径 / 相对路径**、在集成终端打开、在原生 Explorer 中定位。
- **Git > 暂存 / 取消暂存**：仅针对选中路径；目录操作需要确认。取消暂存只修改 Git index，不丢弃工作区内容。
- **Git > 提交已暂存变更（仓库）**：仅提交当前仓库已暂存内容，不自动暂存、不自动推送。确认提交信息及数量后执行；确认期间暂存区发生变化会拒绝提交。
- **Git > 拉取 / 推送（仓库）**：按当前分支上游执行，明确显示目标并要求确认，不使用强制推送。依赖 VS Code 内置 Git 和用户的认证环境。
- **比较工作区与 HEAD**：打开 VS Code 文本 Diff，包含未暂存和已暂存的综合变化。
- **文件提交历史**：列出当前路径的最近 50 条提交，选择后查看历史版本（不保证跨重命名追踪）。

工具栏提供新建文件、新建文件夹、刷新、变更筛选；更多菜单提供忽略项、图标样式与图例。

### 图标样式

默认 `gitStatusTree.fileIconStyle` 为 `status`，保留你喜欢的 SVG 配色和大图标。可以切换为 `combined`，显示文件类型图标叠加 Git 状态徽章，支持 YAML/JSON、Shell、Go/JS/TS/Python 等代码、Markdown、图片、压缩包及配置等类别。执行 **Git Status Tree: Toggle File Icon Style** 即可切换。

### 推荐设置（保留 SVG 原始配色）

```json
{
  "gitStatusTree.fileIconStyle": "status",
  "gitStatusTree.nativeDecorations.enabled": false,
  "git.decorations.enabled": true
}
```

默认关闭旧的原生字符徽标，避免整个原生文件树变色或重复显示；原有的自定义 SVG 视图不受主题字符着色限制。之前已经显式开启原生徽标的用户，可以用上述设置关闭。插件不会自动修改用户的 VS Code 设置。

## 可选：原生 Explorer 字符徽标

原生文件树无须切换侧边栏即可在文件名旁显示徽标：

| 原生徽标 | 含义 |
|---|---|
| 绿色 ✓ | 已提交、无本地修改 |
| 黄色 ! | 已修改 |
| 橙色 ≋ | 暂存后又修改 |
| 蓝色 ● / ⊕ | 已暂存 / 新增待提交 |
| 红色 ⊗ | 合并冲突 |
| 灰色 ? | 未跟踪 |
| 红色 ⊖ | 已删除、待提交（仅在存在对应资源的视图中可见） |
| 紫色 → | 重命名或复制 |
| 灰色 − | 忽略（开启忽略项显示时） |

示例：

```text
new-gitops       !
  apps            ⊗
    admin-web     ✓
    im-server     !
    lottery-prize ⊗
      base        ⊗
        deployment.yaml     ⊗
        kustomization.yaml  ✓
```

VS Code 的稳定 FileDecorationProvider API 只允许使用简短字符和主题颜色，所以这些是彩色字符徽标，并非独立视图中的 SVG 图标。VS Code 自带的 Git 徽标可能与本插件的徽标并存；如果希望只保留本插件的效果，可在 **Preferences: Open User Settings (JSON)** 中合并以下设置（不要覆盖其他设置）：

```json
{
  "gitStatusTree.nativeDecorations.enabled": true,
  "gitStatusTree.nativeDecorations.showFolders": true,
  "gitStatusTree.nativeDecorations.showClean": true,
  "gitStatusTree.nativeDecorations.colorSource": "vscode",
  "gitStatusTree.nativeDecorations.badgeStyle": "symbol",
  "explorer.decorations.badges": true,
  "explorer.decorations.colors": true,
  "git.decorations.enabled": false
}
```

最后一项只关闭 VS Code 自带 Git 文件装饰，不会关闭内置 Git 扩展及 Git 功能。本插件不会自动更改 VS Code 的用户设置。原生徽标在其他支持文件装饰的 VS Code 视图中也可能显示。

### 徽标颜色兼容修复（v1.1.1）

默认使用 VS Code 内置主题颜色（例如 `charts.green`、`charts.yellow`、`charts.red`），避免自定义颜色未生效时的灰色徽标。颜色最终由当前主题决定。

若主题仍将对勾显示成灰色，请确认 `explorer.decorations.colors` 为 true；也可在设置中切换为彩色 Emoji 徽标：

```json
{
  "gitStatusTree.nativeDecorations.badgeStyle": "emoji"
}
```

Emoji 模式效果：✅ 已提交、⚠️ 已修改、❌ 冲突、🔵 已暂存、🟦 新增、❔ 未跟踪。具体外观取决于操作系统和 VS Code 的字体渲染。

如想使用扩展自己的可定制配色，可将 `gitStatusTree.nativeDecorations.colorSource` 设置为 `custom`，并在 `workbench.colorCustomizations` 中设置 `gitStatusTree.clean` 等主题色。

## 独立文件树状态图例

| 图标 | Git 状态 | 说明 |
|---|---|---|
| 🟢 ✓ | 已提交 | 已被 Git 跟踪且相对本地 HEAD 没有未提交修改 |
| 🟡 ! | 未提交/已修改 | 工作区有未暂存修改 |
| 🟠 ≋ | 暂存后又修改 | 暂存区与工作区均有改动 |
| 🔵 ■ | 已暂存 | 文件已加入暂存区，但尚未提交 |
| 🔵 + | 新增待提交 | 新文件已执行 git add |
| 🔴 × | 冲突 | Git 正在等待解决未合并的索引项 |
| ⚪ ? | 未跟踪 | 新文件未加入 Git |
| 🔴 − | 删除待提交 | 本地或暂存区存在删除 |
| 🟣 → | 重命名或复制待提交 | Git 检测到名称/路径变更 |
| ⚫ − | 忽略 | 被 Git ignore 规则排除，默认不显示 |

文件夹和仓库会汇总子项的状态，冲突优先级最高。悬停文件可查看路径、详细状态及 Git XY 状态码；悬停目录可查看分类计数。文件点击后由 VS Code 打开，右键可在原生资源管理器中定位。

**绿色对勾不代表文件已推送到远程。** 仓库节点显示当前分支名；有上游时，还会显示相对本地上游引用的 ↑ahead / ↓behind 提交数。该插件不自动 Fetch，远端状态以本机 Git 信息为准。

## 操作

- 🔄 **刷新**：重新获取当前 Git 文件状态。
- **筛选器**：切换全部 Git 文件 / 仅有变更的文件。
- **眼睛**：显示或隐藏忽略路径（开启后自动恢复全部文件模式）。
- **信息**：打开状态图例。
- **折叠所有**：快速收起文件树。

通过 VS Code 内置 Git 扩展事件、文件保存/创建/删除/重命名、工作区变化和窗口重新获得焦点自动刷新；刷新合并防抖，原生徽标开启时即使独立面板不可见也会后台扫描；两种视图共用同一份状态快照。可以手动刷新补充外部 Git 操作。Git 状态以磁盘上已保存内容为准，编辑器尚未保存的修改不会改变 Git 状态。

## 设置

在 VS Code 设置中搜索 `Git Status Tree`：

- `gitStatusTree.showHiddenFiles`：显示点开头的隐藏文件，默认 true。
- `gitStatusTree.compactFolders`：紧凑目录，默认 false。
- `gitStatusTree.autoReveal`：自动定位编辑中的文件，默认 true。
- `gitStatusTree.sortOrder`：文件夹优先、文件优先、按名称、类型或 Git 状态排序。
- `gitStatusTree.fileIconStyle`：`status`（默认原始 SVG）或 `combined`（文件类型 + Git 状态）。
- `gitStatusTree.nativeDecorations.enabled`：原生 Explorer 状态徽标开关，V2.0.0 默认 false。
- `gitStatusTree.nativeDecorations.showFolders`：显示文件夹汇总徽标，默认 true。
- `gitStatusTree.nativeDecorations.showClean`：显示已提交绿色对勾，默认 true。
- `gitStatusTree.nativeDecorations.colorSource`：默认 `vscode`（内置配色），也可选择 `custom`。
- `gitStatusTree.nativeDecorations.badgeStyle`：默认 `symbol`（彩色简洁符号），有需要可切换为 `emoji`。
- `gitStatusTree.showStatusText`：文件名旁显示文字状态，默认 false。
- `gitStatusTree.showIgnored`：默认是否显示忽略路径，默认 false；工具栏眼睛会为当前工作区记住选择。

```json
{
  "gitStatusTree.nativeDecorations.enabled": false,
  "gitStatusTree.nativeDecorations.showFolders": true,
  "gitStatusTree.nativeDecorations.showClean": true,
  "gitStatusTree.showStatusText": true,
  "gitStatusTree.showIgnored": false
}
```

界面根据 VS Code 语言自动显示中文或英文。

## 设计范围与限制

- 列出内置 Git 扩展发现的仓库、Git 报告的路径及实际空目录，另外浏览普通非 Git 工作区。默认隐藏忽略项；Git 空目录扫描最多 12,000 个目录，普通根目录扫描最多 20,000 个条目，超大项目可能不完整。
- Git 忽略目录在开启忽略项并展开时按需读取，每个展开目录最多显示 3,000 个直接子项；忽略目录内部不参与全局文件名过滤索引。子模块和独立嵌套仓库可作为单个条目显示；已被内置 Git 扩展检测到的子模块可作为单独仓库浏览。
- 已删除文件可查看状态与文本 Diff，但无法打开不存在的工作区文件。历史版本仅支持文本文件，且按当前路径查询，跨重命名历史可能不完整。
- 文件管理仅支持同一文件系统内复制/移动；拖拽支持自定义 Git 文件树内部，外部导入支持 VS Code 实际提供的 URI/文件数据。内部文件剪贴板不与 Finder 或其他扩展共享。不会自动重构代码导入路径。
- 多仓库取决于内置 Git 扩展的仓库检测配置。请确保 VS Code 内置 Git 扩展和 Git 命令行均正常可用。
- 扩展以 Git 的实际结果为准；使用 assume-unchanged / skip-worktree 的路径或其他 Git 特殊配置可能影响检测结果。
- v2.0.0 以已保存文件的本地状态为主，不标记单文件是否已推送。提供 Git stage/unstage/commit/pull/push，但没有自动冲突解决或强制推送。原生资源列表仍然不能替换为任意 SVG 图标，自定义 Git Files · SVG 是 Explorer 面板中的单独视图。
- 桌面 VS Code 为目标平台；Windows、macOS、Linux 使用同一份源码。VS Code Web/虚拟工作区不支持。Remote SSH/WSL/容器取决于远端 Git 与扩展主机支持，尚未进行实机验证。
- 26 项自动化测试覆盖 Git 解析、真实仓库状态变化、实际临时文件和批量剪贴板/删除、导入的无覆盖保护、普通工作区、排序、筛选、紧凑目录、暂存与提交，以及模拟 VS Code API 下的双视图、自动定位、拖拽、历史和 Git 远程操作参数。当前构建环境没有 VS Code 桌面客户端，未完成实际 Extension Host GUI、Mac 快捷键及 Finder/编辑器交互测试，也未执行真实远程 Fetch/Pull/Push。

## 开发和打包

无第三方运行时依赖，无需 npm install。源码使用原生 JavaScript / Node.js 和官方 VS Code TreeDataProvider API。

```bash
npm run check
npm test
```

在 VS Code 打开源码目录，按 F5 启动 Extension Development Host，打开一个真实 Git 项目进行测试。

使用官方 @vscode/vsce 打包（首次运行需下载打包工具）：

```bash
npm run package
```

如果已在本机全局安装 @vscode/vsce，也可直接运行 `vsce package --no-dependencies --allow-missing-repository`。

项目结构：

```text
src/git.js         Git 命令、状态解析、目录树和汇总逻辑
src/extension.js   VS Code 侧边栏、事件、命令与本地化
src/native.js      原生 Explorer 徽标及目录状态索引
src/actions.js     文件操作、拖放、Git 命令和只读历史内容
src/file-icons.js  文件类型图标分类
src/tree-view.js   排序、筛选、紧凑目录与定位索引
media/             彩色 SVG 图标与扩展图标
test/              自动化测试（临时真实 Git 仓库）
package.json       扩展清单、菜单和设置
.vscode/            F5 调试配置
```
