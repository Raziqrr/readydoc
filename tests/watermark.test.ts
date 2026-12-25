import { describe, expect, it, vi } from 'vitest';
import { purgeCanvas, runWithMemoryStepDown } from '../src/lib/canvasLifecycle';
import { doesLayerApplyToPage, parsePageRange, renderPageToCanvas } from '../src/lib/compositor';
import { buildLayerForStyle, WATERMARK_PRESETS } from '../src/lib/presets';
import type { Canvas2DLike, CanvasFactory, CanvasLike, DocumentPage, WatermarkLayer, WatermarkStyle } from '../src/lib/types';
import { WATERMARK_RENDERERS } from '../src/lib/watermark/registry';
import { isLayerBlank } from '../src/lib/watermark/textFormat';

function createMockCanvasFactory() {
  const drawCalls: Array<{ op: string; args: unknown[] }> = [];

  const factory: CanvasFactory = {
    create(width: number, height: number): CanvasLike {
      const ctx: Canvas2DLike = {
        globalAlpha: 1,
        fillStyle: '#000',
        strokeStyle: '#000',
        lineWidth: 1,
        lineCap: 'butt',
        font: '12px sans-serif',
        textAlign: 'left',
        textBaseline: 'alphabetic',
        imageSmoothingEnabled: true,
        save: () => drawCalls.push({ op: 'save', args: [] }),
        restore: () => drawCalls.push({ op: 'restore', args: [] }),
        translate: (x, y) => drawCalls.push({ op: 'translate', args: [x, y] }),
        rotate: (a) => drawCalls.push({ op: 'rotate', args: [a] }),
        scale: (x, y) => drawCalls.push({ op: 'scale', args: [x, y] }),
        beginPath: () => drawCalls.push({ op: 'beginPath', args: [] }),
        moveTo: (x, y) => drawCalls.push({ op: 'moveTo', args: [x, y] }),
        lineTo: (x, y) => drawCalls.push({ op: 'lineTo', args: [x, y] }),
        stroke: () => drawCalls.push({ op: 'stroke', args: [] }),
        fillRect: (x, y, w, h) => drawCalls.push({ op: 'fillRect', args: [x, y, w, h] }),
        strokeRect: (x, y, w, h) => drawCalls.push({ op: 'strokeRect', args: [x, y, w, h] }),
        clearRect: (x, y, w, h) => drawCalls.push({ op: 'clearRect', args: [x, y, w, h] }),
        fillText: (text, x, y) => drawCalls.push({ op: 'fillText', args: [text, x, y] }),
        measureText: (text) => ({ width: text.length * 8 }),
        drawImage: (...args) => drawCalls.push({ op: 'drawImage', args }),
      };

      return {
        width,
        height,
        getContext: () => ctx,
      };
    },
  };

  return { factory, drawCalls };
}

describe('Streaming memory lifecycle & modular SOLID compositor', () => {
  it('purges canvas dimensions to zero for WebKit GPU release', () => {
    const { factory } = createMockCanvasFactory();
    const canvas = factory.create(2000, 1500);
    expect(canvas.width).toBe(2000);
    purgeCanvas(canvas);
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  });

  it('steps down max edge automatically when OOM errors occur', async () => {
    const task = vi.fn(async (edge: number) => {
      if (edge > 2000) throw new RangeError('Canvas memory limit exceeded');
      return `ok-${edge}`;
    });

    const res = await runWithMemoryStepDown(3200, task);
    expect(res.steppedDown).toBe(true);
    expect(res.usedMaxEdge).toBe(1800);
    expect(res.result).toBe('ok-1800');
  });

  it('renders all 4 watermark styles and redaction boxes across landscape and portrait pages', () => {
    const { factory, drawCalls } = createMockCanvasFactory();
    const source = factory.create(1600, 1000);
    const layers = [
      ...WATERMARK_PRESETS[0].buildLayers('15 Dec 2026'),
      ...WATERMARK_PRESETS[2].buildLayers('15 Dec 2026'),
      ...WATERMARK_PRESETS[3].buildLayers('15 Dec 2026'),
    ];
    // Inject XSS payload to verify Canvas-only literal rendering
    layers[0].text = '<script>alert(1)</script>';

    const page: DocumentPage = {
      id: 'p1',
      sourceName: 'id.jpg',
      sourceType: 'image',
      sourceBlob: new Blob(['test']),
      width: 1600,
      height: 1000,
      thumbnailUrl: '',
      prep: { rotation: 90, crop: null },
      redactions: [{ id: 'r1', x: 0.2, y: 0.3, width: 0.4, height: 0.1, mode: 'solid-black' }],
      applyWatermark: true,
    };

    const out = renderPageToCanvas(source, page, layers, 1200, factory);
    expect(out.width).toBe(750);
    expect(out.height).toBe(1200);
    expect(drawCalls.some((c) => c.op === 'fillRect')).toBe(true);
    expect(drawCalls.some((c) => c.op === 'fillText' && c.args[0] === '<script>alert(1)</script>')).toBe(true);
    expect(drawCalls.some((c) => c.op === 'stroke')).toBe(true);
  });

  it('respects per-layer pageScope targeting specific pages only', () => {
    const p1: DocumentPage = {
      id: 'page-1',
      sourceName: 'p1.png',
      sourceType: 'image',
      sourceBlob: new Blob(['1']),
      width: 800,
      height: 600,
      thumbnailUrl: '',
      prep: { rotation: 0, crop: null },
      redactions: [],
      applyWatermark: true,
    };
    const p2: DocumentPage = { ...p1, id: 'page-2', sourceName: 'p2.png' };

    const allLayer = WATERMARK_PRESETS[0].buildLayers('16 Dec 2026')[0];
    expect(doesLayerApplyToPage(allLayer, p1)).toBe(true);
    expect(doesLayerApplyToPage(allLayer, p2)).toBe(true);

    const selectiveLayer = { ...allLayer, pageScope: 'selected' as const, pageIds: ['page-2'] };
    expect(doesLayerApplyToPage(selectiveLayer, p1)).toBe(false);
    expect(doesLayerApplyToPage(selectiveLayer, p2)).toBe(true);

    const rangeLayer = { ...allLayer, pageScope: 'selected' as const, pageRange: '1-2, 4, odd' };
    expect(parsePageRange('2-3, 5', 1000)).toEqual(new Set([2, 3, 5]));
    expect(parsePageRange('odd', 5)).toEqual(new Set([1, 3, 5]));
    expect(doesLayerApplyToPage(rangeLayer, p1, 0, 5)).toBe(true);
    expect(doesLayerApplyToPage({ ...allLayer, pageScope: 'selected' as const, pageRange: 'even' }, p1, 0, 5)).toBe(false);
  });

  it('extends cross-line rails past the farthest opposite corner at extreme XY coordinates', () => {
    const { factory, drawCalls } = createMockCanvasFactory();
    const source = factory.create(1280, 800);
    const layer = {
      ...buildLayerForStyle('palang', '18 Dec 2026'),
      posX: 0.95,
      posY: 0.09,
    };
    const page: DocumentPage = {
      id: 'p-corner',
      sourceName: 'corner.jpg',
      sourceType: 'image',
      sourceBlob: new Blob(['1']),
      width: 1280,
      height: 800,
      thumbnailUrl: '',
      prep: { rotation: 0, crop: null },
      redactions: [],
      applyWatermark: true,
    };

    renderPageToCanvas(source, page, [layer], 1280, factory);
    const moveCall = drawCalls.find((c) => c.op === 'moveTo');
    const lineCall = drawCalls.find((c) => c.op === 'lineTo');
    expect(moveCall).toBeDefined();
    expect(lineCall).toBeDefined();
    // Distance from (1216, 72) to opposite corner (0, 800) is ~1417 px; halfExtent must exceed it
    const oppositeCornerDist = Math.hypot(1280 * 0.95, 800 * (1 - 0.09));
    expect(Math.abs(Number(moveCall?.args[0]))).toBeGreaterThan(oppositeCornerDist);
    expect(Math.abs(Number(lineCall?.args[0]))).toBeGreaterThan(oppositeCornerDist);
  });

  it('supports mixed keywords in parsePageRange and explicit opaque fill only when requested', () => {
    expect(parsePageRange('1, even', 6)).toEqual(new Set([1, 2, 4, 6]));
    expect(parsePageRange('odd, 2', 5)).toEqual(new Set([1, 2, 3, 5]));

    const { factory, drawCalls } = createMockCanvasFactory();
    const source = factory.create(1000, 800);
    const page: DocumentPage = {
      id: 'p-alpha',
      sourceName: 'sig.png',
      sourceType: 'image',
      sourceBlob: new Blob(['1']),
      width: 1000,
      height: 800,
      thumbnailUrl: '',
      prep: { rotation: 0, crop: null },
      redactions: [],
      applyWatermark: false,
    };

    renderPageToCanvas(source, page, [], 1000, factory);
    expect(drawCalls.some((c) => c.op === 'fillRect')).toBe(false);

    renderPageToCanvas(source, page, [], 1000, factory, 0, 1, { fillBackground: '#ffffff' });
    expect(drawCalls.some((c) => c.op === 'fillRect')).toBe(true);
  });

  it('purges output canvas when 2D context creation fails', () => {
    const holder: { canvas: CanvasLike | null } = { canvas: null };
    const brokenFactory: CanvasFactory = {
      create(width: number, height: number): CanvasLike {
        const c: CanvasLike = { width, height, getContext: () => null };
        holder.canvas = c;
        return c;
      },
    };
    const page: DocumentPage = {
      id: 'p-fail',
      sourceName: 'broken.png',
      sourceType: 'image',
      sourceBlob: new Blob(['1']),
      width: 800,
      height: 600,
      thumbnailUrl: '',
      prep: { rotation: 0, crop: null },
      redactions: [],
      applyWatermark: false,
    };
    expect(() =>
      renderPageToCanvas({ width: 800, height: 600, getContext: () => null }, page, [], 800, brokenFactory)
    ).toThrow(/Unable to draw this page/);
    expect(holder.canvas?.width).toBe(0);
    expect(holder.canvas?.height).toBe(0);
  });

  it('aborts unrecoverable PDF syntax errors in 1 attempt, steps down to 1000px on transient errors, and bounds rotated stamps & multi-line tiles', async () => {
    const syntaxTask = vi.fn(async () => {
      const err = new Error('Invalid PDF structure');
      err.name = 'InvalidPDFException';
      throw err;
    });
    await expect(runWithMemoryStepDown(3200, syntaxTask)).rejects.toThrow(/Invalid PDF/);
    expect(syntaxTask).toHaveBeenCalledTimes(1);

    const floorTask = vi.fn(async (edge: number) => {
      if (edge > 1000) throw new Error('Canvas encoding returned null blob.');
      return `floor-${edge}`;
    });
    const floorRes = await runWithMemoryStepDown(3200, floorTask);
    expect(floorRes.usedMaxEdge).toBe(1000);
    expect(floorRes.steppedDown).toBe(true);

    // Rotated 45deg Corner seal must clamp within tiny 300x400 page bounds & clamp opacity
    const { factory, drawCalls } = createMockCanvasFactory();
    const tiny = factory.create(300, 400);
    const stampLayer = {
      ...buildLayerForStyle('stamp', '18 Dec 2026'),
      text: 'EXTREMELY LONG STAMP LABEL FOR BANK KYC',
      recipient: 'Acme Financial Holdings Ltd',
      angle: 45,
      opacity: 99,
      cornerAnchor: 'tl' as const,
    };
    renderPageToCanvas(
      tiny,
      {
        id: 'tiny-stamp',
        sourceName: 'tiny.png',
        sourceType: 'image',
        sourceBlob: new Blob(['1']),
        width: 300,
        height: 400,
        thumbnailUrl: '',
        prep: { rotation: 0, crop: null },
        redactions: [],
        applyWatermark: true,
      },
      [stampLayer],
      300,
      factory
    );
    const rectCall = drawCalls.find((c) => c.op === 'strokeRect');
    const translateCall = drawCalls.find((c) => c.op === 'translate');
    expect(rectCall).toBeDefined();
    expect(Number(rectCall!.args[2])).toBeLessThanOrEqual(300 * 0.85 + 1);
    const cx = Number(translateCall!.args[0]);
    const cy = Number(translateCall!.args[1]);
    expect(cx).toBeGreaterThanOrEqual(0);
    expect(cx).toBeLessThanOrEqual(300);
    expect(cy).toBeGreaterThanOrEqual(0);
    expect(cy).toBeLessThanOrEqual(400);

    // Multi-line tiled watermark must measure long lines[1] width to avoid horizontal tile collisions
    const { factory: tileFactory, drawCalls: tileCalls } = createMockCanvasFactory();
    const tileLayer = {
      ...buildLayerForStyle('tiled', '18 Dec 2026'),
      text: 'KYC',
      recipient: 'Very Long Recipient Organization Name',
      spacing: 1,
    };
    renderPageToCanvas(
      tileFactory.create(800, 800),
      {
        id: 'tile-pg',
        sourceName: 'tile.png',
        sourceType: 'image',
        sourceBlob: new Blob(['1']),
        width: 800,
        height: 800,
        thumbnailUrl: '',
        prep: { rotation: 0, crop: null },
        redactions: [],
        applyWatermark: true,
      },
      [tileLayer],
      800,
      tileFactory
    );
    const line1Xs = tileCalls
      .filter((c) => c.op === 'fillText' && String(c.args[0]).startsWith('TO: '))
      .slice(0, 2)
      .map((c) => Number(c.args[1]));
    if (line1Xs.length === 2) {
      expect(Math.abs(line1Xs[1] - line1Xs[0])).toBeGreaterThan(250);
    }
  });
});

describe('watermarks without any words', () => {
  const STYLES: WatermarkStyle[] = ['palang', 'tiled', 'diagonal', 'stamp'];
  const NO_WORDS = { text: '  ', recipient: ' ', includeDate: true, dateText: ' ' };

  function drawnWith(layer: WatermarkLayer) {
    const { factory, drawCalls } = createMockCanvasFactory();
    const page: DocumentPage = {
      id: 'p',
      sourceName: 'id.jpg',
      sourceType: 'image',
      sourceBlob: new Blob(['1']),
      width: 800,
      height: 600,
      thumbnailUrl: '',
      prep: { rotation: 0, crop: null },
      redactions: [],
      applyWatermark: true,
    };
    renderPageToCanvas(factory.create(800, 600), page, [layer], 800, factory);
    return {
      words: drawCalls.filter((c) => c.op === 'fillText').map((c) => String(c.args[0])),
      strokes: drawCalls.filter((c) => c.op === 'stroke' || c.op === 'strokeRect').length,
    };
  }

  it.each(STYLES)('prints nothing the user did not type (%s)', (style) => {
    expect(drawnWith({ ...buildLayerForStyle(style, ''), ...NO_WORDS }).words).toEqual([]);
  });

  it('keeps the two lines of a cross-line watermark, which are a mark of their own', () => {
    const lines = { ...buildLayerForStyle('palang', ''), ...NO_WORDS };
    expect(isLayerBlank(lines)).toBe(false);
    expect(drawnWith(lines).strokes).toBe(1);

    const noLines = { ...lines, showRails: false };
    expect(isLayerBlank(noLines)).toBe(true);
    expect(drawnWith(noLines).strokes).toBe(0);
  });

  it('does not leave an empty frame behind for a corner seal', () => {
    const seal = { ...buildLayerForStyle('stamp', ''), ...NO_WORDS };
    expect(isLayerBlank(seal)).toBe(true);
    expect(drawnWith(seal).strokes).toBe(0);
  });

  it.each(STYLES)('still prints a recipient or a date on its own (%s)', (style) => {
    const blank = { ...buildLayerForStyle(style, ''), ...NO_WORDS };
    expect(drawnWith({ ...blank, recipient: 'Acme Bank' }).words).toContain('TO: Acme Bank');
    expect(drawnWith({ ...blank, dateText: '23 Dec 2026' }).words).toContain('23 Dec 2026');
  });

  it.each(['tiled', 'diagonal', 'stamp'] as const)('draws nothing even when its renderer is called directly (%s)', (style) => {
    const { factory, drawCalls } = createMockCanvasFactory();
    const ctx = factory.create(800, 600).getContext('2d')!;
    drawCalls.length = 0;
    WATERMARK_RENDERERS[style].draw(ctx, { width: 800, height: 600 }, { ...buildLayerForStyle(style, ''), ...NO_WORDS });
    expect(drawCalls).toEqual([]);
  });

  it('treats a switched-off date as no words', () => {
    const layer = { ...buildLayerForStyle('tiled', '23 Dec 2026'), text: '', includeDate: false };
    expect(isLayerBlank(layer)).toBe(true);
  });
});
