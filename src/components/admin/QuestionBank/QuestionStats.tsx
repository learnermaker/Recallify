import type { QuestionDoc, QuestionType } from '@/types'

const TYPE_LABELS: Record<QuestionType, string> = {
  'short-answer-definition': 'Short Answer',
  'keyword-recall': 'Keyword Recall',
  'step-wise-process': 'Step-wise',
  'mcq': 'MCQ',
  'fill-in-blank': 'Fill in Blank',
  'long-answer': 'Long Answer',
}

const TYPE_COLORS: Record<QuestionType, string> = {
  'short-answer-definition': 'bg-primary-600',
  'keyword-recall': 'bg-accent-500',
  'step-wise-process': 'bg-info-500',
  'mcq': 'bg-success-500',
  'fill-in-blank': 'bg-primary-400',
  'long-answer': 'bg-accent-400',
}

interface QuestionStatsProps {
  questions: QuestionDoc[]
}

export default function QuestionStats({ questions }: QuestionStatsProps) {
  const total = questions.length
  if (total === 0) return null

  const counts: Record<string, number> = {}
  for (const q of questions) {
    counts[q.type] = (counts[q.type] || 0) + 1
  }

  const diffCounts = { easy: 0, medium: 0, hard: 0 }
  for (const q of questions) {
    diffCounts[q.difficulty]++
  }

  return (
    <div className="rounded-2xl bg-dark-card border border-dark-border p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-surface-200">Question Distribution</h3>
        <span className="text-xs text-surface-400">{total} total</span>
      </div>

      {/* Type distribution bar */}
      <div className="flex h-3 rounded-full overflow-hidden bg-dark-elevated">
        {(Object.keys(TYPE_LABELS) as QuestionType[]).map((type) => {
          const count = counts[type] || 0
          if (count === 0) return null
          const pct = (count / total) * 100
          return (
            <div
              key={type}
              className={`${TYPE_COLORS[type]} transition-all duration-300`}
              style={{ width: `${pct}%` }}
              title={`${TYPE_LABELS[type]}: ${count} (${Math.round(pct)}%)`}
            />
          )
        })}
      </div>

      {/* Type legend */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {(Object.keys(TYPE_LABELS) as QuestionType[]).map((type) => {
          const count = counts[type] || 0
          if (count === 0) return null
          return (
            <div key={type} className="flex items-center gap-2 text-xs">
              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${TYPE_COLORS[type]}`} />
              <span className="text-surface-300 truncate">{TYPE_LABELS[type]}</span>
              <span className="text-surface-500 ml-auto">{count}</span>
            </div>
          )
        })}
      </div>

      {/* Difficulty breakdown */}
      <div className="flex gap-3 pt-2 border-t border-dark-border">
        <span className="flex items-center gap-1.5 text-xs">
          <span className="w-2 h-2 rounded-full bg-success-500" />
          <span className="text-surface-400">Easy</span>
          <span className="text-surface-300 font-medium">{diffCounts.easy}</span>
        </span>
        <span className="flex items-center gap-1.5 text-xs">
          <span className="w-2 h-2 rounded-full bg-accent-500" />
          <span className="text-surface-400">Medium</span>
          <span className="text-surface-300 font-medium">{diffCounts.medium}</span>
        </span>
        <span className="flex items-center gap-1.5 text-xs">
          <span className="w-2 h-2 rounded-full bg-primary-400" />
          <span className="text-surface-400">Hard</span>
          <span className="text-surface-300 font-medium">{diffCounts.hard}</span>
        </span>
      </div>
    </div>
  )
}
