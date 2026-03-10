import type { PlaybackState } from '@/services/speechSynthesis';

interface PlaybackControlsProps {
  playbackState: PlaybackState;
  onRepeat: () => void;
  onNext: () => void;
  onPauseResume: () => void;
  onStop: () => void;
  currentIndex: number;
  totalPoints: number;
}

/**
 * Repeat, pause/resume, next, and stop controls for Listen Mode.
 * All touch targets ≥ 48×48px. Optimized for 360-420px viewport.
 * Requirements: 9.5, 9.6, 13.2
 */
export default function PlaybackControls({
  playbackState,
  onRepeat,
  onNext,
  onPauseResume,
  onStop,
  currentIndex,
  totalPoints,
}: PlaybackControlsProps) {
  const isActive = playbackState !== 'idle';

  return (
    <div className="flex flex-col items-center gap-4">
      {/* Progress indicator */}
      <p className="text-surface-500 text-xs font-medium tracking-wide">
        {currentIndex + 1} / {totalPoints}
      </p>

      {/* Main controls row */}
      <div className="flex items-center justify-center gap-6">
        {/* Repeat */}
        <button
          onClick={onRepeat}
          disabled={!isActive}
          aria-label="Repeat current point"
          className="w-12 h-12 rounded-full bg-dark-card border border-dark-border flex items-center justify-center text-surface-400 hover:text-primary-400 active:scale-95 transition-all disabled:opacity-30 disabled:pointer-events-none"
        >
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182" />
          </svg>
        </button>

        {/* Pause / Resume — larger center button */}
        <button
          onClick={onPauseResume}
          disabled={!isActive}
          aria-label={playbackState === 'paused' ? 'Resume playback' : 'Pause playback'}
          className="w-16 h-16 rounded-full bg-gradient-to-br from-primary-600 to-primary-500 flex items-center justify-center text-white shadow-lg shadow-primary-600/20 active:scale-95 transition-all disabled:opacity-30 disabled:pointer-events-none"
        >
          {playbackState === 'paused' ? (
            /* Play icon */
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-7 h-7 ml-0.5">
              <path fillRule="evenodd" d="M4.5 5.653c0-1.427 1.529-2.33 2.779-1.643l11.54 6.347c1.295.712 1.295 2.573 0 3.286L7.28 19.99c-1.25.687-2.779-.217-2.779-1.643V5.653Z" clipRule="evenodd" />
            </svg>
          ) : (
            /* Pause icon */
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-7 h-7">
              <path fillRule="evenodd" d="M6.75 5.25a.75.75 0 0 1 .75-.75H9a.75.75 0 0 1 .75.75v13.5a.75.75 0 0 1-.75.75H7.5a.75.75 0 0 1-.75-.75V5.25Zm7.5 0A.75.75 0 0 1 15 4.5h1.5a.75.75 0 0 1 .75.75v13.5a.75.75 0 0 1-.75.75H15a.75.75 0 0 1-.75-.75V5.25Z" clipRule="evenodd" />
            </svg>
          )}
        </button>

        {/* Next */}
        <button
          onClick={onNext}
          disabled={!isActive}
          aria-label="Skip to next point"
          className="w-12 h-12 rounded-full bg-dark-card border border-dark-border flex items-center justify-center text-surface-400 hover:text-primary-400 active:scale-95 transition-all disabled:opacity-30 disabled:pointer-events-none"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
            <path d="M5.055 7.06C3.805 6.347 2.25 7.25 2.25 8.69v6.62c0 1.44 1.555 2.343 2.805 1.628L12 12.756V8.69c0-1.44-1.555-2.343-2.805-1.628L5.055 7.06ZM12 12.756l6.945 4.282C20.195 17.753 21.75 16.85 21.75 15.41V8.69c0-1.44-1.555-2.343-2.805-1.628L12 11.344v1.412Z" />
          </svg>
        </button>
      </div>

      {/* Stop button */}
      <button
        onClick={onStop}
        disabled={!isActive}
        aria-label="Stop listening"
        className="mt-2 px-6 py-2.5 rounded-xl text-surface-500 text-sm font-medium min-h-[48px] active:scale-95 transition-all disabled:opacity-30 disabled:pointer-events-none hover:text-surface-300"
      >
        End Session
      </button>
    </div>
  );
}
