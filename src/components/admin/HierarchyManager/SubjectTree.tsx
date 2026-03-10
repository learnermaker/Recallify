import { useState, type DragEvent } from 'react'
import type { SubjectDoc, ModuleDoc, ChapterDoc } from '@/types'

/* ── Status helpers ─────────────────────────────────────── */

function statusLabel(ch: ChapterDoc) {
  switch (ch.status) {
    case 'ready':
      return 'Ready'
    case 'processing':
      return 'Processing'
    case 'failed':
      return 'Failed'
    default:
      return 'Not Uploaded'
  }
}

function statusColor(ch: ChapterDoc) {
  switch (ch.status) {
    case 'ready':
      return 'bg-success-600/20 text-success-400'
    case 'processing':
      return 'bg-accent-600/20 text-accent-400'
    case 'failed':
      return 'bg-warning-600/20 text-warning-400'
    default:
      return 'bg-surface-700/40 text-surface-400'
  }
}

function readinessBadge(pct: number) {
  if (pct >= 85) return 'text-success-400'
  if (pct >= 50) return 'text-accent-400'
  return 'text-surface-400'
}

function SourceBadge({ source }: { source: 'manual' | 'auto' }) {
  if (source !== 'auto') return null
  return (
    <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-medium bg-accent-600/20 text-accent-400 shrink-0">
      auto
    </span>
  )
}

/* ── Icons (inline SVGs to avoid extra deps) ────────────── */

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={2}
      stroke="currentColor"
      className={`w-4 h-4 transition-transform duration-200 ${open ? 'rotate-90' : ''}`}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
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

function GripIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4 text-surface-600">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
    </svg>
  )
}

/* ── Props ───────────────────────────────────────────────── */

export interface SubjectTreeProps {
  subjects: SubjectDoc[]
  modules: ModuleDoc[]
  chapters: ChapterDoc[]
  onAddSubject: () => void
  onEditSubject: (s: SubjectDoc) => void
  onDeleteSubject: (s: SubjectDoc) => void
  onAddModule: (subjectId: string) => void
  onEditModule: (m: ModuleDoc) => void
  onDeleteModule: (m: ModuleDoc) => void
  onAddChapter: (moduleId: string, subjectId: string) => void
  onEditChapter: (c: ChapterDoc) => void
  onDeleteChapter: (c: ChapterDoc) => void
  onReorderModules: (subjectId: string, orderedIds: string[]) => void
  onReorderChapters: (moduleId: string, orderedIds: string[]) => void
}

/* ── Chapter row (leaf) ──────────────────────────────────── */

function ChapterRow({
  chapter,
  onEdit,
  onDelete,
  onDragStart,
  onDragOver,
  onDrop,
  isDragTarget,
}: {
  chapter: ChapterDoc
  onEdit: () => void
  onDelete: () => void
  onDragStart: (e: DragEvent) => void
  onDragOver: (e: DragEvent) => void
  onDrop: (e: DragEvent) => void
  isDragTarget: boolean
}) {
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={`flex items-center gap-2 pl-12 pr-3 py-2 rounded-lg transition-colors group ${
        isDragTarget ? 'bg-primary-950/40 border border-primary-700/50' : 'hover:bg-dark-elevated'
      }`}
    >
      <span className="cursor-grab active:cursor-grabbing touch-none" aria-label="Drag to reorder">
        <GripIcon />
      </span>
      <span className="flex-1 text-sm text-surface-200 truncate">{chapter.name}</span>
      <SourceBadge source={chapter.source} />
      <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 ${statusColor(chapter)}`}>
        {statusLabel(chapter)}
      </span>
      <span className={`text-xs font-medium tabular-nums shrink-0 ${readinessBadge(chapter.readinessPercentage)}`}>
        {chapter.readinessPercentage}%
      </span>
      <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
        <button
          onClick={onEdit}
          className="p-1.5 rounded-md hover:bg-dark-elevated text-surface-400 hover:text-surface-200 min-w-[32px] min-h-[32px] flex items-center justify-center"
          aria-label={`Edit ${chapter.name}`}
        >
          <PencilIcon />
        </button>
        <button
          onClick={onDelete}
          className="p-1.5 rounded-md hover:bg-dark-elevated text-surface-400 hover:text-accent-400 min-w-[32px] min-h-[32px] flex items-center justify-center"
          aria-label={`Delete ${chapter.name}`}
        >
          <TrashIcon />
        </button>
      </div>
    </div>
  )
}

/* ── Module branch ───────────────────────────────────────── */

function ModuleBranch({
  mod,
  chapters,
  onEditModule,
  onDeleteModule,
  onAddChapter,
  onEditChapter,
  onDeleteChapter,
  onReorderChapters,
  onDragStart,
  onDragOver,
  onDrop,
  isDragTarget,
}: {
  mod: ModuleDoc
  chapters: ChapterDoc[]
  onEditModule: () => void
  onDeleteModule: () => void
  onAddChapter: () => void
  onEditChapter: (c: ChapterDoc) => void
  onDeleteChapter: (c: ChapterDoc) => void
  onReorderChapters: (moduleId: string, orderedIds: string[]) => void
  onDragStart: (e: DragEvent) => void
  onDragOver: (e: DragEvent) => void
  onDrop: (e: DragEvent) => void
  isDragTarget: boolean
}) {
  const [open, setOpen] = useState(false)
  const [dragTargetChapterId, setDragTargetChapterId] = useState<string | null>(null)

  const sorted = [...chapters].sort((a, b) => a.order - b.order)
  const readiness = sorted.length
    ? Math.round(sorted.reduce((s, c) => s + c.readinessPercentage, 0) / sorted.length)
    : 0

  const handleChapterDragStart = (e: DragEvent, chapterId: string) => {
    e.stopPropagation()
    e.dataTransfer.setData('text/chapter-id', chapterId)
    e.dataTransfer.setData('text/module-id', mod.id)
    e.dataTransfer.effectAllowed = 'move'
  }

  const handleChapterDragOver = (e: DragEvent, chapterId: string) => {
    if (!e.dataTransfer.types.includes('text/chapter-id')) return
    e.preventDefault()
    e.stopPropagation()
    setDragTargetChapterId(chapterId)
  }

  const handleChapterDrop = (e: DragEvent, targetChapterId: string) => {
    e.preventDefault()
    e.stopPropagation()
    setDragTargetChapterId(null)
    const draggedId = e.dataTransfer.getData('text/chapter-id')
    const sourceModuleId = e.dataTransfer.getData('text/module-id')
    if (!draggedId || draggedId === targetChapterId || sourceModuleId !== mod.id) return
    const ids = sorted.map((c) => c.id)
    const fromIdx = ids.indexOf(draggedId)
    const toIdx = ids.indexOf(targetChapterId)
    if (fromIdx === -1 || toIdx === -1) return
    ids.splice(fromIdx, 1)
    ids.splice(toIdx, 0, draggedId)
    onReorderChapters(mod.id, ids)
  }

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={`rounded-xl transition-colors ${isDragTarget ? 'bg-primary-950/30' : ''}`}
    >
      <div className="flex items-center gap-2 pl-6 pr-3 py-2 rounded-lg hover:bg-dark-elevated group">
        <span className="cursor-grab active:cursor-grabbing touch-none" aria-label="Drag to reorder">
          <GripIcon />
        </span>
        <button
          onClick={() => setOpen(!open)}
          className="flex items-center gap-1.5 flex-1 min-h-[40px] text-left"
          aria-expanded={open}
        >
          <ChevronIcon open={open} />
          <span className="text-sm font-medium text-surface-100 truncate">{mod.name}</span>
          <SourceBadge source={mod.source} />
        </button>
        <span className={`text-xs font-medium tabular-nums shrink-0 ${readinessBadge(readiness)}`}>
          {readiness}%
        </span>
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
          <button
            onClick={onAddChapter}
            className="p-1.5 rounded-md hover:bg-dark-elevated text-surface-400 hover:text-primary-400 min-w-[32px] min-h-[32px] flex items-center justify-center"
            aria-label={`Add chapter to ${mod.name}`}
          >
            <PlusIcon />
          </button>
          <button
            onClick={onEditModule}
            className="p-1.5 rounded-md hover:bg-dark-elevated text-surface-400 hover:text-surface-200 min-w-[32px] min-h-[32px] flex items-center justify-center"
            aria-label={`Edit ${mod.name}`}
          >
            <PencilIcon />
          </button>
          <button
            onClick={onDeleteModule}
            className="p-1.5 rounded-md hover:bg-dark-elevated text-surface-400 hover:text-accent-400 min-w-[32px] min-h-[32px] flex items-center justify-center"
            aria-label={`Delete ${mod.name}`}
          >
            <TrashIcon />
          </button>
        </div>
      </div>

      {open && (
        <div className="ml-2 border-l border-dark-border space-y-0.5 pb-1">
          {sorted.map((ch) => (
            <ChapterRow
              key={ch.id}
              chapter={ch}
              onEdit={() => onEditChapter(ch)}
              onDelete={() => onDeleteChapter(ch)}
              onDragStart={(e) => handleChapterDragStart(e, ch.id)}
              onDragOver={(e) => handleChapterDragOver(e, ch.id)}
              onDrop={(e) => handleChapterDrop(e, ch.id)}
              isDragTarget={dragTargetChapterId === ch.id}
            />
          ))}
          {sorted.length === 0 && (
            <p className="pl-14 py-2 text-xs text-surface-500 italic">No chapters yet</p>
          )}
        </div>
      )}
    </div>
  )
}

/* ── Subject branch (top level) ──────────────────────────── */

function SubjectBranch({
  subject,
  modules: allModules,
  chapters: allChapters,
  onEditSubject,
  onDeleteSubject,
  onAddModule,
  onEditModule,
  onDeleteModule,
  onAddChapter,
  onEditChapter,
  onDeleteChapter,
  onReorderModules,
  onReorderChapters,
}: {
  subject: SubjectDoc
  modules: ModuleDoc[]
  chapters: ChapterDoc[]
  onEditSubject: () => void
  onDeleteSubject: () => void
  onAddModule: () => void
  onEditModule: (m: ModuleDoc) => void
  onDeleteModule: (m: ModuleDoc) => void
  onAddChapter: (moduleId: string, subjectId: string) => void
  onEditChapter: (c: ChapterDoc) => void
  onDeleteChapter: (c: ChapterDoc) => void
  onReorderModules: (subjectId: string, orderedIds: string[]) => void
  onReorderChapters: (moduleId: string, orderedIds: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const [dragTargetModuleId, setDragTargetModuleId] = useState<string | null>(null)

  const subjectModules = allModules
    .filter((m) => m.subjectId === subject.id)
    .sort((a, b) => a.order - b.order)

  const handleModuleDragStart = (e: DragEvent, moduleId: string) => {
    e.stopPropagation()
    e.dataTransfer.setData('text/module-reorder-id', moduleId)
    e.dataTransfer.setData('text/subject-id', subject.id)
    e.dataTransfer.effectAllowed = 'move'
  }

  const handleModuleDragOver = (e: DragEvent, moduleId: string) => {
    if (!e.dataTransfer.types.includes('text/module-reorder-id')) return
    e.preventDefault()
    e.stopPropagation()
    setDragTargetModuleId(moduleId)
  }

  const handleModuleDrop = (e: DragEvent, targetModuleId: string) => {
    e.preventDefault()
    e.stopPropagation()
    setDragTargetModuleId(null)
    const draggedId = e.dataTransfer.getData('text/module-reorder-id')
    const sourceSubjectId = e.dataTransfer.getData('text/subject-id')
    if (!draggedId || draggedId === targetModuleId || sourceSubjectId !== subject.id) return
    const ids = subjectModules.map((m) => m.id)
    const fromIdx = ids.indexOf(draggedId)
    const toIdx = ids.indexOf(targetModuleId)
    if (fromIdx === -1 || toIdx === -1) return
    ids.splice(fromIdx, 1)
    ids.splice(toIdx, 0, draggedId)
    onReorderModules(subject.id, ids)
  }

  return (
    <div className="rounded-2xl bg-dark-card border border-dark-border overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 hover:bg-dark-elevated group">
        <button
          onClick={() => setOpen(!open)}
          className="flex items-center gap-2 flex-1 min-h-[48px] text-left"
          aria-expanded={open}
        >
          <ChevronIcon open={open} />
          <span className="font-heading text-base font-semibold text-surface-100 truncate">
            {subject.name}
          </span>
          <SourceBadge source={subject.source} />
        </button>
        <span className={`text-xs font-medium tabular-nums shrink-0 ${readinessBadge(subject.readinessPercentage)}`}>
          {subject.readinessPercentage}%
        </span>
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
          <button
            onClick={onAddModule}
            className="p-2 rounded-lg hover:bg-dark-elevated text-surface-400 hover:text-primary-400 min-w-[40px] min-h-[40px] flex items-center justify-center"
            aria-label={`Add module to ${subject.name}`}
          >
            <PlusIcon />
          </button>
          <button
            onClick={onEditSubject}
            className="p-2 rounded-lg hover:bg-dark-elevated text-surface-400 hover:text-surface-200 min-w-[40px] min-h-[40px] flex items-center justify-center"
            aria-label={`Edit ${subject.name}`}
          >
            <PencilIcon />
          </button>
          <button
            onClick={onDeleteSubject}
            className="p-2 rounded-lg hover:bg-dark-elevated text-surface-400 hover:text-accent-400 min-w-[40px] min-h-[40px] flex items-center justify-center"
            aria-label={`Delete ${subject.name}`}
          >
            <TrashIcon />
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-dark-border px-2 py-2 space-y-0.5">
          {subjectModules.map((mod) => (
            <ModuleBranch
              key={mod.id}
              mod={mod}
              chapters={allChapters.filter((c) => c.moduleId === mod.id)}
              onEditModule={() => onEditModule(mod)}
              onDeleteModule={() => onDeleteModule(mod)}
              onAddChapter={() => onAddChapter(mod.id, subject.id)}
              onEditChapter={onEditChapter}
              onDeleteChapter={onDeleteChapter}
              onReorderChapters={onReorderChapters}
              onDragStart={(e) => handleModuleDragStart(e, mod.id)}
              onDragOver={(e) => handleModuleDragOver(e, mod.id)}
              onDrop={(e) => handleModuleDrop(e, mod.id)}
              isDragTarget={dragTargetModuleId === mod.id}
            />
          ))}
          {subjectModules.length === 0 && (
            <p className="pl-8 py-3 text-sm text-surface-500 italic">No modules yet</p>
          )}
        </div>
      )}
    </div>
  )
}

/* ── Main tree component ─────────────────────────────────── */

export default function SubjectTree(props: SubjectTreeProps) {
  const sorted = [...props.subjects].sort((a, b) => a.order - b.order)

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-heading text-xl font-semibold text-surface-100">Content Hierarchy</h2>
        <button
          onClick={props.onAddSubject}
          className="flex items-center gap-1.5 px-4 min-h-[48px] rounded-xl bg-primary-600 hover:bg-primary-500 text-white text-sm font-medium transition-colors"
        >
          <PlusIcon />
          Add Subject
        </button>
      </div>

      {sorted.length === 0 && (
        <div className="text-center py-12 text-surface-500">
          <p className="text-lg mb-1">No subjects yet</p>
          <p className="text-sm">Create your first subject to get started</p>
        </div>
      )}

      {sorted.map((subject) => (
        <SubjectBranch
          key={subject.id}
          subject={subject}
          modules={props.modules}
          chapters={props.chapters}
          onEditSubject={() => props.onEditSubject(subject)}
          onDeleteSubject={() => props.onDeleteSubject(subject)}
          onAddModule={() => props.onAddModule(subject.id)}
          onEditModule={props.onEditModule}
          onDeleteModule={props.onDeleteModule}
          onAddChapter={props.onAddChapter}
          onEditChapter={props.onEditChapter}
          onDeleteChapter={props.onDeleteChapter}
          onReorderModules={props.onReorderModules}
          onReorderChapters={props.onReorderChapters}
        />
      ))}
    </div>
  )
}
