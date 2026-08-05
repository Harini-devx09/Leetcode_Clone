import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI, Type } from '@google/genai';
import { PROBLEMS_DATA } from '@/src/data';

let aiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey && apiKey !== 'MY_GEMINI_API_KEY' && apiKey.trim() !== '') {
      try {
        aiClient = new GoogleGenAI({
          apiKey: apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });
      } catch (err) {
        console.error('Failed to initialize GoogleGenAI client:', err);
      }
    }
  }
  return aiClient;
}

const HINT_MAP: Record<number, string> = {
  1:  'Think about using a Hash Map. For each number, check if the complement (target - num) already exists in the map.',
  2:  'Use a dummy head node to handle edge cases. Traverse both lists simultaneously, carrying over the sum overflow.',
  3:  'A sliding window with a Hash Set tracks unique characters. Move the left pointer when a duplicate is found.',
  4:  'This problem requires O(log(min(m,n))) time. Use binary search on the shorter array to partition both arrays correctly.',
  5:  'Expand around center. For each index, try expanding outward for both odd and palindromes (single center) and even palindromes (dual center).',
  6:  'Map each character to its new position using the row pattern. Calculate the row index with a cycle of 2*(numRows-1).',
  7:  'Handle overflow by checking before multiplying. Use modulo arithmetic at each step to stay within 32-bit bounds.',
  8:  'Skip leading whitespace first, then parse digits. Watch for sign characters and integer overflow.',
  9:  'Reverse half the number and compare. Negative numbers and numbers ending in 0 (except 0 itself) are never palindromes.',
  10: 'Use dynamic programming or a recursive approach with memoization. Match character-by-character, handling "." (any char) and "*" (zero or more).',
  11: 'Two pointers from both ends. Move the pointer pointing to the shorter line inward, tracking the maximum area.',
  12: 'Greedy: build from largest to smallest. Subtract values and track remainders for each Roman numeral.',
  13: 'Map Roman characters to values. Scan left to right, subtracting when a smaller value precedes a larger one.',
  14: 'Compare characters at each position across all strings. Stop when a mismatch is found.',
  15: 'Sort first, then fix one element and use two pointers on the remaining. Skip duplicates to avoid repeated triplets.',
  16: 'Sort the array first. Fix one element, then use two pointers on the remaining portion to find the closest sum.',
  17: 'Use recursion or iterative queue. Map digits to their letter combinations and build results level by level.',
  18: 'Sort the array. Fix two elements and use two pointers on the rest. Skip duplicates to avoid duplicate quadruplets.',
  19: 'First pass to count list length. Use two pointers spaced n apart so the lead pointer hits the end at the node to remove.',
  20: 'Push opening brackets onto a stack. When you see a closing bracket, check if it matches the top of the stack.',
  21: 'Use a dummy head. Compare nodes from both lists and attach the smaller one. Append the remaining non-null list.',
  22: 'Track open and close counts. Add "(" when open < n, add ")" when close < open. A complete sequence has open == close == n.',
  23: 'Use a min-heap to always pick the smallest head node. Merge lists one by one using the heap.',
  24: 'Swap adjacent pairs by relinking nodes. Use a dummy head and swap pointers in groups of two.',
  25: 'Reverse nodes in groups of k using recursion or iteration. Track group boundaries and reverse each sub-list.',
  26: 'Use a slow pointer for write position and a fast pointer for scanning. Overwrite in-place.',
  27: 'Same technique as Remove Duplicates: slow/fast pointers. Skip elements equal to val.',
  28: 'Use two pointers, one for the haystack and one for the needle. On mismatch, slide the haystack pointer back.',
  29: 'Use bit manipulation or repeated subtraction. Handle negative dividends by converting to positive and adjusting sign.',
  30: 'Sliding window of word length. Check if each window is a permutation of the word list using a frequency map.',
};

function getFallbackHint(title: string, topics: string[], difficulty: string): string {
  if (topics.length > 0) {
    const primary = topics[0];
    const topicHints: Record<string, string> = {
      'Array':       `For this array problem, consider what data structure could help you look up values efficiently. Think about the trade-offs between sorting first vs. scanning directly.`,
      'Hash Table':  `A Hash Map gives O(1) lookups. Think about what key-value pair would help you avoid nested loops.`,
      'Two Pointers': `Try placing one pointer at each end of the data and moving them inward based on some condition.`,
      'Sliding Window': `Think about maintaining a window over the data. When should you expand the window, and when should you shrink it?`,
      'Binary Search': `Can you eliminate half the search space each step? Think about what condition tells you which half to discard.`,
      'Linked List':  `Draw out the node connections. For linked list problems, a dummy head node often simplifies edge cases.`,
      'Stack':        `A stack is LIFO — think about what you need to match or compare as you process elements left to right.`,
      'Dynamic Programming': `Break the problem into overlapping subproblems. What is the smallest subproblem, and how do you build up?`,
      'Recursion':    `Think about the base case and the recursive step. Can you reduce the problem size by one element each call?`,
      'Tree':         `Draw the tree. For tree problems, recursion on left/right subtrees is often the key. What does the function return at each node?`,
      'Graph':        `Consider BFS for shortest path or DFS for exhaustive search. Do you need to track visited nodes?`,
      'Sorting':      `Would sorting the data first make the problem easier? Think about what order reveals about the solution.`,
      'Greedy':       `At each step, make the locally optimal choice. Can you prove that this leads to a global optimum?`,
      'Backtracking': `Try all choices at each step, then undo and try the next. Prune branches that can't lead to a valid solution.`,
      'String':       `Think about character-level operations. Would a frequency map or two-pointer approach help?`,
      'Bit Manipulation': `Consider how AND, OR, XOR, and shifts can isolate or transform bits. What does each bit represent?`,
      'Heap':         `A min-heap or max-heap can efficiently track the k-th largest/smallest. Think about what you need to extract each time.`,
      'Trie':         `A Trie stores prefixes. Think about how building the trie lets you share common prefixes across words.`,
      'Math':         `Look for mathematical patterns or formulas. Can you derive a direct calculation instead of iterating?`,
      'Design':       `Think about the data structures you'd need for efficient operations. What are the time complexity requirements?`,
    };
    if (topicHints[primary]) {
      return topicHints[primary];
    }
    return `Think about how ${primary.toLowerCase()} techniques apply here. Break the problem into smaller steps and consider edge cases.`;
  }

  const difficultyHints: Record<string, string> = {
    'Easy':   'Start by understanding the brute-force approach. Then think about what data structure could speed things up.',
    'Medium': 'Identify the key insight. What pattern from common algorithms applies here? Think about time/space trade-offs.',
    'Hard':   'Break this into smaller subproblems. What overlapping structure or pattern can you exploit? Consider advanced techniques like DP or two pointers.',
  };
  return difficultyHints[difficulty] || 'Think about the problem step by step. What is the brute-force approach, and how can you optimize it?';
}

export async function POST(req: NextRequest) {
  const { problemId, code, language } = await req.json();

  const problem = PROBLEMS_DATA.find((p) => p.id === Number(problemId));
  if (!problem) {
    return NextResponse.json({ error: 'Problem not found' }, { status: 404 });
  }

  const ai = getGeminiClient();

  if (ai) {
    try {
      const prompt = `The user is working on the LeetCode problem: "${problem.title}".
Below is their current ${language || 'C++'} code:
\`\`\`${(language || 'C++').toLowerCase()}
${code}
\`\`\`

Give a subtle, helpful, and motivating hint (1-3 sentences) pointing them in the right direction. Do not write the full solution. Return as JSON with field "hint".`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              hint: { type: Type.STRING },
            },
            required: ['hint'],
          },
        },
      });

      const text = response.text?.trim() || '';
      try {
        const parsed = JSON.parse(text);
        return NextResponse.json(parsed);
      } catch (err) {
        console.error('Failed to parse Gemini hint response:', text);
      }
    } catch (err) {
      console.error('Gemini Hint failed:', err);
    }
  }

  const hint = HINT_MAP[problem.id] || getFallbackHint(problem.title, problem.topics, problem.difficulty);
  return NextResponse.json({ hint });
}
