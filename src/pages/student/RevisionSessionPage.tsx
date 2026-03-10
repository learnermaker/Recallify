import { useState, useCallback, useRef, useEffect } from 'react';
import type { Question, EvaluationResult, SessionSummary, Session } from '@/types';
import type { ConversationContext } from '@/services/answerEvaluator';
import { SessionManager } from '@/services/sessionManager';
import QuestionDisplay from '@/components/student/RevisionSession/QuestionDisplay';
import ConversationIndicator from '@/components/student/RevisionSession/ConversationIndicator';
import type { ConversationState } from '@/components/student/RevisionSession/ConversationIndicator';
import AnswerTranscript from '@/components/student/RevisionSession/AnswerTranscript';
import FeedbackDisplay from '@/components/student/RevisionSession/FeedbackDisplay';
import ProgressIndicator from '@/components/student/RevisionSession/ProgressIndicator';
import EndSessionButton from '@/components/student/RevisionSession/EndSessionButton';

// ─── Session phases ─────────────────────────────────────────

type Phase = 'idle' | 'loading' | 'greeting' | 'active' | 'summary' | 'error';

const STUDENT_ID = 'default-student';
const HINT_SILENCE_MS = 10000; // Offer hint after 10s of silence
const TRANSCRIPT_DISPLAY_MS = 2000;

// ─── Warm greetings and transitions ─────────────────────────

const GREETINGS = [
  "Hi! Ready to revise today? Let's start with something interesting.",
  "Hello! Let's do some revision together. I'll ask you questions and you tell me what you know, okay?",
  "Hey there! Time for some revision. Don't worry, we'll take it easy. Let's begin!",
  "Welcome back! Let's see how much you remember today. Ready?",
  "Hi! Let's revise together. Remember, there's no pressure — just do your best!",
];

const CORRECT_TRANSITIONS = [
  "Excellent! Let's try another one.",
  "Very good! Now let's move on.",
  "Shabash! Here's the next one.",
  "That was perfect! Let's keep going.",
  "You're doing great! Next question.",
];

const PARTIAL_TRANSITIONS = [
  "Good effort! Let's try the next one.",
  "You're getting there! Here's another one.",
  "Nice try! Let's move forward.",
];

const INCORRECT_TRANSITIONS = [
  "No worries, you'll remember next time. Let's try another one.",
  "That's okay! Let's move on to something else.",
  "Don't worry about it. Here's the next question.",
];

const ENCOURAGEMENTS_MID = [
  "You're doing really well so far!",
  "Keep it up, you're on a roll!",
  "Great focus! Let's continue.",
];

const SESSION_WRAP = [
  "Great session today! You're getting better every time.",
  "Well done! Every session makes you stronger.",
  "Good work today! Keep revising and you'll ace your exams.",
];

function pickRandom(arr: string[]): string {
  return arr[Math.floor(Math.random() * arr.length)];
}

// ─── Web Speech API helpers ─────────────────────────────────

const SpeechRecognitionAPI =
  (window as unknown as Record<string, unknown>).SpeechRecognition ??
  (window as unknown as Record<string, unknown>).webkitSpeechRecognition;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SpeechRecognitionInstance = any;

function speak(text: string, onEnd?: () => void): SpeechSynthesisUtterance {
  const synth = window.speechSynthesis;
  synth.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-IN';
  utterance.rate = 0.92;
  utterance.pitch = 1.05;

  // Pick a natural-sounding voice
  const voices = synth.getVoices();
  const indianFemale = voices.find((v) => v.lang === 'en-IN' && v.name.toLowerCase().includes('female'));
  const indianVoice = indianFemale ?? voices.find((v) => v.lang === 'en-IN') ??
    voices.find((v) => v.lang.startsWith('en') && v.name.toLowerCase().includes('female')) ??
    voices.find((v) => v.lang.startsWith('en'));
  if (indianVoice) utterance.voice = indianVoice;

  if (onEnd) utterance.onend = onEnd;
  synth.speak(utterance);
  return utterance;
}

function stopSpeaking() {
  window.speechSynthesis.cancel();
}

export default function RevisionSessionPage() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [session, setSession] = useState<Session | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState<Question | null>(null);
  const [conversationState, setConversationState] = useState<ConversationState>('idle');
  const [transcript, setTranscript] = useState('');
  const [feedback, setFeedback] = useState<EvaluationResult | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [questionNumber, setQuestionNumber] = useState(1);
  const [isListening, setIsListening] = useState(false);
  const [tutorMessage, setTutorMessage] = useState('');

  const sessionRef = useRef<Session | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const currentQuestionRef = useRef<Question | null>(null);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hintGivenRef = useRef(false);

  // Conversation context for natural flow
  const conversationCtx = useRef<ConversationContext>({
    previousTopics: [],
    recentStruggles: [],
    questionsAnswered: 0,
    correctStreak: 0,
  });

  // Keep refs in sync
  useEffect(() => { sessionRef.current = session; }, [session]);
  useEffect(() => { currentQuestionRef.current = currentQuestion; }, [currentQuestion]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
      stopSpeaking();
      stopListening();
    };
  }, []);

  // ─── Speech Recognition (STT) ───────────────────────────

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch { /* ignore */ }
      recognitionRef.current = null;
    }
    setIsListening(false);
    if (hintTimerRef.current) {
      clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
  }, []);

  const startListening = useCallback(() => {
    if (!SpeechRecognitionAPI) {
      console.warn('[RevisionSession] SpeechRecognition not supported');
      return;
    }

    stopListening();
    hintGivenRef.current = false;

    const recognition = new (SpeechRecognitionAPI as { new(): SpeechRecognitionInstance })();
    recognition.lang = 'en-IN';
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.maxAlternatives = 1;

    let finalTranscript = '';
    let silenceTimer: ReturnType<typeof setTimeout> | null = null;

    // Start hint timer — if student is silent for 10s, offer a hint
    hintTimerRef.current = setTimeout(() => {
      if (!hintGivenRef.current) {
        hintGivenRef.current = true;
        const q = currentQuestionRef.current;
        if (q && q.requiredKeywords.length > 0) {
          const hintText = `Take your time! Here's a hint — think about ${q.requiredKeywords.slice(0, 2).join(' and ')}...`;
          setTutorMessage(hintText);
          // Speak the hint, then resume listening
          stopListening();
          setConversationState('speaking');
          speak(hintText, () => {
            setConversationState('idle');
            // Restart listening after hint
            setTimeout(() => startListeningInternal(), 500);
          });
        }
      }
    }, HINT_SILENCE_MS);

    recognition.onresult = (event: { results: SpeechRecognitionResultList }) => {
      let interim = '';
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          finalTranscript += result[0].transcript + ' ';
        } else {
          interim += result[0].transcript;
        }
      }
      setTranscript((finalTranscript + interim).trim());

      // Reset silence timer — submit after 2.5s of silence
      if (silenceTimer) clearTimeout(silenceTimer);
      silenceTimer = setTimeout(() => {
        const text = finalTranscript.trim();
        if (text.length > 0) {
          stopListening();
          handleAnswerReceived(text);
        }
      }, 2500);
    };

    recognition.onerror = (event: { error: string }) => {
      console.warn('[RevisionSession] Speech recognition error:', event.error);
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setIsListening(false);
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      if (finalTranscript.trim().length > 0) {
        handleAnswerReceived(finalTranscript.trim());
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
    setConversationState('listening');

    // Internal restart function for after hints
    function startListeningInternal() {
      if (recognitionRef.current) return; // already listening
      const r2 = new (SpeechRecognitionAPI as { new(): SpeechRecognitionInstance })();
      r2.lang = 'en-IN';
      r2.interimResults = true;
      r2.continuous = true;
      r2.maxAlternatives = 1;
      r2.onresult = recognition.onresult;
      r2.onerror = recognition.onerror;
      r2.onend = recognition.onend;
      recognitionRef.current = r2;
      r2.start();
      setIsListening(true);
      setConversationState('listening');
    }
  }, []);

  // ─── Speak question with natural intro ────────────────────

  const speakQuestion = useCallback((question: Question, qNum: number, lastResult?: 'correct' | 'partial' | 'incorrect') => {
    setConversationState('speaking');
    setTutorMessage('');

    // Build a natural intro
    let intro = '';

    // First question — no transition needed
    if (qNum === 1) {
      intro = '';
    } else {
      // Mid-session encouragement every 3-4 questions
      if (qNum % 4 === 0) {
        intro = pickRandom(ENCOURAGEMENTS_MID) + ' ';
      }

      // Transition based on last answer
      if (lastResult === 'correct') {
        intro += pickRandom(CORRECT_TRANSITIONS) + ' ';
      } else if (lastResult === 'partial') {
        intro += pickRandom(PARTIAL_TRANSITIONS) + ' ';
      } else if (lastResult === 'incorrect') {
        intro += pickRandom(INCORRECT_TRANSITIONS) + ' ';
      }
    }

    // Question type context
    const typeIntro = question.type === 'mcq' ? 'This is a multiple choice question. ' :
      question.type === 'fill-in-blank' ? 'Fill in the blank. ' :
      question.type === 'step-wise-process' ? 'Tell me the steps. ' : '';

    const fullText = intro + typeIntro + question.text;
    setTutorMessage(intro.trim());

    speak(fullText, () => {
      startListening();
    });
  }, [startListening]);

  // ─── Start session with warm greeting ─────────────────────

  const handleStart = useCallback(async () => {
    setPhase('loading');
    setErrorMsg('');

    // Warm up speech synthesis
    window.speechSynthesis.cancel();

    try {
      const newSession = await SessionManager.startSession(STUDENT_ID);

      if (newSession.questions.length === 0) {
        setErrorMsg('No questions available yet. Ask your teacher to upload content and generate questions first.');
        setPhase('error');
        return;
      }

      setSession(newSession);
      sessionRef.current = newSession;

      // Reset conversation context
      conversationCtx.current = {
        previousTopics: [],
        recentStruggles: [],
        questionsAnswered: 0,
        correctStreak: 0,
      };

      const firstQ = newSession.questions[0] ?? null;
      setCurrentQuestion(firstQ);
      setQuestionNumber(1);

      // Greeting phase — speak a warm greeting, then ask first question
      setPhase('greeting');
      const greeting = pickRandom(GREETINGS);
      setTutorMessage(greeting);
      setConversationState('speaking');

      speak(greeting, () => {
        // Small pause after greeting, then ask first question
        setTimeout(() => {
          setPhase('active');
          if (firstQ) speakQuestion(firstQ, 1);
        }, 600);
      });
    } catch (err) {
      console.error('[RevisionSession] Start failed:', err);
      setErrorMsg('Could not start the session. Please check your connection and try again.');
      setPhase('error');
    }
  }, [speakQuestion]);

  // ─── Handle answer from transcript ──────────────────────

  const handleAnswerReceived = useCallback(
    async (answerText: string, sessionOverride?: Session) => {
      const s = sessionOverride ?? sessionRef.current;
      const q = currentQuestionRef.current;
      if (!s || !q) return;

      setConversationState('evaluating');
      setShowFeedback(false);
      setTutorMessage('Let me check that...');
      stopListening();

      try {
        const qId = s.questions[s.currentQuestionIndex]?.id;
        if (!qId) return;

        const result = await SessionManager.submitAnswer(s.id, qId, answerText);
        setFeedback(result);
        setShowFeedback(true);

        // Update conversation context
        const ctx = conversationCtx.current;
        ctx.questionsAnswered++;
        if (q.linkedConcepts.length > 0) {
          ctx.previousTopics.push(q.linkedConcepts[0]);
        }

        if (result.correctness === 'correct') {
          ctx.correctStreak++;
        } else {
          ctx.correctStreak = 0;
          if (result.correctness === 'incorrect' && q.linkedConcepts.length > 0) {
            ctx.recentStruggles.push(q.linkedConcepts[0]);
          }
        }

        // Build what the tutor says after evaluation
        let spokenFeedback = result.feedbackText;

        // For incorrect answers, also speak the concept explanation
        if (result.correctness === 'incorrect' && result.conceptExplanation) {
          spokenFeedback += ' ' + result.conceptExplanation;
        }

        setConversationState('speaking');
        speak(spokenFeedback, () => {
          setConversationState('idle');

          // For correct/incorrect: auto-advance after a pause
          // For partial: wait for retry or manual advance
          if (result.correctness === 'correct') {
            setTimeout(() => advanceToNext(s, 'correct'), 1500);
          } else if (result.correctness === 'incorrect') {
            // Longer pause after explanation, then advance
            setTimeout(() => advanceToNext(s, 'incorrect'), 2500);
          }
          // partial: user can retry or tap next
        });
      } catch (err) {
        console.error('[RevisionSession] Evaluation failed:', err);
        const fallbackFeedback = "Hmm, let me skip that one. Let's try another!";
        setFeedback({
          correctness: 'partial',
          score: 0.3,
          missingKeywords: [],
          feedbackText: fallbackFeedback,
        });
        setShowFeedback(true);
        speak(fallbackFeedback, () => {
          setTimeout(() => advanceToNext(s, 'partial'), 2000);
        });
      }
    },
    [],
  );

  // ─── Advance to next question ───────────────────────────

  const advanceToNext = useCallback(
    (sessionOverride?: Session, lastResult?: 'correct' | 'partial' | 'incorrect') => {
      const s = sessionOverride ?? sessionRef.current;
      if (!s) return;

      stopSpeaking();
      stopListening();

      const next = SessionManager.loadNextQuestion(s);
      if (next) {
        setCurrentQuestion(next);
        setQuestionNumber((n) => n + 1);
        setFeedback(null);
        setShowFeedback(false);
        setTranscript('');
        speakQuestion(next, questionNumber + 1, lastResult);
      } else {
        handleEndSession();
      }
    },
    [speakQuestion, stopListening, questionNumber],
  );

  // ─── Retry (partial answers) ────────────────────────────

  const handleRetry = useCallback(() => {
    setFeedback(null);
    setShowFeedback(false);
    setTranscript('');
    setTutorMessage('');
    stopSpeaking();
    if (currentQuestion) {
      setConversationState('speaking');
      speak("Okay, let's try that again. Take your time!", () => {
        speakQuestion(currentQuestion, questionNumber);
      });
    }
  }, [currentQuestion, speakQuestion, questionNumber]);

  // ─── Skip / Next for partial answers ────────────────────

  const handleSkip = useCallback(() => {
    stopSpeaking();
    stopListening();
    advanceToNext(undefined, feedback?.correctness ?? 'partial');
  }, [advanceToNext, stopListening, feedback]);

  // ─── Tap mic to toggle listening ────────────────────────

  const handleMicTap = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      stopSpeaking();
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  // ─── End session ────────────────────────────────────────

  const handleEndSession = useCallback(async () => {
    const s = sessionRef.current;
    if (!s) return;

    stopSpeaking();
    stopListening();

    // Speak a warm wrap-up
    const wrapUp = pickRandom(SESSION_WRAP);
    setConversationState('speaking');
    setTutorMessage(wrapUp);
    speak(wrapUp, async () => {
      try {
        const result = await SessionManager.completeSession(s.id);
        setSummary(result);
        setPhase('summary');
      } catch (err) {
        console.error('[RevisionSession] Complete failed:', err);
        setSummary({
          totalQuestions: s.questions.length,
          correctCount: 0,
          partialCount: 0,
          score: 0,
          keywordsToRemember: [],
          topicsToRevisit: [],
          encouragingMessage: "Great effort today! Every session makes you stronger.",
        });
        setPhase('summary');
      }
    });
  }, [stopListening]);

  // ─── Render: Idle ───────────────────────────────────────

  if (phase === 'idle') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] px-4 text-center">
        <div className="w-20 h-20 rounded-full bg-primary-950/60 border border-primary-800/40 flex items-center justify-center mb-6">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-10 h-10 text-primary-400">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z" />
          </svg>
        </div>
        <h2 className="font-heading text-xl font-semibold text-surface-100 mb-2">
          Revision Session
        </h2>
        <p className="text-surface-400 text-sm max-w-[280px]">
          Tap Start to begin a voice-guided revision. Your tutor will read questions, listen to your answers, and help you learn.
        </p>
        <button
          onClick={handleStart}
          className="mt-8 px-8 py-3 rounded-2xl bg-gradient-to-r from-primary-600 to-primary-500 text-white font-medium text-sm min-h-[48px] min-w-[48px] active:scale-95 transition-transform"
        >
          Start Revision
        </button>
      </div>
    );
  }

  // ─── Render: Loading ────────────────────────────────────

  if (phase === 'loading') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <div className="w-16 h-16 rounded-full bg-primary-500/20 animate-breathe flex items-center justify-center">
          <div className="w-10 h-10 rounded-full border-2 border-primary-400 border-t-transparent animate-spin" />
        </div>
        <p className="text-sm text-surface-400">Getting your session ready…</p>
      </div>
    );
  }

  // ─── Render: Greeting ───────────────────────────────────

  if (phase === 'greeting') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6 px-4">
        <div className="w-20 h-20 rounded-full bg-primary-500/20 animate-breathe flex items-center justify-center">
          <span className="text-3xl">👋</span>
        </div>
        <p className="text-center text-surface-200 text-base leading-relaxed max-w-[300px]">
          {tutorMessage}
        </p>
        <ConversationIndicator state={conversationState} />
      </div>
    );
  }

  // ─── Render: Error ──────────────────────────────────────

  if (phase === 'error') {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] px-4 text-center gap-4">
        <div className="w-16 h-16 rounded-full bg-info-500/15 border border-info-500/30 flex items-center justify-center">
          <span className="text-2xl">💡</span>
        </div>
        <p className="text-sm text-surface-300 max-w-[280px]">{errorMsg}</p>
        <button
          onClick={handleStart}
          className="px-6 py-2.5 rounded-xl bg-primary-600/80 text-white text-sm font-medium min-h-[48px] active:scale-95 transition-transform"
        >
          Try Again
        </button>
      </div>
    );
  }

  // ─── Render: Summary ────────────────────────────────────

  if (phase === 'summary' && summary) {
    return <SessionSummaryView summary={summary} onNewSession={() => {
      setPhase('idle');
      setSession(null);
      setCurrentQuestion(null);
      setFeedback(null);
      setSummary(null);
      setTranscript('');
      setTutorMessage('');
      setQuestionNumber(1);
    }} />;
  }

  // ─── Render: Active session ─────────────────────────────

  const totalQuestions = session?.questions.length ?? 0;

  return (
    <div className="flex flex-col min-h-[60vh] gap-4">
      {/* Progress + End */}
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <ProgressIndicator current={questionNumber} total={totalQuestions} />
        </div>
        <EndSessionButton onClick={handleEndSession} />
      </div>

      {/* Tutor message (transitions, encouragements) */}
      {tutorMessage && !showFeedback && (
        <div className="px-3 py-2 rounded-xl bg-primary-950/30 border border-primary-800/20">
          <p className="text-xs text-primary-300 italic">{tutorMessage}</p>
        </div>
      )}

      {/* Question */}
      <div className="flex-1 flex flex-col gap-4">
        {currentQuestion && (
          <QuestionDisplay question={currentQuestion} isVisible />
        )}

        {/* Conversation indicator + Mic */}
        <div className="flex flex-col items-center gap-3 py-2">
          <ConversationIndicator state={conversationState} />

          {/* Mic button */}
          <button
            type="button"
            onClick={handleMicTap}
            aria-label={isListening ? 'Stop listening' : 'Start listening'}
            className="relative flex items-center justify-center"
          >
            {isListening && (
              <span className="absolute h-20 w-20 rounded-full bg-primary-500/20 animate-ping" />
            )}
            <div className={`
              relative z-10 flex items-center justify-center h-16 w-16 rounded-full
              transition-all duration-300 min-h-[48px] min-w-[48px]
              ${isListening
                ? 'bg-primary-500 shadow-lg shadow-primary-500/30 scale-110'
                : 'bg-primary-600 hover:bg-primary-500 active:scale-95'}
            `}>
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="h-7 w-7 text-white">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z" />
              </svg>
            </div>
          </button>
        </div>

        {/* Transcript */}
        {transcript && (
          <AnswerTranscript text={transcript} displayDuration={TRANSCRIPT_DISPLAY_MS} />
        )}

        {/* Feedback */}
        <FeedbackDisplay
          result={feedback}
          isVisible={showFeedback}
          onRetry={feedback?.correctness === 'partial' ? handleRetry : undefined}
        />

        {/* Skip button for partial answers */}
        {showFeedback && feedback?.correctness === 'partial' && (
          <button
            onClick={handleSkip}
            className="self-center px-5 py-2 rounded-xl text-surface-400 text-xs hover:text-surface-200 transition-colors"
          >
            Skip to next →
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Session Summary sub-component ──────────────────────────

function SessionSummaryView({
  summary,
  onNewSession,
}: {
  summary: SessionSummary;
  onNewSession: () => void;
}) {
  const scorePct = Math.round(summary.score);

  return (
    <div className="flex flex-col items-center min-h-[60vh] px-2 py-4 gap-6">
      {/* Score circle */}
      <div className="relative w-28 h-28 flex items-center justify-center">
        <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="44" fill="none" stroke="currentColor" strokeWidth="6" className="text-dark-elevated" />
          <circle
            cx="50" cy="50" r="44" fill="none" strokeWidth="6"
            strokeDasharray={`${scorePct * 2.76} 276`}
            strokeLinecap="round"
            className={scorePct >= 75 ? 'text-success-400' : scorePct >= 50 ? 'text-warning-400' : 'text-info-400'}
          />
        </svg>
        <span className="font-heading text-2xl font-bold text-surface-100">{scorePct}%</span>
      </div>

      <p className="text-center text-surface-200 text-sm leading-relaxed max-w-[300px]">
        {summary.encouragingMessage}
      </p>

      {/* Stats */}
      <div className="flex gap-4 text-center">
        <Stat label="Correct" value={summary.correctCount} color="text-success-400" />
        <Stat label="Partial" value={summary.partialCount} color="text-warning-400" />
        <Stat label="Total" value={summary.totalQuestions} color="text-surface-400" />
      </div>

      {/* Keywords to remember */}
      {summary.keywordsToRemember.length > 0 && (
        <div className="w-full">
          <p className="text-xs font-medium text-surface-500 mb-2">Keywords to remember</p>
          <div className="flex flex-wrap gap-1.5">
            {summary.keywordsToRemember.map((kw) => (
              <span key={kw} className="text-xs px-2.5 py-1 rounded-full bg-primary-950/60 text-primary-300 border border-primary-800/30">
                {kw}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Topics to revisit */}
      {summary.topicsToRevisit.length > 0 && (
        <div className="w-full">
          <p className="text-xs font-medium text-surface-500 mb-2">Topics to revisit</p>
          <div className="flex flex-wrap gap-1.5">
            {summary.topicsToRevisit.map((t) => (
              <span key={t} className="text-xs px-2.5 py-1 rounded-full bg-accent-950/60 text-accent-300 border border-accent-800/30">
                {t}
              </span>
            ))}
          </div>
        </div>
      )}

      <button
        onClick={onNewSession}
        className="mt-2 px-8 py-3 rounded-2xl bg-gradient-to-r from-primary-600 to-primary-500 text-white font-medium text-sm min-h-[48px] min-w-[48px] active:scale-95 transition-transform"
      >
        Start Another Session
      </button>
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div>
      <p className={`font-heading text-xl font-bold ${color}`}>{value}</p>
      <p className="text-xs text-surface-500">{label}</p>
    </div>
  );
}
