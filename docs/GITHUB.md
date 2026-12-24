# GitHub 仓库初始化与后续发布

本项目是 Git Status Tree 2.0.0 的完整源代码，Marketplace 标识为 viper-tools.git-status-tree。已包含 Git 忽略规则、测试、图标资源、VS Code F5 调试配置和 GitHub Actions 工作流。

## 1. 新建 GitHub 仓库

在 https://github.com/new 登录后创建仓库，推荐仓库名称 `git-status-tree`。

- Owner：选择你自己的 GitHub 账户或组织。
- Repository name：git-status-tree
- Visibility：在你确认公开源码和授权范围前，可以先选 Private；如果希望公开源码，再选 Public 或随后变更。
- 创建空仓库：不要另外生成 README、.gitignore 或 License，以免与现有文件冲突。

## 2. 从 Mac 终端推送

先把 ZIP 解压，进入其中的 git-status-tree 文件夹。把命令中的 YOUR_GITHUB_OWNER 替换为实际 GitHub 用户名或组织名。

```bash
cd git-status-tree
git init -b main
git add .
git status --short
git commit -m "Initial release: Git Status Tree v2.0.0"
git remote add origin https://github.com/YOUR_GITHUB_OWNER/git-status-tree.git
git push -u origin main
```

也可以在 VS Code 打开整个 git-status-tree 文件夹，通过 Source Control 的 Initialize Repository 和 Publish Branch 功能完成同一操作。

如果本机尚未配置 Git 提交身份，先按 Git 提示使用自己的名称、邮箱（建议 GitHub 提供的 noreply 邮箱）。如果 GitHub 要求身份认证，请在本机浏览器、Git Credential Manager 或 GitHub CLI 完成，不要把密码或 Token 写进项目。

## 3. CI 与构建

推送代码后，Actions → Test and package 会运行 Node.js 22 / Linux 环境中的语法检查、26 项自动化测试和 VSIX 打包，成功后可从该次 Actions 运行的 Artifacts 下载 VSIX。CI 不会发布市场版本。

本机运行：

```bash
npm run check
npm test
npm run package
```

项目本身无第三方运行时依赖；打包命令使用固定的 @vscode/vsce 版本（首次运行需下载安装）。用 VS Code 打开源代码后按 F5 可启动扩展开发主机。

## 4. 配置 Marketplace Trusted Publishing（可选）

在发布者管理后台 https://marketplace.visualstudio.com/manage/publishers/viper-tools 的 Trusted Publishing 标签页，新建策略：

- Repository owner：实际 GitHub 用户名或组织名
- Repository：实际仓库名（例如 git-status-tree）
- Workflow：publish.yml
- Environment：留空（模板未指定 environment）

然后在需要发布新版本时，先提高 package.json 版本、更新 CHANGELOG.md，测试并提交。前往 GitHub Actions → Publish to VS Code Marketplace → Run workflow，手动触发 OIDC 发布。普通 push 不会自动上架新版本；已经上传的 2.0.0 不应重复发布。

官方参考：https://code.visualstudio.com/api/working-with-extensions/publishing-extension

## 5. 关联 GitHub 仓库到 Marketplace（可选）

仓库地址确定后，再在 package.json 增加真实 repository、homepage、bugs 字段。例如将 YOUR_GITHUB_OWNER 替换为实际账号：

```json
{
  "repository": {
    "type": "git",
    "url": "https://github.com/YOUR_GITHUB_OWNER/git-status-tree.git"
  },
  "homepage": "https://github.com/YOUR_GITHUB_OWNER/git-status-tree#readme",
  "bugs": {
    "url": "https://github.com/YOUR_GITHUB_OWNER/git-status-tree/issues"
  }
}
```

上述是待配置示例，不是实际存在的仓库。不要将占位值提交为正式 Marketplace 元数据。

当前 LICENSE.txt 保留原始授权文本；如果确定需要公开开源项目，可另外选择合适的标准许可证后更新清单。GitHub 仓库、Actions 和 Trusted Publishing 需要在你自己的账户中实际创建/配置，本源代码不包含任何账号凭证。
