import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/src/lib/prisma'
import { PROBLEMS_DATA } from '@/src/data/data'

const LANG_DISPLAY_MAP: Record<string, string> = {
  Cpp: 'C++',
  Python: 'Python',
  Java: 'Java',
  JavaScript: 'JavaScript',
  Go: 'Go',
}

const LANG_KEYS = Object.values(LANG_DISPLAY_MAP)

// Count problems that ship starter code for each language
function computeTotals(): Record<string, number> {
  const totals: Record<string, number> = {}
  for (const key of LANG_KEYS) totals[key] = 0
  for (const p of PROBLEMS_DATA) {
    for (const key of LANG_KEYS) {
      if (p.starterCode && (p.starterCode as Record<string, string>)[key]) totals[key] += 1
    }
  }
  return totals
}

const PROBLEM_LANG_COUNTS = computeTotals()

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  for (let i = 0; i <= retries; i++) {
    try { return await fn(); }
    catch (err: any) {
      const msg = err?.message || '';
      if (i < retries && (msg.includes('closed the connection') || msg.includes('ECONNRESET') || msg.includes('pool'))) {
        await new Promise(r => setTimeout(r, 200 * (i + 1)));
        continue;
      }
      throw err;
    }
  }
  throw new Error('unreachable');
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const userId = searchParams.get('userId')

  if (!userId) {
    return NextResponse.json({ error: 'Missing userId query param' }, { status: 400 })
  }

  // Distinct problems solved (Accepted) per language
  const solved = await withRetry(() => prisma.submission.findMany({
    where: {
      userId,
      status: 'Accepted',
    },
    select: {
      language: true,
      problemId: true,
    },
    distinct: ['language', 'problemId'],
  }))

  const perLang: Record<string, { solved: number; total: number }> = {}
  for (const langKey of Object.keys(LANG_DISPLAY_MAP)) {
    const display = LANG_DISPLAY_MAP[langKey]
    perLang[display] = { solved: 0, total: PROBLEM_LANG_COUNTS[display] || 0 }
  }

  for (const row of solved) {
    const display = LANG_DISPLAY_MAP[row.language] || String(row.language)
    if (perLang[display]) perLang[display].solved += 1
  }

  return NextResponse.json({ languages: perLang })
}
