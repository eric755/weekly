import type { APIRoute } from 'astro';
import { siteConfig } from '../../../site.config';
import { url } from '../../lib/url';

export const GET: APIRoute = () =>
  new Response(
    JSON.stringify({
      name: `${siteConfig.title} · 后台`,
      short_name: '周刊后台',
      start_url: url('/admin/'),
      scope: url('/admin/'),
      display: 'standalone',
      background_color: '#faf8f4',
      theme_color: '#b4462f',
    }),
    { headers: { 'Content-Type': 'application/manifest+json' } },
  );
