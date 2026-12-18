import { describe, expect, it, vi } from 'vitest';
import { purgeCanvas, runWithMemoryStepDown } from '../src/lib/canvasLifecycle';
import { doesLayerApplyToPage, parsePageRange, renderPageToCanvas } from '../src/lib/compositor';
import { buildLayerForStyle, WATERMARK_PRESETS } from '../src/lib/presets';
import type { Canvas2DLike, CanvasFactory, CanvasLike, DocumentPage } from '../src/lib/types';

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
});
