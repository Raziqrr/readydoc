import { useEffect, useState } from 'react';

export interface OfflineStatusSnapshot {
  online: boolean;
  swControlled: boolean;
}

export function getOfflineStatusSnapshot(): OfflineStatusSnapshot {
  if (typeof navigator === 'undefined') {
    return { online: true, swControlled: false };
  }
  const online = navigator.onLine !== false;
  const swControlled =
    'serviceWorker' in navigator && Boolean(navigator.serviceWorker?.controller);
  return { online, swControlled };
}

export function formatOfflinePillLabel(snapshot: OfflineStatusSnapshot): {
  label: string;
  tone: 'offline-ready' | 'online-ready' | 'ram-only';
} {
  if (!snapshot.online && snapshot.swControlled) {
    return { label: 'Offline: nothing can leave this device', tone: 'offline-ready' };
  }
  if (snapshot.online && snapshot.swControlled) {
    return { label: 'Works offline', tone: 'online-ready' };
  }
  if (!snapshot.online) {
    return { label: 'Offline · Local RAM', tone: 'offline-ready' };
  }
  return { label: 'Local RAM', tone: 'ram-only' };
}

export function useOfflineStatus(): OfflineStatusSnapshot {
  const [snapshot, setSnapshot] = useState<OfflineStatusSnapshot>(() =>
    getOfflineStatusSnapshot()
  );

  useEffect(() => {
    const sync = () => setSnapshot(getOfflineStatusSnapshot());
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
    sw?.addEventListener?.('controllerchange', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
      sw?.removeEventListener?.('controllerchange', sync);
    };
  }, []);

  return snapshot;
}
