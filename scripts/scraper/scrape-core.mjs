// Fetch + normalize logic shared by the real scraper (index.mjs) and the
// read-only dry run (dry-run.mjs), so the dry run reports exactly what a real
// run would upsert. Nothing in this module talks to Supabase.
import { isIndiaJob, isTechJob, normalizeJob } from './normalize.mjs';
import { runWithCompanyContext } from './run-context.mjs';

// Every failure is tagged with what kind of operation failed, so the run can
// decide whether it should fail the GitHub Action:
//   'fetch'  - the company's careers API/ATS couldn't be scraped
//   'db'     - a Supabase write failed
//   'config' - companies.json is misconfigured
// See evaluateRun() below for which of these fail the run.
export class ScrapeError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

// Hard ceiling on how long a single company's fetch can run for. Individual
// requests already time out and retry inside fetchJson(), but this is a
// backstop so a company that keeps paginating (or any other runaway loop)
// can never stall the whole scheduled run.
// Workday companies with many India postings now also fetch a per-job
// detail page for a real description, so this needs real headroom.
const COMPANY_TIMEOUT_MS = 300000;

export async function fetchCompanyJobs(adapter, company) {
  // On timeout the controller aborts every in-flight request and pending
  // sleep of this adapter (see run-context.mjs), so it actually stops instead
  // of hammering the source in the background while later companies run.
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`${company.name} timed out after ${COMPANY_TIMEOUT_MS}ms`);
      controller.abort(err);
      reject(err);
    }, COMPANY_TIMEOUT_MS);
  });
  try {
    const rawJobs = await Promise.race([
      runWithCompanyContext(company, controller.signal, () => adapter(company)),
      timeout,
    ]);
    if (!Array.isArray(rawJobs)) throw new Error('adapter did not return an array of jobs');
    return rawJobs;
  } catch (err) {
    throw new ScrapeError('fetch', err.message);
  } finally {
    clearTimeout(timer);
  }
}

// What fails the GitHub Action, shared by index.mjs and dry-run.mjs.
//
// A company whose careers site can't be fetched is skipped: its existing
// jobs stay untouched (nothing is deactivated) and the run moves on. Career
// sites throttle/block GitHub's shared runner IPs unpredictably (Workday,
// Netflix, Urban Company, Flipkart have all done it), so one site failing is
// routine and must not fail the run - it's reported as a warning instead.
//
// The run DOES fail for problems that mean the scraper itself is broken:
//   - any 'db' or 'config' error (Supabase down, schema/migration missing,
//     bad companies.json), or
//   - most companies failing to fetch at once, which points at a systemic
//     problem (runner network down, shared code bug) rather than one site.
// Companies marked "knownFailing" are left out of that ratio.
export const MAX_FETCH_FAILURE_RATIO = 0.5;

export function evaluateRun(results) {
  const errors = results.filter((r) => r.status === 'error');
  const fetchFailures = errors.filter((r) => r.kind === 'fetch');
  const fatal = errors.filter((r) => r.kind !== 'fetch');

  // Rows with global: true (e.g. the removed-companies cleanup) aren't companies.
  const counted = results.filter((r) => !r.global && !r.knownFailing);
  const countedFetchFailures = fetchFailures.filter((r) => !r.knownFailing);
  const ratio = counted.length === 0 ? 0 : countedFetchFailures.length / counted.length;
  const systemic = counted.length > 0 && ratio > MAX_FETCH_FAILURE_RATIO;

  const reasons = fatal.map((r) => `${r.company} [${r.kind}]: ${r.error}`);
  if (systemic) {
    reasons.push(
      `${countedFetchFailures.length} of ${counted.length} companies failed to fetch ` +
        `(more than ${MAX_FETCH_FAILURE_RATIO * 100}%) - likely a systemic problem, not one site`
    );
  }
  return { ok: reasons.length === 0, reasons, fetchFailures, fatal, systemic };
}

// Filters a company's raw jobs to India-based tech roles, then normalizes and
// de-dupes them into the exact rows a real run upserts.
//
// indiaCount (India jobs before the tech filter) is what the zero-jobs
// safeguard checks: a company whose India openings are all non-tech (e.g.
// sales-only) was still fetched fine, so its old listings must still be
// deactivated.
export function prepareJobs(company, rawJobs, runStartedAt) {
  const indiaJobs = rawJobs.filter(isIndiaJob);
  const techJobs = indiaJobs.filter((job) => isTechJob(job, { defaultTech: !!company.itServices }));
  const normalizedWithDupes = techJobs.map((raw) => ({
    ...normalizeJob(company, raw),
    last_seen_at: runStartedAt,
  }));

  // Some ATS APIs (e.g. Oracle HCM) can return the same job across
  // overlapping pages; de-dupe by id before upserting so a single
  // upsert() call never targets the same row twice.
  const seen = new Set();
  const jobs = normalizedWithDupes.filter((job) => {
    if (seen.has(job.id)) return false;
    seen.add(job.id);
    return true;
  });

  return { indiaCount: indiaJobs.length, techCount: techJobs.length, jobs };
}
