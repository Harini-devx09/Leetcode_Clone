'use client';

import React, { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Mic, MicOff, Timer, Volume2, CheckCircle2, XCircle,
  AlertCircle, Loader2, Sparkles, ArrowRight, Brain,
  Clock, MessageSquare, ChevronRight, ArrowLeft, SkipForward,
} from 'lucide-react';
import AppLayout from '@/src/components/AppLayout';
import { SpeechService } from '@/src/lib/interview/speechService';
import {
  Question, AnswerEvaluation, InterviewQuestion as InterviewQ,
} from '@/src/lib/interview/types';
import { supabase } from '@/src/utils/supabaseClient';

type SessionPhase = 'init' | 'ready' | 'speaking-question' | 'listening' | 'processing' | 'evaluating' | 'feedback' | 'completed';

const DURATION = 300;
const SILENCE_TIMEOUT = 3500;

export default function InterviewSessionPage() {
  return (
    <Suspense fallback={
      <AppLayout>
        <div className="flex-1 p-6 flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      </AppLayout>
    }>
      <InterviewSession />
    </Suspense>
  );
}

function InterviewSession() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const speechRef = useRef<SpeechService | null>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const transcriptRef = useRef('');
  const interimTranscriptRef = useRef('');
  const questionsRef = useRef<InterviewQ[]>([]);
  const currentQuestionRef = useRef<InterviewQ | null>(null);
  const phaseRef = useRef<SessionPhase>('init');
  const currentIndexRef = useRef(0);
  const stopFnRef = useRef<(() => void) | null>(null);

  const [phase, setPhase] = useState<SessionPhase>('init');
  const [error, setError] = useState<string | null>(null);
  const [browserSupported, setBrowserSupported] = useState<boolean | null>(null);

  const [config] = useState(() => ({
    category: searchParams.get('category') || '',
    language: searchParams.get('language') || undefined,
    topics: (searchParams.get('topics') || '').split(',').filter(Boolean),
    difficulty: searchParams.get('difficulty') || 'mixed',
  }));

  const [questions, setQuestions] = useState<InterviewQ[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [elapsedTime, setElapsedTime] = useState(0);
  const [feedback, setFeedback] = useState<AnswerEvaluation | null>(null);
  const [micPermission, setMicPermission] = useState<boolean | null>(null);
  const [isSessionSaved, setIsSessionSaved] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [askedQuestions, setAskedQuestions] = useState<string[]>([]);
  const [authChecked, setAuthChecked] = useState(false);

  const currentQuestion = questions[currentIndex] || null;
  const handleInterviewEndRef = useRef<() => Promise<void>>();

  // Sync refs with state
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { currentIndexRef.current = currentIndex; }, [currentIndex]);
  useEffect(() => { questionsRef.current = questions; }, [questions]);
  useEffect(() => { currentQuestionRef.current = currentQuestion; }, [currentQuestion]);
  useEffect(() => { transcriptRef.current = transcript; }, [transcript]);
  useEffect(() => { interimTranscriptRef.current = interimTranscript; }, [interimTranscript]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const service = new SpeechService();
    speechRef.current = service;
    setBrowserSupported(service.isSupported);

    return () => {
      service.destroy();
    };
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    navigator.mediaDevices.getUserMedia({ audio: true })
      .then(() => setMicPermission(true))
      .catch(() => setMicPermission(false));
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user?.id) {
        setUserId(session.user.id);
        setAuthChecked(true);
      } else {
        const returnUrl = encodeURIComponent(window.location.pathname + window.location.search);
        router.push(`/auth/login?redirect=${returnUrl}`);
      }
    });
  }, [router]);

  useEffect(() => {
    if (phase === 'listening' || phase === 'speaking-question') {
      timerRef.current = setInterval(() => {
        setElapsedTime((prev) => prev >= DURATION ? prev : prev + 1);
      }, 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [phase]);

  useEffect(() => {
    if (elapsedTime >= DURATION && phase !== 'completed') {
      handleInterviewEnd();
    }
  }, [elapsedTime]);

  const checkAndEval = useCallback((text: string) => {
    const q = currentQuestionRef.current;
    if (!q) return;
    const trimmed = text.trim();
    if (!trimmed) return;

    setPhase('processing');

    setQuestions((prev) => {
      const updated = [...prev];
      const idx = updated.findIndex((item) => item.id === q.id);
      if (idx >= 0) {
        updated[idx] = { ...updated[idx], userAnswer: trimmed, answeredAt: Date.now() };
      }
      return updated;
    });

    (async () => {
      try {
        const res = await fetch('/api/interview/evaluate-answer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: q.question, userAnswer: trimmed }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({})) as { error?: string };
          throw new Error(errData.error || 'Evaluation failed');
        }

        const data = await res.json() as { evaluation: AnswerEvaluation };
        const evaluation = data.evaluation;

        setQuestions((prev) => {
          const updated = [...prev];
          const idx = updated.findIndex((item) => item.id === q.id);
          if (idx >= 0) updated[idx] = { ...updated[idx], evaluation };
          return updated;
        });

        setFeedback(evaluation);
        setPhase('feedback');
      } catch (err) {
        console.error('Evaluation failed:', err);
        setPhase('listening');
      }
    })();
  }, []);

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const resetSilenceTimer = useCallback(() => {
    clearSilenceTimer();
    silenceTimerRef.current = setTimeout(() => {
      const service = speechRef.current;
      if (service && service.isActive) {
        service.stopListening();
        const latestText = transcriptRef.current;
        if (latestText.trim()) {
          checkAndEval(latestText);
        }
      }
    }, SILENCE_TIMEOUT);
  }, [clearSilenceTimer, checkAndEval]);

  const askQuestion = useCallback(async (q: InterviewQ) => {
    if (!speechRef.current) return;

    setPhase('speaking-question');
    setTranscript('');
    setInterimTranscript('');
    transcriptRef.current = '';
    interimTranscriptRef.current = '';
    setFeedback(null);
    clearSilenceTimer();

    setQuestions((prev) => {
      const updated = [...prev];
      const idx = updated.findIndex((item) => item.id === q.id);
      if (idx >= 0) updated[idx] = { ...updated[idx], startedAt: Date.now() };
      return updated;
    });

    const service = speechRef.current;
    await service.speak(q.question.text);
    if (phaseRef.current === 'speaking-question') {
      startListening();
    }
  }, [clearSilenceTimer]);

  const startListening = useCallback(() => {
    if (!speechRef.current) return;

    const service = speechRef.current;
    setPhase('listening');
    setTranscript('');
    setInterimTranscript('');
    transcriptRef.current = '';
    interimTranscriptRef.current = '';

    let finalText = '';

    service.onTranscript((text: string, isFinal: boolean) => {
      if (isFinal) {
        finalText += (finalText ? ' ' : '') + text;
        transcriptRef.current = finalText;
        setTranscript(finalText);
        setInterimTranscript('');
        interimTranscriptRef.current = '';
        resetSilenceTimer();
      } else {
        interimTranscriptRef.current = text;
        setInterimTranscript(text);
      }
    });

    service.onError((err: string) => {
      console.error('[Session] Speech error:', err);
      setError(err);
      setPhase('ready');
    });

    service.onEnd(() => {
      // no-op; auto-restart is handled inside SpeechService
    });

    service.startListening();

    stopFnRef.current = () => {
      console.log('[Session] Stop & Evaluate triggered');
      clearSilenceTimer();
      service.stopListening();
      const currentFinal = finalText;
      if (currentFinal.trim()) {
        checkAndEval(currentFinal);
      }
    };
  }, [resetSilenceTimer, clearSilenceTimer, checkAndEval]);

  const evaluateCurrentAnswer = useCallback((answerText: string) => {
    checkAndEval(answerText);
  }, [checkAndEval]);

  const stopRecording = useCallback(() => {
    if (stopFnRef.current) {
      stopFnRef.current();
    }
  }, []);

  const handleSkip = useCallback(() => {
    console.log('[Session] Skipping question');
    const service = speechRef.current;
    if (service) service.stopListening();
    clearSilenceTimer();

    const idx = currentIndexRef.current;
    setQuestions((prev) => {
      const updated = [...prev];
      if (updated[idx]) {
        updated[idx] = { ...updated[idx], skipped: true, answeredAt: Date.now() };
      }
      return updated;
    });

    const nextIndex = idx + 1;
    if (nextIndex >= questionsRef.current.length) {
      handleInterviewEnd();
      return;
    }

    setCurrentIndex(nextIndex);
    setTranscript('');
    setInterimTranscript('');
    transcriptRef.current = '';
    interimTranscriptRef.current = '';
    setFeedback(null);
    setPhase('feedback');
  }, [clearSilenceTimer]);

  const handleNext = useCallback(async () => {
    console.log('[Session] Next question');
    const nextIndex = currentIndexRef.current + 1;
    const qs = questionsRef.current;

    if (nextIndex >= qs.length) {
      const answeredQ = qs.filter((q) => q.evaluation);
      const skippedQ = qs.filter((q) => q.skipped && !q.evaluation);
      if (answeredQ.length > 0 && skippedQ.length === 0) {
        await handleInterviewEndRef.current?.();
        return;
      }
    }

    setCurrentIndex(nextIndex);
    setTranscript('');
    setInterimTranscript('');
    transcriptRef.current = '';
    interimTranscriptRef.current = '';
    setFeedback(null);
    setPhase('ready');

    const answeredQ = qs.filter((q) => q.evaluation);
    if (answeredQ.length >= 2 && !qs[nextIndex]) {
      try {
        const res = await fetch('/api/interview/generate-questions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            config: {
              category: config.category,
              language: config.language,
              topics: config.topics,
              difficulty: config.difficulty,
            },
            previousAnswers: answeredQ.map((q) => ({
              score: q.evaluation?.score || 50,
              difficulty: q.question.difficulty,
            })),
            previousQuestionTexts: askedQuestions,
          }),
        });

        if (res.ok) {
          const data = await res.json() as { questions: Question[] };
          const newQuestionTexts = data.questions.map((q) => q.text);
          setAskedQuestions((prev) => [...prev, ...newQuestionTexts]);
          const newQuestions: InterviewQ[] = data.questions.map((q) => ({
            id: q.id,
            question: q,
          }));
          setQuestions((prev) => [...prev, ...newQuestions]);
        }
      } catch (e) {
        console.warn('[Session] Failed to generate more questions:', e);
      }
    }

    setTimeout(() => {
      const currentQs = questionsRef.current;
      const nextQ = currentQs[nextIndex];
      if (nextQ) {
        if ((nextQ.skipped && !nextQ.evaluation) || !nextQ.evaluation) {
          askQuestion(nextQ);
        } else {
          setPhase('feedback');
          setFeedback(nextQ.evaluation || null);
          setTranscript(nextQ.userAnswer || '');
          transcriptRef.current = nextQ.userAnswer || '';
        }
      }
    }, 150);
  }, [config, askedQuestions, askQuestion]);

  const handlePrevious = useCallback(() => {
    console.log('[Session] Previous question');
    const prevIndex = currentIndexRef.current - 1;
    if (prevIndex < 0) return;

    const prevQ = questionsRef.current[prevIndex];
    setCurrentIndex(prevIndex);
    setTranscript(prevQ?.userAnswer || '');
    setInterimTranscript('');
    transcriptRef.current = prevQ?.userAnswer || '';
    interimTranscriptRef.current = '';

    if (prevQ?.evaluation) {
      setFeedback(prevQ.evaluation);
      setPhase('feedback');
    } else if (prevQ?.skipped) {
      setPhase('feedback');
      setFeedback(null);
    } else {
      setPhase('ready');
      setFeedback(null);
    }
  }, []);

  const handleAnswerSkipped = useCallback(() => {
    const q = currentQuestionRef.current;
    if (q) {
      askQuestion(q);
    }
  }, [askQuestion]);

  const handleInterviewEnd = useCallback(async () => {
    if (isSessionSaved) return;
    setIsSessionSaved(true);
    setPhase('completed');

    if (timerRef.current) clearInterval(timerRef.current);

    const qs = questionsRef.current;
    const answeredQuestions = qs.filter((q) => q.userAnswer && q.evaluation);
    const skippedCount = qs.filter((q) => q.skipped).length;

    if (answeredQuestions.length > 0 && userId && sessionId) {
      try {
        const responseTimes = answeredQuestions
          .filter((q) => q.startedAt && q.answeredAt)
          .map((q) => (q.answeredAt! - q.startedAt!) / 1000);
        const avgResponseTime = responseTimes.length > 0
          ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length
          : 0;

        const summaryRes = await fetch('/api/interview/generate-summary', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            questions: answeredQuestions.map((q) => ({
              question: q.question.text,
              answer: q.userAnswer || '',
              score: q.evaluation?.score || 0,
            })),
            extra: {
              questionsAnswered: answeredQuestions.length,
              questionsSkipped: skippedCount,
              avgResponseTime,
              totalDuration: elapsedTime,
            },
          }),
        });

        if (summaryRes.ok) {
          const summaryData = await summaryRes.json();

          const saveRes = await fetch('/api/interview/save-report', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sessionId,
              userId,
              overallScore: summaryData.overallScore || 0,
              technicalScore: summaryData.technicalScore || 0,
              communicationScore: summaryData.communicationScore || 0,
              confidenceScore: summaryData.confidenceScore || 0,
              accuracyScore: summaryData.accuracyScore || 0,
              strengths: summaryData.strengths || [],
              weaknesses: summaryData.weaknesses || [],
              topicsToImprove: summaryData.topicsToImprove || [],
              learningRecommendations: summaryData.learningRecommendations || [],
              timeline: answeredQuestions.map((q) => ({
                time: q.answeredAt ? (q.answeredAt - (q.startedAt || q.answeredAt)) / 1000 : 0,
                questionId: q.id,
                score: q.evaluation?.score || 0,
              })),
            }),
          });

          if (saveRes.ok) {
            const saveData = await saveRes.json() as { reportId: string };
            router.push(`/interview/report/${saveData.reportId}`);
            return;
          }
        }
      } catch (e) {
        console.error('[Session] Failed to generate/save report:', e);
      }
    }

    if (sessionId) {
      try {
        await fetch('/api/interview/update-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId,
            updates: { status: 'completed', completedAt: new Date().toISOString() },
          }),
        });
      } catch (e) {
        console.warn('[Session] Failed to update session:', e);
      }
    }

    router.push('/interview/history');
  }, [isSessionSaved, userId, sessionId, elapsedTime, router]);

  useEffect(() => {
    handleInterviewEndRef.current = handleInterviewEnd;
  }, [handleInterviewEnd]);

  const initializeInterview = useCallback(async () => {
    const uid = userId;
    if (!uid) {
      setError('You must be logged in to start an interview');
      return;
    }

    setPhase('init');
    setError(null);

    try {
      const sessionRes = await fetch('/api/interview/create-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: uid,
          config: {
            category: config.category,
            language: config.language,
            topics: config.topics,
            difficulty: config.difficulty,
          },
        }),
      });
      if (!sessionRes.ok) {
        const errData = await sessionRes.json().catch(() => ({})) as { error?: string };
        throw new Error(errData.error || 'Failed to create session');
      }
      const sessionData = await sessionRes.json() as { session: { id: string } };
      setSessionId(sessionData.session.id);

      const res = await fetch('/api/interview/generate-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config: {
            category: config.category,
            language: config.language,
            topics: config.topics,
            difficulty: config.difficulty,
          },
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error((errData as { error?: string }).error || 'Failed to generate questions');
      }

      const data = await res.json() as { questions: Question[] };
      const questionTexts = data.questions.map((q) => q.text);
      setAskedQuestions(questionTexts);

      const interviewQuestions: InterviewQ[] = data.questions.map((q) => ({
        id: q.id,
        question: q,
      }));

      setQuestions(interviewQuestions);
      setPhase('ready');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to initialize';
      setError(message);
      setPhase('init');
    }
  }, [config, userId]);

  useEffect(() => {
    if (phase === 'ready' && questions.length > 0 && !currentQuestion?.evaluation) {
      askQuestion(questions[0]);
    }
  }, [phase, questions, askQuestion, currentQuestion]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const remaining = DURATION - elapsedTime;
  const progress = (elapsedTime / DURATION) * 100;
  const isLowTime = remaining <= 60;

  if (browserSupported === false) {
    return (
      <AppLayout>
        <div className="flex-1 w-full max-w-[800px] mx-auto flex flex-col items-center justify-center gap-4 p-6">
          <AlertCircle className="w-12 h-12 text-yellow-400" />
          <h2 className="text-lg font-bold text-text-main">Browser Not Supported</h2>
          <p className="text-sm text-text-muted text-center">
            Speech recognition is not supported in this browser. Please use Chrome, Edge, or Safari.
          </p>
          <button
            onClick={() => router.push('/interview')}
            className="px-6 py-2.5 rounded-xl text-xs font-bold bg-primary text-black transition-all cursor-pointer select-none"
          >
            Back to Dashboard
          </button>
        </div>
      </AppLayout>
    );
  }

  if (error) {
    return (
      <AppLayout>
        <div className="flex-1 w-full max-w-[800px] mx-auto flex flex-col items-center justify-center gap-4 p-6">
          <XCircle className="w-12 h-12 text-red-400" />
          <h2 className="text-lg font-bold text-text-main">Failed to Start Interview</h2>
          <p className="text-sm text-text-muted text-center">{error}</p>
          <button
            onClick={() => router.push('/interview')}
            className="px-6 py-2.5 rounded-xl text-xs font-bold bg-primary text-black transition-all cursor-pointer select-none"
          >
            Back to Dashboard
          </button>
        </div>
      </AppLayout>
    );
  }

  const getScoreColor = (score: number) => {
    if (score >= 70) return 'text-green-400';
    if (score >= 40) return 'text-yellow-400';
    return 'text-red-400';
  };

  const getScoreBarColor = (score: number) => {
    if (score >= 70) return 'bg-green-400';
    if (score >= 40) return 'bg-yellow-400';
    return 'bg-red-400';
  };

  return (
    <AppLayout>
      <div className="flex-1 w-full max-w-[1000px] mx-auto flex flex-col gap-4 select-none font-sans pb-6">
        <div className="flex items-center justify-between">
          <div className="flex flex-col gap-0.5">
            <span className="text-[10px] font-bold font-mono uppercase text-primary tracking-wider flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> Voice Interview
            </span>
            <h2 className="text-lg font-black text-text-main tracking-tight">AI Interview Session</h2>
          </div>

          <div className={`flex items-center gap-2 px-4 py-2 rounded-xl border font-mono font-bold
            ${isLowTime ? 'bg-red-400/10 border-red-400/30 text-red-400' : 'bg-bg-card border-border-card/60 text-text-main'}`}
          >
            <Clock className={`w-4 h-4 ${isLowTime ? 'animate-pulse' : ''}`} />
            <span className="text-sm">{formatTime(remaining)}</span>
          </div>
        </div>

        <div className="w-full h-1 bg-bg-card rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-1000 ease-linear ${isLowTime ? 'bg-red-400' : 'bg-primary'}`}
            style={{ width: `${Math.min(100, progress)}%` }}
          />
        </div>

        <div className="bg-bg-card border border-border-card/70 rounded-2xl shadow-[0_4px_24px_-8px_rgba(0,0,0,0.3)] flex flex-col min-h-[500px]">
          <div className="flex-1 p-6 flex flex-col gap-4">
            {phase === 'init' && !authChecked && (
              <div className="flex-1 flex flex-col items-center justify-center gap-4">
                <Loader2 className="w-6 h-6 text-primary animate-spin" />
                <p className="text-sm text-text-muted font-semibold">Checking authentication...</p>
              </div>
            )}

            {phase === 'init' && authChecked && !userId && (
              <div className="flex-1 flex flex-col items-center justify-center gap-4">
                <AlertCircle className="w-12 h-12 text-yellow-400" />
                <p className="text-sm text-text-muted text-center">You must be logged in to start an interview.</p>
                <button
                  onClick={() => router.push('/auth/login')}
                  className="px-6 py-2.5 rounded-xl text-xs font-bold bg-primary text-black transition-all cursor-pointer select-none"
                >
                  Go to Login
                </button>
              </div>
            )}

            {phase === 'init' && authChecked && userId && (
              <div className="flex-1 flex flex-col items-center justify-center gap-4">
                <Brain className="w-16 h-16 text-primary/40" />
                <p className="text-sm text-text-muted font-semibold">Ready to start your interview</p>
              </div>
            )}

            {phase !== 'init' && currentQuestion && (
              <>
                <div className="flex items-center gap-2 text-[10px] font-bold font-mono uppercase text-text-muted">
                  <span className="bg-primary/10 text-primary px-2 py-0.5 rounded-md">
                    Q{currentIndex + 1}
                  </span>
                  <span>{currentQuestion.question.topic}</span>
                  <span className={`px-2 py-0.5 rounded-md
                    ${currentQuestion.question.difficulty === 'easy' ? 'bg-green-400/10 text-green-400' : ''}
                    ${currentQuestion.question.difficulty === 'medium' ? 'bg-yellow-400/10 text-yellow-400' : ''}
                    ${currentQuestion.question.difficulty === 'hard' ? 'bg-red-400/10 text-red-400' : ''}
                  `}>
                    {currentQuestion.question.difficulty}
                  </span>
                </div>

                <div className="bg-bg-base/40 border border-border-card/40 rounded-xl p-5">
                  <p className="text-sm text-text-main font-semibold leading-relaxed">
                    {currentQuestion.question.text}
                  </p>
                </div>

                {phase === 'listening' && (
                  <div className="flex-1 flex flex-col gap-2">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold font-mono uppercase text-primary">
                      <MessageSquare className="w-3 h-3" />
                      <span>Your Answer (speaking...)</span>
                      <span className="ml-auto flex gap-1">
                        <span className="w-1.5 h-1.5 bg-primary rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                        <span className="w-1.5 h-1.5 bg-primary rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                        <span className="w-1.5 h-1.5 bg-primary rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                      </span>
                    </div>
                    <div className="bg-bg-base/30 border border-primary/20 rounded-lg p-3.5 min-h-[80px]">
                      {transcript && (
                        <p className="text-sm text-text-main font-medium">{transcript}</p>
                      )}
                      {interimTranscript && (
                        <p className="text-sm text-text-muted/60 italic mt-1">{interimTranscript}</p>
                      )}
                      {!transcript && !interimTranscript && (
                        <p className="text-xs text-text-muted/40 italic">Listening...</p>
                      )}
                    </div>
                  </div>
                )}

                {phase === 'processing' && (
                  <div className="flex-1 flex items-center justify-center gap-3">
                    <Loader2 className="w-5 h-5 text-primary animate-spin" />
                    <span className="text-sm text-text-muted font-semibold">Evaluating your answer...</span>
                  </div>
                )}

                {phase === 'feedback' && feedback && (
                  <div className="flex-1 flex flex-col gap-3">
                    <div className="flex items-center gap-3">
                      <div className={`flex items-center gap-1.5 text-xs font-bold font-mono ${getScoreColor(feedback.score)}`}>
                        {feedback.score >= 70 ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <AlertCircle className="w-4 h-4" />
                        )}
                        Score: {feedback.score}/100
                      </div>
                      <div className="flex-1 h-1.5 bg-bg-base rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${getScoreBarColor(feedback.score)}`}
                          style={{ width: `${feedback.score}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { label: 'Technical', value: feedback.technicalAccuracy },
                        { label: 'Completeness', value: feedback.completeness },
                        { label: 'Communication', value: feedback.communication },
                        { label: 'Confidence', value: feedback.confidence },
                      ].map((dim) => (
                        <div key={dim.label} className="bg-bg-base/20 border border-border-card/30 rounded-lg p-2.5 flex items-center gap-2">
                          <span className="text-[9px] font-mono font-bold uppercase text-text-muted w-20">{dim.label}</span>
                          <div className="flex-1 h-1.5 bg-bg-base rounded-full overflow-hidden">
                            <div className={`h-full rounded-full ${getScoreBarColor(dim.value)}`} style={{ width: `${dim.value}%` }} />
                          </div>
                          <span className={`text-[10px] font-bold font-mono ${getScoreColor(dim.value)}`}>{dim.value}</span>
                        </div>
                      ))}
                    </div>

                    <div className="bg-bg-base/30 border border-border-card/40 rounded-lg p-3.5">
                      <p className="text-xs text-text-main font-medium leading-relaxed">{feedback.feedback}</p>
                    </div>

                    {feedback.modelAnswer && (
                      <div className="bg-bg-base/20 border border-border-card/30 rounded-lg p-3.5">
                        <span className="text-[10px] font-bold font-mono uppercase text-primary block mb-1.5">Ideal Answer</span>
                        <p className="text-xs text-text-muted font-medium leading-relaxed">{feedback.modelAnswer}</p>
                      </div>
                    )}

                    {feedback.missedPoints.length > 0 && (
                      <div className="flex flex-col gap-1.5">
                        <span className="text-[10px] font-bold font-mono uppercase text-yellow-400">Points to improve</span>
                        <div className="flex flex-wrap gap-1.5">
                          {feedback.missedPoints.map((point, i) => (
                            <span key={i} className="px-2.5 py-1 rounded-lg bg-yellow-400/10 border border-yellow-400/20 text-[10px] text-yellow-400 font-semibold">
                              {point}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {feedback.improvementTips.length > 0 && (
                      <div className="flex flex-col gap-1.5">
                        <span className="text-[10px] font-bold font-mono uppercase text-primary">Interview Tips</span>
                        <ul className="flex flex-col gap-1">
                          {feedback.improvementTips.map((tip, i) => (
                            <li key={i} className="flex items-start gap-1.5 text-[11px] text-text-muted font-medium">
                              <ChevronRight className="w-3 h-3 text-primary shrink-0 mt-0.5" />
                              {tip}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {feedback.strengths.length > 0 && (
                      <div className="flex flex-col gap-1.5">
                        <span className="text-[10px] font-bold font-mono uppercase text-green-400">Strengths</span>
                        {feedback.strengths.map((s, i) => (
                          <div key={i} className="flex items-center gap-1.5 text-[11px] text-text-muted font-medium">
                            <CheckCircle2 className="w-3 h-3 text-green-400 shrink-0" />
                            {s}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {phase === 'feedback' && !feedback && currentQuestion?.skipped && (
                  <div className="flex-1 flex flex-col items-center justify-center gap-3">
                    <SkipForward className="w-10 h-10 text-text-muted/40" />
                    <p className="text-sm text-text-muted font-semibold">Question skipped</p>
                    {elapsedTime < DURATION && (
                      <button
                        onClick={handleAnswerSkipped}
                        className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-primary text-black text-xs font-bold hover:shadow-[0_4px_20px_-6px_var(--color-primary)] transition-all cursor-pointer select-none"
                      >
                        <Mic className="w-3.5 h-3.5" /> Answer Now
                      </button>
                    )}
                  </div>
                )}

                {phase === 'completed' && (
                  <div className="flex-1 flex flex-col items-center justify-center gap-3">
                    <CheckCircle2 className="w-12 h-12 text-primary" />
                    <h3 className="text-lg font-bold text-text-main">Interview Complete!</h3>
                    <p className="text-sm text-text-muted">Generating your report...</p>
                    <Loader2 className="w-5 h-5 text-primary animate-spin" />
                  </div>
                )}
              </>
            )}
          </div>

          <div className="border-t border-border-card/40 p-4 flex items-center justify-between">
            <div className="text-[10px] text-text-muted font-mono font-bold">
              Q {Math.min(currentIndex + 1, questions.length)} / {questions.length || '?'}
            </div>

            <div className="flex items-center gap-2">
              {phase === 'listening' && (
                <>
                  <div className="flex items-center gap-1.5 text-[10px] text-primary font-mono font-bold animate-pulse">
                    <Mic className="w-3 h-3" /> Recording
                  </div>
                  <button
                    onClick={handleSkip}
                    className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-bg-card border border-border-card/60 text-text-muted text-xs font-bold transition-all hover:border-border-card cursor-pointer select-none"
                  >
                    <SkipForward className="w-3.5 h-3.5" /> Skip
                  </button>
                  <button
                    onClick={stopRecording}
                    className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-red-400/15 border border-red-400/30 text-red-400 text-xs font-bold transition-all hover:bg-red-400/25 cursor-pointer select-none"
                  >
                    <MicOff className="w-3.5 h-3.5" /> Stop & Evaluate
                  </button>
                </>
              )}

              {phase === 'feedback' && (
                <>
                  {currentIndex > 0 && (
                    <button
                      onClick={handlePrevious}
                      className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-bg-card border border-border-card/60 text-text-muted text-xs font-bold transition-all hover:border-border-card cursor-pointer select-none"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" /> Previous
                    </button>
                  )}
                  <button
                    onClick={handleNext}
                    className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-primary text-black text-xs font-bold hover:shadow-[0_4px_20px_-6px_var(--color-primary)] transition-all cursor-pointer select-none"
                  >
                    {currentIndex < questions.length - 1 ? (
                      <>Next Question <ArrowRight className="w-3.5 h-3.5" /></>
                    ) : (
                      <>View Report <ArrowRight className="w-3.5 h-3.5" /></>
                    )}
                  </button>
                </>
              )}

              {(phase === 'init' || phase === 'ready') && authChecked && userId && (
                <button
                  onClick={initializeInterview}
                  className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-primary text-black text-xs font-bold hover:shadow-[0_4px_20px_-6px_var(--color-primary)] transition-all cursor-pointer select-none"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Start Interview
                </button>
              )}

              {phase === 'speaking-question' && (
                <div className="flex items-center gap-2 text-xs text-text-muted font-semibold">
                  <Volume2 className="w-4 h-4 text-primary animate-pulse" />
                  AI is speaking...
                </div>
              )}

              {phase === 'processing' && (
                <div className="flex items-center gap-2 text-xs text-text-muted font-semibold">
                  <Loader2 className="w-3.5 h-3.5 text-primary animate-spin" />
                  Evaluating...
                </div>
              )}
            </div>
          </div>
        </div>

        {micPermission === false && (
          <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-yellow-400/10 border border-yellow-400/20 text-[11px] text-yellow-400 font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            Microphone access is required for voice interviews. Please grant permission in your browser settings.
          </div>
        )}
      </div>
    </AppLayout>
  );
}
