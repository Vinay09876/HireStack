// Keyword and job-alert matching rules shared by the website (src/) and the
// daily alert email (scripts/scraper/send-alerts.mjs), so a job the Job
// Alerts page shows as a match is exactly a job the email would send.
//
// Plain JavaScript with no dependencies, so both Vite and Node can import it.
// Pattern bodies use only syntax that means the same in JavaScript and
// Postgres regexes ((?:...), \s, [\s-], escapes), so the site's database
// search (src/lib/keywordSearch.ts) builds on them too.

/** Escapes every regex metacharacter so `text` matches literally. */
export function escapeRegex(text) {
  return text.replace(/[\\^$.|?*+()[\]{}]/g, '\\$&');
}

// Spellings treated as the same thing: any of `words` typed as one search
// word matches `pattern`. `[\s-]?` allows "front end", "front-end" and
// "frontend".
const SYNONYMS = [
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
  { words: ['ci/cd', 'cicd'], pattern: '(?:ci\\s*/\\s*cd|cicd|ci-cd)' },
];
const SYNONYM_BY_WORD = new Map(SYNONYMS.flatMap((s) => s.words.map((w) => [w, s.pattern])));

/** Regex body for one search word, without word boundaries. */
export function termPattern(term) {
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

/** Splits text into lowercase search words, joining "react js" into "react.js". */
export function searchTerms(query) {
  const normalized = (query || '')
    .toLowerCase()
    .replace(/[,;"'()[\]{}]+/g, ' ')
    .replace(/([a-z0-9])\s+js\b/g, '$1.js')
    .trim();
  if (!normalized) return [];
  // Drop separators typed on their own ("java / spring", "react - node").
  return Array.from(new Set(normalized.split(/\s+/).filter((t) => /[a-z0-9#+]/.test(t))));
}

// --- Job alerts --------------------------------------------------------------

// Approximate year ranges for the experience levels the scraper assigns.
// Neighbouring levels overlap, so e.g. a Mid alert also gets Entry and
// Senior roles at the boundary.
export const EXPERIENCE_RANGES = {
  Entry: [0, 2],
  Mid: [2, 5],
  Senior: [5, 9],
  Lead: [8, 99],
};

// In a target role, these words all mean "the person who builds it":
// a "Frontend Developer" alert matches "Frontend Engineer".
const ROLE_NOUN = '(?:developers?|engineers?|programmers?|sde|swe)';
const ROLE_NOUNS = new Set(['developer', 'developers', 'engineer', 'engineers', 'programmer', 'programmers', 'swe']);
// Words that carry no meaning in a target role.
const ROLE_FILLER = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'in', 'for', 'with', 'role', 'job', '-', '/', '&']);

// Whole-word JavaScript regex (case-insensitive) for a pattern body.
const wholeWord = (body) => new RegExp(`(?:^|[^a-z0-9])${body}(?:$|[^a-z0-9])`, 'i');

/**
 * Regex bodies (no word boundaries) for an alert: one per target-role word
 * (all must be in the title) and one per skill (a multi-word skill such as
 * "Spring Boot" is one phrase). The site wraps them in Postgres word
 * boundaries to pre-filter jobs in the database.
 */
export function alertPatternBodies(alert) {
  const role = searchTerms(alert.role)
    .filter((t) => !ROLE_FILLER.has(t))
    .map((t) => (ROLE_NOUNS.has(t) ? ROLE_NOUN : termPattern(t)));
  const skills = (alert.skills || [])
    .map((skill) => {
      const terms = searchTerms(skill);
      if (terms.length === 0) return null;
      return { name: skill, body: terms.map(termPattern).join('[\\s-]+') };
    })
    .filter(Boolean);
  return { role, skills };
}

function compileAlert(alert) {
  const { role, skills } = alertPatternBodies(alert);
  return {
    roleRegexes: role.map(wholeWord),
    skills: skills.map((s) => ({ name: s.name, regex: wholeWord(s.body) })),
    range: EXPERIENCE_RANGES[alert.experienceLevel ?? alert.experience_level],
  };
}

/**
 * How well `job` fits `alert`, or null if it doesn't match.
 *
 * alert: { role, skills: string[], experienceLevel (or experience_level) }
 * job:   { title, experience_level, text } - `text` is everything searchable
 *        about the job (title, description, requirements ...).
 *
 * A job matches when its experience level overlaps the alert's, and either
 *   - the target role is in the job title and at least 1 skill appears, or
 *   - at least 3 skills appear, at least one of them in the title.
 * Results with the role in the title rank first, then by skills matched.
 */
export function matchJobToAlert(alert, job, compiled = compileAlert(alert)) {
  const jobRange = EXPERIENCE_RANGES[job.experience_level];
  if (!compiled.range || !jobRange) return null;
  if (compiled.range[0] > jobRange[1] || jobRange[0] > compiled.range[1]) return null;

  const title = job.title || '';
  const text = `${title}\n${job.text || ''}`;
  const roleInTitle = compiled.roleRegexes.length > 0 && compiled.roleRegexes.every((r) => r.test(title));
  const matchedSkills = compiled.skills.filter((s) => s.regex.test(text)).map((s) => s.name);
  const skillInTitle = compiled.skills.some((s) => s.regex.test(title));

  const matches = roleInTitle ? matchedSkills.length >= 1 : matchedSkills.length >= 3 && skillInTitle;
  if (!matches) return null;
  return { roleInTitle, matchedSkills, score: (roleInTitle ? 100 : 0) + matchedSkills.length };
}

/** Jobs matching `alert`, best first: [{ job, roleInTitle, matchedSkills, score }]. */
export function matchJobsToAlert(alert, jobs) {
  const compiled = compileAlert(alert);
  return jobs
    .map((job) => {
      const match = matchJobToAlert(alert, job, compiled);
      return match && { job, ...match };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);
}

/** Experience levels whose range overlaps the alert's (for pre-filtering in the database). */
export function compatibleExperienceLevels(level) {
  const range = EXPERIENCE_RANGES[level];
  if (!range) return [];
  return Object.entries(EXPERIENCE_RANGES)
    .filter(([, r]) => range[0] <= r[1] && r[0] <= range[1])
    .map(([name]) => name);
}
