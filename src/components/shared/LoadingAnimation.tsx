/**
 * Breathing gradient loading animation.
 * Centered circle with a calming indigo/purple gradient that gently pulses.
 *
 * Requirements: 14.5
 */

interface LoadingAnimationProps {
  /** Optional message displayed below the animation. */
  message?: string;
  /** Size variant. */
  size?: 'sm' | 'md' | 'lg';
  /** Extra CSS classes on the wrapper. */
  className?: string;
}

const sizeMap = {
  sm: 'h-12 w-12',
  md: 'h-20 w-20',
  lg: 'h-28 w-28',
} as const;

export default function LoadingAnimation({
  message,
  size = 'md',
  className = '',
}: LoadingAnimationProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-4 ${className}`}
      role="status"
      aria-label={message ?? 'Loading'}
    >
      <div
        className={`
          ${sizeMap[size]}
          rounded-full
          bg-gradient-to-br from-primary-500 via-primary-400 to-accent-400
          animate-breathe
          shadow-lg shadow-primary-500/20
        `}
      />
      {message && (
        <p className="text-sm text-surface-400 animate-pulse">{message}</p>
      )}
    </div>
  );
}
