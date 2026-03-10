import type { ConceptMastery, ChapterDoc } from '@/types';

interface WeakTopicsProps {
  weakConcepts: ConceptMastery[];
  chapters: ChapterDoc[];
  onStartFocusedSession: (chapterId: string) => void;
}

export default function WeakTopics({ weakConcepts, chapters, onStartFocusedSession }: WeakTopicsProps) {
  if (weakConcepts.length === 0) {
    return (
      <div className="rounded-xl bg-dark-card border border-dark-border p-4 text-center">
        <p className="text-surface-400 text-sm">
          Looking good — no weak topics right now. Keep it up!
        </p>
      </div>
    );
  }

  const chapterMap = new Map(chapters.map((ch) => [ch.id, ch]));

  // Group weak concepts by chapter, take top 5 chapters
  const byChapter = new Map<string, ConceptMastery[]>();
  for (const concept of weakConcepts) {
    const list = byChapter.get(concept.chapterId) ?? [];
    list.push(concept);
    byChapter.set(concept.chapterId, list);
  }

  const sorted = [...byChapter.entries()]
    .map(([chapterId, concepts]) => ({
      chapterId,
      chapterName: chapterMap.get(chapterId)?.name ?? chapterId,
      avgMastery: concepts.reduce((s, c) => s + c.masteryLevel, 0) / concepts.length,
      count: concepts.length,
    }))
    .sort((a, b) => a.avgMastery - b.avgMastery)
    .slice(0, 5);

  return (
    <div className="space-y-2">
      {sorted.map((item) => (
        <button
          key={item.chapterId}
          onClick={() => onStartFocusedSession(item.chapterId)}
          className="w-full flex items-center justify-between rounded-xl bg-dark-card border border-dark-border px-4 py-3 min-h-[48px] active:bg-dark-elevated transition-colors text-left"
          aria-label={`Start focused session on ${item.chapterName}`}
        >
          <div className="flex-1 min-w-0 mr-3">
            <p className="text-sm font-medium text-surface-100 truncate">{item.chapterName}</p>
            <p className="text-xs text-surface-400 mt-0.5">
              {item.count} topic{item.count !== 1 ? 's' : ''} to strengthen
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-info-400 font-medium">Practice</span>
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4 text-info-400">
              <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
            </svg>
          </div>
        </button>
      ))}
    </div>
  );
}
