export type ConversationState = 'idle' | 'listening' | 'speaking' | 'evaluating';

interface ConversationIndicatorProps {
  state: ConversationState;
}

export default function ConversationIndicator({ state }: ConversationIndicatorProps) {
  const label =
    state === 'listening'
      ? 'Listening…'
      : state === 'speaking'
        ? 'Speaking…'
        : state === 'evaluating'
          ? 'Thinking…'
          : 'Ready';

  return (
    <div className="flex flex-col items-center gap-3">
      {/* Animated indicator ring */}
      <div className="relative w-20 h-20 flex items-center justify-center">
        {/* Outer pulsing ring — listening */}
        {state === 'listening' && (
          <>
            <span className="absolute inset-0 rounded-full border-2 border-primary-400/60 animate-ping" />
            <span className="absolute inset-1 rounded-full border border-primary-400/30 animate-pulse" />
          </>
        )}

        {/* Animated wave bars — speaking */}
        {state === 'speaking' && (
          <div className="absolute inset-0 flex items-center justify-center gap-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className="w-1 rounded-full bg-accent-400"
                style={{
                  height: '30%',
                  animation: `wave 0.8s ease-in-out ${i * 0.1}s infinite alternate`,
                }}
              />
            ))}
          </div>
        )}

        {/* Breathing glow — evaluating */}
        {state === 'evaluating' && (
          <span className="absolute inset-0 rounded-full bg-primary-500/20 animate-breathe" />
        )}

        {/* Center icon */}
        <div
          className={`relative z-10 w-14 h-14 rounded-full flex items-center justify-center transition-colors duration-300 ${
            state === 'listening'
              ? 'bg-primary-600/80'
              : state === 'speaking'
                ? 'bg-accent-600/80'
                : state === 'evaluating'
                  ? 'bg-primary-700/80'
                  : 'bg-dark-elevated border border-dark-border'
          }`}
        >
          {state === 'listening' ? (
            <MicIcon className="w-7 h-7 text-primary-200" />
          ) : state === 'speaking' ? (
            <SpeakerIcon className="w-7 h-7 text-accent-200" />
          ) : state === 'evaluating' ? (
            <SpinnerIcon className="w-7 h-7 text-primary-300 animate-spin" />
          ) : (
            <MicIcon className="w-7 h-7 text-surface-500" />
          )}
        </div>
      </div>

      <span className="text-xs font-medium text-surface-400">{label}</span>

      {/* Inline keyframes for wave animation */}
      <style>{`
        @keyframes wave {
          0% { height: 20%; }
          100% { height: 70%; }
        }
      `}</style>
    </div>
  );
}

function MicIcon({ className }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z" />
    </svg>
  );
}

function SpeakerIcon({ className }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M19.114 5.636a9 9 0 0 1 0 12.728M16.463 8.288a5.25 5.25 0 0 1 0 7.424M6.75 8.25l4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.009 9.009 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75Z" />
    </svg>
  );
}

function SpinnerIcon({ className }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182" />
    </svg>
  );
}
