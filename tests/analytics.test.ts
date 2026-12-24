import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import {
  CONSENT_REQUIRED_REGIONS,
  buildGoogleTagBootstrap,
  resolveMeasurementId,
  trackToolEvent,
} from '../src/lib/analytics';

describe('resolveMeasurementId', () => {
  it('accepts a GA4 web stream ID', () => {
    expect(resolveMeasurementId('G-ABC123XYZ9')).toBe('G-ABC123XYZ9');
    expect(resolveMeasurementId('  g-abc123xyz9 ')).toBe('G-ABC123XYZ9');
  });

  it('rejects empty, legacy and malformed values', () => {
    expect(resolveMeasurementId(undefined)).toBeNull();
    expect(resolveMeasurementId('')).toBeNull();
    expect(resolveMeasurementId('UA-12345-1')).toBeNull();
    expect(resolveMeasurementId('G-ABC");alert(1)//')).toBeNull();
  });
});

describe('buildGoogleTagBootstrap', () => {
  it('denies every consent type in the EEA, UK and Switzerland by default', () => {
    const script = buildGoogleTagBootstrap(null);
    const regional = script.match(/gtag\('consent', 'default', (\{.*"region".*\})\);/);
    expect(regional).not.toBeNull();
    const defaults = JSON.parse(regional![1]);
    expect(defaults.ad_storage).toBe('denied');
    expect(defaults.ad_user_data).toBe('denied');
    expect(defaults.ad_personalization).toBe('denied');
    expect(defaults.analytics_storage).toBe('denied');
    expect(defaults.region).toEqual(CONSENT_REQUIRED_REGIONS);
    expect(defaults.region).toEqual(expect.arrayContaining(['DE', 'FR', 'NO', 'GB', 'CH']));
    expect(defaults.region).not.toContain('MY');
  });

  it('sets consent before the GA4 config, strips non-UTM params/hash from page_location, and loads gtag.js lazily', () => {
    const script = buildGoogleTagBootstrap('G-ABC123XYZ9');
    expect(script.indexOf("gtag('consent'")).toBeLessThan(script.indexOf("gtag('config'"));
    expect(script).toContain('https://www.googletagmanager.com/gtag/js?id=G-ABC123XYZ9');
    expect(script).toContain('requestIdleCallback');
    expect(script).toContain('allow_google_signals: false');
    expect(script).toContain('page_location: loc');
    expect(script).toContain('utm_source: 1');
    expect(script).toContain('window.location.origin + window.location.pathname');
    expect(script).not.toContain('"page_location":"window.location');
  });

  it('strips __proto__, preset, and unknown params while preserving allowlisted utm_* at runtime', () => {
    const script = buildGoogleTagBootstrap('G-ABC123XYZ9');
    const fakeWindow: Record<string, unknown> = {
      dataLayer: [] as unknown[],
      location: {
        origin: 'https://readydoc.dev',
        pathname: '/watermark-id-online/',
        search: '?__proto__=leak&purpose=Secret&utm_source=hn&utm_campaign=launch',
        hash: '#recipient=Acme',
      },
      addEventListener: vi.fn(),
      URLSearchParams,
    };
    fakeWindow.window = fakeWindow;
    fakeWindow.document = {
      readyState: 'loading',
      createElement: () => ({ async: false, src: '' }),
      head: { appendChild: vi.fn() },
    };

    runInNewContext(script, fakeWindow);

    const dataLayer = fakeWindow.dataLayer as ArrayLike<unknown>[];
    const configEntry = dataLayer.find((entry) => entry[0] === 'config');
    expect(configEntry).toBeDefined();
    const configOpts = configEntry![2] as Record<string, unknown>;
    expect(configOpts.page_location).toBe(
      'https://readydoc.dev/watermark-id-online/?utm_source=hn&utm_campaign=launch'
    );
    expect(configOpts.allow_google_signals).toBe(false);
    expect(configOpts.allow_ad_personalization_signals).toBe(false);
  });

  it('loads no analytics script without a measurement ID', () => {
    const script = buildGoogleTagBootstrap(null);
    expect(script).not.toContain('googletagmanager.com');
    expect(script).not.toContain("gtag('config'");
  });
});

describe('trackToolEvent', () => {
  it('is a safe no-op when window or gtag is unavailable', () => {
    expect(() => trackToolEvent('sample_tried', { tool_tab: 'watermark' })).not.toThrow();
  });

  it('forwards only sanitized metadata parameters to window.gtag', () => {
    const gtagMock = vi.fn();
    vi.stubGlobal('window', { gtag: gtagMock });
    try {
      trackToolEvent('export_downloaded', {
        format: 'pdf',
        page_count: 3,
        'Unsafe-Key!': 'ignored',
      });
      expect(gtagMock).toHaveBeenCalledTimes(1);
      expect(gtagMock).toHaveBeenCalledWith('event', 'export_downloaded', {
        format: 'pdf',
        page_count: 3,
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
