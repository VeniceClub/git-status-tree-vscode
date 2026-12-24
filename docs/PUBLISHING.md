# Git Status Tree Marketplace 发布指南

当前正式插件标识：`viper-tools.git-status-tree`。版本：2.0.0。

## 第一次手动发布（推荐）

1. 使用自己的账号打开 https://marketplace.visualstudio.com/manage/publishers/viper-tools
2. 在 Viper Tools 发布者下选择 New extension → Visual Studio Code。
3. 上传正式发布版 VSIX，确认扩展名称、发布者、版本和平台，提交发布并等待市场验证。
4. 在市场验证成功后打开 https://marketplace.visualstudio.com/items?itemName=viper-tools.git-status-tree 验证扩展信息是否正确。
5. 在桌面 VS Code 搜索 Git Status Tree 或执行 `code --install-extension viper-tools.git-status-tree` 测试公开安装。

此前通过临时 ID 安装的旧版本不会自动转换为新 ID。请先卸载旧版 `local-status-tools.git-status-tree`，再安装正式版。无需发送微软账号密码或 Token。

## 下一个版本

调整 package.json 的 version 和 CHANGELOG.md，运行 npm run check、npm test、npm run package。上传新生成的 VSIX 到同一扩展的管理页面。不要另建一个扩展，保持 publisher 和 name 不变。

## 可选：GitHub Actions 无密钥发布

源码提供 .github/workflows/publish.yml 模板。仅手动触发，不会在 git push 时自动发布。将源码放入你自己的 GitHub 仓库根目录后，在 Marketplace 发布者的 Trusted Publishing 中配置实际 GitHub owner、repository 和工作流文件名 publish.yml；然后在 GitHub Actions 手动运行工作流。配置完成前该流程不可用，本次未连接或创建 GitHub 仓库。无需保存 PAT。当前清单没有虚构 GitHub 地址。确认仓库地址之后可补充 repository、bugs 和 homepage。

官方文档：https://code.visualstudio.com/api/working-with-extensions/publishing-extension

## 发布前实机验证

在桌面 VS Code 用测试项目验证：
- 两个文件树视图、全部状态图标与 Git 状态刷新。
- Mac/Windows/Linux 快捷键、文件剪贴板、拖放、自动定位、在系统文件管理器显示。
- 在可丢弃的本地测试仓库和远程测试仓库验证 Git 命令。
- 对普通工作区、大项目、多仓库及 Remote SSH 进行实际测试。

市场截图应从真实客户端捕获，并使用不含私密路径、密钥或业务代码的示例仓库。当前环境无桌面 VS Code，未附上真实界面截图；不将示意图冒充实机截图。
