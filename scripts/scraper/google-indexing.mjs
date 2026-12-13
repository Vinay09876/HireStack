// Tells Google's Indexing API about new, changed and removed job pages
// (Google allows the Indexing API for pages with JobPosting structured data).
// Runs after the scraper in .github/workflows/scrape-jobs.yml.
//
//   node google-indexing.mjs [--dry-run] [--state <file>] [--quota <n>] [--fresh-days <n>]
//
// Env:
//   GOOGLE_INDEXING_SA_KEY   service-account key JSON. If unset (and not
//                            --dry-run), the script does nothing and exits 0.
//   SUPABASE_URL + SUPABASE_ANON_KEY or SUPABASE_SERVICE_ROLE_KEY
//                            used only to READ the open jobs (job_listings).
//   SITE_URL                 default https://hirestack.vinaycode.com
//   INDEXING_DAILY_QUOTA     default 200 (Google's default publish quota/day)
//
// State (what was already sent, and today's quota use) is a JSON file,
// default ./.indexing-state.json, kept between runs by actions/cache. Losing
// it is harmless: jobs older than --fresh-days are then just recorded, not
// re-sent. --dry-run prints the plan and the requests it would make, calls
// nothing at Google and writes no state.
import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import {
  applySent,
  applySilent,
  countQuota,
  createJwt,
  emptyState,
  parseServiceAccount,
  planNotifications,
  publishRequest,
  tokenRequest,
} from './google-indexing-lib.mjs';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};

const DRY_RUN = flag('--dry-run');
const STATE_FILE = option('--state', '.indexing-state.json');
const DAILY_QUOTA = Number(option('--quota', process.env.INDEXING_DAILY_QUOTA || 200));
const FRESH_DAYS = Number(option('--fresh-days', 3));
const SITE_URL = (process.env.SITE_URL || 'https://hirestack.vinaycode.com').replace(/\/+$/, '');
const PAGE = 1000;

function summary(lines) {
  console.log(lines.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) {
    try {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, ['## Google Indexing API', '', ...lines, ''].join('\n'));
    } catch {
      // Summary is best-effort.
    }
  }
}

async function readActiveJobs() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY (or SUPABASE_SERVICE_ROLE_KEY) are required');
  const jobs = [];
  for (let offset = 0; ; offset += PAGE) {
    const res = await fetch(
      `${url}/rest/v1/job_listings?select=id,title,location,job_type,experience_level,posted_date,description,created_at&order=id&limit=${PAGE}&offset=${offset}`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30000) }
    );
    if (!res.ok) throw new Error(`reading jobs failed: HTTP ${res.status}`);
    const batch = await res.json();
    jobs.push(...batch);
    if (batch.length < PAGE) break;
  }
  return jobs;
}

function loadState() {
  if (!existsSync(STATE_FILE)) return { state: emptyState(), fresh: true };
  const state = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
  if (state.version !== 1) throw new Error(`unsupported state version in ${STATE_FILE}`);
  return { state, fresh: false };
}

function saveState(state) {
  state.updatedAt = new Date().toISOString();
  const tmp = `${STATE_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(state));
  renameSync(tmp, STATE_FILE);
}

async function getAccessToken(account) {
  const { url, init } = tokenRequest(createJwt(account));
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    throw new Error(`OAuth token request failed: HTTP ${res.status} ${body.error || ''} ${body.error_description || ''}`.trim());
  }
  return body.access_token;
}

async function main() {
  const keyJson = process.env.GOOGLE_INDEXING_SA_KEY;
  if (!keyJson && !DRY_RUN) {
    summary(['GOOGLE_INDEXING_SA_KEY is not set: skipping Google Indexing API notifications (nothing to do).']);
    return;
  }
  const account = keyJson ? parseServiceAccount(keyJson) : null;

  const { state, fresh } = loadState();
  const activeJobs = await readActiveJobs();
  const plan = planNotifications({
    state,
    activeJobs,
    siteUrl: SITE_URL,
    dailyQuota: DAILY_QUOTA,
    freshDays: FRESH_DAYS,
  });

  const head = [
    `${DRY_RUN ? '[dry run] ' : ''}${activeJobs.length} open jobs; state ${fresh ? 'not found (first run)' : `from ${STATE_FILE}`}.`,
    `Pending: ${plan.counts.deletions} removed, ${plan.counts.fresh} new (listed in the last ${FRESH_DAYS} days), ${plan.counts.changed} changed.`,
    `Quota left today (${plan.today}): ${plan.budget} of ${DAILY_QUOTA}. Sending ${plan.send.length}; ${plan.deferred} left for later runs.`,
    `Recorded without a notification: ${plan.silentlyKnow.length} older jobs, ${plan.silentlyForget.length} removed jobs never notified.`,
  ];

  if (DRY_RUN) {
    const lines = [...head, '', 'Requests that would be sent (first 10):'];
    for (const item of plan.send.slice(0, 10)) {
      const { url, init } = publishRequest(item.url, item.type, '<access-token>');
      lines.push(`  ${init.method} ${url} ${init.body}`);
    }
    if (account) {
      createJwt(account); // proves the key can sign; the JWT is not sent
      lines.push('', `Service account: ${account.clientEmail} (JWT signed locally; no token requested in dry run).`);
    }
    summary(lines);
    return;
  }

  applySilent(state, plan);
  let sent = 0;
  let failed = 0;
  let stopReason = '';
  try {
    if (plan.send.length > 0) {
      const token = await getAccessToken(account);
      for (const item of plan.send) {
        const { url, init } = publishRequest(item.url, item.type, token);
        const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) });
        if (res.ok) {
          applySent(state, item);
          countQuota(state, plan.today);
          sent++;
          continue;
        }
        const text = await res.text().catch(() => '');
        if (res.status === 429 || res.status === 403 || res.status >= 500) {
          // Quota exhausted, not a Search Console owner, or Google down: stop
          // and try again next run (nothing is marked as sent).
          if (res.status === 429) countQuota(state, plan.today, DAILY_QUOTA);
          stopReason = `HTTP ${res.status} for ${item.url}: ${text.slice(0, 300)}`;
          break;
        }
        // Rejected for this URL (e.g. 400): record it so it isn't retried forever.
        console.warn(`Rejected ${item.type} ${item.url}: HTTP ${res.status} ${text.slice(0, 200)}`);
        applySent(state, item);
        countQuota(state, plan.today);
        failed++;
      }
    }
  } finally {
    saveState(state);
  }
  summary([...head, '', `Sent ${sent}, rejected ${failed}.${stopReason ? ` Stopped early: ${stopReason}` : ''}`]);
  if (stopReason && !/HTTP 429/.test(stopReason)) process.exitCode = 1;
}

main().catch((err) => {
  console.error(`google-indexing: ${err.message}`);
  process.exitCode = 1;
});
