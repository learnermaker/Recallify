import type { EvaluationResult } from '@/types';

interface FeedbackDisplayProps {
  result: EvaluationResult | null;
  isVisible: boolean;
  onRetry?: () => void;
}

export default function FeedbackDisplay({ result, isVisible, onRetry }: FeedbackDisplayProps) {
  if (!result || !isVisible) return null;

  const colorMap = {
    correct: {
      bg: 'bg-success-500/15',
      border: 'border-success-500/30',
      text: 'text-success-300',
      icon: '✓',
      label: 'Shabash!',
    },
    partial: {
      bg: 'bg-warning-500/15',
      border: 'border-warning-500/30',
      text: 'text-warning-300',
      icon: '◐',
      label: 'Almost there!',
    },
    incorrect: {
      bg: 'bg-info-500/15',
      border: 'border-info-500/30',
      text: 'text-info-300',
      icon: '💡',
      label: "Let me help you",
    },
  };

  const style = colorMap[result.correctness];

  return (
    <div
      className={`rounded-2xl border p-4 transition-all duration-500 ${style.bg} ${style.border} ${
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
      }`}
    >
      <div className="flex items-start gap-3">
        <span className="text-lg mt-0.5">{style.icon}</span>
        <div className="flex-1 min-w-0">
          <p className={`text-sm font-semibold mb-1 ${style.text}`}>{style.label}</p>
          <p className="text-sm text-surface-300 leading-relaxed">{result.feedbackText}</p>

          {/* Concept explanation for incorrect answers */}
          {result.conceptExplanation && (
            <div className="mt-3 p-3 rounded-xl bg-dark-elevated/50 border border-dark-border/50">
              <p className="text-xs font-medium text-primary-400 mb-1">📖 Let me explain:</p>
              <p className="text-sm text-surface-300 leading-relaxed">{result.conceptExplanation}</p>
            </div>
          )}

          {result.missingKeywords.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {result.missingKeywords.slice(0, 4).map((kw) => (
                <span
                  key={kw}
                  className="text-xs px-2 py-0.5 rounded-full bg-primary-950/60 text-primary-300 border border-primary-800/30"
                >
                  {kw}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {result.correctness === 'partial' && onRetry && (
        <button
          onClick={onRetry}
          className="mt-3 w-full py-2.5 rounded-xl bg-accent-600/20 border border-accent-500/30 text-accent-300 text-sm font-medium min-h-[48px] active:scale-[0.98] transition-transform"
        >
          Try Again
        </button>
      )}
    </div>
  );
}
