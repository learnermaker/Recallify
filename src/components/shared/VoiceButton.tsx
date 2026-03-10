import { useState, useCallback } from 'react';

/**
 * Microphone permission states.
 * Requirements: 5.5, 5.6, 5.7
 */
type MicPermission = 'idle' | 'requesting' | 'granted' | 'denied';

interface VoiceButtonProps {
  /** Whether the button is actively recording / listening. */
  active?: boolean;
  /** Called when the user taps the button and mic permission is granted. */
  onPress?: () => void;
  /** Called when mic permission is denied. */
  onPermissionDenied?: () => void;
  /** Extra CSS classes. */
  className?: string;
  /** Accessible label. */
  label?: string;
  /** Disable the button. */
  disabled?: boolean;
}

/** Check whether we're in a secure context (HTTPS or localhost). Req 5.7 */
function isSecureContext(): boolean {
  if (typeof window === 'undefined') return false;
  return window.isSecureContext ?? false;
}

/** Request microphone permission. Returns true if granted. */
async function requestMicPermission(): Promise<boolean> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    // Stop tracks immediately — we only needed the permission grant.
    stream.getTracks().forEach((t) => t.stop());
    return true;
  } catch {
    return false;
  }
}

/**
 * Large circular voice button with 48×48 min touch target.
 * Pulses when active. Handles mic permission request and HTTPS compliance.
 *
 * Requirements: 5.5, 5.6, 5.7, 13.2, 13.3
 */
export default function VoiceButton({
  active = false,
  onPress,
  onPermissionDenied,
  className = '',
  label = 'Voice input',
  disabled = false,
}: VoiceButtonProps) {
  const [permission, setPermission] = useState<MicPermission>('idle');

  const handleTap = useCallback(async () => {
    if (disabled) return;

    // HTTPS check (Req 5.7)
    if (!isSecureContext()) {
      setPermission('denied');
      return;
    }

    if (permission === 'granted') {
      onPress?.();
      return;
    }

    setPermission('requesting');
    const granted = await requestMicPermission();

    if (granted) {
      setPermission('granted');
      onPress?.();
    } else {
      setPermission('denied');
      onPermissionDenied?.();
    }
  }, [disabled, permission, onPress, onPermissionDenied]);

  return (
    <div className={`flex flex-col items-center gap-3 ${className}`}>
      {/* Outer pulse ring when active */}
      <div className="relative flex items-center justify-center">
        {active && (
          <span className="absolute h-20 w-20 rounded-full bg-primary-500/20 animate-ping" />
        )}

        <button
          type="button"
          onClick={handleTap}
          disabled={disabled}
          aria-label={label}
          className={`
            relative z-10 flex items-center justify-center
            min-h-[48px] min-w-[48px] h-16 w-16
            rounded-full transition-all duration-300
            focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2 focus-visible:ring-offset-dark-bg
            ${
              active
                ? 'bg-primary-500 shadow-lg shadow-primary-500/30 scale-110'
                : 'bg-primary-600 hover:bg-primary-500 active:scale-95'
            }
            ${disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}
          `}
        >
          <MicIcon className="h-7 w-7 text-white" />
        </button>
      </div>

      {/* Friendly permission-denied message (Req 5.6) */}
      {permission === 'denied' && (
        <p className="max-w-[260px] text-center text-xs leading-relaxed text-accent-300">
          {!isSecureContext()
            ? 'Voice input needs a secure connection (HTTPS). Please access the app over HTTPS to use this feature.'
            : 'Microphone access is needed for voice revision. Please enable it in your browser settings and try again — you\'ve got this!'}
        </p>
      )}
    </div>
  );
}

function MicIcon({ className }: { className?: string }) {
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
        d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z"
      />
    </svg>
  );
}
