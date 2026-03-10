import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import type { SubjectDoc, ChapterDoc, ConceptMastery } from '@/types';
import type { ChapterConfidence, ImprovementTrend } from '@/services/confidenceTracker';
import { ConfidenceTracker } from '@/services/confidenceTracker';
import { StudentKnowledgeModel } from '@/services/knowledgeModel';
import { subjects as subjectsStore, chapters as chaptersStore, sessions as sessionsStore } from '@/services/firestore';
import ScoreSheet from '@/components/student/Dashboard/ScoreSheet';
import WeakTopics from '@/components/student/Dashboard/WeakTopics';
import ImprovementChart from '@/components/student/Dashboard/ImprovementChart';

// Hardcoded student ID for now — will be replaced with auth context
const STUDENT_ID = 'default-student';

interface DashboardState {
  loading: boolean;
  error: string | null;
  subjects: SubjectDoc[];
  chapters: ChapterDoc[];
  confidences: ChapterConfidence[];
  weakConcepts: ConceptMastery[];
  trends: ImprovementTrend[];
  overallReadiness: number;
  hasActiveSession: boolean;
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const [state, setState] = useState<DashboardState>({
    loading: true,
    error: null,
    subjects: [],
    chapters: [],
    confidences: [],
    weakConcepts: [],
    trends: [],
    overallReadiness: 0,
    hasActiveSession: false,
  });

  const loadDashboard = useCallback(async () => {
    try {
      setState((s) => ({ ...s, loading: true, error: null }));

      const [allSubjects, allChapters, model, activeSession] = await Promise.all([
        subjectsStore.getAll(),
        chaptersStore.getAll(),
        StudentKnowledgeModel.load(STUDENT_ID).catch(() => null),
        sessionsStore.getActiveSession(STUDENT_ID).catch(() => null),
      ]);

      if (!model) {
        setState({
          loading: false,
          error: null,
          subjects: allSubjects,
          chapters: allChapters,
          confidences: [],
          weakConcepts: [],
          trends: [],
          overallReadiness: 0,
          hasActiveSession: !!activeSession,
        });
        return;
      }

      const tracker = new ConfidenceTracker(model);
      const confidences = tracker.getAllChapterConfidences();
      const weakConcepts = model.getWeakConcepts(50);
      const trends = await tracker.getImprovementTrends().catch(() => []);
      const overallReadiness = model.getReadinessLevel('overall');

      setState({
        loading: false,
        error: null,
        subjects: allSubjects,
        chapters: allChapters,
        confidences,
        weakConcepts,
        trends,
        overallReadiness,
        hasActiveSession: !!activeSession,
      });
    } catch (err) {
      setState((s) => ({
        ...s,
        loading: false,
        error: 'Could not load your dashboard. Please try again.',
      }));
      console.error('Dashboard load error:', err);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleStartFocusedSession = (chapterId: string) => {
    navigate(`/student/revision?chapter=${chapterId}`);
  };

  const handleResume = () => {
    navigate('/student/revision?resume=true');
  };

  if (state.loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <div className="w-10 h-10 rounded-full border-2 border-primary-400/30 border-t-primary-400 animate-spin" />
        <p className="text-surface-400 text-sm">Loading your progress…</p>
      </div>
    );
  }

  if (state.error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3 px-4 text-center">
        <p className="text-surface-300 text-sm">{state.error}</p>
        <button
          onClick={loadDashboard}
          className="px-4 py-2 min-h-[48px] rounded-lg bg-primary-600 text-white text-sm font-medium active:bg-primary-700 transition-colors"
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-4">
      {/* Greeting & overall readiness */}
      <div>
        <h2 className="font-heading text-lg font-semibold text-surface-100">
          Your Progress
        </h2>
        {state.overallReadiness > 0 && (
          <p className="text-sm text-surface-400 mt-1">
            Overall readiness: <span className="text-primary-400 font-medium">{Math.round(state.overallReadiness)}%</span>
          </p>
        )}
      </div>

      {/* Resume button */}
      {state.hasActiveSession && (
        <button
          onClick={handleResume}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary-600 to-primary-500 px-4 py-3 min-h-[48px] text-white font-medium text-sm active:opacity-90 transition-opacity shadow-lg shadow-primary-600/20"
          aria-label="Resume your last session"
        >
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 0 1 0 1.972l-11.54 6.347a1.125 1.125 0 0 1-1.667-.986V5.653Z" />
          </svg>
          Resume Session
        </button>
      )}

      {/* Improvement chart */}
      <section>
        <h3 className="font-heading text-sm font-semibold text-surface-200 mb-2">
          Improvement Trend
        </h3>
        <ImprovementChart trends={state.trends} />
      </section>

      {/* Weak topics */}
      <section>
        <h3 className="font-heading text-sm font-semibold text-surface-200 mb-2">
          Topics to Strengthen
        </h3>
        <WeakTopics
          weakConcepts={state.weakConcepts}
          chapters={state.chapters}
          onStartFocusedSession={handleStartFocusedSession}
        />
      </section>

      {/* Scoresheet */}
      <section>
        <h3 className="font-heading text-sm font-semibold text-surface-200 mb-2">
          Scoresheet
        </h3>
        <ScoreSheet
          subjects={state.subjects}
          chapters={state.chapters}
          confidences={state.confidences}
        />
      </section>
    </div>
  );
}
