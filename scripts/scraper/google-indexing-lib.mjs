// Pure building blocks for google-indexing.mjs (no network, no files), so they
// can be unit-tested: service-account JWT signing with node:crypto, the
// OAuth token and Indexing API request shapes, and the notification planner.
import { createHash, createSign } from 'node:crypto';

export const INDEXING_SCOPE = 'https://www.googleapis.com/auth/indexing';
export const TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const PUBLISH_URL = 'https://indexing.googleapis.com/v3/urlNotifications:publish';

export const base64url = (input) =>
  Buffer.from(typeof input === 'string' ? input : JSON.stringify(input))
    .toString('base64')
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

/** Parses and checks the service-account key JSON (GOOGLE_INDEXING_SA_KEY). */
export function parseServiceAccount(json) {
  let key;
  try {
    key = JSON.parse(json);
  } catch {
    throw new Error('GOOGLE_INDEXING_SA_KEY is not valid JSON (paste the whole key file)');
  }
  if (key.type !== 'service_account' || !key.client_email || !key.private_key) {
    throw new Error('GOOGLE_INDEXING_SA_KEY must be a service-account key with client_email and private_key');
  }
  return { clientEmail: key.client_email, privateKey: key.private_key, privateKeyId: key.private_key_id };
}

/** A signed RS256 JWT asserting the service account, for the OAuth token endpoint. */
export function createJwt({ clientEmail, privateKey, privateKeyId }, nowSeconds = Math.floor(Date.now() / 1000)) {
  const header = { alg: 'RS256', typ: 'JWT', ...(privateKeyId ? { kid: privateKeyId } : {}) };
  const claims = { iss: clientEmail, scope: INDEXING_SCOPE, aud: TOKEN_URL, iat: nowSeconds, exp: nowSeconds + 3600 };
  const unsigned = `${base64url(header)}.${base64url(claims)}`;
  const signature = createSign('RSA-SHA256').update(unsigned).end().sign(privateKey);
  return `${unsigned}.${signature.toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}`;
}

export function tokenRequest(jwt) {
  return {
    url: TOKEN_URL,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }).toString(),
    },
  };
}

export function publishRequest(url, type, accessToken) {
  if (type !== 'URL_UPDATED' && type !== 'URL_DELETED') throw new Error(`bad notification type ${type}`);
  return {
    url: PUBLISH_URL,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ url, type }),
    },
  };
}

/** Short fingerprint of what Google shows for a job; a change means URL_UPDATED. */
export function jobHash(job) {
  return createHash('sha1')
    .update([job.title, job.location, job.job_type, job.experience_level, job.posted_date, job.description].join('\u0000'))
    .digest('base64url')
    .slice(0, 12);
}

export const emptyState = () => ({ version: 1, known: {}, notified: {}, quota: { day: '', used: 0 } });

const DAY_MS = 86400000;

/**
 * Decides what to send this run.
 *
 * state.known:    id -> hash of every active job already handled (notified,
 *                 or too old to be worth a notification).
 * state.notified: id -> ISO time of our last URL_UPDATED for it; only these
 *                 get URL_DELETED when they disappear.
 * state.quota:    publish requests used today (UTC), shared by both daily runs.
 *
 * Priority: deletions, then new jobs (newest first), then changed jobs.
 * New jobs listed more than `freshDays` ago are recorded without a
 * notification (the sitemap covers them), so a backlog can't build up.
 */
// Same rule as isValidJobId in api/_lib/data.js: ids outside it get a 404 from
// the job page function and are left out of the sitemap, so never announce them.
export const isPublicJobId = (id) => typeof id === 'string' && /^[A-Za-z0-9._~-]{1,200}$/.test(id);

export function planNotifications({ state, activeJobs: allActive, siteUrl, now = new Date(), dailyQuota = 200, freshDays = 3 }) {
  const activeJobs = allActive.filter((j) => isPublicJobId(j.id));
  const today = now.toISOString().slice(0, 10);
  const used = state.quota?.day === today ? state.quota.used : 0;
  const budget = Math.max(0, dailyQuota - used);
  const urlFor = (id) => `${siteUrl}/jobs/${encodeURIComponent(id)}`;

  const active = new Map(activeJobs.map((j) => [j.id, j]));
  const deletions = [];
  const silentlyForget = [];
  for (const id of Object.keys(state.known)) {
    if (active.has(id)) continue;
    if (state.notified[id]) deletions.push({ id, type: 'URL_DELETED', url: urlFor(id) });
    else silentlyForget.push(id);
  }
  for (const id of Object.keys(state.notified)) {
    if (!active.has(id) && !(id in state.known)) deletions.push({ id, type: 'URL_DELETED', url: urlFor(id) });
  }

  const fresh = [];
  const changed = [];
  const silentlyKnow = [];
  const cutoff = now.getTime() - freshDays * DAY_MS;
  for (const job of activeJobs) {
    const hash = jobHash(job);
    const prev = state.known[job.id];
    if (prev === undefined) {
      const listed = Date.parse(job.created_at);
      if (Number.isFinite(listed) && listed >= cutoff) fresh.push({ id: job.id, type: 'URL_UPDATED', url: urlFor(job.id), hash, listed });
      else silentlyKnow.push({ id: job.id, hash });
    } else if (prev !== hash) {
      changed.push({ id: job.id, type: 'URL_UPDATED', url: urlFor(job.id), hash, listed: Date.parse(job.created_at) || 0 });
    }
  }
  fresh.sort((a, b) => b.listed - a.listed || a.id.localeCompare(b.id));
  changed.sort((a, b) => b.listed - a.listed || a.id.localeCompare(b.id));
  deletions.sort((a, b) => a.id.localeCompare(b.id));

  const queue = [...deletions, ...fresh, ...changed];
  return {
    today,
    budget,
    send: queue.slice(0, budget),
    deferred: queue.length - Math.min(queue.length, budget),
    counts: { deletions: deletions.length, fresh: fresh.length, changed: changed.length },
    silentlyKnow,
    silentlyForget,
  };
}

/** Records bookkeeping that needs no request (old new jobs, never-notified removals). */
export function applySilent(state, plan) {
  for (const { id, hash } of plan.silentlyKnow) state.known[id] = hash;
  for (const id of plan.silentlyForget) delete state.known[id];
}

/** Records one successful (or permanently rejected) notification. */
export function applySent(state, item, now = new Date()) {
  if (item.type === 'URL_UPDATED') {
    state.known[item.id] = item.hash;
    state.notified[item.id] = now.toISOString();
  } else {
    delete state.known[item.id];
    delete state.notified[item.id];
  }
}

export function countQuota(state, today, n = 1) {
  if (state.quota?.day !== today) state.quota = { day: today, used: 0 };
  state.quota.used += n;
}
