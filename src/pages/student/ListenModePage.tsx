import { useState, useEffect, useCallback, useRef } from 'react';
import {
  useContentPlayer,
  buildListenPoints,
  type ListenPoint,
} from '@/components/student/ListenMode/ContentPlayer';
import VisualBackground from '@/components/student/ListenMode/VisualBackground';
import PlaybackControls from '@/components/student/ListenMode/PlaybackControls';
import type { ExtractedContentDoc } from '@/types';
import { extractedContent, chapters } from '@/services/firestore';
import { StudentKnowledgeModel } from '@/services/knowledgeModel';

type ScreenState = 'idle' | 'loading' | 'playing' | 'complete' | 'error';

const WEAK_THRESHOLD = 50;
const SWIPE_THRESHOLD = 50;

export default function ListenModePage() {
  const [screen, setScreen] = useState<ScreenState>('idle');
  const [points, setPoints] = useState<ListenPoint[]>([]);
  const [error, setError] = useState<string | null>(null);
  const touchStartX = useRef(0);

  // Load weak-area content from Knowledge Model + Firestore
  const loadContent = useCallback(async () => {
    setScreen('loading');
    setError(null);

    try {
      // Load knowledge model — using a demo student ID for now
      const model = await StudentKnowledgeModel.load('current-student');
      const weakConcepts = model.getWeakConcepts(WEAK_THRESHOLD);

      // Get unique chapter IDs from weak concepts
      const chapterIds = [...new Set(weakConcepts.map((c) => c.chapterId).filter(Boolean))];

      // If no weak concepts, load all available content
      let contentDocs: ExtractedContentDoc[] = [];
      const chapterNameMap = new Map<string, string>();

      if (chapterIds.length > 0) {
        const results = await Promise.all(
          chapterIds.map((id) => extractedContent.getByChapterId(id)),
        );
        contentDocs = results.flat();

        // Load chapter names
        const chapterDocs = await Promise.all(
          chapterIds.map((id) => chapters.getById(id)),
        );
        for (const ch of chapterDocs) {
          if (ch) chapterNameMap.set(ch.id, ch.name);
        }
      }

      if (contentDocs.length === 0) {
        setError('No content available yet. Ask your teacher to upload some chapters first.');
        setScreen('error');
        return;
      }

      const listenPoints = buildListenPoints(contentDocs, weakConcepts, chapterNameMap);

      if (listenPoints.length === 0) {
        setError('No key points found in your weak areas. Great job — you might be ready!');
        setScreen('error');
        return;
      }

      setPoints(listenPoints);
      setScreen('playing');
    } catch {
      setError('Could not load content. Check your connection and try again.');
      setScreen('error');
    }
  }, []);

  const handleComplete = useCallback(() => {
    setScreen('complete');
  }, []);

  const { state, start, repeat, next, pauseResume, stop } = useContentPlayer({
    points,
    pauseDuration: 2000,
    onComplete: handleComplete,
  });

  // Auto-start TTS once points are loaded and screen is 'playing'
  useEffect(() => {
    if (screen === 'playing' && points.length > 0 && state.playbackState === 'idle' && !state.isComplete) {
      start();
    }
  }, [screen, points, state.playbackState, state.isComplete, start]);

  // Swipe gesture support (Req 13.6)
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  }, []);

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      const deltaX = e.changedTouches[0].clientX - touchStartX.current;
      if (Math.abs(deltaX) > SWIPE_THRESHOLD) {
        if (deltaX < 0) {
          // Swipe left → next
          next();
        } else {
          // Swipe right → repeat
          repeat();
        }
      }
    },
    [next, repeat],
  );

  // ── Idle screen ─────────────────────────────────────────
  if (screen === 'idle') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] px-4 text-center">
        <div className="w-20 h-20 rounded-full bg-primary-950/60 border border-primary-800/40 flex items-center justify-center mb-6">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-10 h-10 text-primary-400">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 12h.008v.008H3.75V12Zm0 0a8.25 8.25 0 0 1 16.5 0m-16.5 0v4.5A2.25 2.25 0 0 0 6 18.75h.75a.75.75 0 0 0 .75-.75v-3a.75.75 0 0 0-.75-.75H6A2.25 2.25 0 0 0 3.75 16.5m16.5-4.5v4.5A2.25 2.25 0 0 1 18 18.75h-.75a.75.75 0 0 1-.75-.75v-3a.75.75 0 0 1 .75-.75H18a2.25 2.25 0 0 1 2.25 2.25Z" />
          </svg>
        </div>
        <h2 className="font-heading text-xl font-semibold text-surface-100 mb-2">
          Listen Mode
        </h2>
        <p className="text-surface-400 text-sm max-w-[280px] mb-8">
          Sit back and listen to key points from your weak areas. Perfect for exam-night revision.
        </p>
        <button
          onClick={loadContent}
          className="px-8 py-3 rounded-2xl bg-gradient-to-r from-primary-600 to-primary-500 text-white font-medium text-sm min-h-[48px] min-w-[48px] active:scale-95 transition-transform"
        >
          Start Listening
        </button>
      </div>
    );
  }

  // ── Loading screen ──────────────────────────────────────
  if (screen === 'loading') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] px-4 text-center">
        <div className="w-16 h-16 rounded-full bg-primary-950/60 border border-primary-800/40 flex items-center justify-center mb-6 animate-breathe">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8 text-primary-400">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 12h.008v.008H3.75V12Zm0 0a8.25 8.25 0 0 1 16.5 0m-16.5 0v4.5A2.25 2.25 0 0 0 6 18.75h.75a.75.75 0 0 0 .75-.75v-3a.75.75 0 0 0-.75-.75H6A2.25 2.25 0 0 0 3.75 16.5m16.5-4.5v4.5A2.25 2.25 0 0 1 18 18.75h-.75a.75.75 0 0 1-.75-.75v-3a.75.75 0 0 1 .75-.75H18a2.25 2.25 0 0 1 2.25 2.25Z" />
          </svg>
        </div>
        <p className="text-surface-400 text-sm">Preparing your key points…</p>
      </div>
    );
  }

  // ── Error screen ────────────────────────────────────────
  if (screen === 'error') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] px-4 text-center">
        <p className="text-surface-400 text-sm max-w-[280px] mb-6">{error}</p>
        <button
          onClick={() => setScreen('idle')}
          className="px-6 py-2.5 rounded-xl bg-dark-card border border-dark-border text-surface-300 text-sm font-medium min-h-[48px] active:scale-95 transition-transform"
        >
          Go Back
        </button>
      </div>
    );
  }

  // ── Complete screen (Req 9.7) ───────────────────────────
  if (screen === 'complete') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] px-4 text-center relative">
        <VisualBackground playbackState="idle" />
        <div className="w-16 h-16 rounded-full bg-primary-950/60 border border-primary-800/40 flex items-center justify-center mb-6">
          <span className="text-2xl">🌙</span>
        </div>
        <h2 className="font-heading text-xl font-semibold text-surface-100 mb-3">
          You know this material.
        </h2>
        <p className="text-surface-400 text-sm max-w-[260px] mb-8 leading-relaxed">
          You'll do well. Rest now.
        </p>
        <button
          onClick={() => {
            setScreen('idle');
            setPoints([]);
          }}
          className="px-8 py-3 rounded-2xl bg-dark-card border border-dark-border text-surface-300 font-medium text-sm min-h-[48px] active:scale-95 transition-transform"
        >
          Done
        </button>
      </div>
    );
  }

  // ── Playing screen ──────────────────────────────────────
  return (
    <div
      className="flex flex-col items-center justify-between min-h-[60vh] px-4 relative"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <VisualBackground
        playbackState={state.playbackState}
        currentText={state.currentPoint?.text}
      />

      {/* Top area — current point info */}
      <div className="flex flex-col items-center pt-8 z-10">
        {/* Playback state indicator (Req 6.6 — visual indicator for active speech) */}
        <div
          className={`w-20 h-20 rounded-full flex items-center justify-center mb-6 transition-all duration-700 ${
            state.playbackState === 'speaking'
              ? 'bg-primary-600/20 border-2 border-primary-500/40 shadow-lg shadow-primary-600/10'
              : state.playbackState === 'paused'
                ? 'bg-accent-600/15 border-2 border-accent-500/30'
                : 'bg-primary-950/60 border border-primary-800/40'
          }`}
        >
          {state.playbackState === 'speaking' ? (
            <div className="flex items-center gap-1">
              <span className="w-1 h-4 bg-primary-400 rounded-full animate-pulse" />
              <span className="w-1 h-6 bg-primary-400 rounded-full animate-pulse [animation-delay:150ms]" />
              <span className="w-1 h-3 bg-primary-400 rounded-full animate-pulse [animation-delay:300ms]" />
              <span className="w-1 h-5 bg-primary-400 rounded-full animate-pulse [animation-delay:450ms]" />
            </div>
          ) : state.playbackState === 'paused' ? (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-8 h-8 text-accent-400">
              <path fillRule="evenodd" d="M6.75 5.25a.75.75 0 0 1 .75-.75H9a.75.75 0 0 1 .75.75v13.5a.75.75 0 0 1-.75.75H7.5a.75.75 0 0 1-.75-.75V5.25Zm7.5 0A.75.75 0 0 1 15 4.5h1.5a.75.75 0 0 1 .75.75v13.5a.75.75 0 0 1-.75.75H15a.75.75 0 0 1-.75-.75V5.25Z" clipRule="evenodd" />
            </svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8 text-primary-400">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 12h.008v.008H3.75V12Zm0 0a8.25 8.25 0 0 1 16.5 0m-16.5 0v4.5A2.25 2.25 0 0 0 6 18.75h.75a.75.75 0 0 0 .75-.75v-3a.75.75 0 0 0-.75-.75H6A2.25 2.25 0 0 0 3.75 16.5m16.5-4.5v4.5A2.25 2.25 0 0 1 18 18.75h-.75a.75.75 0 0 1-.75-.75v-3a.75.75 0 0 1 .75-.75H18a2.25 2.25 0 0 1 2.25 2.25Z" />
            </svg>
          )}
        </div>

        {/* Current point label + chapter */}
        {state.currentPoint && (
          <div className="text-center mb-4">
            <span className="inline-block text-xs font-medium text-primary-400/80 bg-primary-950/50 px-2.5 py-1 rounded-full mb-2">
              {state.currentPoint.label}
            </span>
            {state.currentPoint.chapterName && (
              <p className="text-surface-500 text-xs">
                {state.currentPoint.chapterName}
              </p>
            )}
          </div>
        )}

        {/* Current point text — minimal, calm display */}
        {state.currentPoint && (
          <p className="text-center text-surface-200 text-base leading-relaxed max-w-[300px] font-body">
            {state.currentPoint.text}
          </p>
        )}
      </div>

      {/* Swipe hint */}
      <p className="text-surface-600 text-xs mt-4 z-10">
        Swipe left to skip · Swipe right to repeat
      </p>

      {/* Bottom controls */}
      <div className="pb-4 z-10">
        <PlaybackControls
          playbackState={state.playbackState}
          onRepeat={repeat}
          onNext={next}
          onPauseResume={pauseResume}
          onStop={stop}
          currentIndex={state.currentIndex}
          totalPoints={points.length}
        />
      </div>
    </div>
  );
}
