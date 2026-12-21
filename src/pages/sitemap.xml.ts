import type { APIRoute } from 'astro';
import { GUIDES } from '../lib/guides';
import { buildSitemapEntries, renderSitemapXml } from '../lib/seo';
import { TOOL_LANDINGS } from '../lib/toolPages';

export const prerender = true;

export const GET: APIRoute = () => {
  const entries = buildSitemapEntries(GUIDES, TOOL_LANDINGS);
  const body = renderSitemapXml(entries);

  return new Response(body, {
    status: 200,
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
