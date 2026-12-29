import rss from '@astrojs/rss';
import { getCollection } from 'astro:content';
import type { APIContext } from 'astro';
import { siteConfig } from '../../site.config';
import { url } from '../lib/url';

export async function GET(context: APIContext) {
  const issues = (await getCollection('issues')).sort((a, b) => b.data.issue - a.data.issue);
  return rss({
    title: siteConfig.title,
    description: siteConfig.description,
    site: context.site!,
    items: issues.map((issue) => ({
      title: `第 ${issue.data.issue} 期 - ${issue.data.title}`,
      pubDate: issue.data.date,
      link: url(`/posts/${issue.data.issue}/`),
      description: issue.data.description ?? '',
    })),
    customData: '<language>zh-cn</language>',
  });
}
