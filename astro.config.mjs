import { defineConfig } from 'astro/config';
import remarkBreaks from 'remark-breaks';
import { siteConfig } from './site.config.ts';

export default defineConfig({
  site: `https://${siteConfig.githubUser}.github.io`,
  base: `/${siteConfig.repoName}`,
  markdown: {
    remarkPlugins: [remarkBreaks],
  },
});
