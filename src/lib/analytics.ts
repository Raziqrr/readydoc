/**
 * Google Analytics 4 setup for readydoc.dev.
 *
 * The measurement ID comes from PUBLIC_GA4_MEASUREMENT_ID (a GitHub repository
 * variable at deploy time). When it is empty or malformed, no analytics code is
 * rendered at all, so the site behaves exactly as before.
 *
 * Consent Mode v2: visitors in the EEA, the UK and Switzerland start with every
 * consent type denied until a consent banner (the AdSense/Funding Choices GDPR
 * message, once it is published) updates it. Everyone else starts granted.
 */

/** GA4 web stream IDs look like G-XXXXXXXXXX. */
const MEASUREMENT_ID_PATTERN = /^G-[A-Z0-9]{4,16}$/;

export function resolveMeasurementId(raw?: string): string | null {
  const id = (raw ?? '').trim().toUpperCase();
  return MEASUREMENT_ID_PATTERN.test(id) ? id : null;
}

/** EU member states, plus Iceland, Liechtenstein and Norway (EEA), the UK and Switzerland. */
export const CONSENT_REQUIRED_REGIONS: readonly string[] = [
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE',
  'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
  'IS', 'LI', 'NO',
  'GB',
  'CH',
];

type ConsentState = 'granted' | 'denied';

export interface ConsentDefaults {
  ad_storage: ConsentState;
  ad_user_data: ConsentState;
  ad_personalization: ConsentState;
  analytics_storage: ConsentState;
}

export const DENIED_CONSENT: ConsentDefaults = {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: 'denied',
};

export const GRANTED_CONSENT: ConsentDefaults = {
  ad_storage: 'granted',
  ad_user_data: 'granted',
  ad_personalization: 'granted',
  analytics_storage: 'granted',
};

/**
 * Builds the inline script that must run before any Google tag (gtag.js or
 * adsbygoogle.js). It sets the consent defaults and, when a measurement ID is
 * given, queues the GA4 config and loads gtag.js once the page is idle so it
 * never competes with the editor or shifts layout.
 */
export function buildGoogleTagBootstrap(measurementId: string | null): string {
  const lines = [
    'window.dataLayer = window.dataLayer || [];',
    'window.gtag = function gtag(){ window.dataLayer.push(arguments); };',
    `gtag('consent', 'default', ${JSON.stringify({
      ...DENIED_CONSENT,
      region: CONSENT_REQUIRED_REGIONS,
      wait_for_update: 500,
    })});`,
    `gtag('consent', 'default', ${JSON.stringify(GRANTED_CONSENT)});`,
  ];

  if (measurementId) {
    lines.push(
      "gtag('js', new Date());",
      '(function(){',
      '  var loc = window.location.origin + window.location.pathname;',
      '  try {',
      '    var allow = { utm_source: 1, utm_medium: 1, utm_campaign: 1, utm_term: 1, utm_content: 1 };',
      '    var src = new URLSearchParams(window.location.search);',
      '    var out = new URLSearchParams();',
      '    src.forEach(function(v, k){',
      '      var lk = k.toLowerCase();',
      '      if (Object.prototype.hasOwnProperty.call(allow, lk)) out.set(lk, String(v).slice(0, 80));',
      '    });',
      '    var qs = out.toString();',
      '    if (qs) loc += "?" + qs;',
      '  } catch {}',
      // Keep GA to first-party page measurement only: no Google signals, ad personalization, hash, or preset params.
      `  gtag('config', ${JSON.stringify(measurementId)}, { allow_google_signals: false, allow_ad_personalization_signals: false, page_location: loc });`,
      '})();',
      '(function(){',
      '  var load = function(){',
      "    var s = document.createElement('script');",
      '    s.async = true;',
      `    s.src = ${JSON.stringify(`https://www.googletagmanager.com/gtag/js?id=${measurementId}`)};`,
      '    document.head.appendChild(s);',
      '  };',
      "  var schedule = function(){ if ('requestIdleCallback' in window) { window.requestIdleCallback(load, { timeout: 3000 }); } else { setTimeout(load, 1500); } };",
      "  if (document.readyState === 'complete') { schedule(); } else { window.addEventListener('load', schedule, { once: true }); }",
      '})();'
    );
  }

  return lines.join('\n');
}

export type ReadyDocToolEvent =
  | 'sample_tried'
  | 'file_added'
  | 'leak_check_run'
  | 'pre_export_check'
  | 'export_downloaded';

export type ToolEventParams = Record<string, string | number | boolean>;

const SAFE_PARAM_KEY = /^[a-z0-9_]{1,40}$/;

/**
 * Fires an anonymous, metadata-only GA4 tool usage event when gtag is loaded.
 * Never pass file names, user-entered watermark text, or document data.
 */
export function trackToolEvent(eventName: ReadyDocToolEvent, params?: ToolEventParams): void {
  if (typeof window === 'undefined') return;
  const gtagFn = (window as Window & { gtag?: (...args: unknown[]) => void }).gtag;
  if (typeof gtagFn !== 'function') return;

  const clean: ToolEventParams = {};
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (SAFE_PARAM_KEY.test(k) && (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string')) {
        clean[k] = typeof v === 'string' ? v.slice(0, 40) : v;
      }
    }
  }
  gtagFn('event', eventName, clean);
}
