import { useEffect, useState } from 'react';
import { Download, ShieldCheck, WifiOff, X } from 'lucide-react';
import { formatOfflinePillLabel, useOfflineStatus } from '../lib/offlineState';
import { WORKSPACE_COPY } from '../copy/workspace';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface OfflineStatusPillProps {
  showInstallPrompt: boolean;
}

export function OfflineStatusPill({ showInstallPrompt }: OfflineStatusPillProps) {
  const status = useOfflineStatus();
  const { label, tone } = formatOfflinePillLabel(status);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setDeferredPrompt(null);
      setDismissed(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const pillClass =
    tone === 'offline-ready'
      ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
      : tone === 'online-ready'
        ? 'border-[#cfe2fb] bg-[#f5f9ff] text-[#155ec2]'
        : 'border-slate-200 bg-slate-50 text-slate-600';

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span
        role="status"
        aria-live="polite"
        className={`inline-flex max-w-full items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${pillClass}`}
      >
        {!status.online ? (
          <WifiOff className="h-3 w-3 shrink-0" aria-hidden="true" />
        ) : (
          <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
        )}
        <span className="truncate">{label}</span>
      </span>

      {showInstallPrompt && deferredPrompt && !dismissed && (
        <span className="inline-flex items-center gap-1 rounded-lg border border-slate-900 bg-[#55abff] px-2 py-0.5 text-[11px] font-bold text-slate-950">
          <button
            type="button"
            onClick={async () => {
              await deferredPrompt.prompt();
              await deferredPrompt.userChoice.catch(() => {});
              setDeferredPrompt(null);
            }}
            className="inline-flex cursor-pointer items-center gap-1"
          >
            <Download className="h-3 w-3" aria-hidden="true" />
            {WORKSPACE_COPY.status.install}
          </button>
          <button
            type="button"
            aria-label={WORKSPACE_COPY.status.dismissInstall}
            onClick={() => setDismissed(true)}
            className="cursor-pointer rounded p-0.5 hover:bg-white/40"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </span>
      )}
    </div>
  );
}
