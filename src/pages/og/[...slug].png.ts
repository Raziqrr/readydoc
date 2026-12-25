import type { APIRoute } from 'astro';
import { renderOgCardPng, type OgCardInput, type OgCardVariant } from '../../../scripts/lib/ogCardRenderer.mjs';
import { GUIDES } from '../../lib/guides';
import { TOOL_LANDINGS, type ToolLandingConfig } from '../../lib/toolPages';

export const prerender = true;

function variantForTool(tool: ToolLandingConfig): OgCardVariant {
  if (tool.initialTab === 'redact') return 'redact';
  if (tool.initialTab === 'export') return 'compress';
  return 'watermark';
}

function chipsForTool(tool: ToolLandingConfig): string[] {
  if (tool.initialTab === 'redact') {
    return ['Zero File Uploads', 'Flattened Pixels', 'EXIF Stripped'];
  }
  if (tool.initialTab === 'export') {
    const cap =
      tool.initialTargetBytes !== null
        ? tool.initialTargetBytes >= 1_000_000
          ? `< ${tool.initialTargetBytes / 1_000_000} MB`
          : `< ${Math.round(tool.initialTargetBytes / 1000)} KB`
        : 'Portal Caps';
    return ['Zero File Uploads', cap, 'Browser Memory'];
  }
  return ['Zero File Uploads', 'Recipient & Date', 'Offline Ready'];
}

export function getStaticPaths() {
  const entries: Array<{ params: { slug: string }; props: OgCardInput }> = [
    ...TOOL_LANDINGS.map((tool) => ({
      params: { slug: tool.slug },
      props: {
        badge: tool.badge,
        title: tool.headline,
        subtitle: tool.description,
        chips: chipsForTool(tool),
        variant: variantForTool(tool),
      },
    })),
    ...GUIDES.map((guide) => ({
      params: { slug: `guides/${guide.slug}` },
      props: {
        badge: guide.category,
        title: guide.title,
        subtitle: guide.description,
        chips: [`${guide.readMinutes} min guide`, 'Zero File Uploads', 'Browser Memory'],
        variant: 'guide' as const,
      },
    })),
    {
      params: { slug: 'check-pdf-redaction' },
      props: {
        badge: 'Leak Checker',
        title: 'Check if a redacted PDF still leaks text or GPS tags.',
        subtitle:
          'Inspect copyable text layers, overlay annotations, PDF metadata, and EXIF & GPS locally.',
        chips: ['Zero File Uploads', 'Copyable Text Check', 'EXIF GPS Check'],
        variant: 'check',
      },
    },
    {
      params: { slug: 'guides' },
      props: {
        badge: 'Guides',
        title: 'Practical guides for safer document sharing.',
        subtitle: `${GUIDES.length} checklists for watermarking IDs, permanent redaction, HEIC conversion, and portal caps.`,
        chips: [`${GUIDES.length} Guides`, 'Zero File Uploads', 'Plain English'],
        variant: 'guide',
      },
    },
  ];
  return entries;
}

export const GET: APIRoute = ({ props }) => {
  const png = renderOgCardPng(props as OgCardInput);
  return new Response(new Uint8Array(png), {
    status: 200,
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
    },
  });
};
