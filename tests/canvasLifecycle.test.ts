import { afterEach, describe, expect, it, vi } from 'vitest';

describe('Canvas lifecycle & mobile OffscreenCanvas fallbacks', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('falls back cleanly to DOM HTMLCanvasElement when OffscreenCanvas 2D context returns null', async () => {
    class BrokenOffscreenCanvas {
      width: number;
      height: number;
      constructor(w: number, h: number) {
        this.width = w;
        this.height = h;
      }
      getContext() {
        return null;
      }
      convertToBlob() {
        return Promise.reject(new Error('Unsupported'));
      }
    }

    const fakeHtmlCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({ clearRect: vi.fn(), drawImage: vi.fn() })),
      toBlob: vi.fn((cb: BlobCallback) => cb(new Blob(['ok'], { type: 'image/jpeg' }))),
    };

    vi.stubGlobal('OffscreenCanvas', BrokenOffscreenCanvas);
    vi.stubGlobal('document', {
      createElement: vi.fn(() => fakeHtmlCanvas),
    });

    const { browserCanvasFactory, canvasToBlob } = await import('../src/lib/canvasLifecycle');
    const created = browserCanvasFactory.create(640, 400);
    expect(created).toBe(fakeHtmlCanvas);
    expect(fakeHtmlCanvas.width).toBe(640);
    expect(fakeHtmlCanvas.height).toBe(400);

    const blob = await canvasToBlob(created, 'image/jpeg', 0.9);
    expect(blob.size).toBeGreaterThan(0);
  });

  it('recovers via HTMLCanvasElement.toBlob if OffscreenCanvas.convertToBlob throws', async () => {
    const fakeHtmlCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({ clearRect: vi.fn(), drawImage: vi.fn() })),
      toBlob: vi.fn((cb: BlobCallback) => cb(new Blob(['recovered'], { type: 'image/jpeg' }))),
    };
    vi.stubGlobal('document', {
      createElement: vi.fn(() => fakeHtmlCanvas),
    });

    const { canvasToBlob } = await import('../src/lib/canvasLifecycle');
    const brokenOffscreen = {
      width: 100,
      height: 80,
      getContext: () => ({ clearRect: vi.fn() }),
      convertToBlob: async () => {
        throw new Error('EncodingError on mobile WebKit');
      },
    } as unknown as import('../src/lib/types').CanvasLike;

    const blob = await canvasToBlob(brokenOffscreen, 'image/jpeg', 0.92);
    expect(await blob.text()).toBe('recovered');
  });
});
