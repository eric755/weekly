# 周刊博客

参考 weekly.tw93.fun 的个人周刊站：Astro 静态生成 + GitHub Pages 自动部署 + 站内 `/admin` 管理后台（纯前端直连 GitHub API，手机可用）。

## 部署步骤

1. 修改 `site.config.ts`：站点标题、作者、`githubUser`、`repoName`（仓库名）等
2. 在 GitHub 新建仓库（名字与 `repoName` 一致，公开仓库），把本项目推上去，主分支为 `main`
3. 仓库 Settings → Pages → Build and deployment → Source 选 **GitHub Actions**
4. 推送后 Actions 自动构建部署，访问 `https://<githubUser>.github.io/<repoName>/`
5. 生成 Token：GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens
   - Repository access：Only select repositories，只选这个仓库
   - Permissions → Contents：**Read and write**（其余不用给）
6. 打开 `https://<githubUser>.github.io/<repoName>/admin/`，粘贴 Token 登录
   - 手机浏览器里「添加到主屏幕」，之后像 App 一样打开后台
   - 新建一期 → 填板块 → 发布 → 约 1 分钟后 Actions 构建完成自动上线

> Token 只存在当前浏览器的 localStorage，换设备需要重新登录；怀疑泄露时在 GitHub 上吊销即可。

## 本地开发

```bash
npm install
npm run dev      # http://localhost:4321/<repoName>/
npm run build    # 产物输出到 dist/
npm run check    # astro check 类型检查
```

## 目录说明

```
site.config.ts                 站点名、作者、GitHub 用户/仓库名、默认板块
astro.config.mjs               site/base 与 markdown 配置
src/content/issues/*.md        周刊内容（每期一个文件，后台会自动提交到这里）
src/pages/                      index（列表）/ posts/[issue]（详情）/ about / rss.xml / admin
src/lib/admin/                  后台逻辑：github.ts（API 提交）、markdown.ts（拼装/解析）、image.ts（图片压缩）、ui.ts（交互）
src/styles/                     global.css（前台）/ admin.css（后台）
public/images/{期号}/           封面图（后台上传时自动压缩为 JPEG）
.github/workflows/deploy.yml    push 到 main 自动构建并部署 Pages
```

## 内容格式

```md
---
issue: 12
title: 西溪水杉
date: 2026-12-07
cover: /images/12/cover.jpg
description: 一句话简介（可选）
---

## 本周精选

- 内容...

## 技术

- 内容...
```

正文里每个 `## 板块名` 对应后台表单里的一个板块，`src/content/issues/1.md` 是格式示例。
