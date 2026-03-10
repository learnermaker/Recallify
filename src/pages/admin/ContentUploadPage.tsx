import { useState, useEffect, useCallback } from 'react'
import type {
  SubjectDoc,
  ModuleDoc,
  ChapterDoc,
  ExtractedContent,
  QualityScore,
} from '@/types'
import * as subjectsDb from '@/services/firestore/subjects'
import * as modulesDb from '@/services/firestore/modules'
import * as chaptersDb from '@/services/firestore/chapters'
import * as questionsDb from '@/services/firestore/questions'
import {
  uploadPDF,
  extractContentFromFile,
  extractContentFromURL,
  smartImportFromURL,
  validateExtraction,
} from '@/services/contentProcessor'
import { generateAndStoreQuestions } from '@/services/questionGenerator'
import PDFUploader from '@/components/admin/ContentUpload/PDFUploader'
import URLInput from '@/components/admin/ContentUpload/URLInput'
import ProcessingStatus from '@/components/admin/ContentUpload/ProcessingStatus'
import ExtractionPreview from '@/components/admin/ContentUpload/ExtractionPreview'

type Stage = 'idle' | 'uploading' | 'extracting' | 'done' | 'error'
type InputMode = 'pdf' | 'url'

export default function ContentUploadPage() {
  // Input mode
  const [inputMode, setInputMode] = useState<InputMode>('pdf')

  // Hierarchy data
  const [subjects, setSubjects] = useState<SubjectDoc[]>([])
  const [modules, setModules] = useState<ModuleDoc[]>([])
  const [chapters, setChapters] = useState<ChapterDoc[]>([])

  // Processing state
  const [stage, setStage] = useState<Stage>('idle')
  const [progress, setProgress] = useState(0)
  const [statusMessage, setStatusMessage] = useState('')
  const [pagesUploaded, setPagesUploaded] = useState(0)
  const [totalPages, setTotalPages] = useState(0)

  // Extraction results
  const [extractedContent, setExtractedContent] = useState<ExtractedContent | null>(null)
  const [qualityScore, setQualityScore] = useState<QualityScore | null>(null)
  const [currentMetadata, setCurrentMetadata] = useState<{
    subjectId: string
    moduleId: string
    chapterId: string
  } | null>(null)

  // Question generation
  const [isGenerating, setIsGenerating] = useState(false)

  // URL-specific: Q&A pairs found
  const [qaPairsCount, setQaPairsCount] = useState(0)

  // Load hierarchy data on mount
  useEffect(() => {
    async function load() {
      try {
        const [s, m, c] = await Promise.all([
          subjectsDb.getAll(),
          modulesDb.getAll(),
          chaptersDb.getAll(),
        ])
        setSubjects(s)
        setModules(m)
        setChapters(c)
      } catch (err) {
        console.error('[ContentUpload] Failed to load hierarchy:', err)
      }
    }
    load()
  }, [])

  const resetState = useCallback(() => {
    setStage('idle')
    setProgress(0)
    setStatusMessage('')
    setPagesUploaded(0)
    setTotalPages(0)
    setExtractedContent(null)
    setQualityScore(null)
    setCurrentMetadata(null)
    setIsGenerating(false)
    setQaPairsCount(0)
  }, [])

  // ─── PDF Upload Handler ───────────────────────────────────
  const handleUpload = useCallback(
    async (file: File, subjectId: string, moduleId: string, chapterId: string) => {
      resetState()
      setCurrentMetadata({ subjectId, moduleId, chapterId })

      try {
        setStage('uploading')
        setStatusMessage('Uploading PDF and extracting pages…')
        setProgress(10)

        const result = await uploadPDF(file, { subjectId, moduleId, chapterId })
        setTotalPages(result.pageCount)
        setPagesUploaded(result.pageCount)
        setProgress(50)

        setStage('extracting')
        setStatusMessage('Sending PDF to AI for content extraction…')
        setProgress(60)

        const content = await extractContentFromFile(file, {
          subjectId,
          moduleId,
          chapterId,
        }, (msg, pct) => {
          setStatusMessage(msg)
          setProgress(60 + Math.round(pct * 0.35))
        })
        const quality = validateExtraction(content)

        setExtractedContent(content)
        setQualityScore(quality)
        setProgress(100)
        setStage('done')
        setStatusMessage('Content extracted successfully. Review below.')
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Upload failed'
        setStage('error')
        setStatusMessage(message)
        setProgress(0)
      }
    },
    [resetState]
  )

  // ─── URL Fetch Handler ────────────────────────────────────
  const handleURLSubmit = useCallback(
    async (url: string, subjectId: string, moduleId: string, chapterId: string, crawlSublinks: boolean) => {
      resetState()
      setCurrentMetadata({ subjectId, moduleId, chapterId })

      try {
        setStage('extracting')
        setStatusMessage('Fetching web content…')
        setProgress(5)

        const result = await extractContentFromURL(url, {
          subjectId,
          moduleId,
          chapterId,
        }, {
          crawlSublinks,
          onProgress: (msg, pct) => {
            setStatusMessage(msg)
            setProgress(pct)
          },
        })

        // Store Q&A pairs as questions directly if found
        if (result.qaPairs.length > 0) {
          setStatusMessage(`Saving ${result.qaPairs.length} Q&A pairs as questions…`)
          let savedCount = 0
          for (const qa of result.qaPairs) {
            try {
              await questionsDb.create({
                chapterId,
                moduleId,
                subjectId,
                text: qa.text,
                type: qa.type as import('@/types').QuestionType,
                expectedAnswer: qa.expectedAnswer,
                requiredKeywords: qa.requiredKeywords ?? [],
                difficulty: (qa.difficulty as 'easy' | 'medium' | 'hard') ?? 'medium',
                marksWeight: qa.marksWeight ?? 2,
                sourcePageRef: url,
                linkedConcepts: qa.linkedConcepts ?? [],
              })
              savedCount++
            } catch (err) {
              console.warn('[ContentUpload] Failed to save Q&A pair:', err)
            }
          }
          setQaPairsCount(savedCount)
        }

        const quality = validateExtraction(result.content)
        setExtractedContent(result.content)
        setQualityScore(quality)
        setTotalPages(result.pagesCrawled)
        setPagesUploaded(result.pagesCrawled)
        setProgress(100)
        setStage('done')

        const qaMsg = result.qaPairs.length > 0
          ? ` Found and saved ${result.qaPairs.length} Q&A pairs.`
          : ''
        setStatusMessage(
          `Extracted content from ${result.pagesCrawled} page(s).${qaMsg} Review below.`
        )
      } catch (err) {
        const message = err instanceof Error ? err.message : 'URL extraction failed'
        setStage('error')
        setStatusMessage(message)
        setProgress(0)
      }
    },
    [resetState]
  )

  // ─── Smart Import Handler ───────────────────────────────
  const handleSmartImport = useCallback(
    async (url: string, crawlSublinks: boolean) => {
      resetState()

      try {
        setStage('extracting')
        setStatusMessage('Starting smart import…')
        setProgress(5)

        const result = await smartImportFromURL(url, {
          crawlSublinks,
          onProgress: (msg, pct) => {
            setStatusMessage(msg)
            setProgress(pct)
          },
        })

        setProgress(100)
        setStage('done')

        const parts: string[] = []
        parts.push(`Smart import complete.`)
        parts.push(`${result.chaptersProcessed} chapter(s) processed.`)
        if (result.questionsFound > 0) {
          parts.push(`${result.questionsFound} Q&A pairs saved as questions.`)
        }
        parts.push(`Hierarchy auto-created — check the Hierarchy Manager.`)
        setStatusMessage(parts.join(' '))

        // Reload hierarchy data so the dropdowns are up to date
        const [s, m, c] = await Promise.all([
          subjectsDb.getAll(),
          modulesDb.getAll(),
          chaptersDb.getAll(),
        ])
        setSubjects(s)
        setModules(m)
        setChapters(c)
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Smart import failed'
        setStage('error')
        setStatusMessage(message)
        setProgress(0)
      }
    },
    [resetState]
  )

  // ─── Confirm & Generate Questions ─────────────────────────
  const handleConfirmAndGenerate = useCallback(
    async (editedContent: ExtractedContent) => {
      if (!currentMetadata) return
      setIsGenerating(true)
      setStatusMessage('Generating questions from extracted content…')

      try {
        const questions = await generateAndStoreQuestions(editedContent, currentMetadata)
        const qaNote = qaPairsCount > 0 ? ` (plus ${qaPairsCount} Q&A pairs saved earlier)` : ''
        setStatusMessage(
          questions.length > 0
            ? `${questions.length} questions generated and saved${qaNote}!`
            : `No additional questions generated.${qaPairsCount > 0 ? ` ${qaPairsCount} Q&A pairs were saved from the page.` : ' Try re-uploading with more content.'}`
        )
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Question generation failed'
        setStatusMessage(`Generation issue: ${message}`)
        console.error('[ContentUpload] Question generation failed:', err)
      } finally {
        setIsGenerating(false)
      }
    },
    [currentMetadata, qaPairsCount]
  )

  const isProcessing = stage === 'uploading' || stage === 'extracting'

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-semibold text-surface-100">
          Content Upload
        </h2>
        <p className="text-surface-400 text-sm mt-1">
          Upload textbook PDFs or import from URLs, review extracted content, and generate questions.
        </p>
      </div>

      {/* Mode toggle */}
      <div className="flex gap-1 p-1 bg-dark-elevated rounded-xl w-fit">
        <button
          type="button"
          onClick={() => { setInputMode('pdf'); resetState() }}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors min-h-[40px] ${
            inputMode === 'pdf'
              ? 'bg-primary-600 text-white'
              : 'text-surface-400 hover:text-surface-200'
          }`}
        >
          PDF Upload
        </button>
        <button
          type="button"
          onClick={() => { setInputMode('url'); resetState() }}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors min-h-[40px] ${
            inputMode === 'url'
              ? 'bg-primary-600 text-white'
              : 'text-surface-400 hover:text-surface-200'
          }`}
        >
          URL Import
        </button>
      </div>

      {inputMode === 'pdf' ? (
        <PDFUploader
          subjects={subjects}
          modules={modules}
          chapters={chapters}
          onUpload={handleUpload}
          isUploading={isProcessing}
        />
      ) : (
        <URLInput
          subjects={subjects}
          modules={modules}
          chapters={chapters}
          onSubmit={handleURLSubmit}
          onSmartImport={handleSmartImport}
          isProcessing={isProcessing}
        />
      )}

      <ProcessingStatus
        stage={stage}
        progress={progress}
        message={statusMessage}
        pagesUploaded={pagesUploaded}
        totalPages={totalPages}
      />

      {extractedContent && qualityScore && (
        <ExtractionPreview
          content={extractedContent}
          quality={qualityScore}
          onConfirm={handleConfirmAndGenerate}
          onReUpload={resetState}
          isGenerating={isGenerating}
        />
      )}
    </div>
  )
}
