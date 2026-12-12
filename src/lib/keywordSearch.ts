// Turns what a user types in a search box into Postgres regexes (used with
// PostgREST `imatch`, i.e. case-insensitive `~*`), one per word. A job
// matches when it matches every one of them.
//
// Rules (word handling lives in shared/job-match.mjs, also used by job alerts):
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
import { escapeRegex, searchTerms, termPattern } from '../../shared/job-match.mjs';

export { escapeRegex, searchTerms };

// Word boundaries that also work around symbols such as ".net", "c++", "c#".
// [[:alnum:]] covers both cases, so it is safe with case-insensitive matching.
const WORD_START = '(?:^|[^[:alnum:]])';
const WORD_END = '(?:$|[^[:alnum:]])';

/**
 * One regex per word of `query`; text matches the query when it matches all
 * of them. Empty for a query with no searchable words.
 */
export function keywordPatterns(query: string): string[] {
  return searchTerms(query).map((t: string) => `${WORD_START}${termPattern(t)}${WORD_END}`);
}
