import { useState, useEffect } from 'react'
import type { QuestionDoc, QuestionType } from '@/types'

const QUESTION_TYPES: { value: QuestionType; label: string }[] = [
  { value: 'short-answer-definition', label: 'Short Answer / Definition' },
  { value: 'keyword-recall', label: 'Keyword Recall' },
  { value: 'step-wise-process', label: 'Step-wise Process' },
  { value: 'mcq', label: 'MCQ' },
  { value: 'fill-in-blank', label: 'Fill in the Blank' },
  { value: 'long-answer', label: 'Long Answer' },
]

const DIFFICULTIES: { value: QuestionDoc['difficulty']; label: string }[] = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
]

export interface QuestionEditorProps {
  /** null = create mode */
  question: QuestionDoc | null
  chapterId: string
  moduleId: string
  subjectId: string
  onSave: (data: Omit<QuestionDoc, 'id' | 'createdAt' | 'updatedAt'>) => void
  onCancel: () => void
  isSaving: boolean
}

export default function QuestionEditor({
  question,
  chapterId,
  moduleId,
  subjectId,
  onSave,
  onCancel,
  isSaving,
}: QuestionEditorProps) {
  const [text, setText] = useState('')
  const [type, setType] = useState<QuestionType>('short-answer-definition')
  const [expectedAnswer, setExpectedAnswer] = useState('')
  const [keywords, setKeywords] = useState('')
  const [difficulty, setDifficulty] = useState<QuestionDoc['difficulty']>('medium')
  const [marksWeight, setMarksWeight] = useState(2)
  const [sourcePageRef, setSourcePageRef] = useState('')
  const [linkedConcepts, setLinkedConcepts] = useState('')

  useEffect(() => {
    if (question) {
      setText(question.text)
      setType(question.type)
      setExpectedAnswer(question.expectedAnswer)
      setKeywords(question.requiredKeywords.join(', '))
      setDifficulty(question.difficulty)
      setMarksWeight(question.marksWeight)
      setSourcePageRef(question.sourcePageRef)
      setLinkedConcepts(question.linkedConcepts.join(', '))
    }
  }, [question])

  const isEdit = question !== null
  const canSave = text.trim().length > 0 && expectedAnswer.trim().length > 0 && !isSaving

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSave) return
    onSave({
      chapterId,
      moduleId,
      subjectId,
      text: text.trim(),
      type,
      expectedAnswer: expectedAnswer.trim(),
      requiredKeywords: keywords.split(',').map((k) => k.trim()).filter(Boolean),
      difficulty,
      marksWeight,
      sourcePageRef: sourcePageRef.trim(),
      linkedConcepts: linkedConcepts.split(',').map((c) => c.trim()).filter(Boolean),
    })
  }

  const inputClass =
    'w-full min-h-[48px] rounded-xl bg-dark-elevated border border-dark-border text-surface-100 px-4 py-2 text-sm focus:outline-none focus:border-primary-500 placeholder:text-surface-600'
  const labelClass = 'text-sm text-surface-400 mb-1 block'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" onClick={onCancel}>
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-dark-card border border-dark-border rounded-2xl p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={isEdit ? 'Edit question' : 'Create question'}
      >
        <h3 className="font-heading text-lg font-semibold text-surface-100">
          {isEdit ? 'Edit Question' : 'Create Question'}
        </h3>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block">
            <span className={labelClass}>Question Text *</span>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Enter the question…"
              rows={3}
              autoFocus
              className={`${inputClass} min-h-[80px] resize-y`}
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className={labelClass}>Type</span>
              <select value={type} onChange={(e) => setType(e.target.value as QuestionType)} className={inputClass}>
                {QUESTION_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className={labelClass}>Difficulty</span>
              <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as QuestionDoc['difficulty'])} className={inputClass}>
                {DIFFICULTIES.map((d) => (
                  <option key={d.value} value={d.value}>{d.label}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="block">
            <span className={labelClass}>Expected Answer *</span>
            <textarea
              value={expectedAnswer}
              onChange={(e) => setExpectedAnswer(e.target.value)}
              placeholder="The expected answer…"
              rows={3}
              className={`${inputClass} min-h-[80px] resize-y`}
            />
          </label>

          <label className="block">
            <span className={labelClass}>Required Keywords (comma-separated)</span>
            <input
              type="text"
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="keyword1, keyword2, …"
              className={inputClass}
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className={labelClass}>Marks Weight</span>
              <input
                type="number"
                min={1}
                max={10}
                value={marksWeight}
                onChange={(e) => setMarksWeight(Number(e.target.value))}
                className={inputClass}
              />
            </label>

            <label className="block">
              <span className={labelClass}>Source Page Ref</span>
              <input
                type="text"
                value={sourcePageRef}
                onChange={(e) => setSourcePageRef(e.target.value)}
                placeholder="e.g. page 12"
                className={inputClass}
              />
            </label>
          </div>

          <label className="block">
            <span className={labelClass}>Linked Concepts (comma-separated)</span>
            <input
              type="text"
              value={linkedConcepts}
              onChange={(e) => setLinkedConcepts(e.target.value)}
              placeholder="concept1, concept2, …"
              className={inputClass}
            />
          </label>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 min-h-[48px] rounded-xl border border-dark-border text-surface-300 hover:bg-dark-elevated text-sm font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSave}
              className="flex-1 min-h-[48px] rounded-xl bg-primary-600 hover:bg-primary-500 text-white text-sm font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isSaving ? 'Saving…' : isEdit ? 'Update' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
