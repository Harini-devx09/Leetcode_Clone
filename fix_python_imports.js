/**
 * fix_python_imports.js
 * Post-processes TypeScript data files to ensure all Python starter code
 * templates that use Optional[...] or List[...] include the proper import.
 *
 * Run: node fix_python_imports.js
 */

const fs = require('fs');
const path = require('path');

const FILES = [
  path.join(__dirname, 'src', 'data', 'data.ts'),
  path.join(__dirname, 'src', 'data', 'basicProblems.ts'),
  path.join(__dirname, 'src', 'data.ts'),
  path.join(__dirname, 'curated_problems.json'),
];

const IMPORT_LINE = 'from typing import List, Optional';

// Patterns that indicate a typing import is needed in Python code
const NEEDS_IMPORT_RE = /\b(Optional|List)\[/;
// Detect if the import is already present
const HAS_IMPORT_RE = /from\s+typing\s+import\s+/;

/**
 * Given the raw string value of a Python starter code block
 * (with \n escape sequences, NOT actual newlines), inject the import if needed.
 */
function fixPythonStarterValue(pythonCode) {
  // pythonCode here is the raw escaped string as it appears between the JSON quotes
  // e.g. "class Solution:\\n    def foo(self, x: Optional[ListNode]) -> Optional[ListNode]:\\n        "
  // Actual newlines in the file are represented as \\n

  // Check if Optional[ or List[ is used (in the escaped form)
  if (!NEEDS_IMPORT_RE.test(pythonCode)) return pythonCode;

  // Check if import is already present
  if (HAS_IMPORT_RE.test(pythonCode)) return pythonCode;

  // Prepend the import (as escaped \n)
  return IMPORT_LINE + '\\n' + pythonCode;
}

let totalFixed = 0;

for (const filePath of FILES) {
  if (!fs.existsSync(filePath)) {
    console.log(`Skipping (not found): ${filePath}`);
    continue;
  }

  let content = fs.readFileSync(filePath, 'utf8');
  const original = content;

  // We look for Python starter code fields in both .ts and .json files.
  // The key is always "Python": "<code>" or 'Python': `<code>` or "Python": "<code>"
  //
  // For .json files: "starter_code": "..."
  // For .ts files: "Python": "..."  or  'Python': `...`
  //
  // Strategy: replace all occurrences of Python starter code strings that need the import.

  // Match for JSON-style string values for "Python" key
  // e.g.  "Python": "code with \\n"
  // Also handles "starter_code" field in curated_problems.json
  //
  // We use a regex that captures the JSON string content and replaces it if needed.

  // Pattern 1: "Python": "..." (double-quoted TS/JSON)
  content = content.replace(
    /"Python":\s*"((?:[^"\\]|\\.)*)"/g,
    (match, code) => {
      const fixed = fixPythonStarterValue(code);
      if (fixed !== code) {
        totalFixed++;
        return `"Python": "${fixed}"`;
      }
      return match;
    }
  );

  // Pattern 2: 'Python': `...` (backtick template in .ts) — less common but possible
  content = content.replace(
    /'Python':\s*`((?:[^`\\]|\\.)*)`/g,
    (match, code) => {
      // Backtick strings have literal newlines — check directly
      if (!NEEDS_IMPORT_RE.test(code)) return match;
      if (HAS_IMPORT_RE.test(code)) return match;
      totalFixed++;
      return `'Python': \`${IMPORT_LINE}\n${code}\``;
    }
  );

  // Pattern 3: for curated_problems.json — "starter_code": "..."
  // (already covered by Pattern 1 for the actual code content embedded inside,
  //  but the key differs. The value itself is parsed the same way.)
  // Actually for curated_problems.json, the Python code is inside:
  // "Python": "..." which IS covered by Pattern 1 above.

  if (content !== original) {
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`✓ Fixed: ${path.relative(__dirname, filePath)}`);
  } else {
    console.log(`  No changes needed: ${path.relative(__dirname, filePath)}`);
  }
}

console.log(`\nDone. Total Python starters patched: ${totalFixed}`);
