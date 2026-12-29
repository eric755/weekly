export const siteConfig = {
  // 站点信息：部署前改成你自己的
  title: '我的周刊',
  author: '你的名字',
  description: '记录每周看到的工具、技术、设计和生活，每周更新。',
  about: `这里是我每周更新的个人周刊。

每期分为几个固定板块，内容用 Markdown 写在 GitHub 仓库里，通过站内 /admin 后台发布。

本站由 Astro 生成，部署在 GitHub Pages 上，全站纯静态、无追踪脚本。`,

  // GitHub 仓库信息：站点地址会按 https://{githubUser}.github.io/{repoName}/ 生成
  githubUser: 'eric755',
  repoName: 'weekly',

  // 新建一期时默认带出的板块名（后台里可随时增删改名）
  defaultSections: ['本周精选', '技术', '工具', '生活', '随便写写'],
};
