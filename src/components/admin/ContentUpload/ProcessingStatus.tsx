interface ProcessingStatusProps {
  /** 'idle' | 'uploading' | 'extracting' | 'done' | 'error' */
  stage: 'idle' | 'uploading' | 'extracting' | 'done' | 'error'
  /** 0-100 progress within the current stage */
  progress: number
  /** Human-readable message */
  message: string
  /** Number of pages uploaded so far */
  pagesUploaded?: number
  /** Total pages in the PDF */
  totalPages?: number
}

const stageLabels: Record<ProcessingStatusProps['stage'], string> = {
  idle: 'Ready',
  uploading: 'Uploading pages…',
  extracting: 'Extracting content…',
  done: 'Complete',
  error: 'Something went wrong',
}

const stageColors: Record<ProcessingStatusProps['stage'], string> = {
  idle: 'bg-surface-600',
  uploading: 'bg-primary-500',
  extracting: 'bg-accent-500',
  done: 'bg-success-500',
  error: 'bg-warning-500',
}

export default function ProcessingStatus({
  stage,
  progress,
  message,
  pagesUploaded,
  totalPages,
}: ProcessingStatusProps) {
  if (stage === 'idle') return null

  return (
    <div className="rounded-2xl bg-dark-card border border-dark-border p-5 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-surface-200">
          {stageLabels[stage]}
        </span>
        {pagesUploaded !== undefined && totalPages !== undefined && (
          <span className="text-xs text-surface-400">
            {pagesUploaded}/{totalPages} pages
          </span>
        )}
      </div>

      {/* Progress bar */}
      <div className="h-2 rounded-full bg-dark-elevated overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${stageColors[stage]}`}
          style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
        />
      </div>

      <p className="text-xs text-surface-400">{message}</p>

      {stage === 'error' && (
        <p className="text-xs text-warning-400">
          Please check the error above and try again.
        </p>
      )}
    </div>
  )
}
