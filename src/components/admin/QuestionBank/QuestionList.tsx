import { useState } from 'react'
import type { QuestionDoc, QuestionType, SubjectDoc, ModuleDoc, ChapterDoc } from '@/types'
import QuestionStats from './QuestionStats'

/* ── Constants ───────────────────────────────────────────── */

const TYPE_LABELS: Record<QuestionType, string> = {
  'short-answer-definition': 'Short Answer',
  'keyword-recall': 'Keyword Recall',
  'step-wise-process': 'Step-wise',
  'mcq': 'MCQ',
  'fill-in-blank': 'Fill in Blank',
  'long-answer': 'Long Answer',
}

const TYPE_BADGE_COLORS: Record<QuestionType, string> = {
  'short-answer-definition': 'bg-primary-950/50 text-primary-300',
  'keyword-recall': 'bg-accent-950/50 text-accent-300',
  'step-wise-process': 'bg-info-900/50 text-info-300',
  'mcq': 'bg-success-900/50 text-success-300',
  'fill-in-blank': 'bg-primary-900/50 text-primary-200',
  'long-answer': 'bg-accent-900/50 text-accent-200',
}

const DIFF_BADGE: Record<string, string> = {
  easy: 'bg-success-900/40 text-success-400',
  medium: 'bg-accent-900/40 text-accent-400',
  hard: 'bg-primary-900/40 text-primary-300',
}

/* ── Inline icons ────────────────────────────────────────── */

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"
      className={`w-4 h-4 transition-transform duration-200 ${open ? 'rotate-90' : ''}`}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
    </svg>
  )
}

function PencilIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-3.5 h-3.5">
      <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487Z" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-3.5 h-3.5">
      <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
    </svg>
  )
}

function PageIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3.5 h-3.5">
      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
    </svg>
  )
}

function PlusIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
    </svg>
  )
}

function RefreshIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4">
      <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182" />
    </svg>
  )
}

/* ── Props ────────────────────────────────────────────────── */

export interface QuestionListProps {
  subjects: SubjectDoc[]
  modules: ModuleDoc[]
  chapters: ChapterDoc[]
  questions: QuestionDoc[]
  onEditQuestion: (q: QuestionDoc) => void
  onDeleteQuestion: (q: QuestionDoc) => void
  onCreateQuestion: (chapterId: string, moduleId: string, subjectId: string) => void
  onRegenerateChapter: (chapterId: string, subjectId: string, moduleId: string) => void
  isRegenerating: boolean
}

/* ── Question card ───────────────────────────────────────── */

function QuestionCard({
  question,
  onEdit,
  onDelete,
}: {
  question: QuestionDoc
  onEdit: () => void
  onDelete: () => void
}) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="rounded-xl bg-dark-elevated border border-dark-border p-3 space-y-2 group">
      <div className="flex items-start gap-2">
        <button
          onClick={() => setExpanded(!expanded)}
          className="mt-0.5 shrink-0 text-surface-500"
          aria-expanded={expanded}
          aria-label="Toggle details"
        >
          <ChevronIcon open={expanded} />
        </button>
        <div className="flex-1 min-w-0">
          <p className="text-sm text-surface-100 leading-relaxed line-clamp-2">{question.text}</p>
          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${TYPE_BADGE_COLORS[question.type]}`}>
              {TYPE_LABELS[question.type]}
            </span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${DIFF_BADGE[question.difficulty]}`}>
              {question.difficulty}
            </span>
            <span className="text-[10px] text-surface-500">{question.marksWeight}m</span>
            {question.sourcePageRef && (
              <span className="flex items-center gap-0.5 text-[10px] text-surface-500">
                <PageIcon />
                {question.sourcePageRef}
              </span>
            )}
          </div>
        </div>
        <div className="flex gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            onClick={onEdit}
            className="p-1.5 rounded-md hover:bg-dark-card text-surface-400 hover:text-surface-200 min-w-[32px] min-h-[32px] flex items-center justify-center"
            aria-label="Edit question"
          >
            <PencilIcon />
          </button>
          <button
            onClick={onDelete}
            className="p-1.5 rounded-md hover:bg-dark-card text-surface-400 hover:text-accent-400 min-w-[32px] min-h-[32px] flex items-center justify-center"
            aria-label="Delete question"
          >
            <TrashIcon />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="ml-6 space-y-2 text-xs border-t border-dark-border pt-2">
          <div>
            <span className="text-surface-500">Expected Answer:</span>
            <p className="text-surface-300 mt-0.5 whitespace-pre-wrap">{question.expectedAnswer}</p>
          </div>
          {question.requiredKeywords.length > 0 && (
            <div>
              <span className="text-surface-500">Keywords:</span>
              <div className="flex flex-wrap gap-1 mt-0.5">
                {question.requiredKeywords.map((kw, i) => (
                  <span key={i} className="px-1.5 py-0.5 rounded bg-primary-950/50 text-primary-300 text-[10px]">{kw}</span>
                ))}
              </div>
            </div>
          )}
          {question.linkedConcepts.length > 0 && (
            <div>
              <span className="text-surface-500">Linked Concepts:</span>
              <span className="text-surface-300 ml-1">{question.linkedConcepts.join(', ')}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* ── Chapter section ─────────────────────────────────────── */

function ChapterSection({
  chapter,
  questions,
  onEditQuestion,
  onDeleteQuestion,
  onCreateQuestion,
  onRegenerateChapter,
  isRegenerating,
}: {
  chapter: ChapterDoc
  questions: QuestionDoc[]
  onEditQuestion: (q: QuestionDoc) => void
  onDeleteQuestion: (q: QuestionDoc) => void
  onCreateQuestion: () => void
  onRegenerateChapter: () => void
  isRegenerating: boolean
}) {
  const [open, setOpen] = useState(false)

  return (
    <div>
      <div className="flex items-center gap-2 pl-10 pr-3 py-2 rounded-lg hover:bg-dark-elevated group">
        <button
          onClick={() => setOpen(!open)}
          className="flex items-center gap-1.5 flex-1 min-h-[40px] text-left"
          aria-expanded={open}
        >
          <ChevronIcon open={open} />
          <span className="text-sm text-surface-200 truncate">{chapter.name}</span>
        </button>
        <span className="text-xs text-surface-500 tabular-nums shrink-0">{questions.length}q</span>
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
          <button
            onClick={onCreateQuestion}
            className="p-1.5 rounded-md hover:bg-dark-elevated text-surface-400 hover:text-primary-400 min-w-[32px] min-h-[32px] flex items-center justify-center"
            aria-label={`Add question to ${chapter.name}`}
            title="Add question"
          >
            <PlusIcon />
          </button>
          <button
            onClick={onRegenerateChapter}
            disabled={isRegenerating}
            className="p-1.5 rounded-md hover:bg-dark-elevated text-surface-400 hover:text-accent-400 min-w-[32px] min-h-[32px] flex items-center justify-center disabled:opacity-40"
            aria-label={`Regenerate questions for ${chapter.name}`}
            title="Regenerate questions"
          >
            <RefreshIcon />
          </button>
        </div>
      </div>

      {open && (
        <div className="ml-12 space-y-2 pb-2">
          {questions.length > 0 && <QuestionStats questions={questions} />}
          {questions.map((q) => (
            <QuestionCard
              key={q.id}
              question={q}
              onEdit={() => onEditQuestion(q)}
              onDelete={() => onDeleteQuestion(q)}
            />
          ))}
          {questions.length === 0 && (
            <p className="py-3 text-xs text-surface-500 italic">No questions yet</p>
          )}
        </div>
      )}
    </div>
  )
}

/* ── Module section ──────────────────────────────────────── */

function ModuleSection({
  mod,
  chapters,
  questions,
  onEditQuestion,
  onDeleteQuestion,
  onCreateQuestion,
  onRegenerateChapter,
  isRegenerating,
}: {
  mod: ModuleDoc
  chapters: ChapterDoc[]
  questions: QuestionDoc[]
  onEditQuestion: (q: QuestionDoc) => void
  onDeleteQuestion: (q: QuestionDoc) => void
  onCreateQuestion: (chapterId: string, moduleId: string, subjectId: string) => void
  onRegenerateChapter: (chapterId: string, subjectId: string, moduleId: string) => void
  isRegenerating: boolean
}) {
  const [open, setOpen] = useState(false)
  const sorted = [...chapters].sort((a, b) => a.order - b.order)
  const modQuestions = questions.filter((q) => q.moduleId === mod.id)

  return (
    <div>
      <div className="flex items-center gap-2 pl-5 pr-3 py-2 rounded-lg hover:bg-dark-elevated">
        <button
          onClick={() => setOpen(!open)}
          className="flex items-center gap-1.5 flex-1 min-h-[40px] text-left"
          aria-expanded={open}
        >
          <ChevronIcon open={open} />
          <span className="text-sm font-medium text-surface-100 truncate">{mod.name}</span>
        </button>
        <span className="text-xs text-surface-500 tabular-nums shrink-0">{modQuestions.length}q</span>
      </div>

      {open && (
        <div className="ml-2 border-l border-dark-border space-y-0.5 pb-1">
          {sorted.map((ch) => (
            <ChapterSection
              key={ch.id}
              chapter={ch}
              questions={questions.filter((q) => q.chapterId === ch.id)}
              onEditQuestion={onEditQuestion}
              onDeleteQuestion={onDeleteQuestion}
              onCreateQuestion={() => onCreateQuestion(ch.id, mod.id, mod.subjectId)}
              onRegenerateChapter={() => onRegenerateChapter(ch.id, mod.subjectId, mod.id)}
              isRegenerating={isRegenerating}
            />
          ))}
          {sorted.length === 0 && (
            <p className="pl-12 py-2 text-xs text-surface-500 italic">No chapters</p>
          )}
        </div>
      )}
    </div>
  )
}

/* ── Main QuestionList ───────────────────────────────────── */

export default function QuestionList({
  subjects,
  modules,
  chapters,
  questions,
  onEditQuestion,
  onDeleteQuestion,
  onCreateQuestion,
  onRegenerateChapter,
  isRegenerating,
}: QuestionListProps) {
  const [filterType, setFilterType] = useState<string>('')
  const [filterDifficulty, setFilterDifficulty] = useState<string>('')
  const [filterMarks, setFilterMarks] = useState<string>('')

  const sorted = [...subjects].sort((a, b) => a.order - b.order)

  // Apply filters
  let filtered = questions
  if (filterType) filtered = filtered.filter((q) => q.type === filterType)
  if (filterDifficulty) filtered = filtered.filter((q) => q.difficulty === filterDifficulty)
  if (filterMarks) filtered = filtered.filter((q) => q.marksWeight === Number(filterMarks))

  const selectClass =
    'min-h-[40px] rounded-lg bg-dark-elevated border border-dark-border text-surface-200 px-3 py-1.5 text-xs focus:outline-none focus:border-primary-500'

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className={selectClass}>
          <option value="">All Types</option>
          {(Object.entries(TYPE_LABELS) as [QuestionType, string][]).map(([val, label]) => (
            <option key={val} value={val}>{label}</option>
          ))}
        </select>
        <select value={filterDifficulty} onChange={(e) => setFilterDifficulty(e.target.value)} className={selectClass}>
          <option value="">All Difficulties</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>
        <select value={filterMarks} onChange={(e) => setFilterMarks(e.target.value)} className={selectClass}>
          <option value="">All Marks</option>
          {[1, 2, 3, 4, 5].map((m) => (
            <option key={m} value={m}>{m} marks</option>
          ))}
        </select>
        {(filterType || filterDifficulty || filterMarks) && (
          <button
            onClick={() => { setFilterType(''); setFilterDifficulty(''); setFilterMarks('') }}
            className="text-xs text-primary-400 hover:text-primary-300 px-2 min-h-[40px]"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Hierarchy tree */}
      {sorted.length === 0 && (
        <div className="text-center py-12 text-surface-500">
          <p className="text-lg mb-1">No subjects yet</p>
          <p className="text-sm">Create subjects in Hierarchy Management first</p>
        </div>
      )}

      {sorted.map((subject) => {
        const subjectModules = modules.filter((m) => m.subjectId === subject.id).sort((a, b) => a.order - b.order)
        const subjectQuestions = filtered.filter((q) => q.subjectId === subject.id)

        return (
          <SubjectSection
            key={subject.id}
            subject={subject}
            modules={subjectModules}
            chapters={chapters}
            questions={subjectQuestions}
            allFiltered={filtered}
            onEditQuestion={onEditQuestion}
            onDeleteQuestion={onDeleteQuestion}
            onCreateQuestion={onCreateQuestion}
            onRegenerateChapter={onRegenerateChapter}
            isRegenerating={isRegenerating}
          />
        )
      })}
    </div>
  )
}

/* ── Subject section ─────────────────────────────────────── */

function SubjectSection({
  subject,
  modules: subjectModules,
  chapters,
  questions,
  allFiltered,
  onEditQuestion,
  onDeleteQuestion,
  onCreateQuestion,
  onRegenerateChapter,
  isRegenerating,
}: {
  subject: SubjectDoc
  modules: ModuleDoc[]
  chapters: ChapterDoc[]
  questions: QuestionDoc[]
  allFiltered: QuestionDoc[]
  onEditQuestion: (q: QuestionDoc) => void
  onDeleteQuestion: (q: QuestionDoc) => void
  onCreateQuestion: (chapterId: string, moduleId: string, subjectId: string) => void
  onRegenerateChapter: (chapterId: string, subjectId: string, moduleId: string) => void
  isRegenerating: boolean
}) {
  const [open, setOpen] = useState(false)

  return (
    <div className="rounded-2xl bg-dark-card border border-dark-border overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 hover:bg-dark-elevated">
        <button
          onClick={() => setOpen(!open)}
          className="flex items-center gap-2 flex-1 min-h-[48px] text-left"
          aria-expanded={open}
        >
          <ChevronIcon open={open} />
          <span className="font-heading text-base font-semibold text-surface-100 truncate">{subject.name}</span>
        </button>
        <span className="text-xs text-surface-500 tabular-nums shrink-0">{questions.length}q</span>
      </div>

      {open && (
        <div className="border-t border-dark-border px-2 py-2 space-y-0.5">
          {subjectModules.map((mod) => (
            <ModuleSection
              key={mod.id}
              mod={mod}
              chapters={chapters.filter((c) => c.moduleId === mod.id)}
              questions={allFiltered.filter((q) => q.moduleId === mod.id)}
              onEditQuestion={onEditQuestion}
              onDeleteQuestion={onDeleteQuestion}
              onCreateQuestion={onCreateQuestion}
              onRegenerateChapter={onRegenerateChapter}
              isRegenerating={isRegenerating}
            />
          ))}
          {subjectModules.length === 0 && (
            <p className="pl-6 py-3 text-sm text-surface-500 italic">No modules</p>
          )}
        </div>
      )}
    </div>
  )
}
