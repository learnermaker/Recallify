import { useState, useEffect } from 'react';
import { isOnline, onConnectivityChange } from '@/services/offlineCache';

/**
 * Small banner that appears when the device goes offline and
 * disappears when connectivity is restored.
 *
 * Requirements: 15.6
 */

export default function OfflineIndicator() {
  const [online, setOnline] = useState(() => isOnline());
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const unsubscribe = onConnectivityChange((status) => {
      setOnline(status);
      // Reset dismissed state when going offline again
      if (!status) setDismissed(false);
    });
    return unsubscribe;
  }, []);

  // Don't render when online or manually dismissed
  if (online || dismissed) return null;

  return (
    <div
      role="alert"
      className="fixed bottom-4 left-4 right-4 z-50 flex items-center gap-3 rounded-xl bg-dark-elevated border border-dark-border px-4 py-3 shadow-lg animate-in slide-in-from-bottom-4"
    >
      <OfflineIcon className="h-5 w-5 shrink-0 text-accent-400" />
      <p className="flex-1 text-xs leading-relaxed text-surface-300">
        You're offline — no worries, your progress is saved locally and will
        sync when you're back online.
      </p>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss offline notice"
        className="min-h-[48px] min-w-[48px] flex items-center justify-center shrink-0 -mr-2 text-surface-500 hover:text-surface-300 transition-colors"
      >
        <CloseIcon className="h-4 w-4" />
      </button>
    </div>
  );
}

function OfflineIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
      className={className}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 9v3.75m0-10.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.75c0 5.592 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.57-.598-3.75h-.152c-3.196 0-6.1-1.25-8.25-3.286Zm0 13.036h.008v.008H12v-.008Z"
      />
    </svg>
  );
}

function CloseIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
      className={className}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M6 18 18 6M6 6l12 12"
      />
    </svg>
  );
}
