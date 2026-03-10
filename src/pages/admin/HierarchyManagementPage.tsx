import { useState, useEffect, useCallback } from 'react'
import type { SubjectDoc, ModuleDoc, ChapterDoc } from '@/types'
import { subjects as subjectsSvc, modules as modulesSvc, chapters as chaptersSvc } from '@/services/firestore'
import SubjectTree from '@/components/admin/HierarchyManager/SubjectTree'
import SubjectEditor from '@/components/admin/HierarchyManager/SubjectEditor'
import ModuleEditor from '@/components/admin/HierarchyManager/ModuleEditor'
import ChapterEditor from '@/components/admin/HierarchyManager/ChapterEditor'
import ConfirmDialog from '@/components/admin/HierarchyManager/ConfirmDialog'

/* ── Modal state types ───────────────────────────────────── */

type Modal =
  | { kind: 'none' }
  | { kind: 'add-subject' }
  | { kind: 'edit-subject'; subject: SubjectDoc }
  | { kind: 'add-module'; subjectId: string }
  | { kind: 'edit-module'; module: ModuleDoc }
  | { kind: 'add-chapter'; moduleId: string; subjectId: string }
  | { kind: 'edit-chapter'; chapter: ChapterDoc }
  | { kind: 'delete-subject'; subject: SubjectDoc }
  | { kind: 'delete-module'; module: ModuleDoc }
  | { kind: 'delete-chapter'; chapter: ChapterDoc }

export default function HierarchyManagementPage() {
  const [allSubjects, setAllSubjects] = useState<SubjectDoc[]>([])
  const [allModules, setAllModules] = useState<ModuleDoc[]>([])
  const [allChapters, setAllChapters] = useState<ChapterDoc[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [modal, setModal] = useState<Modal>({ kind: 'none' })

  /* ── Load data ─────────────────────────────────────────── */

  const loadData = useCallback(async () => {
    try {
      const [s, m, c] = await Promise.all([
        subjectsSvc.getAll(),
        modulesSvc.getAll(),
        chaptersSvc.getAll(),
      ])
      setAllSubjects(s)
      setAllModules(m)
      setAllChapters(c)
    } catch (err) {
      console.error('Failed to load hierarchy data', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadData() }, [loadData])

  const close = () => setModal({ kind: 'none' })

  /* ── Subject CRUD ──────────────────────────────────────── */

  const handleSaveSubject = async (name: string) => {
    setSaving(true)
    try {
      if (modal.kind === 'edit-subject') {
        await subjectsSvc.update(modal.subject.id, { name })
      } else {
        await subjectsSvc.create({ name, order: allSubjects.length, readinessPercentage: 0, source: 'manual' })
      }
      await loadData()
      close()
    } catch (err) {
      console.error('Failed to save subject', err)
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteSubject = async () => {
    if (modal.kind !== 'delete-subject') return
    setSaving(true)
    try {
      // Cascade: delete all chapters in modules of this subject, then modules, then subject
      const mods = allModules.filter((m) => m.subjectId === modal.subject.id)
      for (const mod of mods) {
        const chs = allChapters.filter((c) => c.moduleId === mod.id)
        for (const ch of chs) await chaptersSvc.remove(ch.id)
        await modulesSvc.remove(mod.id)
      }
      await subjectsSvc.remove(modal.subject.id)
      await loadData()
      close()
    } catch (err) {
      console.error('Failed to delete subject', err)
    } finally {
      setSaving(false)
    }
  }

  /* ── Module CRUD ───────────────────────────────────────── */

  const handleSaveModule = async (name: string) => {
    setSaving(true)
    try {
      if (modal.kind === 'edit-module') {
        await modulesSvc.update(modal.module.id, { name })
      } else if (modal.kind === 'add-module') {
        const existing = allModules.filter((m) => m.subjectId === modal.subjectId)
        await modulesSvc.create({
          name,
          subjectId: modal.subjectId,
          order: existing.length,
          readinessPercentage: 0,
          source: 'manual',
        })
      }
      await loadData()
      close()
    } catch (err) {
      console.error('Failed to save module', err)
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteModule = async () => {
    if (modal.kind !== 'delete-module') return
    setSaving(true)
    try {
      // Cascade: delete all chapters in this module, then the module
      const chs = allChapters.filter((c) => c.moduleId === modal.module.id)
      for (const ch of chs) await chaptersSvc.remove(ch.id)
      await modulesSvc.remove(modal.module.id)
      await loadData()
      close()
    } catch (err) {
      console.error('Failed to delete module', err)
    } finally {
      setSaving(false)
    }
  }

  /* ── Chapter CRUD ──────────────────────────────────────── */

  const handleSaveChapter = async (name: string) => {
    setSaving(true)
    try {
      if (modal.kind === 'edit-chapter') {
        await chaptersSvc.update(modal.chapter.id, { name })
      } else if (modal.kind === 'add-chapter') {
        const existing = allChapters.filter((c) => c.moduleId === modal.moduleId)
        await chaptersSvc.create({
          name,
          moduleId: modal.moduleId,
          subjectId: modal.subjectId,
          order: existing.length,
          status: 'not-uploaded',
          readinessPercentage: 0,
          source: 'manual',
        })
      }
      await loadData()
      close()
    } catch (err) {
      console.error('Failed to save chapter', err)
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteChapter = async () => {
    if (modal.kind !== 'delete-chapter') return
    setSaving(true)
    try {
      await chaptersSvc.remove(modal.chapter.id)
      await loadData()
      close()
    } catch (err) {
      console.error('Failed to delete chapter', err)
    } finally {
      setSaving(false)
    }
  }

  /* ── Reorder handlers ──────────────────────────────────── */

  const handleReorderModules = async (subjectId: string, orderedIds: string[]) => {
    // Optimistic update
    setAllModules((prev) =>
      prev.map((m) => {
        if (m.subjectId !== subjectId) return m
        const idx = orderedIds.indexOf(m.id)
        return idx >= 0 ? { ...m, order: idx } : m
      })
    )
    try {
      await Promise.all(orderedIds.map((id, i) => modulesSvc.update(id, { order: i })))
    } catch (err) {
      console.error('Failed to reorder modules', err)
      await loadData()
    }
  }

  const handleReorderChapters = async (moduleId: string, orderedIds: string[]) => {
    setAllChapters((prev) =>
      prev.map((c) => {
        if (c.moduleId !== moduleId) return c
        const idx = orderedIds.indexOf(c.id)
        return idx >= 0 ? { ...c, order: idx } : c
      })
    )
    try {
      await Promise.all(orderedIds.map((id, i) => chaptersSvc.update(id, { order: i })))
    } catch (err) {
      console.error('Failed to reorder chapters', err)
      await loadData()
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
      <SubjectTree
        subjects={allSubjects}
        modules={allModules}
        chapters={allChapters}
        onAddSubject={() => setModal({ kind: 'add-subject' })}
        onEditSubject={(s) => setModal({ kind: 'edit-subject', subject: s })}
        onDeleteSubject={(s) => setModal({ kind: 'delete-subject', subject: s })}
        onAddModule={(subjectId) => setModal({ kind: 'add-module', subjectId })}
        onEditModule={(m) => setModal({ kind: 'edit-module', module: m })}
        onDeleteModule={(m) => setModal({ kind: 'delete-module', module: m })}
        onAddChapter={(moduleId, subjectId) => setModal({ kind: 'add-chapter', moduleId, subjectId })}
        onEditChapter={(c) => setModal({ kind: 'edit-chapter', chapter: c })}
        onDeleteChapter={(c) => setModal({ kind: 'delete-chapter', chapter: c })}
        onReorderModules={handleReorderModules}
        onReorderChapters={handleReorderChapters}
      />

      {/* Subject editor modal */}
      {(modal.kind === 'add-subject' || modal.kind === 'edit-subject') && (
        <SubjectEditor
          subject={modal.kind === 'edit-subject' ? modal.subject : null}
          onSave={handleSaveSubject}
          onCancel={close}
          isSaving={saving}
        />
      )}

      {/* Module editor modal */}
      {(modal.kind === 'add-module' || modal.kind === 'edit-module') && (
        <ModuleEditor
          module={modal.kind === 'edit-module' ? modal.module : null}
          subjectId={modal.kind === 'add-module' ? modal.subjectId : modal.module.subjectId}
          onSave={handleSaveModule}
          onCancel={close}
          isSaving={saving}
        />
      )}

      {/* Chapter editor modal */}
      {(modal.kind === 'add-chapter' || modal.kind === 'edit-chapter') && (
        <ChapterEditor
          chapter={modal.kind === 'edit-chapter' ? modal.chapter : null}
          moduleId={modal.kind === 'add-chapter' ? modal.moduleId : modal.chapter.moduleId}
          subjectId={modal.kind === 'add-chapter' ? modal.subjectId : modal.chapter.subjectId}
          onSave={handleSaveChapter}
          onCancel={close}
          isSaving={saving}
        />
      )}

      {/* Delete confirmations */}
      {modal.kind === 'delete-subject' && (
        <ConfirmDialog
          title="Delete Subject"
          message={`Delete "${modal.subject.name}" and all its modules and chapters? This cannot be undone.`}
          onConfirm={handleDeleteSubject}
          onCancel={close}
          isProcessing={saving}
        />
      )}

      {modal.kind === 'delete-module' && (
        <ConfirmDialog
          title="Delete Module"
          message={`Delete "${modal.module.name}" and all its chapters? This cannot be undone.`}
          onConfirm={handleDeleteModule}
          onCancel={close}
          isProcessing={saving}
        />
      )}

      {modal.kind === 'delete-chapter' && (
        <ConfirmDialog
          title="Delete Chapter"
          message={`Delete "${modal.chapter.name}"? This cannot be undone.`}
          onConfirm={handleDeleteChapter}
          onCancel={close}
          isProcessing={saving}
        />
      )}
    </>
  )
}
