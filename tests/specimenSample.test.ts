import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSameOriginPortrait } from '../src/lib/sample';
import { SPECIMEN_ID } from '../src/lib/specimenData';

class FakeImage {
  static instances: FakeImage[] = [];
  referrerPolicy = '';
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private _src = '';

  constructor() {
    FakeImage.instances.push(this);
  }

  get src() {
    return this._src;
  }

  set src(value: string) {
    this._src = value;
  }
}

describe('SPECIMEN_ID shared config', () => {
  it('keeps synthetic non-PII labels and local portrait path aligned', () => {
    expect(SPECIMEN_ID.shortHeader).toBe('SPECIMEN ID');
    expect(SPECIMEN_ID.fullHeader).toContain('SPECIMEN');
    expect(SPECIMEN_ID.badge).toContain('NON-PII');
    expect(SPECIMEN_ID.portraitUrl.startsWith('/')).toBe(true);
    expect(SPECIMEN_ID.portraitUrl).toBe('/specimen-portrait.jpg');
    expect(SPECIMEN_ID.holderName.length).toBeGreaterThan(0);
    expect(SPECIMEN_ID.cardNumber.length).toBeGreaterThan(0);
    expect(SPECIMEN_ID.mrz.length).toBeGreaterThan(10);
  });
});

describe('loadSameOriginPortrait', () => {
  afterEach(() => {
    FakeImage.instances = [];
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('returns null without throwing when window or Image is unavailable (SSR)', async () => {
    await expect(loadSameOriginPortrait('/specimen-portrait.jpg')).resolves.toBeNull();
  });

  it('rejects external, protocol-relative, backslash-normalized, empty, root, and non-http URLs', async () => {
    vi.stubGlobal('window', { location: { origin: 'https://readydoc.dev' } });
    vi.stubGlobal('Image', FakeImage);

    const blockedUrls = [
      'https://evil.example/portrait.jpg',
      'https://readydoc.dev@evil.example/portrait.jpg',
      '//evil.example/portrait.jpg',
      '/\\evil.example/portrait.jpg',
      '',
      '   ',
      '/',
      '/?foo=bar',
      'javascript:alert(1)',
      'data:image/svg+xml,<svg/>',
    ];

    for (const url of blockedUrls) {
      await expect(loadSameOriginPortrait(url)).resolves.toBeNull();
    }
    expect(FakeImage.instances).toHaveLength(0);
  });

  it('loads valid same-origin path with no-referrer policy and resolves on onload', async () => {
    vi.stubGlobal('window', { location: { origin: 'https://readydoc.dev' } });
    vi.stubGlobal('Image', FakeImage);

    const promise = loadSameOriginPortrait('/specimen-portrait.jpg');
    expect(FakeImage.instances).toHaveLength(1);
    const img = FakeImage.instances[0];
    expect(img.referrerPolicy).toBe('no-referrer');
    expect(img.src).toBe('https://readydoc.dev/specimen-portrait.jpg');

    img.onload?.();
    await expect(promise).resolves.toBe(img);
    expect(img.onload).toBeNull();
    expect(img.onerror).toBeNull();
  });

  it('resolves null and clears handlers/timer on onerror', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', { location: { origin: 'https://readydoc.dev' } });
    vi.stubGlobal('Image', FakeImage);

    const promise = loadSameOriginPortrait('/specimen-portrait.jpg', 1500);
    const img = FakeImage.instances[0];
    img.onerror?.();
    await expect(promise).resolves.toBeNull();
    expect(img.onload).toBeNull();
    expect(img.onerror).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('resolves null and clears handlers when timeout expires', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', { location: { origin: 'https://readydoc.dev' } });
    vi.stubGlobal('Image', FakeImage);

    const promise = loadSameOriginPortrait('/specimen-portrait.jpg', 1500);
    const img = FakeImage.instances[0];
    await vi.advanceTimersByTimeAsync(1500);
    await expect(promise).resolves.toBeNull();
    expect(img.onload).toBeNull();
    expect(img.onerror).toBeNull();
  });
});
