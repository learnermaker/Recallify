import { useEffect, useState } from 'react';
import type { PlaybackState } from '@/services/speechSynthesis';

interface VisualBackgroundProps {
  playbackState: PlaybackState;
  currentText?: string;
}

/**
 * Gentle pulsing gradient background with minimal text overlay.
 * Designed for passive listening — calming, low visual stimulation.
 * Requirements: 9.4, 14.5
 */
export default function VisualBackground({ playbackState, currentText }: VisualBackgroundProps) {
  const [pulse, setPulse] = useState(false);

  useEffect(() => {
    if (playbackState === 'speaking') {
      setPulse(true);
    } else {
      setPulse(false);
    }
  }, [playbackState]);

  return (
    <div className="absolute inset-0 overflow-hidden -z-10" aria-hidden="true">
      {/* Base gradient */}
      <div className="absolute inset-0 bg-gradient-to-br from-primary-950 via-dark-bg to-primary-950/80" />

      {/* Pulsing orb — center */}
      <div
        className={`absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-72 h-72 rounded-full bg-gradient-to-br from-primary-700/20 to-primary-500/10 blur-3xl transition-opacity duration-[2000ms] ease-in-out ${
          pulse ? 'opacity-80' : 'opacity-30'
        }`}
        style={{
          animation: playbackState === 'speaking' ? 'listenPulse 4s ease-in-out infinite' : 'none',
        }}
      />

      {/* Secondary orb — bottom right */}
      <div
        className={`absolute bottom-1/4 right-0 w-48 h-48 rounded-full bg-gradient-to-tl from-accent-600/10 to-primary-600/5 blur-3xl transition-opacity duration-[3000ms] ease-in-out ${
          pulse ? 'opacity-60' : 'opacity-20'
        }`}
        style={{
          animation: playbackState === 'speaking' ? 'listenPulse 5s ease-in-out infinite 1s' : 'none',
        }}
      />

      {/* Minimal current text overlay */}
      {currentText && playbackState === 'speaking' && (
        <div className="absolute bottom-32 left-0 right-0 px-8">
          <p className="text-center text-surface-400/60 text-sm leading-relaxed line-clamp-2 font-body">
            {currentText}
          </p>
        </div>
      )}

      <style>{`
        @keyframes listenPulse {
          0%, 100% { transform: translate(-50%, -50%) scale(1); opacity: 0.3; }
          50% { transform: translate(-50%, -50%) scale(1.15); opacity: 0.7; }
        }
      `}</style>
    </div>
  );
}
