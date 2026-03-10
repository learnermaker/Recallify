import { useEffect, useState } from 'react';

interface AnswerTranscriptProps {
  text: string;
  /** Duration in ms to show the transcript before fading. Default 2000. */
  displayDuration?: number;
}

export default function AnswerTranscript({ text, displayDuration = 2000 }: AnswerTranscriptProps) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    setVisible(true);
    const timer = setTimeout(() => setVisible(false), displayDuration);
    return () => clearTimeout(timer);
  }, [text, displayDuration]);

  if (!text) return null;

  return (
    <div
      className={`transition-opacity duration-500 ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <p className="text-sm text-surface-300 italic text-center px-4 leading-relaxed">
        "{text}"
      </p>
    </div>
  );
}
