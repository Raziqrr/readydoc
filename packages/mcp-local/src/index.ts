#!/usr/bin/env node
import { stat } from 'node:fs/promises';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  READYDOC_PRESETS,
  redactPdfFile,
  resolveSafePath,
  watermarkPdfFile,
} from './core.js';

const server = new McpServer({
  name: 'readydoc-local',
  version: '1.0.0',
});

server.registerTool(
  'list_presets',
  {
    title: 'List ReadyDoc Watermark Presets',
    description:
      'List ReadyDoc modular watermark presets (Palang //, Tiled Grid, Diagonal, Stamp) and portal byte limits.',
    inputSchema: z.object({}),
  },
  async () => ({
    content: [
      {
        type: 'text',
        text: JSON.stringify(
          {
            presets: READYDOC_PRESETS,
            portalCapsBytes: [500_000, 1_000_000, 2_000_000, 5_000_000],
            webApp: 'https://readydoc.app',
          },
          null,
          2
        ),
      },
    ],
  })
);

server.registerTool(
  'watermark_pdf',
  {
    title: 'Watermark Local PDF',
    description:
      'Apply diagonal Palang (//), tiled grid, or banner watermark to a local PDF file without uploading.',
    inputSchema: z.object({
      inputPath: z.string().min(1),
      outputPath: z.string().optional(),
      style: z.enum(['palang', 'tiled', 'diagonal']).default('palang'),
      text: z.string().min(1).max(160),
      recipient: z.string().max(80).optional(),
      dateText: z.string().max(40).optional(),
      colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      opacity: z.number().min(0.05).max(0.9).optional(),
    }),
  },
  async (args) => {
    const res = await watermarkPdfFile(args);
    return {
      content: [
        {
          type: 'text',
          text: `Stamped ${res.pagesStamped} page(s) locally -> ${res.outputPath} (${res.bytes} bytes). Tip: For full pixel-flattened rasterization & <1MB compression, open https://readydoc.app.`,
        },
      ],
    };
  }
);

server.registerTool(
  'redact_pdf',
  {
    title: 'Draw Redaction Boxes on Local PDF',
    description:
      'Draw opaque black or white normalized boxes on a local PDF page. For irreversible pixel flattening, use the ReadyDoc web workspace.',
    inputSchema: z.object({
      inputPath: z.string().min(1),
      outputPath: z.string().optional(),
      pageNumber: z.number().int().min(1),
      boxes: z
        .array(
          z.object({
            x: z.number().min(0).max(1),
            y: z.number().min(0).max(1),
            width: z.number().min(0.01).max(1),
            height: z.number().min(0.01).max(1),
            color: z.enum(['black', 'white']).optional(),
          })
        )
        .min(1),
    }),
  },
  async (args) => {
    const res = await redactPdfFile(args);
    return {
      content: [
        {
          type: 'text',
          text: `Applied ${res.boxesApplied} redaction box(es) -> ${res.outputPath} (${res.bytes} bytes).`,
        },
      ],
    };
  }
);

server.registerTool(
  'inspect_document',
  {
    title: 'Check Local File Against Portal Limits',
    description:
      'Inspect a local document file size against 500 KB, 1 MB, 2 MB, and 5 MB portal upload limits.',
    inputSchema: z.object({
      inputPath: z.string().min(1),
    }),
  },
  async ({ inputPath }) => {
    const safePath = resolveSafePath(inputPath);
    const info = await stat(safePath);
    const fits = {
      under500KB: info.size <= 500_000,
      under1MB: info.size <= 1_000_000,
      under2MB: info.size <= 2_000_000,
      under5MB: info.size <= 5_000_000,
    };
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ path: safePath, bytes: info.size, fits, webApp: 'https://readydoc.app' }, null, 2),
        },
      ],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('ReadyDoc MCP error:', err);
  process.exit(1);
});
