import type { SubjectDoc, ChapterDoc } from '@/types';
import type { ChapterConfidence } from '@/services/confidenceTracker';
import ConfidenceBadge from './ConfidenceBadges';

interface ScoreSheetProps {
  subjects: SubjectDoc[];
  chapters: ChapterDoc[];
  confidences: ChapterConfidence[];
}

export default function ScoreSheet({ subjects, chapters, confidences }: ScoreSheetProps) {
  const confidenceMap = new Map(confidences.map((c) => [c.chapterId, c]));

  if (subjects.length === 0) {
    return (
      <div className="rounded-xl bg-dark-card border border-dark-border p-4 text-center">
        <p className="text-surface-400 text-sm">No subjects yet. Start a revision session to see your scores here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {subjects.map((subject) => {
        const subjectChapters = chapters
          .filter((ch) => ch.subjectId === subject.id)
          .sort((a, b) => a.order - b.order);

        if (subjectChapters.length === 0) return null;

        return (
          <div
            key={subject.id}
            className="rounded-xl bg-dark-card border border-dark-border overflow-hidden"
          >
            <div className="px-4 py-3 bg-primary-950/40 border-b border-dark-border flex items-center justify-between">
              <h3 className="font-heading text-sm font-semibold text-surface-100">
                {subject.name}
              </h3>
              <span className="text-xs text-surface-400">
                {Math.round(subject.readinessPercentage)}% overall
              </span>
            </div>

            <div className="divide-y divide-dark-border">
              {subjectChapters.map((chapter) => {
                const conf = confidenceMap.get(chapter.id);
                const readiness = conf?.readiness ?? 0;
                const level = conf?.level ?? 'Needs Practice';

                return (
                  <div
                    key={chapter.id}
                    className="flex items-center justify-between px-4 py-2.5 min-h-[48px]"
                  >
                    <div className="flex-1 min-w-0 mr-3">
                      <p className="text-sm text-surface-200 truncate">{chapter.name}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-medium text-surface-300 tabular-nums w-8 text-right">
                        {Math.round(readiness)}%
                      </span>
                      <ConfidenceBadge level={level} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
