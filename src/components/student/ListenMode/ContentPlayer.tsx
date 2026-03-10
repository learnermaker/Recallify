import { useState, useEffect, useCallback, useRef } from 'react';
import type { ExtractedContentDoc, ConceptMastery } from '@/types';
import { ListenModeTTS, type PlaybackState } from '@/services/speechSynthesis';

/** A single speakable point extracted from content. */
export interface ListenPoint {
  text: string;
  label: string;
  chapterName?: string;
}

/**
 * Build a flat list of speakable points from extracted content docs,
 * prioritizing weak-area concepts.
 */
export function buildListenPoints(
  contentDocs: ExtractedContentDoc[],
  weakConcepts: ConceptMastery[],
  chapterNames?: Map<string, string>,
): ListenPoint[] {
  const weakConceptNames = new Set(
    weakConcepts.map((c) => c.conceptId.toLowerCase()),
  );

  const points: ListenPoint[] = [];

  for (const doc of contentDocs) {
    const chapName = chapterNames?.get(doc.chapterId) ?? '';

    // Definitions first — high exam value
    for (const def of doc.definitions) {
      points.push({
        text: `${def.term}. ${def.definition}`,
        label: 'Definition',
        chapterName: chapName,
      });
    }

    // Key concepts
    for (const concept of doc.concepts) {
      points.push({
        text: `${concept.name}. ${concept.description}`,
        label: 'Concept',
        chapterName: chapName,
      });
    }

    // Formulas
    for (const formula of doc.formulas) {
      points.push({
        text: `${formula.name}. ${formula.expression}`,
        label: 'Formula',
        chapterName: chapName,
      });
    }

    // Key facts
    for (const fact of doc.facts) {
      points.push({
        text: fact,
        label: 'Fact',
        chapterName: chapName,
      });
    }
  }

  // Sort: weak-area content first
  points.sort((a, b) => {
    const aWeak = weakConceptNames.has(a.text.split('.')[0].toLowerCase().trim()) ? 0 : 1;
    const bWeak = weakConceptNames.has(b.text.split('.')[0].toLowerCase().trim()) ? 0 : 1;
    return aWeak - bWeak;
  });

  return points;
}

// ─── Hook ───────────────────────────────────────────────────

interface UseContentPlayerOptions {
  points: ListenPoint[];
  /** Pause duration between points in ms. Default 2000. */
  pauseDuration?: number;
  onComplete?: () => void;
}

export interface ContentPlayerState {
  currentIndex: number;
  playbackState: PlaybackState;
  currentPoint: ListenPoint | null;
  isComplete: boolean;
}

export function useContentPlayer({
  points,
  pauseDuration = 2000,
  onComplete,
}: UseContentPlayerOptions) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [playbackState, setPlaybackState] = useState<PlaybackState>('idle');
  const [isComplete, setIsComplete] = useState(false);
  const ttsRef = useRef<ListenModeTTS | null>(null);
  const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isAdvancingRef = useRef(false);
  const stoppedRef = useRef(false);

  // Initialize TTS
  useEffect(() => {
    const tts = new ListenModeTTS({ lang: 'en-IN', rate: 0.85, pitch: 1.0 });
    ttsRef.current = tts;

    const unsub = tts.onStateChange((state) => {
      setPlaybackState(state);
    });

    return () => {
      unsub();
      tts.stop();
      if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
    };
  }, []);

  // Auto-advance when TTS finishes a point
  useEffect(() => {
    if (playbackState !== 'idle' || isAdvancingRef.current || stoppedRef.current) return;
    if (currentIndex === 0 && !ttsRef.current?.isUnlocked) return;

    // TTS just went idle after speaking — schedule next point
    if (currentIndex < points.length - 1) {
      isAdvancingRef.current = true;
      pauseTimerRef.current = setTimeout(() => {
        isAdvancingRef.current = false;
        setCurrentIndex((prev) => {
          const next = prev + 1;
          if (next < points.length) {
            ttsRef.current?.enqueue(points[next].text);
          }
          return next;
        });
      }, pauseDuration);
    } else if (currentIndex === points.length - 1 && ttsRef.current?.isUnlocked) {
      // Last point finished
      setIsComplete(true);
      onComplete?.();
    }
  }, [playbackState, currentIndex, points, pauseDuration, onComplete]);

  const start = useCallback(() => {
    if (!ttsRef.current || points.length === 0) return;
    stoppedRef.current = false;
    setIsComplete(false);
    setCurrentIndex(0);
    ttsRef.current.unlockAudio();
    ttsRef.current.enqueue(points[0].text);
  }, [points]);

  const repeat = useCallback(() => {
    if (!ttsRef.current) return;
    if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
    isAdvancingRef.current = false;
    ttsRef.current.replay();
  }, []);

  const next = useCallback(() => {
    if (!ttsRef.current) return;
    if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
    isAdvancingRef.current = false;

    if (currentIndex < points.length - 1) {
      ttsRef.current.stop();
      const nextIdx = currentIndex + 1;
      setCurrentIndex(nextIdx);
      ttsRef.current.enqueue(points[nextIdx].text);
    } else {
      ttsRef.current.stop();
      setIsComplete(true);
      onComplete?.();
    }
  }, [currentIndex, points, onComplete]);

  const pauseResume = useCallback(() => {
    if (!ttsRef.current) return;
    if (ttsRef.current.state === 'paused') {
      ttsRef.current.resume();
    } else if (ttsRef.current.state === 'speaking') {
      ttsRef.current.pause();
    }
  }, []);

  const stop = useCallback(() => {
    if (!ttsRef.current) return;
    stoppedRef.current = true;
    if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
    isAdvancingRef.current = false;
    ttsRef.current.stop();
    setIsComplete(true);
    onComplete?.();
  }, [onComplete]);

  return {
    state: {
      currentIndex,
      playbackState,
      currentPoint: points[currentIndex] ?? null,
      isComplete,
    } as ContentPlayerState,
    start,
    repeat,
    next,
    pauseResume,
    stop,
  };
}
