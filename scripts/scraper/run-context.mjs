// Per-company context for the duration of one adapter call, carried through
// async calls with AsyncLocalStorage so adapters don't need extra parameters.
//
// It lets scrape-core.mjs:
//   - cancel a company's in-flight requests once its time budget runs out
//     (otherwise a timed-out adapter keeps hammering the source in the
//     background, adding to rate limits for the companies after it), and
//   - degrade gracefully: per-job detail fetches (descriptions) are optional
//     extras, so once they get rate-limited or eat too much of the company's
//     time budget, adapters stop fetching them and keep the list-level data
//     instead of losing the whole company to a timeout.
import { AsyncLocalStorage } from 'async_hooks';

const storage = new AsyncLocalStorage();

// After this long into a company's fetch, adapters skip any remaining
// per-job detail requests so the list data still lands well before the hard
// per-company timeout in scrape-core.mjs.
const DETAIL_BUDGET_MS = 180000;

export function runWithCompanyContext(company, signal, fn) {
  const ctx = { company, signal, startedAt: Date.now(), detailsDisabledReason: null };
  return storage.run(ctx, fn);
}

export function currentSignal() {
  return storage.getStore()?.signal;
}

export function throwIfAborted() {
  storage.getStore()?.signal?.throwIfAborted();
}

export function shouldSkipDetails() {
  const ctx = storage.getStore();
  if (!ctx) return false;
  if (ctx.detailsDisabledReason) return true;
  if (Date.now() - ctx.startedAt > DETAIL_BUDGET_MS) {
    disableDetails(`detail fetches exceeded ${DETAIL_BUDGET_MS / 1000}s`);
    return true;
  }
  return false;
}

// Called by adapters when a detail fetch fails in a way that means further
// detail fetches would only make things worse (e.g. HTTP 429).
export function noteDetailFailure(err) {
  if (err?.status === 429) disableDetails('rate limited (HTTP 429)');
}

function disableDetails(reason) {
  const ctx = storage.getStore();
  if (!ctx || ctx.detailsDisabledReason) return;
  ctx.detailsDisabledReason = reason;
  console.warn(`  ${ctx.company.name}: ${reason}; skipping remaining job-description fetches (job list is kept)`);
}
