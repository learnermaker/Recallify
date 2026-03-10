import type { ConfidenceLevel } from '@/services/confidenceTracker';

interface ConfidenceBadgeProps {
  level: ConfidenceLevel;
  size?: 'sm' | 'md';
}

const badgeConfig: Record<ConfidenceLevel, { bg: string; text: string; label: string }> = {
  'Ready': {
    bg: 'bg-success-500/15 border-success-500/30',
    text: 'text-success-400',
    label: 'Ready',
  },
  'Almost There': {
    bg: 'bg-accent-500/15 border-accent-500/30',
    text: 'text-accent-400',
    label: 'Almost There',
  },
  'Needs Practice': {
    bg: 'bg-info-500/15 border-info-500/30',
    text: 'text-info-400',
    label: 'Needs Practice',
  },
};

export default function ConfidenceBadge({ level, size = 'sm' }: ConfidenceBadgeProps) {
  const config = badgeConfig[level];
  const sizeClasses = size === 'sm'
    ? 'text-[10px] px-1.5 py-0.5'
    : 'text-xs px-2 py-1';

  return (
    <span
      className={`inline-flex items-center rounded-full border font-medium whitespace-nowrap ${config.bg} ${config.text} ${sizeClasses}`}
      role="status"
      aria-label={`Confidence: ${config.label}`}
    >
      {config.label}
    </span>
  );
}
