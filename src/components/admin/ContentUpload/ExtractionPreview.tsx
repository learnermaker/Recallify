import { useState } from 'react'
import type { ExtractedContent, QualityScore, Concept, Definition, Formula } from '@/types'

interface ExtractionPreviewProps {
  content: ExtractedContent
  quality: QualityScore
  onConfirm: (editedContent: ExtractedContent) => void
  onReUpload: () => void
  isGenerating: boolean
}

const QUALITY_THRESHOLD = 0.4

export default function ExtractionPreview({
  content,
  quality,
  onConfirm,
  onReUpload,
  isGenerating,
}: ExtractionPreviewProps) {
  const [concepts, setConcepts] = useState<Concept[]>(content.concepts)
  const [definitions, setDefinitions] = useState<Definition[]>(content.definitions)
  const [keywords, setKeywords] = useState<string[]>(content.keywords)
  const [formulas, setFormulas] = useState<Formula[]>(content.formulas)
  const [facts, setFacts] = useState<string[]>(content.facts)

  const isPoorQuality = quality.score < QUALITY_THRESHOLD

  const handleConfirm = () => {
    onConfirm({
      concepts,
      definitions,
      keywords,
      formulas,
      facts,
      sourcePageRef: content.sourcePageRef,
    })
  }

  const qualityPercent = Math.round(quality.score * 100)

  return (
    <div className="space-y-5">
      {/* Quality score banner */}
      <div
        className={`rounded-2xl border p-4 ${
          isPoorQuality
            ? 'bg-warning-900/20 border-warning-700/40'
            : 'bg-success-900/20 border-success-700/40'
        }`}
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-surface-200">
            Extraction Quality
          </span>
          <span
            className={`text-lg font-bold ${
              isPoorQuality ? 'text-warning-400' : 'text-success-400'
            }`}
          >
            {qualityPercent}%
          </span>
        </div>

        {/* Quality bar */}
        <div className="h-2 rounded-full bg-dark-elevated overflow-hidden mb-2">
          <div
            className={`h-full rounded-full ${
              isPoorQuality ? 'bg-warning-500' : 'bg-success-500'
            }`}
            style={{ width: `${qualityPercent}%` }}
          />
        </div>

        {quality.issues.length > 0 && (
          <ul className="text-xs text-surface-400 space-y-0.5">
            {quality.issues.map((issue, i) => (
              <li key={i}>• {issue}</li>
            ))}
          </ul>
        )}

        {isPoorQuality && (
          <button
            type="button"
            onClick={onReUpload}
            className="mt-3 text-sm text-warning-400 hover:text-warning-300 font-medium min-h-[48px] min-w-[48px]"
          >
            Re-upload with higher resolution
          </button>
        )}
      </div>

      {/* Concepts */}
      <Section title={`Concepts (${concepts.length})`}>
        {concepts.map((c, i) => (
          <EditableCard key={i}>
            <input
              value={c.name}
              onChange={(e) => {
                const next = [...concepts]
                next[i] = { ...next[i], name: e.target.value }
                setConcepts(next)
              }}
              className="bg-transparent text-surface-100 font-medium text-sm w-full outline-none mb-1"
              placeholder="Concept name"
            />
            <textarea
              value={c.description}
              onChange={(e) => {
                const next = [...concepts]
                next[i] = { ...next[i], description: e.target.value }
                setConcepts(next)
              }}
              rows={2}
              className="bg-transparent text-surface-300 text-sm w-full outline-none resize-none"
              placeholder="Description"
            />
            <RemoveButton onRemove={() => setConcepts(concepts.filter((_, j) => j !== i))} />
          </EditableCard>
        ))}
      </Section>

      {/* Definitions */}
      <Section title={`Definitions (${definitions.length})`}>
        {definitions.map((d, i) => (
          <EditableCard key={i}>
            <input
              value={d.term}
              onChange={(e) => {
                const next = [...definitions]
                next[i] = { ...next[i], term: e.target.value }
                setDefinitions(next)
              }}
              className="bg-transparent text-surface-100 font-medium text-sm w-full outline-none mb-1"
              placeholder="Term"
            />
            <textarea
              value={d.definition}
              onChange={(e) => {
                const next = [...definitions]
                next[i] = { ...next[i], definition: e.target.value }
                setDefinitions(next)
              }}
              rows={2}
              className="bg-transparent text-surface-300 text-sm w-full outline-none resize-none"
              placeholder="Definition"
            />
            <RemoveButton onRemove={() => setDefinitions(definitions.filter((_, j) => j !== i))} />
          </EditableCard>
        ))}
      </Section>

      {/* Keywords */}
      <Section title={`Keywords (${keywords.length})`}>
        <div className="flex flex-wrap gap-2">
          {keywords.map((kw, i) => (
            <span
              key={i}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary-950/50 border border-primary-800/40 text-sm text-primary-300"
            >
              {kw}
              <button
                type="button"
                onClick={() => setKeywords(keywords.filter((_, j) => j !== i))}
                className="ml-1 text-primary-500 hover:text-primary-300 min-w-[24px] min-h-[24px] flex items-center justify-center"
                aria-label={`Remove keyword ${kw}`}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      </Section>

      {/* Formulas */}
      {formulas.length > 0 && (
        <Section title={`Formulas (${formulas.length})`}>
          {formulas.map((f, i) => (
            <EditableCard key={i}>
              <input
                value={f.name}
                onChange={(e) => {
                  const next = [...formulas]
                  next[i] = { ...next[i], name: e.target.value }
                  setFormulas(next)
                }}
                className="bg-transparent text-surface-100 font-medium text-sm w-full outline-none mb-1"
                placeholder="Formula name"
              />
              <input
                value={f.expression}
                onChange={(e) => {
                  const next = [...formulas]
                  next[i] = { ...next[i], expression: e.target.value }
                  setFormulas(next)
                }}
                className="bg-transparent text-accent-300 font-mono text-sm w-full outline-none"
                placeholder="Expression"
              />
              <RemoveButton onRemove={() => setFormulas(formulas.filter((_, j) => j !== i))} />
            </EditableCard>
          ))}
        </Section>
      )}

      {/* Facts */}
      {facts.length > 0 && (
        <Section title={`Facts (${facts.length})`}>
          {facts.map((f, i) => (
            <EditableCard key={i}>
              <textarea
                value={f}
                onChange={(e) => {
                  const next = [...facts]
                  next[i] = e.target.value
                  setFacts(next)
                }}
                rows={2}
                className="bg-transparent text-surface-300 text-sm w-full outline-none resize-none"
                placeholder="Fact"
              />
              <RemoveButton onRemove={() => setFacts(facts.filter((_, j) => j !== i))} />
            </EditableCard>
          ))}
        </Section>
      )}

      {/* Action buttons */}
      <div className="flex gap-3">
        <button
          type="button"
          onClick={handleConfirm}
          disabled={isGenerating}
          className="flex-1 min-h-[48px] rounded-xl bg-primary-600 hover:bg-primary-500 text-white font-medium text-sm transition-colors duration-200 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {isGenerating ? 'Generating questions…' : 'Confirm & Generate Questions'}
        </button>
        <button
          type="button"
          onClick={onReUpload}
          className="min-h-[48px] px-4 rounded-xl border border-dark-border text-surface-300 hover:text-surface-100 hover:bg-dark-elevated text-sm transition-colors duration-200"
        >
          Re-upload
        </button>
      </div>
    </div>
  )
}

/* ── Helpers ─────────────────────────────────────────────── */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="font-heading text-sm font-semibold text-surface-300 mb-2">{title}</h3>
      <div className="space-y-2">{children}</div>
    </div>
  )
}

function EditableCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative rounded-xl bg-dark-elevated border border-dark-border p-3">
      {children}
    </div>
  )
}

function RemoveButton({ onRemove }: { onRemove: () => void }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      className="absolute top-2 right-2 text-surface-500 hover:text-surface-300 min-w-[32px] min-h-[32px] flex items-center justify-center"
      aria-label="Remove item"
    >
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
      </svg>
    </button>
  )
}
