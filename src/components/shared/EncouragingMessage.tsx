import { useMemo } from 'react';

/**
 * Displays a random encouraging message from a curated list.
 * All messages are calm, positive, and never negative.
 * Designed for an exhausted, anxious student.
 *
 * Requirements: 14.3, 14.4
 */

const MESSAGES = [
  "You're doing great — keep going!",
  'Every question you practise makes you stronger.',
  'Small steps lead to big results.',
  "You've got this — believe in yourself.",
  'Progress, not perfection.',
  "Take a deep breath — you're on the right track.",
  'Your hard work is paying off.',
  "One topic at a time — you're building something solid.",
  'Remember, consistency beats cramming.',
  "You're closer than you think.",
  'Great effort — keep that momentum!',
  "It's okay to take a break. You'll come back sharper.",
  "You're learning more than you realise.",
  'Stay calm and trust your preparation.',
  'Each session makes the next one easier.',
] as const;

interface EncouragingMessageProps {
  /** Extra CSS classes. */
  className?: string;
}

export default function EncouragingMessage({
  className = '',
}: EncouragingMessageProps) {
  const message = useMemo(
    () => MESSAGES[Math.floor(Math.random() * MESSAGES.length)],
    []
  );

  return (
    <p
      className={`text-sm italic text-primary-300/80 ${className}`}
      role="status"
      aria-live="polite"
    >
      {message}
    </p>
  );
}

/** Utility: get a random encouraging message string (for use outside React). */
export function getRandomEncouragingMessage(): string {
  return MESSAGES[Math.floor(Math.random() * MESSAGES.length)];
}
