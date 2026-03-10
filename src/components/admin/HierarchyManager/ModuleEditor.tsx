import { useState, useEffect } from 'react'
import type { ModuleDoc } from '@/types'

export interface ModuleEditorProps {
  /** null = create mode, ModuleDoc = edit mode */
  module: ModuleDoc | null
  subjectId: string
  onSave: (name: string) => void
  onCancel: () => void
  isSaving: boolean
}

export default function ModuleEditor({
  module: mod,
  subjectId: _subjectId,
  onSave,
  onCancel,
  isSaving,
}: ModuleEditorProps) {
  const [name, setName] = useState(mod?.name ?? '')

  useEffect(() => {
    setName(mod?.name ?? '')
  }, [mod])

  const isEdit = mod !== null
  const canSave = name.trim().length > 0 && !isSaving

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (canSave) onSave(name.trim())
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" onClick={onCancel}>
      <div
        className="w-full max-w-md bg-dark-card border border-dark-border rounded-2xl p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={isEdit ? 'Edit module' : 'Add module'}
      >
        <h3 className="font-heading text-lg font-semibold text-surface-100">
          {isEdit ? 'Edit Module' : 'Add Module'}
        </h3>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block">
            <span className="text-sm text-surface-400 mb-1 block">Module Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Algebra"
              autoFocus
              className="w-full min-h-[48px] rounded-xl bg-dark-elevated border border-dark-border text-surface-100 px-4 py-2 text-sm focus:outline-none focus:border-primary-500 placeholder:text-surface-600"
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
