'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Sparkles, ArrowRight, Check, ChevronRight,
} from 'lucide-react';
import AppLayout from '@/src/components/AppLayout';
import {
  InterviewCategory,
  ProgrammingLanguage,
} from '@/src/lib/interview/types';
import {
  categoryLabels,
  categoryIcons,
  programmingLanguages,
  categoryTopics,
  languageTopics,
} from '@/src/lib/interview/data';

const difficulties = [
  { id: 'easy', label: 'Easy', color: 'text-green-400', bar: 'bg-green-400' },
  { id: 'medium', label: 'Medium', color: 'text-yellow-400', bar: 'bg-yellow-400' },
  { id: 'hard', label: 'Hard', color: 'text-red-400', bar: 'bg-red-400' },
  { id: 'mixed', label: 'Mixed', color: 'text-blue-400', bar: 'bg-blue-400' },
];

const categories: { id: InterviewCategory; icon: string; desc: string }[] = [
  { id: 'programming-languages', icon: 'Code2', desc: 'Test your language proficiency' },
  { id: 'dsa', icon: 'GitBranch', desc: 'Data structures & algorithms' },
  { id: 'machine-learning', icon: 'Brain', desc: 'ML concepts & techniques' },
  { id: 'operating-systems', icon: 'Monitor', desc: 'OS fundamentals' },
  { id: 'dbms', icon: 'Database', desc: 'Database systems & SQL' },
  { id: 'computer-networks', icon: 'Globe', desc: 'Networking concepts' },
  { id: 'algorithms', icon: 'Sigma', desc: 'Algorithm design & analysis' },
  { id: 'aptitude', icon: 'Calculator', desc: 'Quantitative & logical reasoning' },
  { id: 'hr', icon: 'Users', desc: 'Behavioral & HR interview' },
];

const categoryIconMap: Record<string, React.ElementType> = {};
import {
  Code2, GitBranch, Brain, Monitor, Database, Globe, Sigma, Calculator, Users,
} from 'lucide-react';
const iconMap: Record<string, React.ElementType> = {
  Code2, GitBranch, Brain, Monitor, Database, Globe, Sigma, Calculator, Users,
};

export default function InterviewDashboard() {
  const router = useRouter();
  const [isMounted, setIsMounted] = useState(false);
  const [step, setStep] = useState<'category' | 'language' | 'topics' | 'difficulty'>('category');
  const [selectedCategory, setSelectedCategory] = useState<InterviewCategory | null>(null);
  const [selectedLanguage, setSelectedLanguage] = useState<ProgrammingLanguage | null>(null);
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [selectedDifficulty, setSelectedDifficulty] = useState<string | null>(null);

  useEffect(() => { setIsMounted(true); }, []);

  const currentTopics = selectedCategory === 'programming-languages' && selectedLanguage
    ? languageTopics[selectedLanguage]
    : selectedCategory
      ? categoryTopics[selectedCategory]
      : [];

  const toggleTopic = (topicId: string) => {
    setSelectedTopics((prev) =>
      prev.includes(topicId) ? prev.filter((t) => t !== topicId) : [...prev, topicId]
    );
  };

  const canProceedFromCategory = selectedCategory;
  const canProceedFromLanguage = selectedCategory !== 'programming-languages' || !!selectedLanguage;
  const canProceedFromTopics = selectedTopics.length > 0;
  const canStart = selectedCategory && canProceedFromLanguage && selectedTopics.length > 0 && selectedDifficulty;

  const handleStart = () => {
    if (!canStart) return;
    const params = new URLSearchParams({
      category: selectedCategory!,
      topics: selectedTopics.join(','),
      difficulty: selectedDifficulty!,
    });
    if (selectedLanguage) params.set('language', selectedLanguage);
    router.push(`/interview/session?${params.toString()}`);
  };

  if (!isMounted) {
    return (
      <AppLayout>
        <div className="flex-1 p-6 flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="flex-1 w-full max-w-[1200px] mx-auto flex flex-col gap-6 select-none font-sans pb-10">
        {/* Header */}
        <div className="flex flex-col gap-2">
          <span className="text-[10px] font-bold font-mono uppercase text-primary tracking-wider flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" /> AI Voice Interview
          </span>
          <h1 className="text-3xl font-black text-text-main tracking-tight">AI Coding Interview</h1>
          <p className="text-sm text-text-muted font-semibold max-w-[600px]">
            Simulate a real technical interview with AI. Speak your answers naturally — just like a real interview.
          </p>
        </div>

        {/* Progress Steps */}
        <div className="flex items-center gap-2 text-[11px] font-mono font-bold">
          {(['category', 'language', 'topics', 'difficulty'] as const).map((s, i) => {
            const isActive = step === s;
            const isDone = ['category', 'language', 'topics', 'difficulty'].indexOf(step) > i;
            return (
              <React.Fragment key={s}>
                {i > 0 && <ChevronRight className={`w-3.5 h-3.5 ${isDone ? 'text-primary' : 'text-text-muted/40'}`} />}
                <button
                  onClick={() => setStep(s)}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer select-none
                    ${isActive ? 'bg-primary/15 text-primary border border-primary/25' : ''}
                    ${isDone ? 'text-primary/60' : 'text-text-muted/60'}
                  `}
                >
                  {isDone ? <Check className="w-3 h-3 inline mr-1" /> : null}
                  {s === 'category' ? 'Category' : s === 'language' ? 'Language' : s === 'topics' ? 'Topics' : 'Difficulty'}
                </button>
              </React.Fragment>
            );
          })}
        </div>

        {/* Step Content */}
        {step === 'category' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {categories.map((cat) => {
              const Icon = iconMap[cat.icon] || Code2;
              const isSelected = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  onClick={() => {
                    setSelectedCategory(cat.id);
                    setSelectedTopics([]);
                    setSelectedLanguage(null);
                  }}
                  className={`flex items-start gap-3 p-4 rounded-2xl border text-left transition-all duration-200 cursor-pointer select-none
                    ${isSelected
                      ? 'bg-primary/10 border-primary/30 shadow-[0_0_16px_-6px_var(--color-primary)]'
                      : 'bg-bg-card border-border-card/60 hover:border-border-card hover:bg-bg-card/80'
                    }`}
                >
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0
                    ${isSelected ? 'bg-primary/20' : 'bg-bg-base/60'}`}>
                    <Icon className={`w-5 h-5 ${isSelected ? 'text-primary' : 'text-text-muted'}`} />
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className={`text-sm font-bold ${isSelected ? 'text-primary' : 'text-text-main'}`}>
                      {categoryLabels[cat.id]}
                      {isSelected && <Check className="w-3.5 h-3.5 inline ml-1.5" />}
                    </span>
                    <span className="text-[10px] text-text-muted font-semibold">{cat.desc}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {step === 'language' && selectedCategory === 'programming-languages' && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {programmingLanguages.map((lang) => {
              const isSelected = selectedLanguage === lang.id;
              return (
                <button
                  key={lang.id}
                  onClick={() => { setSelectedLanguage(lang.id); setSelectedTopics([]); }}
                  className={`flex flex-col items-center gap-2 p-4 rounded-2xl border transition-all duration-200 cursor-pointer select-none
                    ${isSelected
                      ? 'bg-primary/10 border-primary/30 shadow-[0_0_16px_-6px_var(--color-primary)]'
                      : 'bg-bg-card border-border-card/60 hover:border-border-card hover:bg-bg-card/80'
                    }`}
                >
                  <span className="text-2xl">{lang.icon}</span>
                  <span className={`text-xs font-bold ${isSelected ? 'text-primary' : 'text-text-main'}`}>{lang.label}</span>
                  {isSelected && <Check className="w-3 h-3 text-primary" />}
                </button>
              );
            })}
          </div>
        )}

        {step === 'language' && selectedCategory !== 'programming-languages' && (
          <div className="bg-bg-card border border-border-card/60 rounded-2xl p-8 flex flex-col items-center gap-3 text-center">
            <Check className="w-10 h-10 text-primary" />
            <p className="text-sm text-text-main font-bold">No language selection needed for this category.</p>
            <p className="text-xs text-text-muted">Click &quot;Topics&quot; above to continue.</p>
          </div>
        )}

        {step === 'topics' && (
          <div>
            {currentTopics.length > 0 ? (
              <div className="flex flex-wrap gap-2.5">
                {currentTopics.map((topic) => {
                  const isSelected = selectedTopics.includes(topic.id);
                  return (
                    <button
                      key={topic.id}
                      onClick={() => toggleTopic(topic.id)}
                      className={`px-4 py-2.5 rounded-xl text-xs font-semibold transition-all duration-200 cursor-pointer select-none border
                        ${isSelected
                          ? 'bg-primary/15 text-primary border-primary/40 shadow-[0_0_12px_-4px_var(--color-primary)]'
                          : 'bg-bg-card text-text-muted border-border-card/60 hover:border-border-card hover:text-text-main'
                        }`}
                    >
                      {topic.label}
                      {isSelected && <Check className="w-3 h-3 inline ml-1.5" />}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="bg-bg-card border border-border-card/60 rounded-2xl p-8 flex flex-col items-center gap-3 text-center">
                <p className="text-sm text-text-muted font-semibold">
                  {selectedCategory === 'programming-languages' && !selectedLanguage
                    ? 'Please select a programming language first.'
                    : 'No specific topics available. Leave empty for general questions.'}
                </p>
              </div>
            )}
          </div>
        )}

        {step === 'difficulty' && (
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            {difficulties.map((d) => {
              const isSelected = selectedDifficulty === d.id;
              return (
                <button
                  key={d.id}
                  onClick={() => setSelectedDifficulty(d.id)}
                  className={`flex flex-col items-center gap-3 p-6 rounded-2xl border transition-all duration-200 cursor-pointer select-none
                    ${isSelected
                      ? 'bg-primary/10 border-primary/30 shadow-[0_0_16px_-6px_var(--color-primary)]'
                      : 'bg-bg-card border-border-card/60 hover:border-border-card hover:bg-bg-card/80'
                    }`}
                >
                  <div className={`w-2 h-2 rounded-full ${d.bar}`} />
                  <span className={`text-sm font-bold ${isSelected ? 'text-primary' : 'text-text-main'}`}>{d.label}</span>
                  <span className="text-[10px] text-text-muted font-semibold text-center">
                    {d.id === 'easy' ? 'Basic concepts & fundamentals' : ''}
                    {d.id === 'medium' ? 'Intermediate problems' : ''}
                    {d.id === 'hard' ? 'Advanced & complex topics' : ''}
                    {d.id === 'mixed' ? 'Random difficulty mix' : ''}
                  </span>
                  {isSelected && <Check className="w-4 h-4 text-primary" />}
                </button>
              );
            })}
          </div>
        )}

        {/* Navigation Buttons */}
        <div className="flex items-center justify-between pt-2">
          <div className="flex gap-2">
            {step !== 'category' && (
              <button
                onClick={() => {
                  if (step === 'language') setStep('category');
                  else if (step === 'topics') setStep(selectedCategory === 'programming-languages' ? 'language' : 'category');
                  else if (step === 'difficulty') setStep('topics');
                }}
                className="px-5 py-2.5 rounded-xl text-xs font-bold text-text-muted border border-border-card/60 hover:border-border-card transition-all cursor-pointer select-none"
              >
                Back
              </button>
            )}
          </div>

          <div className="flex gap-2">
            {step !== 'difficulty' && (
              <button
                onClick={() => {
                  if (step === 'category' && canProceedFromCategory) setStep('language');
                  else if (step === 'language' && canProceedFromLanguage) setStep('topics');
                  else if (step === 'topics') setStep('difficulty');
                }}
                disabled={
                  (step === 'category' && !canProceedFromCategory) ||
                  (step === 'language' && !canProceedFromLanguage) ||
                  (step === 'topics' && currentTopics.length > 0 && !canProceedFromTopics)
                }
                className="px-5 py-2.5 rounded-xl text-xs font-bold bg-primary text-black transition-all cursor-pointer select-none
                  disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                Next <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Start Button */}
        <div className="flex justify-center pt-6 border-t border-border-card/30">
          <button
            onClick={handleStart}
            disabled={!canStart}
            className={`group relative flex items-center gap-3 px-12 py-4 rounded-2xl text-sm font-black tracking-wide uppercase font-mono transition-all duration-300 cursor-pointer select-none
              ${canStart
                ? 'bg-primary text-black shadow-[0_8px_32px_-8px_rgba(0,234,100,0.35)] hover:shadow-[0_8px_40px_-6px_rgba(0,234,100,0.5)] hover:scale-[1.02] active:scale-[0.98]'
                : 'bg-bg-card/50 text-text-muted/40 border border-border-card/40 cursor-not-allowed'
              }`}
          >
            {canStart ? (
              <>
                <Sparkles className="w-5 h-5" />
                <span>Start Voice Interview</span>
                <ArrowRight className="w-5 h-5 group-hover:translate-x-0.5 transition-transform" />
              </>
            ) : (
              <span>Complete All Selections to Begin</span>
            )}
          </button>
        </div>
      </div>
    </AppLayout>
  );
}
