import { useState, useEffect, useCallback } from 'react'
import type { SubjectDoc, ModuleDoc, ChapterDoc, QuestionDoc } from '@/types'
import { subjects as subjectsSvc, modules as modulesSvc, chapters as chaptersSvc, questions as questionsSvc } from '@/services/firestore'
import { regenerateForChapter } from '@/services/questionGenerator'
import QuestionList from '@/components/admin/QuestionBank/QuestionList'
import QuestionEditor from '@/components/admin/QuestionBank/QuestionEditor'
import ConfirmDialog from '@/components/admin/HierarchyManager/ConfirmDialog'

type Modal =
  | { kind: 'none' }
  | { kind: 'create'; chapterId: string; moduleId: string; subjectId: string }
  | { kind: 'edit'; question: QuestionDoc }
  | { kind: 'delete'; question: QuestionDoc }

export default function QuestionBankPage() {
  const [allSubjects, setAllSubjects] = useState<SubjectDoc[]>([])
  const [allModules, setAllModules] = useState<ModuleDoc[]>([])
  const [allChapters, setAllChapters] = useState<ChapterDoc[]>([])
  const [allQuestions, setAllQuestions] = useState<QuestionDoc[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [isRegenerating, setIsRegenerating] = useState(false)
  const [modal, setModal] = useState<Modal>({ kind: 'none' })

  const loadData = useCallback(async () => {
    try {
      const [s, m, c, q] = await Promise.all([
        subjectsSvc.getAll(),
        modulesSvc.getAll(),
        chaptersSvc.getAll(),
        questionsSvc.getAll(),
      ])
      setAllSubjects(s)
      setAllModules(m)
      setAllChapters(c)
      setAllQuestions(q)
    } catch (err) {
      console.error('[QuestionBank] Failed to load data:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadData() }, [loadData])

  const close = () => setModal({ kind: 'none' })

  /* ── Create / Edit ─────────────────────────────────────── */

  const handleSaveQuestion = async (data: Omit<QuestionDoc, 'id' | 'createdAt' | 'updatedAt'>) => {
    setSaving(true)
    try {
      if (modal.kind === 'edit') {
        await questionsSvc.update(modal.question.id, data)
      } else {
        await questionsSvc.create(data)
      }
      await loadData()
      close()
    } catch (err) {
      console.error('[QuestionBank] Failed to save question:', err)
    } finally {
      setSaving(false)
    }
  }

  /* ── Delete ────────────────────────────────────────────── */

  const handleDeleteQuestion = async () => {
    if (modal.kind !== 'delete') return
    setSaving(true)
    try {
      await questionsSvc.remove(modal.question.id)
      await loadData()
      close()
    } catch (err) {
      console.error('[QuestionBank] Failed to delete question:', err)
    } finally {
      setSaving(false)
    }
  }

  /* ── Regenerate ────────────────────────────────────────── */

  const handleRegenerateChapter = async (chapterId: string, subjectId: string, moduleId: string) => {
    setIsRegenerating(true)
    try {
      // Delete existing questions for this chapter
      const existing = allQuestions.filter((q) => q.chapterId === chapterId)
      for (const q of existing) {
        await questionsSvc.remove(q.id)
      }

      // Regenerate
      const newQuestions = await regenerateForChapter(chapterId, subjectId, moduleId)

      // Store new questions
      for (const q of newQuestions) {
        await questionsSvc.create({
          chapterId,
          moduleId,
          subjectId,
          text: q.text,
          type: q.type,
          expectedAnswer: q.expectedAnswer,
          requiredKeywords: q.requiredKeywords,
          difficulty: q.difficulty,
          marksWeight: q.marksWeight,
          sourcePageRef: q.sourcePageRef,
          linkedConcepts: q.linkedConcepts,
        })
      }

      await loadData()
    } catch (err) {
      console.error('[QuestionBank] Failed to regenerate questions:', err)
    } finally {
      setIsRegenerating(false)
    }
  }

  /* ── Render ────────────────────────────────────────────── */

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-8 h-8 border-2 border-primary-400 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <>
      <div className="space-y-6">
        <div>
          <h2 className="font-heading text-2xl font-semibold text-surface-100">
            Question Bank
          </h2>
          <p className="text-surface-400 text-sm mt-1">
            Review, edit, and manage generated questions organized by curriculum hierarchy.
          </p>
        </div>

        <QuestionList
          subjects={allSubjects}
          modules={allModules}
          chapters={allChapters}
          questions={allQuestions}
          onEditQuestion={(q) => setModal({ kind: 'edit', question: q })}
          onDeleteQuestion={(q) => setModal({ kind: 'delete', question: q })}
          onCreateQuestion={(chapterId, moduleId, subjectId) =>
            setModal({ kind: 'create', chapterId, moduleId, subjectId })
          }
          onRegenerateChapter={handleRegenerateChapter}
          isRegenerating={isRegenerating}
        />
      </div>

      {/* Question editor modal */}
      {(modal.kind === 'create' || modal.kind === 'edit') && (
        <QuestionEditor
          question={modal.kind === 'edit' ? modal.question : null}
          chapterId={modal.kind === 'create' ? modal.chapterId : modal.question.chapterId}
          moduleId={modal.kind === 'create' ? modal.moduleId : modal.question.moduleId}
          subjectId={modal.kind === 'create' ? modal.subjectId : modal.question.subjectId}
          onSave={handleSaveQuestion}
          onCancel={close}
          isSaving={saving}
        />
      )}

      {/* Delete confirmation */}
      {modal.kind === 'delete' && (
        <ConfirmDialog
          title="Delete Question"
          message={`Delete this question? "${modal.question.text.slice(0, 80)}${modal.question.text.length > 80 ? '…' : ''}" This cannot be undone.`}
          onConfirm={handleDeleteQuestion}
          onCancel={close}
          isProcessing={saving}
        />
      )}
    </>
  )
}
