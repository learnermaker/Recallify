import type { Question } from '@/types';

interface QuestionDisplayProps {
  question: Question;
  isVisible: boolean;
}

export default function QuestionDisplay({ question, isVisible }: QuestionDisplayProps) {
  return (
    <div
      className={`transition-all duration-500 ${
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
      }`}
    >
      <span className="inline-block text-xs font-medium text-primary-400/80 bg-primary-950/50 px-2.5 py-1 rounded-full mb-3 capitalize">
        {question.type.replace(/-/g, ' ')}
      </span>
      <p className="font-heading text-xl leading-relaxed text-surface-100">
        {question.text}
      </p>
    </div>
  );
}
