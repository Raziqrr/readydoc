export type AdProviderName = 'adsense' | 'carbon' | 'ethicalads' | 'custom' | 'none';

export type AdPlacement = 'header' | 'rail' | 'footer' | 'in-article';

export interface AdSlotConfig {
  placement: AdPlacement;
  slotId: string;
  minHeightPx: number;
  label: string;
}

export interface AdProviderAdapter {
  readonly provider: AdProviderName;
  getHeadScriptUrl(clientId: string): string | null;
  isConfigured(clientId: string, slotId: string): boolean;
}

export const AD_PROVIDER_ADAPTERS: Record<AdProviderName, AdProviderAdapter> = {
  adsense: {
    provider: 'adsense',
    getHeadScriptUrl(clientId) {
      return clientId
        ? `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`
        : null;
    },
    isConfigured(clientId, slotId) {
      return Boolean(clientId && slotId);
    },
  },
  carbon: {
    provider: 'carbon',
    getHeadScriptUrl: () => null,
    isConfigured(_clientId, slotId) {
      return Boolean(slotId);
    },
  },
  ethicalads: {
    provider: 'ethicalads',
    getHeadScriptUrl: () => 'https://media.ethicalads.io/media/client/ethicalads.min.js',
    isConfigured(_clientId, slotId) {
      return Boolean(slotId);
    },
  },
  custom: {
    provider: 'custom',
    getHeadScriptUrl: () => null,
    isConfigured(_clientId, slotId) {
      return Boolean(slotId);
    },
  },
  none: {
    provider: 'none',
    getHeadScriptUrl: () => null,
    isConfigured: () => false,
  },
};

export function resolveAdProvider(raw?: string): AdProviderName {
  if (raw === 'adsense' || raw === 'carbon' || raw === 'ethicalads' || raw === 'custom') {
    return raw;
  }
  return 'none';
}

export function isAdSlotConfigured(
  providerRaw: string | undefined,
  clientId: string | undefined,
  slotId: string | undefined
): boolean {
  const providerName = resolveAdProvider(providerRaw);
  return AD_PROVIDER_ADAPTERS[providerName].isConfigured(clientId ?? '', slotId ?? '');
}
