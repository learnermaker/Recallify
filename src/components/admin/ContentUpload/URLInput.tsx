import { useState, useCallback } from 'react'
import type { SubjectDoc, ModuleDoc, ChapterDoc } from '@/types'

interface URLInputProps {
  subjects: SubjectDoc[]
  modules: ModuleDoc[]
  chapters: ChapterDoc[]
  onSubmit: (url: string, subjectId: string, moduleId: string, chapterId: string, crawlSublinks: boolean) => void
  onSmartImport: (url: string, crawlSublinks: boolean) => void
  isProcessing: boolean
}

export default function URLInput({
  subjects,
  modules,
  chapters,
  onSubmit,
  onSmartImport,
  isProcessing,
}: URLInputProps) {
  const [url, setUrl] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const [moduleId, setModuleId] = useState('')
  const [chapterId, setChapterId] = useState('')
  const [crawlSublinks, setCrawlSublinks] = useState(true)
  const [smartMode, setSmartMode] = useState(true)

  const filteredModules = modules.filter((m) => m.subjectId === subjectId)
  const filteredChapters = chapters.filter((c) => c.moduleId === moduleId)

  const isValidUrl = useCallback((value: string) => {
    try {
      new URL(value)
      return true
    } catch {
      return false
    }
  }, [])

  const canSubmitManual = url && isValidUrl(url) && subjectId && moduleId && chapterId && !isProcessing
  const canSubmitSmart = url && isValidUrl(url) && !isProcessing

  const handleSubmit = () => {
    if (smartMode) {
      if (!canSubmitSmart) return
      onSmartImport(url, crawlSublinks)
    } else {
      if (!canSubmitManual) return
      onSubmit(url, subjectId, moduleId, chapterId, crawlSublinks)
    }
  }

  return (
    <div className="space-y-5">
      {/* URL input */}
      <div>
        <label className="block text-sm text-surface-400 mb-1">Website URL</label>
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://byjus.com/icse-solutions/..."
          className="w-full min-h-[48px] rounded-xl bg-dark-elevated border border-dark-border text-surface-100 px-4 py-3 text-sm focus:outline-none focus:border-primary-500 placeholder:text-surface-600"
          disabled={isProcessing}
        />
        {url && !isValidUrl(url) && (
          <p className="text-red-400 text-xs mt-1">Please enter a valid URL</p>
        )}
      </div>

      {/* Smart vs Manual toggle */}
      <div className="flex gap-1 p-1 bg-dark-card rounded-xl w-fit border border-dark-border">
        <button
          type="button"
          onClick={() => setSmartMode(true)}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors min-h-[36px] ${
            smartMode
              ? 'bg-primary-600 text-white'
              : 'text-surface-400 hover:text-surface-200'
          }`}
          disabled={isProcessing}
        >
          ✨ Smart Import
        </button>
        <button
          type="button"
          onClick={() => setSmartMode(false)}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors min-h-[36px] ${
            !smartMode
              ? 'bg-primary-600 text-white'
              : 'text-surface-400 hover:text-surface-200'
          }`}
          disabled={isProcessing}
        >
          Manual Tagging
        </button>
      </div>

      {smartMode ? (
        <div className="rounded-xl bg-dark-card border border-dark-border p-4">
          <p className="text-sm text-surface-300">
            AI will automatically detect the subject, modules, and chapters from the website content and create the hierarchy for you.
          </p>
          <p className="text-xs text-surface-500 mt-2">
            Auto-created entries will be tagged with an <span className="inline-block px-1.5 py-0.5 rounded bg-accent-600/20 text-accent-400 text-xs">auto</span> badge so you can tell them apart.
          </p>
        </div>
      ) : (
        /* Manual tagging selectors */
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block">
            <span className="text-sm text-surface-400 mb-1 block">Subject</span>
            <select
              value={subjectId}
              onChange={(e) => {
                setSubjectId(e.target.value)
                setModuleId('')
                setChapterId('')
              }}
              className="w-full min-h-[48px] rounded-xl bg-dark-elevated border border-dark-border text-surface-100 px-3 py-2 text-sm focus:outline-none focus:border-primary-500"
            >
              <option value="">Select subject</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-sm text-surface-400 mb-1 block">Module</span>
            <select
              value={moduleId}
              onChange={(e) => {
                setModuleId(e.target.value)
                setChapterId('')
              }}
              disabled={!subjectId}
              className="w-full min-h-[48px] rounded-xl bg-dark-elevated border border-dark-border text-surface-100 px-3 py-2 text-sm focus:outline-none focus:border-primary-500 disabled:opacity-40"
            >
              <option value="">Select module</option>
              {filteredModules.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-sm text-surface-400 mb-1 block">Chapter</span>
            <select
              value={chapterId}
              onChange={(e) => setChapterId(e.target.value)}
              disabled={!moduleId}
              className="w-full min-h-[48px] rounded-xl bg-dark-elevated border border-dark-border text-surface-100 px-3 py-2 text-sm focus:outline-none focus:border-primary-500 disabled:opacity-40"
            >
              <option value="">Select chapter</option>
              {filteredChapters.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
        </div>
      )}

      {/* Crawl sublinks toggle */}
      <label className="flex items-center gap-3 cursor-pointer">
        <input
          type="checkbox"
          checked={crawlSublinks}
          onChange={(e) => setCrawlSublinks(e.target.checked)}
          className="w-5 h-5 rounded bg-dark-elevated border-dark-border text-primary-500 focus:ring-primary-500"
          disabled={isProcessing}
        />
        <span className="text-sm text-surface-300">
          Also crawl linked pages on the same site
        </span>
      </label>

      {/* Submit button */}
      <button
        type="button"
        onClick={handleSubmit}
        disabled={smartMode ? !canSubmitSmart : !canSubmitManual}
        className="w-full min-h-[48px] rounded-xl bg-primary-600 hover:bg-primary-500 text-white font-medium text-sm transition-colors duration-200 disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {isProcessing
          ? 'Processing…'
          : smartMode
            ? '✨ Smart Import & Extract'
            : 'Fetch & Extract Content'}
      </button>
    </div>
  )
}
