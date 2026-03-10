import { useState, useRef, useCallback } from 'react'
import type { SubjectDoc, ModuleDoc, ChapterDoc } from '@/types'

interface PDFUploaderProps {
  subjects: SubjectDoc[]
  modules: ModuleDoc[]
  chapters: ChapterDoc[]
  onUpload: (file: File, subjectId: string, moduleId: string, chapterId: string) => void
  isUploading: boolean
}

export default function PDFUploader({
  subjects,
  modules,
  chapters,
  onUpload,
  isUploading,
}: PDFUploaderProps) {
  const [dragOver, setDragOver] = useState(false)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [subjectId, setSubjectId] = useState('')
  const [moduleId, setModuleId] = useState('')
  const [chapterId, setChapterId] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const filteredModules = modules.filter((m) => m.subjectId === subjectId)
  const filteredChapters = chapters.filter((c) => c.moduleId === moduleId)

  const handleFile = useCallback((file: File) => {
    if (file.type !== 'application/pdf') return
    setSelectedFile(file)
  }, [])

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setDragOver(false)
      const file = e.dataTransfer.files[0]
      if (file) handleFile(file)
    },
    [handleFile]
  )

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(true)
  }, [])

  const handleDragLeave = useCallback(() => setDragOver(false), [])

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) handleFile(file)
  }

  const canSubmit = selectedFile && subjectId && moduleId && chapterId && !isUploading

  const handleSubmit = () => {
    if (!canSubmit || !selectedFile) return
    onUpload(selectedFile, subjectId, moduleId, chapterId)
  }

  const clearFile = () => {
    setSelectedFile(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  return (
    <div className="space-y-5">
      {/* Drag-and-drop zone */}
      <div
        role="button"
        tabIndex={0}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click()
        }}
        className={`
          relative flex flex-col items-center justify-center gap-3 p-8 rounded-2xl border-2 border-dashed cursor-pointer
          transition-colors duration-200 min-h-[160px]
          ${
            dragOver
              ? 'border-primary-400 bg-primary-950/40'
              : 'border-dark-border bg-dark-card hover:border-primary-600 hover:bg-dark-elevated'
          }
        `}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf"
          onChange={handleInputChange}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          aria-label="Choose PDF file"
        />

        <svg
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth={1.5}
          stroke="currentColor"
          className="w-10 h-10 text-primary-400"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5"
          />
        </svg>

        {selectedFile ? (
          <div className="text-center">
            <p className="text-surface-100 font-medium">{selectedFile.name}</p>
            <p className="text-surface-400 text-sm mt-1">
              {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
            </p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                clearFile()
              }}
              className="mt-2 text-sm text-primary-400 hover:text-primary-300 min-h-[48px] min-w-[48px]"
            >
              Choose a different file
            </button>
          </div>
        ) : (
          <div className="text-center">
            <p className="text-surface-200 font-medium">
              Drop a PDF here or tap to browse
            </p>
            <p className="text-surface-500 text-sm mt-1">PDF files only</p>
          </div>
        )}
      </div>

      {/* Tagging selectors */}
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
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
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
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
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
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Upload button */}
      <button
        type="button"
        onClick={handleSubmit}
        disabled={!canSubmit}
        className="w-full min-h-[48px] rounded-xl bg-primary-600 hover:bg-primary-500 text-white font-medium text-sm transition-colors duration-200 disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {isUploading ? 'Uploading…' : 'Upload & Extract Content'}
      </button>
    </div>
  )
}
