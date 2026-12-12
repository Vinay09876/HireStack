// Turns what a user types in a search box into Postgres regexes (used with
// PostgREST `imatch`, i.e. case-insensitive `~*`), one per word. A job
// matches when it matches every one of them.
//
// Rules:
// - Each word must appear as a whole word: "react" matches "React" and
//   "React.js" but not "proactive" or "interact"; "java" doesn't match
//   "javascript".
// - Every word must appear (AND), in any order: "java spring" finds
//   "Spring Boot Java Developer".
// - Common spellings of the same skill are treated as equal: "react.js",
//   "reactjs" and "react js" all match "React", "React.js" and "ReactJS"
//   (the same for node.js, next.js, vue.js ...), ".net" matches "dotnet",
//   "frontend" matches "front end" / "front-end", "sde" matches
//   "software development engineer".
// - A trailing plural "s" is optional: "engineer" also matches "engineers".
//
// Words are separate filters rather than one regex with lookaheads: a
// lookahead regex over long job descriptions hits the database statement
// timeout.

// Word boundaries that also work around symbols such as ".net", "c++", "c#".
// [[:alnum:]] covers both cases, so it is safe with case-insensitive matching.
const WORD_START = '(?:^|[^[:alnum:]])';
const WORD_END = '(?:$|[^[:alnum:]])';

/** Escapes every regex metacharacter so `text` matches literally. */
export function escapeRegex(text: string): string {
  return text.replace(/[\\^$.|?*+()[\]{}]/g, '\\$&');
}

// Spellings treated as the same thing: any of `words` typed as one search
// word matches `pattern` (a regex). `[\s-]?` allows "front end",
// "front-end" and "frontend".
const SYNONYMS: { words: string[]; pattern: string }[] = [
  { words: ['.net', 'dotnet'], pattern: '(?:\\.net|dotnet)' },
  { words: ['k8s', 'kubernetes'], pattern: '(?:k8s|kubernetes)' },
  { words: ['golang'], pattern: '(?:golang|go\\s+lang)' },
  { words: ['js', 'javascript'], pattern: '(?:js|javascript)' },
  { words: ['ts', 'typescript'], pattern: '(?:ts|typescript)' },
  { words: ['c#', 'csharp'], pattern: '(?:c#|csharp|c\\s+sharp)' },
  { words: ['ml'], pattern: '(?:ml|machine\\s+learning)' },
  { words: ['ai'], pattern: '(?:ai|artificial\\s+intelligence)' },
  { words: ['sde'], pattern: '(?:sde|software\\s+development\\s+engineer)' },
  { words: ['sdet'], pattern: '(?:sdet|software\\s+development\\s+engineer\\s+in\\s+test)' },
  { words: ['qa'], pattern: '(?:qa|quality\\s+assurance)' },
  { words: ['frontend', 'front-end'], pattern: 'front[\\s-]?end' },
  { words: ['backend', 'back-end'], pattern: 'back[\\s-]?end' },
  { words: ['fullstack', 'full-stack'], pattern: 'full[\\s-]?stack' },
  { words: ['devops', 'dev-ops'], pattern: 'dev[\\s-]?ops' },
  { words: ['microservice', 'microservices'], pattern: 'micro[\\s-]?services?' },
];
const SYNONYM_BY_WORD = new Map(SYNONYMS.flatMap((s) => s.words.map((w) => [w, s.pattern] as const)));

/** Regex for one search word, without word boundaries. */
function termPattern(term: string): string {
  const synonym = SYNONYM_BY_WORD.get(term);
  if (synonym) return synonym;

  // "react.js" / "reactjs" -> "react" followed by an optional ".js"/"js"/" js".
  const js = /^([a-z0-9][a-z0-9+#-]*?)\.?js$/.exec(term);
  if (js && js[1].length >= 2) {
    return `${escapeRegex(js[1])}(?:\\.?\\s?js)?`;
  }

  // Optional plural for plain words: "engineer" <-> "engineers".
  if (/^[a-z]{3,}$/.test(term)) {
    const singular = term.length > 3 && term.endsWith('s') && !term.endsWith('ss') ? term.slice(0, -1) : term;
    return `${escapeRegex(singular)}s?`;
  }

  return escapeRegex(term);
}

/** Splits the query into lowercase words, joining "react js" into "react.js". */
export function searchTerms(query: string): string[] {
  const normalized = query
    .toLowerCase()
    .replace(/[,;"'()[\]{}]+/g, ' ')
    .replace(/([a-z0-9])\s+js\b/g, '$1.js')
    .trim();
  if (!normalized) return [];
  // Drop separators typed on their own ("java / spring", "react - node").
  return Array.from(new Set(normalized.split(/\s+/).filter((t) => /[a-z0-9#+]/.test(t))));
}

/**
 * One regex per word of `query`; text matches the query when it matches all
 * of them. Empty for a query with no searchable words.
 */
export function keywordPatterns(query: string): string[] {
  return searchTerms(query).map((t) => `${WORD_START}${termPattern(t)}${WORD_END}`);
}
