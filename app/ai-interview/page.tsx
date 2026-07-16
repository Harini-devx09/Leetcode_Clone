'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Building2, Gauge, Code2, BookOpen, Clock, Play, Sparkles,
  Briefcase, ChevronRight, Star, Target, Zap
} from 'lucide-react';
import AppLayout from '@/src/components/AppLayout';

const companies = [
  { id: 'google', name: 'Google', color: '#4285F4' },
  { id: 'amazon', name: 'Amazon', color: '#FF9900' },
  { id: 'microsoft', name: 'Microsoft', color: '#00A4EF' },
  { id: 'meta', name: 'Meta', color: '#1877F2' },
  { id: 'netflix', name: 'Netflix', color: '#E50914' },
];

const difficulties = [
  { id: 'easy', label: 'Easy', icon: Star, color: 'text-green-400' },
  { id: 'medium', label: 'Medium', icon: Target, color: 'text-yellow-400' },
  { id: 'hard', label: 'Hard', icon: Zap, color: 'text-red-400' },
];

const languages = [
  { id: 'cpp', label: 'C++', icon: '⚡' },
  { id: 'java', label: 'Java', icon: '☕' },
  { id: 'python', label: 'Python', icon: '🐍' },
  { id: 'javascript', label: 'JavaScript', icon: '🟨' },
  { id: 'dart', label: 'Dart', icon: '🎯' },
];

const topics = [
  'Arrays', 'Strings', 'Linked List', 'Tree', 'Graph', 'DP', 'Mix',
];

const durations = [30, 45, 60];

interface SelectableChipProps {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
}

function SelectableChip({ selected, onClick, children, className = '' }: SelectableChipProps) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2.5 rounded-xl text-xs font-semibold transition-all duration-200 cursor-pointer select-none
        ${selected
          ? 'bg-primary/15 text-primary border border-primary/40 shadow-[0_0_12px_-4px_var(--color-primary)]'
          : 'bg-bg-base/60 text-text-muted border border-border-card/60 hover:border-border-card hover:text-text-main hover:bg-bg-base'
        }
        ${className}`}
    >
      {children}
    </button>
  );
}

function SectionCard({ title, icon: Icon, children }: { title: string; icon: React.ElementType; children: React.ReactNode }) {
  return (
    <div className="bg-bg-card border border-border-card/70 rounded-2xl p-5 shadow-[0_4px_20px_-8px_rgba(0,0,0,0.3)] flex flex-col gap-3.5">
      <div className="flex items-center gap-2.5 border-b border-border-card/40 pb-3">
        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
          <Icon className="w-4 h-4 text-primary" />
        </div>
        <span className="text-xs font-bold font-mono uppercase tracking-wider text-text-main">{title}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {children}
      </div>
    </div>
  );
}

function CompanyCard({ company, selected, onClick }: { company: typeof companies[0]; selected: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2.5 px-4 py-3 rounded-xl text-xs font-semibold transition-all duration-200 cursor-pointer select-none border
        ${selected
          ? 'bg-primary/10 text-primary border-primary/30 shadow-[0_0_16px_-6px_var(--color-primary)]'
          : 'bg-bg-base/50 text-text-muted border-border-card/50 hover:border-border-card hover:text-text-main hover:bg-bg-base/80'
        }`}
    >
      <div
        className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black text-white shrink-0"
        style={{ backgroundColor: company.color }}
      >
        {company.name[0]}
      </div>
      <span>{company.name}</span>
    </button>
  );
}

export default function AiInterviewHome() {
  const router = useRouter();
  const [isMounted, setIsMounted] = useState(false);
  const [selectedCompany, setSelectedCompany] = useState<string | null>(null);
  const [selectedDifficulty, setSelectedDifficulty] = useState<string | null>(null);
  const [selectedLanguage, setSelectedLanguage] = useState<string | null>(null);
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [selectedDuration, setSelectedDuration] = useState<number | null>(null);

  useEffect(() => { setIsMounted(true); }, []);

  const canStart = selectedCompany && selectedDifficulty && selectedLanguage && selectedTopic && selectedDuration;

  const handleStart = () => {
    if (!canStart) return;
    const params = new URLSearchParams({
      company: selectedCompany,
      difficulty: selectedDifficulty,
      language: selectedLanguage,
      topic: selectedTopic,
      duration: String(selectedDuration),
    });
    router.push(`/ai-interview/session?${params.toString()}`);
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
            <Sparkles className="w-3.5 h-3.5" /> AI-Powered
          </span>
          <h1 className="text-3xl font-black text-text-main tracking-tight">AI Coding Interview</h1>
          <p className="text-sm text-text-muted font-semibold max-w-[600px]">
            Simulate a real coding interview tailored to your target company. Select your preferences below and start when ready.
          </p>
        </div>

        {/* Selection Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {/* Company */}
          <SectionCard title="Company" icon={Building2}>
            {companies.map((c) => (
              <CompanyCard
                key={c.id}
                company={c}
                selected={selectedCompany === c.id}
                onClick={() => setSelectedCompany(c.id)}
              />
            ))}
          </SectionCard>

          {/* Difficulty */}
          <SectionCard title="Difficulty" icon={Gauge}>
            {difficulties.map((d) => (
              <SelectableChip
                key={d.id}
                selected={selectedDifficulty === d.id}
                onClick={() => setSelectedDifficulty(d.id)}
                className="flex items-center gap-1.5"
              >
                <d.icon className={`w-3.5 h-3.5 ${d.color}`} />
                <span>{d.label}</span>
              </SelectableChip>
            ))}
          </SectionCard>

          {/* Language */}
          <SectionCard title="Programming Language" icon={Code2}>
            {languages.map((l) => (
              <SelectableChip
                key={l.id}
                selected={selectedLanguage === l.id}
                onClick={() => setSelectedLanguage(l.id)}
                className="flex items-center gap-1.5"
              >
                <span className="text-sm">{l.icon}</span>
                <span>{l.label}</span>
              </SelectableChip>
            ))}
          </SectionCard>

          {/* Topic */}
          <SectionCard title="Interview Topic" icon={BookOpen}>
            {topics.map((t) => (
              <SelectableChip
                key={t}
                selected={selectedTopic === t}
                onClick={() => setSelectedTopic(t)}
              >
                {t}
              </SelectableChip>
            ))}
          </SectionCard>

          {/* Duration */}
          <SectionCard title="Duration" icon={Clock}>
            {durations.map((d) => (
              <SelectableChip
                key={d}
                selected={selectedDuration === d}
                onClick={() => setSelectedDuration(d)}
              >
                {d} minutes
              </SelectableChip>
            ))}
          </SectionCard>

          {/* Quick tip card */}
          <div className="bg-gradient-to-br from-primary/5 to-transparent border border-primary/15 rounded-2xl p-5 flex flex-col gap-3 shadow-[0_4px_20px_-8px_rgba(0,0,0,0.3)]">
            <div className="w-8 h-8 rounded-lg bg-primary/15 flex items-center justify-center">
              <Briefcase className="w-4 h-4 text-primary" />
            </div>
            <span className="text-xs font-bold font-mono uppercase tracking-wider text-text-main">Pro Tip</span>
            <p className="text-[11px] text-text-muted font-semibold leading-relaxed">
              Choose a company and topic relevant to your target role. The AI will tailor questions based on real interview patterns from that company.
            </p>
            <div className="flex items-center gap-1.5 mt-1">
              <Star className="w-3 h-3 text-primary" />
              <span className="text-[10px] text-primary font-bold font-mono">Questions adapt to your selections</span>
            </div>
          </div>
        </div>

        {/* Start Button */}
        <div className="flex justify-center pt-4">
          <button
            onClick={handleStart}
            disabled={!canStart}
            className={`group relative flex items-center gap-3 px-10 py-4 rounded-2xl text-sm font-black tracking-wide uppercase font-mono transition-all duration-300 cursor-pointer select-none
              ${canStart
                ? 'bg-primary text-black shadow-[0_8px_32px_-8px_rgba(0,234,100,0.35)] hover:shadow-[0_8px_40px_-6px_rgba(0,234,100,0.5)] hover:scale-[1.02] active:scale-[0.98]'
                : 'bg-bg-card/50 text-text-muted/40 border border-border-card/40 cursor-not-allowed'
              }`}
          >
            {canStart ? (
              <>
                <Play className="w-5 h-5 fill-black/80 group-hover:fill-black transition-colors" />
                <span>Start Interview</span>
                <ChevronRight className="w-5 h-5 group-hover:translate-x-0.5 transition-transform" />
              </>
            ) : (
              <>
                <Play className="w-5 h-5" />
                <span>Select All Options to Begin</span>
              </>
            )}
          </button>
        </div>
      </div>
    </AppLayout>
  );
}
