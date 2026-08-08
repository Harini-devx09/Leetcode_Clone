'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ArrowLeft, 
  Play, 
  Check, 
  RotateCcw, 
  Maximize2, 
  Minimize2, 
  Settings, 
  MessageSquare, 
  ThumbsUp, 
  ThumbsDown, 
  Sparkles, 
  Clock, 
  Terminal, 
  ChevronDown, 
  ChevronUp, 
  ChevronRight, 
  Globe, 
  Lightbulb, 
  Loader2, 
  AlertCircle,
  Star 
} from 'lucide-react';
import { Problem, EvaluationResult, EditorialResponse, HintResponse } from '../types';
import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection, highlightSpecialChars } from '@codemirror/view';
import { EditorState, Compartment } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { indentOnInput, bracketMatching, foldGutter, foldKeymap, syntaxTree } from '@codemirror/language';
import { linter, lintGutter } from '@codemirror/lint';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { java } from '@codemirror/lang-java';
import { cpp } from '@codemirror/lang-cpp';
import { go } from '@codemirror/lang-go';
import { oneDark } from '@codemirror/theme-one-dark';

// ─── SQL / Database helpers ────────────────────────────────────────────────

/**
 * Parses an ASCII-art table (the kind LeetCode embeds in problem descriptions)
 * into a { headers, rows } structure.
 *
 * Handles lines like:
 *   +----+--------+
 *   | id | salary |
 */
function parseSqlAsciiTable(block: string): { headers: string[]; rows: string[][] } | null {
  const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
  // Data lines are those starting with '|'
  const dataLines = lines.filter(l => l.startsWith('|'));
  if (dataLines.length < 1) return null;

  const splitRow = (line: string) =>
    line.split('|').map(c => c.trim()).filter((c, i, arr) => i > 0 && i < arr.length - 1);

  const [headerLine, ...bodyLines] = dataLines;
  const headers = splitRow(headerLine);
  const rows = bodyLines.map(splitRow);
  return { headers, rows };
}

/** Renders a parsed SQL table as a styled component. */
function SqlTable({ headers, rows, caption }: { headers: string[]; rows: string[][]; caption?: string }) {
  if (!headers.length) return null;
  return (
    <div className="overflow-x-auto rounded-lg border border-border-card">
      {caption && (
        <div className="px-3 py-1.5 bg-elevated/60 border-b border-border-card text-[10px] font-mono text-secondary font-semibold">
          {caption}
        </div>
      )}
      <table className="w-full text-[11px] font-mono border-collapse">
        <thead>
          <tr className="bg-elevated/40">
            {headers.map((h, i) => (
              <th
                key={i}
                className="px-3 py-1.5 text-left text-emerald-400 font-semibold border-b border-border-card whitespace-nowrap"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr key={ri} className={ri % 2 === 0 ? 'bg-card/20' : 'bg-transparent'}>
              {row.map((cell, ci) => (
                <td
                  key={ci}
                  className="px-3 py-1 text-text-main border-b border-border-card/50 whitespace-nowrap"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Given a full SQL problem description string, extracts all fenced code blocks
 * (```...```) and returns structured sections. Each section has:
 *   - label  : the heading immediately before the block (e.g. "Input:", "Output:")
 *   - content: the raw text inside the block
 */
interface SqlSection {
  label: string;
  table: { headers: string[]; rows: string[][] } | null;
  raw: string;
}

function extractSqlSections(description: string): SqlSection[] {
  const sections: SqlSection[] = [];
  const fenceRe = /```([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = fenceRe.exec(description)) !== null) {
    const content = match[1].trim();
    // Find the label on the line immediately before this fence
    const before = description.slice(0, match.index);
    const prevLines = before.split('\n');
    const label = prevLines[prevLines.length - 1].trim().replace(/^\*\*|\*\*$/g, '');
    const table = parseSqlAsciiTable(content);
    sections.push({ label, raw: content, table });
  }
  return sections;
}

/**
 * Strips the fenced code blocks and markdown bold markers from a description,
 * returning the plain prose portions.
 */
function stripSqlCodeBlocks(description: string): string {
  return description
    .replace(/```[\s\S]*?```/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .trim();
}


// ---------- Client-side Judge0 fallback ----------
// When the server's Judge0 runner is unreachable (rate-limited / down), the server
// returns a `fallback` payload. The browser then submits each pre-wrapped test case
// directly to ce.judge0.com (CORS is open) and grades the results locally.

interface FallbackTestCase {
  input: string;
  expectedOutput: string;
  code: string;
  stdin: string;
}

interface Judge0FallbackPayload {
  fallback: true;
  judge0Url: string;
  language: string;
  languageId: number;
  testCases: FallbackTestCase[];
}

async function judge0Submit(url: string, languageId: number, code: string, stdin: string): Promise<string> {
  const res = await fetch(`${url}/submissions?base64_encoded=false&wait=false`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      source_code: code,
      language_id: languageId,
      stdin,
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Judge0 submit failed (${res.status}): ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  if (!data?.token) throw new Error('Judge0 did not return a submission token');
  return data.token;
}

async function judge0Poll(url: string, token: string): Promise<any> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const res = await fetch(
      `${url}/submissions/${token}?base64_encoded=false&fields=stdout,stderr,compile_output,status,time,memory`,
      { headers: { 'Content-Type': 'application/json' } },
    );
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Judge0 poll failed (${res.status}): ${text.slice(0, 200)}`);
    }
    const data = await res.json();
    const statusId = data?.status?.id ?? 0;
    if (statusId >= 3) return data; // finished (accepted or errored)
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('Judge0 polling timed out after 30 attempts');
}

function normalizeOutputFallback(raw: string): string {
  return raw.trim().replace(/\r\n/g, '\n').replace(/ +/g, ' ').replace(/\n+$/g, '');
}

function matchOutputFallback(actual: string, expected: string): boolean {
  const a = normalizeOutputFallback(actual);
  const e = normalizeOutputFallback(expected);
  if (a === e) return true;
  const an = Number(a);
  const en = Number(e);
  return !isNaN(an) && !isNaN(en) && an === en;
}

function judge0StatusToStatusFallback(statusId: number): EvaluationResult['status'] {
  switch (statusId) {
    case 6: return 'Compile Error';
    case 5: return 'Time Limit Exceeded';
    case 7: case 8: case 9: case 10: case 11: case 12: case 13: case 14:
      return 'Runtime Error';
    default:
      return 'Accepted';
  }
}

async function runFallbackEvaluate(
  payload: Judge0FallbackPayload,
): Promise<EvaluationResult> {
  const url = payload.judge0Url || 'https://ce.judge0.com';
  const testResults: EvaluationResult['testResults'] = [];
  let overallStatus: EvaluationResult['status'] = 'Accepted';
  let compileError: string | undefined;
  let totalRuntime = 0;
  let peakMemoryKB = 0;

  for (const tc of payload.testCases) {
    let entry: NonNullable<EvaluationResult['testResults']>[number];
    try {
      const token = await judge0Submit(url, payload.languageId, tc.code, tc.stdin);
      const jr = await judge0Poll(url, token);

      const statusId = jr?.status?.id ?? 0;
      const stdout = (jr?.stdout || '') as string;
      const actual = stdout.split('\n').filter(l => l.trim()).pop()?.trim() || '';
      const runtimeMs = Math.round(parseFloat(jr?.time || '0') * 1000);
      const memKB = parseInt(jr?.memory || '0') || 0;
      totalRuntime += runtimeMs;
      if (memKB > peakMemoryKB) peakMemoryKB = memKB;

      const st = judge0StatusToStatusFallback(statusId);
      if (st === 'Compile Error') {
        overallStatus = 'Compile Error';
        compileError = compileError || (jr?.compile_output || jr?.stderr || 'Compilation failed');
        entry = { input: tc.input, expected: tc.expectedOutput, actual: 'Compile error', passed: false };
      } else if (st === 'Time Limit Exceeded') {
        if (overallStatus === 'Accepted') overallStatus = 'Time Limit Exceeded';
        entry = { input: tc.input, expected: tc.expectedOutput, actual: 'Time limit exceeded', passed: false };
      } else if (st === 'Runtime Error') {
        if (overallStatus === 'Accepted') overallStatus = 'Runtime Error';
        compileError = compileError || (jr?.stderr || 'Runtime error');
        entry = { input: tc.input, expected: tc.expectedOutput, actual: 'Runtime error', passed: false };
      } else {
        const passed = matchOutputFallback(actual, tc.expectedOutput);
        if (!passed && overallStatus === 'Accepted') overallStatus = 'Wrong Answer';
        entry = { input: tc.input, expected: tc.expectedOutput, actual, passed, stdout: stdout.split('\n').filter(l => l.trim()).slice(0, -1).join('\n') || undefined };
      }
      testResults.push(entry);
    } catch (err: any) {
      if (overallStatus === 'Accepted') overallStatus = 'Runtime Error';
      compileError = compileError || err?.message || 'Judge0 execution failed';
      testResults.push({ input: tc.input, expected: tc.expectedOutput, actual: err?.message || 'Failed', passed: false });
    }
  }

  const memoryMB = peakMemoryKB > 0 ? `${(peakMemoryKB / 1024).toFixed(1)}MB` : '0MB';
  return {
    status: overallStatus,
    compileError,
    runtime: `${totalRuntime}ms`,
    memory: memoryMB,
    passedCount: testResults.filter(t => t.passed).length,
    totalCount: testResults.length,
    testResults,
  };
}

interface WorkspaceProps {
  problemId: number;
  problems: Problem[];
  solvedProblemIds: number[];
  onBackToDashboard: () => void;
  onMarkSolved: (id: number) => void;
  userId?: string | null;
}

export default function Workspace({ 
  problemId, 
  problems, 
  solvedProblemIds, 
  onBackToDashboard, 
  onMarkSolved,
  userId
}: WorkspaceProps) {
  const problem = problems.find((p) => p.id === problemId);
  if (!problem) return null;

  // Layout Splitting
  const [splitPercent, setSplitPercent] = useState(50);
  const [terminalHeight, setTerminalHeight] = useState(200);
  const containerRef = useRef<HTMLDivElement>(null);
  const editorContainerRef = useRef<HTMLDivElement>(null);
  const terminalContainerRef = useRef<HTMLDivElement>(null);
  const cmViewRef = useRef<EditorView | null>(null);
  const userCodeFromCmRef = useRef(false);
  const [isIdeFullscreen, setIsIdeFullscreen] = useState(false);

  // Tabs Left Panel
  const [activeTab, setActiveTab] = useState<'Description' | 'Editorial' | 'Solutions' | 'Submissions'>('Description');

  // Bookmarks state
  const [isBookmarked, setIsBookmarked] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem('codenode_bookmarks');
    if (saved) {
      const parsed: number[] = JSON.parse(saved);
      setIsBookmarked(parsed.includes(problemId));
    }
  }, [problemId]);

  const handleToggleBookmark = () => {
    const saved = localStorage.getItem('codenode_bookmarks');
    let current: number[] = saved ? JSON.parse(saved) : [];
    if (current.includes(problemId)) {
      current = current.filter(x => x !== problemId);
      setIsBookmarked(false);
    } else {
      current.push(problemId);
      setIsBookmarked(true);
    }
    localStorage.setItem('codenode_bookmarks', JSON.stringify(current));
  };

  // Interactive Metadata States
  const [showTopics, setShowTopics] = useState(false);
  const [showCompanies, setShowCompanies] = useState(false);
  const [hintText, setHintText] = useState<string | null>(null);
  const [isLoadingHint, setIsLoadingHint] = useState(false);
  const [upvotes, setUpvotes] = useState(1420);
  const [downvotes, setDownvotes] = useState(25);
  const [hasUpvoted, setHasUpvoted] = useState(false);
  const [hasDownvoted, setHasDownvoted] = useState(false);

  // IDE Editor State
  const [language, setLanguage] = useState('JavaScript');
  const [userCode, setUserCode] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Detect SQL / Database problems
  const isSqlProblem = problem.category === 'Database' || problem.topics.includes('Database') || language === 'SQL';
  // CodeMirror: language extension mapping
  const getLangExt = (lang: string) => {
    switch (lang) {
      case 'JavaScript': return javascript();
      case 'Python': return python();
      case 'Java': return java();
      case 'C++': return cpp();
      case 'Go': return go();
      case 'SQL': return [];
      default: return javascript();
    }
  };

  // Generic syntax-error linter for any Lezer-based grammar
  const syntaxErrorLinter = linter((view) => {
    const tree = syntaxTree(view.state);
    const diagnostics: { from: number; to: number; message: string; severity: 'error' }[] = [];
    tree.iterate({
      enter: (node) => {
        if (node.type.isError) {
          const from = node.from;
          const to = node.to;
          const text = view.state.sliceDoc(from, to).slice(0, 30);
          diagnostics.push({
            from,
            to: to > from ? to : from + 1,
            message: text ? `Syntax error: unexpected "${text}"` : 'Syntax error',
            severity: 'error',
          });
        }
      },
    });
    return diagnostics;
  });

  // Synchronize language from URL parameter on initial mount or set SQL for Database problems
  useEffect(() => {
    if (problem.category === 'Database' || problem.topics.includes('Database')) {
      setLanguage('SQL');
      return;
    }
    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search);
      const urlLang = searchParams.get('lang')?.toLowerCase();
      if (urlLang) {
        const langMap: Record<string, string> = {
          javascript: 'JavaScript',
          python: 'Python',
          java: 'Java',
          cpp: 'C++',
          go: 'Go',
          sql: 'SQL',
        };
        const mappedLang = langMap[urlLang];
        if (mappedLang) {
          setLanguage(mappedLang);
        }
      }
    }
  }, [problem]);

  // Terminal & Execution State
  const [isTerminalExpanded, setIsTerminalExpanded] = useState(true);
  const [activeConsoleTab, setActiveConsoleTab] = useState<'Testcase' | 'Test Result'>('Testcase');
  const [customTestcaseInput, setCustomTestcaseInput] = useState('');
  const [customExpectedOutput, setCustomExpectedOutput] = useState('');
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evaluationResult, setEvaluationResult] = useState<EvaluationResult | null>(null);
  const [editorialData, setEditorialData] = useState<EditorialResponse | null>(null);
  const [isLoadingEditorial, setIsLoadingEditorial] = useState(false);

  // Local submission history
  const [submissionHistory, setSubmissionHistory] = useState<{
    timestamp: string;
    status: string;
    runtime: string;
    memory: string;
    language: string;
  }[]>([]);


  // Fetch submission history from DB on mount
  useEffect(() => {
    if (userId) {
      fetch(`/api/submissions?userId=${userId}&problemId=${problem.id}`)
        .then((r) => r.ok ? r.json() : { submissions: [] })
        .then((data) => {
          const dbSubs = (data.submissions || []).map((s: { status: string; runtime: string | null; memory: string | null; language: string; createdAt: string }) => ({
            timestamp: new Date(s.createdAt).toLocaleString(),
            status: s.status,
            runtime: s.runtime || '4ms',
            memory: s.memory || '10.2MB',
            language: s.language,
          }));
          setSubmissionHistory((prev) => {
            const combined = [...dbSubs, ...prev];
            const seen = new Set();
            return combined.filter((s) => {
              const key = `${s.language}-${s.status}-${s.runtime}-${s.memory}`;
              if (seen.has(key)) return false;
              seen.add(key);
              return true;
            });
          });
        })
        .catch(() => {});
    }
  }, [userId, problem.id]);

  // CodeMirror: create/recreate editor when language or problem changes
  useEffect(() => {
    if (!editorContainerRef.current) return;

    cmViewRef.current?.destroy();

    const savedCodeKey = `leetcode_code_${problemId}_${language}`;
    let initialCode: string;
    try {
      initialCode = localStorage.getItem(savedCodeKey) ?? '';
    } catch {
      initialCode = '';
    }
    if (!initialCode) {
      if (language === 'SQL') {
        initialCode = problem.starterCode?.['SQL'] || (
          problem.id === 1148
            ? "-- Write your SQL query solution below\nSELECT DISTINCT author_id AS id FROM Views WHERE author_id = viewer_id ORDER BY id ASC;"
            : "-- Write your SQL query solution below\n"
        );
      } else if (problem.difficulty === 'Easy' || problem.difficulty === 'Medium') {
        initialCode = '';
      } else {
        initialCode = problem.starterCode[language] || problem.starterCode['C++'] || '';
      }
    }

    const state = EditorState.create({
      doc: initialCode,
      extensions: [
        lineNumbers(),
        highlightActiveLine(),
        drawSelection(),
        highlightSpecialChars(),
        EditorState.allowMultipleSelections.of(true),
        history(),
        indentOnInput(),
        bracketMatching(),
        foldGutter(),
        keymap.of([...defaultKeymap, ...historyKeymap, ...foldKeymap]),
        getLangExt(language),
        lintGutter(),
        syntaxErrorLinter,
        oneDark,
        EditorView.updateListener.of(update => {
          if (update.docChanged) {
            userCodeFromCmRef.current = true;
            setUserCode(update.state.doc.toString());
          }
        }),
        EditorView.theme({
          '&': { backgroundColor: 'var(--color-code)' },
          '.cm-scroller': { fontFamily: '"JetBrains Mono", monospace', fontSize: '13px', lineHeight: '21px' },
          '.cm-content': { padding: '16px 16px 16px 8px', caretColor: 'var(--color-code-text)' },
          '.cm-gutters': { backgroundColor: 'var(--color-line-num)', borderRight: '1px solid var(--color-border-subtle)' },
          '.cm-lineNumbers .cm-gutterElement': { paddingLeft: '12px', paddingRight: '12px', color: 'var(--color-line-text)', fontSize: '11px' },
          '.cm-activeLine': { backgroundColor: 'transparent' },
          '.cm-activeLineGutter': { backgroundColor: 'transparent' },
          '.cm-cursor': { borderLeftColor: 'var(--color-code-text)' },
          '.cm-selectionBackground': { backgroundColor: 'rgba(255,255,255,0.08)' },
          '.cm-foldGutter .cm-gutterElement': { color: 'var(--color-line-text)' },
        }),
      ],
    });

    cmViewRef.current = new EditorView({ state, parent: editorContainerRef.current });
    setUserCode(initialCode);

    // Contest mode anti-cheat: block paste, copy, cut, select-all, right-click, drag-drop
    const contestMode = typeof window !== 'undefined' ? localStorage.getItem('codenode_contest_mode') : null;
    const cleanups: (() => void)[] = [];
    if (contestMode && editorContainerRef.current) {
      const el = editorContainerRef.current;
      // Block paste
      const pasteHandler = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
      el.addEventListener('paste', pasteHandler, true);
      cleanups.push(() => el.removeEventListener('paste', pasteHandler, true));
      // Block cut
      const cutHandler = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
      el.addEventListener('cut', cutHandler, true);
      cleanups.push(() => el.removeEventListener('cut', cutHandler, true));
      // Block copy
      const copyHandler = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
      el.addEventListener('copy', copyHandler, true);
      cleanups.push(() => el.removeEventListener('copy', copyHandler, true));
      // Block drag-drop
      const dragHandler = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
      el.addEventListener('drop', dragHandler, true);
      el.addEventListener('dragover', dragHandler, true);
      cleanups.push(() => { el.removeEventListener('drop', dragHandler, true); el.removeEventListener('dragover', dragHandler, true); });
      // Block right-click context menu
      const contextHandler = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
      el.addEventListener('contextmenu', contextHandler, true);
      cleanups.push(() => el.removeEventListener('contextmenu', contextHandler, true));
      // Block keyboard shortcuts: Ctrl+C, Ctrl+V, Ctrl+X, Ctrl+A
      const keyHandler = (e: KeyboardEvent) => {
        if ((e.ctrlKey || e.metaKey) && ['c', 'v', 'x', 'a'].includes(e.key.toLowerCase())) {
          e.preventDefault();
          e.stopPropagation();
        }
      };
      el.addEventListener('keydown', keyHandler, true);
      cleanups.push(() => el.removeEventListener('keydown', keyHandler, true));
      // Show contest-mode badge
      const badge = document.createElement('div');
      badge.id = 'contest-cheat-block';
      badge.textContent = 'Contest Mode — Copy/Paste disabled';
      Object.assign(badge.style, {
        position: 'absolute', top: '4px', right: '8px',
        background: 'rgba(239,68,68,0.9)', color: '#fff',
        fontSize: '10px', padding: '2px 8px', borderRadius: '4px',
        fontFamily: 'monospace', zIndex: '10', pointerEvents: 'none',
      });
      el.appendChild(badge);
      cleanups.push(() => { const b = el.querySelector('#contest-cheat-block'); if (b) b.remove(); });
    }

    // Set default testcase input
    if (problem.testcases && problem.testcases.length > 0) {
      setCustomTestcaseInput(problem.testcases[0].input);
    }
    setHintText(null);
    setEvaluationResult(null);

    return () => {
      cmViewRef.current?.destroy();
      cmViewRef.current = null;
      cleanups.forEach((fn) => fn());
    };
  }, [problemId, language, problem]);

  // Auto-save to localStorage
  useEffect(() => {
    setIsSaving(true);
    const timeout = setTimeout(() => {
      localStorage.setItem(`leetcode_code_${problemId}_${language}`, userCode);
      setIsSaving(false);
    }, 600);
    return () => clearTimeout(timeout);
  }, [userCode, problemId, language]);

  // Sync external userCode changes (reset) into CodeMirror
  useEffect(() => {
    if (userCodeFromCmRef.current) {
      userCodeFromCmRef.current = false;
      return;
    }
    const view = cmViewRef.current;
    if (!view) return;
    const curDoc = view.state.doc.toString();
    if (curDoc !== userCode) {
      view.dispatch({
        changes: { from: 0, to: curDoc.length, insert: userCode },
      });
    }
  }, [userCode]);

  // Handle Vertical Dragging (left/right panels)
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const nextPercent = ((moveEvent.clientX - rect.left) / rect.width) * 100;
        if (nextPercent > 15 && nextPercent < 85) {
          setSplitPercent(nextPercent);
        }
      }
    };
    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  // Handle Horizontal Dragging (editor/terminal split)
  const handleTerminalMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = terminalHeight;
    const handleMouseMove = (moveEvent: MouseEvent) => {
      const deltaY = startY - moveEvent.clientY;
      if (terminalContainerRef.current) {
        const parent = terminalContainerRef.current.parentElement;
        if (parent) {
          const maxHeight = parent.clientHeight - 48;
          const newHeight = Math.min(Math.max(startHeight + deltaY, 60), maxHeight);
          setTerminalHeight(newHeight);
        }
      }
    };
    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  // Reset current language snippet
  const handleResetSnippet = () => {
    const hasBoilerplate = problem.difficulty === 'Hard' && (problem.starterCode[language] || problem.starterCode['C++'] || '');
    if (window.confirm(hasBoilerplate ? 'Reset your code to the default boilerplate?' : 'Clear the editor?')) {
      const defaultSnippet = hasBoilerplate ? problem.starterCode[language] || problem.starterCode['C++'] || '' : '';
      setUserCode(defaultSnippet);
      localStorage.removeItem(`leetcode_code_${problemId}_${language}`);
    }
  };

  // Fetch hint
  const handleFetchHint = async () => {
    if (isLoadingHint) return;
    setIsLoadingHint(true);
    setHintText(null);

    try {
      const res = await fetch('/api/hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problemId: problem.id,
          code: userCode,
          language
        })
      });
      const data: HintResponse = await res.json();
      setHintText(data.hint);
    } catch (err) {
      console.error(err);
      setHintText('Hint: Check for character occurrences in your window boundaries!');
    } finally {
      setIsLoadingHint(false);
    }
  };

  // Fetch Editorial
  useEffect(() => {
    if (activeTab === 'Editorial' && !editorialData) {
      const fetchEditorial = async () => {
        setIsLoadingEditorial(true);
        try {
          const res = await fetch('/api/editorial', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              problemId: problem.id,
              language
            })
          });
          const data: EditorialResponse = await res.json();
          setEditorialData(data);
        } catch (err) {
          console.error(err);
        } finally {
          setIsLoadingEditorial(false);
        }
      };
      fetchEditorial();
    }
  }, [activeTab, problemId, language, editorialData, problem]);

  // Code Execution (Run / Submit)
  const handleEvaluate = async (action: 'run' | 'submit') => {
    if (isEvaluating) return;    setIsEvaluating(true);
    setIsTerminalExpanded(true);
    setActiveConsoleTab('Test Result');
    setEvaluationResult(null);

    try {
      const isCustom = activeConsoleTab === 'Testcase' && customTestcaseInput.trim() !== '';
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 90000);
      const res = await fetch('/api/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problemId: problem.id,
          language,
          code: userCode,
          action,
          customInput: isCustom ? customTestcaseInput : undefined,
          customExpected: isCustom ? customExpectedOutput : undefined
        }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(text ? `Server error (${res.status})` : `HTTP ${res.status}`);
      }

      const result: EvaluationResult = await res.json();
      const finalResult = (result as any).fallback
        ? await runFallbackEvaluate(result as any)
        : result;
      setEvaluationResult(finalResult);

      if (action === 'submit' && finalResult.status === 'Accepted') {
        onMarkSolved(problem.id);
      }

      // Save submission to DB + local tracker
      if (action === 'submit') {
        const subEntry = {
          timestamp: new Date().toLocaleTimeString(),
          status: finalResult.status,
          runtime: finalResult.runtime || '4ms',
          memory: finalResult.memory || '10.2MB',
          language
        };
        setSubmissionHistory(prev => [subEntry, ...prev]);

        if (userId) {
          try {
            const subRes = await fetch('/api/submissions', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                problemId: problem.id,
                language,
                code: userCode,
                status: finalResult.status,
                runtime: finalResult.runtime || '4ms',
                memory: finalResult.memory || '10.2MB',
                testResults: finalResult.testResults || null,
                userId,
              }),
            });
            if (!subRes.ok) {
              const subErr = await subRes.json().catch(() => ({ error: 'Unknown' }));
              console.error('Failed to save submission:', subErr);
            }
          } catch (err) {
            console.error('Failed to save submission:', err);
          }
        }
      }
    } catch (err: any) {
      console.error(err);
      const isTimeout = err?.name === 'AbortError';
      setEvaluationResult({
        status: isTimeout ? 'Time Limit Exceeded' : 'Runtime Error',
        compileError: isTimeout
          ? 'Execution timed out. Your code may contain an infinite loop or may be too slow.'
          : 'Server failed to respond. Please check your internet connection or developer API Key.',
        testResults: []
      });
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleUpvote = () => {
    if (hasUpvoted) {
      setUpvotes(prev => prev - 1);
      setHasUpvoted(false);
    } else {
      setUpvotes(prev => prev + 1);
      setHasUpvoted(true);
      if (hasDownvoted) {
        setDownvotes(prev => prev - 1);
        setHasDownvoted(false);
      }
    }
  };

  const handleDownvote = () => {
    if (hasDownvoted) {
      setDownvotes(prev => prev - 1);
      setHasDownvoted(false);
    } else {
      setDownvotes(prev => prev + 1);
      setHasDownvoted(true);
      if (hasUpvoted) {
        setUpvotes(prev => prev - 1);
        setHasUpvoted(false);
      }
    }
  };

  return (
    <div 
      ref={containerRef}
      className="flex flex-col flex-1 h-0 select-none bg-page overflow-hidden"
    >
      
      {/* Mini Workspace Header Bar */}
      <div className="flex items-center justify-between border-b border-border bg-surface px-4 py-2 text-xs font-sans">
        <div className="flex items-center gap-3">
          <button 
            onClick={onBackToDashboard}
            className="flex items-center gap-1.5 px-2 py-1 rounded hover:bg-elevated text-secondary hover:text-primary transition-all font-mono"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Problem List</span>
          </button>
          <div className="h-4 w-px bg-elevated" />
          <span className="font-semibold text-primary tracking-tight truncate max-w-[200px] md:max-w-none">
            {problem.id}. {problem.title}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Bookmark toggle button */}
          <button
            onClick={handleToggleBookmark}
            className={`flex items-center justify-center p-1.5 rounded hover:bg-elevated transition-all cursor-pointer ${
              isBookmarked ? 'text-yellow-500 hover:text-yellow-600' : 'text-text-muted hover:text-text-main'
            }`}
            title={isBookmarked ? "Remove Bookmark" : "Bookmark Question"}
          >
            <Star className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-yellow-500' : ''}`} />
          </button>
          <div className="h-4 w-px bg-elevated" />
          <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/10">
            JS / Python
          </span>
        </div>
      </div>

      {/* Workspace Split Body */}
      <div className="flex flex-1 h-0 w-full relative overflow-hidden">
        
        {/* Left Column: Problem Specification Workspace */}
        <div 
          className="h-full flex flex-col bg-panel relative border-r border-border"
          style={{ width: isIdeFullscreen ? '0%' : `${splitPercent}%`, display: isIdeFullscreen ? 'none' : 'flex' }}
        >
          {/* Flat Navigation Tabs */}
          <div className="flex items-center justify-between border-b border-border bg-surface px-4 text-xs font-mono">
            <div className="flex items-center gap-4">
              {(['Description', 'Editorial', 'Solutions', 'Submissions'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`py-3 relative transition-colors ${
                    activeTab === tab ? 'text-primary font-medium' : 'text-muted hover:text-primary'
                  }`}
                >
                  {tab}
                  {activeTab === tab && (
                    <motion.div 
                      layoutId="activeWorkspaceTabBorder" 
                      className="absolute bottom-0 left-0 right-0 h-0.5 bg-emerald-400"
                    />
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Dynamic Content Columns */}
          <div className="flex-1 overflow-y-auto p-5 font-sans relative flex flex-col gap-6" id="problem_specification">
            
            <AnimatePresence mode="wait">
              {activeTab === 'Description' && (
                <motion.div 
                  key="desc"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="flex flex-col gap-5 text-sm leading-relaxed"
                >
                  {/* Metadata Header */}
                  <div className="flex flex-col gap-3">
                    <h1 className="text-xl font-bold text-primary tracking-tight">
                      {problem.id}. {problem.title}
                    </h1>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <span 
                        className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full border"
                        style={{
                          backgroundColor: 
                            problem.difficulty === 'Basic' || problem.difficulty === 'Easy' ? 'var(--color-easy-bg)' : 
                            problem.difficulty === 'Medium' ? 'var(--color-medium-bg)' : 'var(--color-hard-bg)',
                          color: 
                            problem.difficulty === 'Basic' || problem.difficulty === 'Easy' ? 'var(--color-easy)' : 
                            problem.difficulty === 'Medium' ? 'var(--color-medium)' : 'var(--color-hard)',
                          borderColor: 
                            problem.difficulty === 'Basic' || problem.difficulty === 'Easy' ? 'var(--color-easy-border)' : 
                            problem.difficulty === 'Medium' ? 'var(--color-medium-border)' : 'var(--color-hard-border)',
                        }}
                      >
                        {problem.difficulty}
                      </span>

                      {/* Topics dropdown */}
                      <div className="relative">
                        <button 
                          onClick={() => { setShowTopics(!showTopics); setShowCompanies(false); }}
                          className="flex items-center gap-1 text-[10px] bg-elevated hover:bg-hover transition-colors text-secondary hover:text-primary px-2.5 py-1 rounded"
                        >
                          <span>Topics</span>
                          <ChevronDown className="w-3 h-3" />
                        </button>
                        {showTopics && (
                          <div className="absolute top-7 left-0 bg-card border border-border-light rounded shadow-xl p-2.5 z-30 flex flex-wrap gap-1.5 w-52">
                            {problem.topics.map((t) => (
                              <span key={t} className="text-[10px] bg-elevated text-secondary px-2 py-0.5 rounded">
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Companies dropdown */}
                      <div className="relative">
                        <button 
                          onClick={() => { setShowCompanies(!showCompanies); setShowTopics(false); }}
                          className="flex items-center gap-1 text-[10px] bg-elevated hover:bg-hover transition-colors text-secondary hover:text-primary px-2.5 py-1 rounded"
                        >
                          <span>Companies</span>
                          <ChevronDown className="w-3 h-3" />
                        </button>
                        {showCompanies && (
                          <div className="absolute top-7 left-0 bg-card border border-border-light rounded shadow-xl p-2.5 z-30 flex flex-col gap-1.5 w-48 font-mono text-[10px]">
                            {problem.companies.map((c) => (
                              <div key={c.name} className="flex justify-between items-center text-secondary">
                                <span>{c.name}</span>
                                <span className="text-emerald-400">Freq {c.frequency}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Hint Button */}
                      <button 
                        onClick={handleFetchHint}
                        disabled={isLoadingHint}
                        className="flex items-center gap-1 text-[10px] bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 px-2.5 py-1 rounded border border-amber-500/10 transition-colors cursor-pointer"
                      >
                        <Lightbulb className="w-3 h-3" />
                        <span>{isLoadingHint ? 'Generating Hint...' : 'Hint'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Dynamic Hint Panel */}
                  <AnimatePresence>
                    {hintText && (
                      <motion.div 
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="bg-amber-500/5 border border-amber-500/20 rounded-xl p-4 flex gap-3 text-xs text-amber-200">
                          <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                          <div className="flex flex-col gap-1">
                            <span className="font-semibold text-amber-300">Code Analysis Hint</span>
                            <p className="leading-relaxed">{hintText}</p>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {problem.description === "Problem details coming soon!" ? (
                    <div className="flex flex-col items-center justify-center py-20 text-center px-4 bg-elevated/40 border border-border-card rounded-2xl">
                      <AlertCircle className="w-12 h-12 text-[var(--color-amber)] mb-4 opacity-80" />
                      <h3 className="text-sm font-semibold text-text-main mb-2">Problem Details Coming Soon</h3>
                      <p className="text-xs text-text-muted max-w-xs leading-relaxed">
                        We are currently preparing the description, test cases, and community editorials for this problem. You can still write and edit code in the IDE panel!
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Description Markdown Render Box */}
                      <div className="text-xs text-text-main leading-relaxed flex flex-col gap-4">
                        {problem.description.split('\n\n').map((paragraph, i) => {
                          // Simple inline monospace parsing for prompt text `s` or indices
                          const processedText = paragraph.replace(/`([^`]+)`/g, '<code class="font-mono bg-elevated px-1.5 py-0.5 rounded text-primary text-[10px]">$1</code>');
                          return (
                            <p 
                              key={i} 
                              dangerouslySetInnerHTML={{ __html: processedText }}
                            />
                          );
                        })}
                      </div>

                      {/* Examples Execution Blocks */}
                      {isSqlProblem ? (
                        // ── SQL problem: parse ASCII tables from description ──
                        (() => {
                          const sections = extractSqlSections(problem.description);
                          const prose = stripSqlCodeBlocks(problem.description);
                          if (sections.length === 0) return null;

                          // Group sections into Input/Output pairs
                          const groups: { input?: SqlSection; schema?: SqlSection[]; output?: SqlSection; explanation?: string }[] = [];
                          let current: typeof groups[0] = { schema: [] };

                          sections.forEach((sec) => {
                            const lbl = sec.label.toLowerCase();
                            if (lbl.includes('input') || lbl.includes('example')) {
                              if (current.input || (current.schema && current.schema.length > 0)) {
                                groups.push(current);
                                current = { schema: [] };
                              }
                              current.input = sec;
                            } else if (lbl.includes('output')) {
                              current.output = sec;
                            } else if (lbl.includes('column name') || lbl.includes('column') || !lbl) {
                              current.schema = [...(current.schema || []), sec];
                            } else {
                              current.schema = [...(current.schema || []), sec];
                            }
                          });
                          if (current.input || (current.schema && current.schema.length > 0)) groups.push(current);

                          return (
                            <div className="flex flex-col gap-5">
                              <p className="text-xs font-mono text-text-muted uppercase tracking-wider">Table Schema &amp; Examples</p>

                              {/* Schema tables (Column Name / Type tables) */}
                              {(() => {
                                const schemaSecs = sections.filter(s =>
                                  s.table && s.table.headers.some(h =>
                                    /column.?name|type/i.test(h)
                                  )
                                );
                                if (schemaSecs.length === 0) return null;
                                return (
                                  <div className="flex flex-col gap-3">
                                    <p className="text-[10px] font-mono text-secondary uppercase tracking-widest">Table Schema</p>
                                    {schemaSecs.map((sec, i) => {
                                      // extract table name from surrounding text
                                      const beforeSec = problem.description.slice(0, problem.description.indexOf('```' + sec.raw));
                                      const labelMatch = beforeSec.match(/(\w+)\s+table[:\s]*$/im);
                                      const tblName = labelMatch ? labelMatch[1] : `Table ${i + 1}`;
                                      return sec.table ? (
                                        <SqlTable key={i} headers={sec.table.headers} rows={sec.table.rows} caption={tblName} />
                                      ) : null;
                                    })}
                                  </div>
                                );
                              })()}

                              {/* Input / Output example pairs */}
                              {(() => {
                                const ioSecs = sections.filter(s =>
                                  s.table && !s.table.headers.some(h => /column.?name|type/i.test(h))
                                );
                                if (ioSecs.length === 0) return null;

                                // Pair input-like and output-like sections
                                const inputSecs = ioSecs.filter(s => {
                                  const lbl = s.label.toLowerCase();
                                  return lbl.includes('input') || (!lbl.includes('output') && !lbl.includes('result'));
                                });
                                const outputSecs = ioSecs.filter(s =>
                                  s.label.toLowerCase().includes('output') || s.label.toLowerCase().includes('result')
                                );

                                const pairs = Math.max(inputSecs.length, outputSecs.length);
                                if (pairs === 0) return null;

                                return (
                                  <div className="flex flex-col gap-5">
                                    <p className="text-[10px] font-mono text-secondary uppercase tracking-widest">Input / Output Examples</p>
                                    {Array.from({ length: pairs }).map((_, i) => (
                                      <div key={i} className="bg-elevated/35 border border-border-card rounded-xl p-4 flex flex-col gap-3">
                                        <p className="text-xs font-semibold text-primary font-mono">Example {i + 1}:</p>
                                        <div className="flex flex-col gap-3">
                                          {inputSecs[i] && inputSecs[i].table && (
                                            <div className="flex flex-col gap-1.5">
                                              <span className="text-[10px] text-text-muted font-mono uppercase">Input</span>
                                              <SqlTable
                                                headers={inputSecs[i].table!.headers}
                                                rows={inputSecs[i].table!.rows}
                                                caption={inputSecs[i].label.replace(/[Ii]nput[:\s]*/g, '').trim() || undefined}
                                              />
                                            </div>
                                          )}
                                          {outputSecs[i] && outputSecs[i].table && (
                                            <div className="flex flex-col gap-1.5">
                                              <span className="text-[10px] text-text-muted font-mono uppercase">Output</span>
                                              <SqlTable
                                                headers={outputSecs[i].table!.headers}
                                                rows={outputSecs[i].table!.rows}
                                              />
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                );
                              })()}
                            </div>
                          );
                        })()
                      ) : (
                        // ── Regular algorithmic problem examples ──
                        <div className="flex flex-col gap-4">
                          <p className="text-xs font-mono text-text-muted uppercase tracking-wider">Example Executions</p>
                          {problem.examples.map((ex, idx) => (
                            <div 
                              key={idx}
                              className="bg-elevated/35 border border-border-card rounded-xl p-4 flex flex-col gap-2 text-xs font-mono"
                            >
                              <p className="font-semibold text-primary">Example {idx + 1}:</p>
                              <div className="grid grid-cols-1 gap-1 text-text-main pl-2 border-l-2 border-border-card">
                                <div>
                                  <span className="text-text-muted">Input:</span> {ex.input}
                                </div>
                                <div>
                                  <span className="text-text-muted">Output:</span> {ex.output}
                                </div>
                                {ex.explanation && (
                                  <div className="mt-1 leading-relaxed">
                                    <span className="text-text-muted">Explanation:</span> {ex.explanation}
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}

                </motion.div>
              )}

              {activeTab === 'Editorial' && (
                <motion.div 
                  key="editorial"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="flex flex-col gap-5 text-sm"
                >
                  <h2 className="text-lg font-bold text-primary">Official Editorial Analysis</h2>
                  {isLoadingEditorial ? (
                    <div className="flex flex-col items-center justify-center py-16 gap-3 text-xs text-secondary font-mono">
                      <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
                      <span>Synthesizing optimal strategy from server...</span>
                    </div>
                  ) : editorialData ? (
                    <div className="flex flex-col gap-6 text-xs text-body leading-relaxed">
                      
                      <div className="bg-emerald-500/5 border border-emerald-500/10 rounded-xl p-4 flex flex-col gap-2">
                        <h3 className="font-semibold text-primary text-sm">Optimal Intuiton</h3>
                        <div className="text-xs leading-relaxed flex flex-col gap-3">
                          {editorialData.approach.split('\n\n').map((para, i) => (
                            <p key={i}>{para}</p>
                          ))}
                        </div>
                      </div>

                      <div className="border border-border rounded-xl p-4 bg-card/50 flex flex-col gap-2 font-mono">
                        <h3 className="font-semibold text-primary text-xs uppercase tracking-wider text-secondary">Complexity Bound</h3>
                        <p dangerouslySetInnerHTML={{ __html: editorialData.complexity.replace(/\$([^\$]+)\$/g, '<code class="text-emerald-400">$1</code>') }} />
                      </div>

                      <div className="flex flex-col gap-2">
                        <h3 className="font-semibold text-primary">Optimal Solution Code ({language})</h3>
                        <pre className="p-4 bg-surface border border-border rounded-xl overflow-x-auto text-green font-mono">
                          {editorialData.codeSolution}
                        </pre>
                      </div>

                    </div>
                  ) : (
                    <p className="text-xs text-muted font-mono">Failed to retrieve editorial strategists. Check server configurations.</p>
                  )}
                </motion.div>
              )}

              {activeTab === 'Solutions' && (
                <motion.div 
                  key="sol"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="flex flex-col gap-5 text-sm"
                >
                  <h2 className="text-lg font-bold text-primary">Community Solutions</h2>
                  
                  <div className="flex flex-col gap-4">
                    <div className="border border-border bg-card/50 p-4 rounded-xl flex flex-col gap-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-primary">🚀 Sliding Window [O(N)] - C++ Beats 98% Runtime</span>
                        <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-1.5 py-0.2 rounded">Optimal</span>
                      </div>
                      <p className="text-secondary leading-relaxed">
                        A highly clean one-pass scan tracking occurrences using an array map for maximum memory cache locality.
                      </p>
                      <div className="flex items-center gap-4 text-muted mt-2 font-mono text-[10px]">
                        <span>By code_wizard</span>
                        <span>👍 4,210 upvotes</span>
                        <span>💬 322 comments</span>
                      </div>
                    </div>

                    <div className="border border-border bg-card/50 p-4 rounded-xl flex flex-col gap-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-primary">🐍 Python3 Simple Sliding Window & Set [Detailed Comments]</span>
                        <span className="text-[10px] font-mono text-secondary bg-elevated px-1.5 py-0.2 rounded">Python</span>
                      </div>
                      <p className="text-secondary leading-relaxed">
                        Easy to understand Python loop keeping elements inside a standard set utility, shrinking left dynamically.
                      </p>
                      <div className="flex items-center gap-4 text-muted mt-2 font-mono text-[10px]">
                        <span>By py_compiler</span>
                        <span>👍 1,984 upvotes</span>
                        <span>💬 84 comments</span>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              {activeTab === 'Submissions' && (
                <motion.div 
                  key="sub"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="flex flex-col gap-4 text-sm font-mono"
                >
                  <h2 className="text-lg font-bold text-primary font-sans">Submission History</h2>

                  {submissionHistory.length === 0 ? (
                    <div className="py-12 text-center text-muted">
                      No submissions sent in this session yet.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      {submissionHistory.map((sub, i) => (
                        <div 
                          key={i}
                          className="border border-border bg-card/40 p-4 rounded-xl flex items-center justify-between text-xs"
                        >
                          <div className="flex flex-col gap-1">
                            <span 
                              className={`font-semibold text-sm ${sub.status === 'Accepted' ? 'text-emerald-400' : 'text-rose-500'}`}
                            >
                              {sub.status}
                            </span>
                            <span className="text-muted text-[10px]">{sub.timestamp} • Language: {sub.language}</span>
                          </div>

                          <div className="flex items-center gap-4 text-[10px] text-secondary">
                            <div>
                              <span className="text-muted">Runtime:</span> {sub.runtime}
                            </div>
                            <div>
                              <span className="text-muted">Memory:</span> {sub.memory}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

          </div>

          {/* Footer Status Bar Left */}
          <div className="border-t border-border bg-surface px-4 py-3 flex items-center justify-between text-xs text-muted">
            <div className="flex items-center gap-4 font-mono">
              <button 
                onClick={handleUpvote}
                className={`flex items-center gap-1.5 px-2 py-1 rounded transition-colors ${
                  hasUpvoted ? 'text-emerald-400 bg-emerald-500/10' : 'hover:text-primary hover:bg-elevated'
                }`}
              >
                <ThumbsUp className="w-3.5 h-3.5" />
                <span>{upvotes}</span>
              </button>

              <button 
                onClick={handleDownvote}
                className={`flex items-center gap-1.5 px-2 py-1 rounded transition-colors ${
                  hasDownvoted ? 'text-rose-500 bg-rose-500/10' : 'hover:text-primary hover:bg-elevated'
                }`}
              >
                <ThumbsDown className="w-3.5 h-3.5" />
                <span>{downvotes}</span>
              </button>

              <div className="flex items-center gap-1">
                <MessageSquare className="w-3.5 h-3.5" />
                <span>2.4K Comments</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span className="font-mono text-[10px]">1,420 users active</span>
            </div>
          </div>

        </div>

        {/* 2. Resizable Vertical Divider handle */}
        <div 
          className="w-1.5 bg-card hover:bg-emerald-500/40 active:bg-emerald-500 cursor-col-resize transition-colors z-20 flex items-center justify-center"
          onMouseDown={handleMouseDown}
          style={{ display: isIdeFullscreen ? 'none' : 'flex' }}
        >
          <div className="w-px h-6 bg-hover" />
        </div>

        {/* Right Column: Code IDE & Sandbox Terminal */}
        <div 
          className="h-full flex flex-col bg-page"
          style={{ width: isIdeFullscreen ? '100%' : `${100 - splitPercent}%` }}
        >
          
          {/* IDE Workspace Header */}
          <div className="flex items-center justify-between border-b border-border bg-surface px-4 py-2 text-xs">
            <div className="flex items-center gap-3">
              <div className="relative">
                  <select 
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="bg-card border border-border-light focus:outline-none rounded text-xs text-primary px-3 py-1 pr-6 cursor-pointer appearance-none font-mono"
                  >
                    {(problem.category === 'Database' || problem.topics.includes('Database')
                      ? ['SQL', 'JavaScript', 'Python', 'C++', 'Java', 'Go']
                      : ['JavaScript', 'Python', 'C++', 'Java', 'Go']
                    ).map(lang => (
                      <option key={lang} value={lang}>{lang}</option>
                    ))}
                  </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted pointer-events-none" />
              </div>

              <span className="text-[10px] font-mono text-muted">
                {isSaving ? 'Saving...' : 'Auto Saved'}
              </span>
            </div>

            {/* Layout controls */}
            <div className="flex items-center gap-1 text-muted">
              <button 
                onClick={handleResetSnippet}
                title="Reset code template"
                className="hover:text-primary hover:bg-elevated p-1.5 rounded transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <button 
                onClick={() => setIsIdeFullscreen(!isIdeFullscreen)}
                title={isIdeFullscreen ? "Exit Fullscreen" : "Fullscreen Code IDE"}
                className="hover:text-primary hover:bg-elevated p-1.5 rounded transition-colors cursor-pointer"
              >
                {isIdeFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-emerald-400" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>

              <button 
                title="Workspace settings"
                className="hover:text-primary hover:bg-elevated p-1.5 rounded transition-colors cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* CodeMirror Editor */}
          <div className="flex-1 overflow-auto relative" id="code_ide" style={{ minHeight: 0 }}>
            <div ref={editorContainerRef} className="absolute inset-0" />
          </div>

          {/* Horizontal drag handle between editor and terminal */}
          <div
            className="h-1.5 bg-card hover:bg-emerald-500/30 active:bg-emerald-500 cursor-row-resize transition-colors shrink-0 relative z-10"
            onMouseDown={handleTerminalMouseDown}
            style={{ display: isTerminalExpanded ? 'block' : 'none' }}
          >
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-px bg-hover" />
          </div>

          {/* Collapsible Execution Console Terminal */}
          <div
            ref={terminalContainerRef}
            className="border-t border-border bg-surface flex flex-col overflow-hidden shrink-0"
            style={{ height: isTerminalExpanded ? `${terminalHeight}px` : '40px' }}
          >
            {/* Headers for Console panel */}
            <div 
              onClick={() => setIsTerminalExpanded(!isTerminalExpanded)}
              className="flex items-center justify-between px-4 h-10 border-b border-border hover:bg-card transition-colors cursor-pointer select-none text-xs shrink-0"
            >
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5 text-primary font-mono">
                  <Terminal className="w-4 h-4 text-secondary" />
                  <span>Terminal</span>
                </div>
                <div className="h-3 w-px bg-hover" />
                <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                  {(['Testcase', 'Test Result'] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => {
                        setActiveConsoleTab(tab);
                        setIsTerminalExpanded(true);
                      }}
                      className={`font-mono transition-colors py-1 ${
                        activeConsoleTab === tab ? 'text-primary font-semibold' : 'text-muted hover:text-primary'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                {isTerminalExpanded ? (
                  <ChevronDown className="w-4 h-4 text-muted" />
                ) : (
                  <ChevronUp className="w-4 h-4 text-muted" />
                )}
              </div>
            </div>

            {/* Interactive Terminal Inner Content */}
            {isTerminalExpanded && (
              <div className="flex-1 p-4 overflow-y-auto bg-term text-xs font-mono min-h-0">
                {activeConsoleTab === 'Testcase' ? (
                  isSqlProblem ? (
                    // ── SQL testcase panel: show info + the input tables from description ──
                    <div className="flex flex-col gap-4">
                      <div className="flex items-center gap-2 text-secondary">
                        <span className="text-[10px] font-mono bg-blue-500/10 text-blue-400 border border-blue-500/20 px-2 py-0.5 rounded">SQL</span>
                        <span className="text-muted text-[10px]">Test cases are executed against the sample tables defined in the problem.</span>
                      </div>

                      {/* Render SQL input tables from the description */}
                      {(() => {
                        const sections = extractSqlSections(problem.description);
                        const dataTables = sections.filter(s =>
                          s.table &&
                          !s.table.headers.some(h => /column.?name|type/i.test(h)) &&
                          !s.label.toLowerCase().includes('output') &&
                          !s.label.toLowerCase().includes('result')
                        );
                        if (dataTables.length === 0) {
                          return (
                            <div className="text-muted text-[11px] py-4 text-center">
                              Sample input tables will appear here once the problem data includes examples.
                            </div>
                          );
                        }
                        return (
                          <div className="flex flex-col gap-3">
                            <span className="text-[10px] text-muted uppercase font-mono tracking-wider">Sample Input Tables</span>
                            {dataTables.map((sec, i) => (
                              sec.table ? (
                                <SqlTable
                                  key={i}
                                  headers={sec.table.headers}
                                  rows={sec.table.rows}
                                  caption={sec.label.replace(/[Ii]nput[:\s]*/g, '').trim() || `Table ${i + 1}`}
                                />
                              ) : null
                            ))}
                          </div>
                        );
                      })()}

                      {/* Expected output table */}
                      {(() => {
                        const sections = extractSqlSections(problem.description);
                        const outputSec = sections.find(s =>
                          s.table &&
                          (s.label.toLowerCase().includes('output') || s.label.toLowerCase().includes('result'))
                        );
                        if (!outputSec?.table) return null;
                        return (
                          <div className="flex flex-col gap-2">
                            <span className="text-[10px] text-muted uppercase font-mono tracking-wider">Expected Output</span>
                            <SqlTable headers={outputSec.table.headers} rows={outputSec.table.rows} />
                          </div>
                        );
                      })()}
                    </div>
                  ) : (
                    // ── Regular testcase panel ──
                    <div className="flex flex-col gap-3">
                      <span className="text-muted">Enter testcase parameters:</span>
                      <textarea
                        value={customTestcaseInput}
                        onChange={(e) => setCustomTestcaseInput(e.target.value)}
                        placeholder={`[2,7,11,15]\n9`}
                        spellCheck={false}
                        className="w-full h-24 bg-card border border-border-light focus:border-hover focus:outline-none rounded-lg p-3 text-emerald-400 placeholder-line-text"
                      />
                      <span className="text-[10px] text-muted">
                        Each line is one function argument in JSON format.
                      </span>
                      <span className="text-muted">Expected output:</span>
                      <textarea
                        value={customExpectedOutput}
                        onChange={(e) => setCustomExpectedOutput(e.target.value)}
                        placeholder={`[0,1]`}
                        spellCheck={false}
                        className="w-full h-12 bg-card border border-border-light focus:border-hover focus:outline-none rounded-lg p-3 text-emerald-400 placeholder-line-text"
                      />
                    </div>
                  )
                ) : (
                  <div className="flex flex-col gap-3">
                    {isEvaluating ? (
                      <div className="flex flex-col items-center justify-center py-10 gap-3 text-secondary">
                        <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
                        <span>Compiling code snippet & grading results...</span>
                      </div>
                    ) : evaluationResult ? (
                      <div className="flex flex-col gap-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-muted">Status:</span>
                            <span 
                              className={`text-sm font-bold uppercase tracking-wider ${
                                evaluationResult.status === 'Accepted' ? 'text-emerald-400' : 'text-rose-500'
                              }`}
                            >
                              {evaluationResult.status}
                            </span>
                          </div>

                          {evaluationResult.status === 'Accepted' && (
                            <div className="flex items-center gap-3 text-secondary text-[10px]">
                              <span>Runtime: <strong className="text-emerald-400 font-mono">{evaluationResult.runtime}</strong></span>
                              <span>Memory: <strong className="text-emerald-400 font-mono">{evaluationResult.memory}</strong></span>
                            </div>
                          )}
                        </div>

                        {/* Compiler error outputs */}
                        {evaluationResult.compileError && (
                          <div className="bg-rose-950/20 border border-rose-900/30 p-3.5 rounded-lg text-rose-300 overflow-x-auto text-[11px] leading-relaxed">
                            <div className="flex items-center gap-2 mb-1 text-rose-400 font-bold">
                              <AlertCircle className="w-4 h-4" />
                              <span>Traceback Compilation Error:</span>
                            </div>
                            <pre>{evaluationResult.compileError}</pre>
                          </div>
                        )}

                        {/* Testcases Outputs */}
                        {evaluationResult.testResults && evaluationResult.testResults.length > 0 && (
                          <div className="flex flex-col gap-3">
                            {evaluationResult.testResults.map((tr, index) => (
                              <div 
                                key={index} 
                                className={`border rounded-lg p-3 ${
                                  tr.passed ? 'border-border bg-card/30' : 'border-rose-900/20 bg-rose-950/5'
                                }`}
                              >
                                <div className="flex items-center justify-between mb-2">
                                  <span className="font-semibold text-xs text-secondary">Testcase {index + 1}:</span>
                                  <span className={`text-[10px] font-bold ${tr.passed ? 'text-emerald-400' : 'text-rose-400'}`}>
                                    {tr.passed ? '✓ PASSED' : '✗ FAILED'}
                                  </span>
                                </div>
                                {isSqlProblem ? (
                                  // ── SQL result: try to parse and display as tables ──
                                  <div className="flex flex-col gap-2 text-[11px]">
                                    {(() => {
                                      const tryParseTable = (raw: string) => {
                                        if (!raw) return null;
                                        const parsed = parseSqlAsciiTable(raw);
                                        return parsed;
                                      };
                                      const expTable = tryParseTable(tr.expected || '');
                                      const actTable = tryParseTable(tr.actual || '');
                                      return (
                                        <>
                                          <div className="flex flex-col gap-1">
                                            <span className="text-[9px] text-muted uppercase font-mono tracking-wider">Expected Result</span>
                                            {expTable ? (
                                              <SqlTable headers={expTable.headers} rows={expTable.rows} />
                                            ) : (
                                              <span className="text-emerald-400 font-mono">{tr.expected}</span>
                                            )}
                                          </div>
                                          <div className="flex flex-col gap-1">
                                            <span className="text-[9px] text-muted uppercase font-mono tracking-wider">Your Result</span>
                                            {actTable ? (
                                              <SqlTable headers={actTable.headers} rows={actTable.rows} />
                                            ) : (
                                              <span className={`font-mono ${tr.passed ? 'text-emerald-400' : 'text-rose-400'}`}>{tr.actual}</span>
                                            )}
                                          </div>
                                        </>
                                      );
                                    })()}
                                  </div>
                                ) : (
                                  // ── Regular algorithmic result ──
                                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px]">
                                    <div className="bg-card p-2 rounded">
                                      <span className="text-muted block text-[9px] mb-0.5 uppercase font-mono">Input:</span>
                                      <span className="text-body">{tr.input}</span>
                                    </div>
                                    <div className="bg-card p-2 rounded">
                                      <span className="text-muted block text-[9px] mb-0.5 uppercase font-mono">Expected:</span>
                                      <span className="text-emerald-400">{tr.expected}</span>
                                    </div>
                                    <div className="bg-card p-2 rounded">
                                      <span className="text-muted block text-[9px] mb-0.5 uppercase font-mono">Actual:</span>
                                      <span className={tr.passed ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>{tr.actual}</span>
                                    </div>
                                  </div>
                                )}

                                {tr.stdout && (
                                  <div className="mt-2 text-[10px] text-muted border-t border-border pt-1 font-mono">
                                    <span className="text-muted block">stdout:</span>
                                    {tr.stdout}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="py-8 text-center text-muted">
                        Compile and run your code using "Run" or "Submit".
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Footer Action Toolbar */}
            <div className="border-t border-border bg-surface px-4 py-2 flex items-center justify-between text-xs h-12">
              <button 
                onClick={() => setIsTerminalExpanded(!isTerminalExpanded)}
                className="flex items-center gap-1.5 text-secondary hover:text-primary transition-colors"
              >
                <span>Console</span>
                {isTerminalExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              </button>

              <div className="flex items-center gap-2">
                <button 
                  onClick={() => handleEvaluate('run')}
                  disabled={isEvaluating}
                  className="flex items-center gap-1.5 bg-elevated hover:bg-hover active:bg-card transition-colors text-primary px-4 py-2 rounded-lg font-mono font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5 fill-primary" />
                  <span>Run</span>
                </button>

                <button 
                  onClick={() => handleEvaluate('submit')}
                  disabled={isEvaluating}
                  className="bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 transition-colors text-black px-5 py-2 rounded-lg font-mono font-bold cursor-pointer flex items-center gap-1 disabled:opacity-50"
                >
                  {isEvaluating ? <Loader2 className="w-3.5 h-3.5 animate-spin text-black" /> : <Check className="w-3.5 h-3.5 stroke-[3px]" />}
                  <span>Submit</span>
                </button>
              </div>
            </div>

          </div>

        </div>

      </div>

    </div>
  );
}