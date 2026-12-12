import { createClient } from '@supabase/supabase-js';
import { appendFileSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import dotenv from 'dotenv';
import { PLATFORM_ADAPTERS } from './platforms.mjs';
import { ScrapeError, evaluateRun, fetchCompanyJobs, prepareJobs } from './scrape-core.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '.env') });

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

const companies = JSON.parse(readFileSync(join(__dirname, 'companies.json'), 'utf8'));

async function upsertCompany(company) {
  const { error } = await supabase.from('companies').upsert(
    {
      id: company.id,
      name: company.name,
      logo_url: company.logoUrl,
      about: company.about,
      website_url: company.websiteUrl,
      headquarters: company.headquarters,
      founded: company.founded,
      employees: company.employees,
      banner_gradient: company.bannerGradient,
    },
    { onConflict: 'id' }
  );
  if (error) throw new ScrapeError('db', `companies upsert failed for ${company.id}: ${error.message}`);
}

async function upsertJobs(jobs) {
  if (jobs.length === 0) return;
  const CHUNK = 200;
  for (let i = 0; i < jobs.length; i += CHUNK) {
    const chunk = jobs.slice(i, i + CHUNK);
    const { error } = await supabase.from('jobs').upsert(chunk, { onConflict: 'id' });
    if (error) throw new ScrapeError('db', `jobs upsert failed: ${error.message}`);
  }
}

// Every job upserted this run carries last_seen_at = runStartedAt, so any of
// this company's still-active jobs with an older last_seen_at weren't returned
// by the source this time and are no longer open. Only called after the
// company's fetch AND upsert both succeeded, so a failed or partial run never
// deactivates anything.
async function deactivateMissingJobs(companyId, runStartedAt) {
  const { error } = await supabase
    .from('jobs')
    .update({ is_active: false })
    .eq('company_id', companyId)
    .eq('is_active', true)
    .lt('last_seen_at', runStartedAt);
  if (error) throw new ScrapeError('db', `deactivate failed for ${companyId}: ${error.message}`);
}

// Companies deleted from companies.json are never scraped again, so their
// jobs would otherwise stay active forever. The company rows themselves are
// kept: deleting them would cascade-delete users' saved_jobs.
async function deactivateRemovedCompanies(configuredIds) {
  if (configuredIds.length === 0) {
    // An empty filter would match - and deactivate - every job in the table.
    throw new ScrapeError('config', 'companies.json has no company ids; refusing to deactivate removed companies');
  }
  const { data, error } = await supabase
    .from('jobs')
    .update({ is_active: false })
    .eq('is_active', true)
    .not('company_id', 'in', `(${configuredIds.map((id) => `"${id}"`).join(',')})`)
    .select('company_id');
  if (error) throw new ScrapeError('db', `deactivate failed for removed companies: ${error.message}`);
  return data || [];
}

// Scrapes one company end to end and returns its summary row. Never throws:
// every failure becomes a row with status 'error' and a kind (see
// ScrapeError), and a failed company's existing jobs are left untouched.
async function scrapeCompany(company, runStartedAt) {
  const base = { company: company.name, knownFailing: !!company.knownFailing };
  const adapter = PLATFORM_ADAPTERS[company.platform];
  if (!adapter) {
    const message = `no adapter for platform "${company.platform}"`;
    console.error(`${company.name}: FAILED (config) - ${message}`);
    return { ...base, status: 'error', kind: 'config', error: message };
  }

  try {
    await upsertCompany(company);

    const rawJobs = await fetchCompanyJobs(adapter, company);
    const { indiaCount, jobs: normalized } = prepareJobs(company, rawJobs, runStartedAt);

    await upsertJobs(normalized);

    if (indiaCount === 0) {
      // Zero India jobs is far more often a transient/upstream glitch than
      // a company genuinely closing every role, so don't wipe its listings.
      console.warn(`${company.name}: 0 India-based jobs returned; skipping deactivation of its existing jobs`);
    } else {
      // Also removes listings that are no longer India tech roles.
      await deactivateMissingJobs(company.id, runStartedAt);
    }

    console.log(
      `${company.name}: ${rawJobs.length} total, ${indiaCount} India-based, ${normalized.length} India tech roles`
    );
    return { ...base, total: rawJobs.length, india: normalized.length, status: 'ok' };
  } catch (err) {
    const kind = err instanceof ScrapeError ? err.kind : 'db';
    console.error(`${company.name}: FAILED (${kind}) - ${err.message}`);
    return { ...base, status: 'error', kind, error: err.message };
  }
}

// Companies that failed to fetch get one more attempt at the end of the run.
// Rate limits (the usual cause) are time windows, so by then - after every
// other company plus this cooldown - they've normally reset.
const RETRY_COOLDOWN_MS = 120000;

function isRetryable(row) {
  return row.status === 'error' && row.kind === 'fetch' && !row.knownFailing;
}

// GitHub Actions annotations show up on the run page, so skipped companies
// stay visible even though they no longer fail the run.
function annotate(level, title, message) {
  if (!process.env.GITHUB_ACTIONS) return;
  const esc = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  console.log(`::${level} title=${esc(title).replace(/:/g, '%3A').replace(/,/g, '%2C')}::${esc(message)}`);
}

function writeStepSummary(summary, verdict) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  const ok = summary.filter((s) => s.status === 'ok');
  const lines = [
    `## Scrape ${verdict.ok ? 'succeeded' : 'FAILED'}`,
    '',
    `- ${ok.length} companies scraped, ${ok.reduce((n, s) => n + (s.india || 0), 0)} India tech jobs upserted`,
    `- ${verdict.fetchFailures.length} companies skipped (couldn't be fetched; their existing jobs were kept)`,
    '',
  ];
  if (!verdict.ok) {
    lines.push('### Why the run failed', '', ...verdict.reasons.map((r) => `- ${r}`), '');
  }
  if (verdict.fetchFailures.length > 0) {
    lines.push('### Skipped companies', '', '| Company | Known failing | Retried | Error |', '|---|---|---|---|');
    for (const s of verdict.fetchFailures) {
      lines.push(`| ${s.company} | ${s.knownFailing ? 'yes' : ''} | ${s.retried ? 'yes' : ''} | ${String(s.error).replace(/\|/g, '\\|')} |`);
    }
    lines.push('');
  }
  try {
    appendFileSync(file, lines.join('\n') + '\n');
  } catch (err) {
    console.warn(`Could not write GitHub step summary: ${err.message}`);
  }
}

async function run() {
  // One timestamp for the whole run, stamped onto every job seen in it.
  const runStartedAt = new Date().toISOString();
  const summary = [];

  for (const company of companies) {
    summary.push(await scrapeCompany(company, runStartedAt));
  }

  const retryIndexes = summary.map((row, i) => (isRetryable(row) ? i : -1)).filter((i) => i >= 0);
  if (retryIndexes.length > 0) {
    console.log(
      `\nRetrying ${retryIndexes.length} failed compan${retryIndexes.length === 1 ? 'y' : 'ies'} ` +
        `after a ${RETRY_COOLDOWN_MS / 1000}s cooldown: ${retryIndexes.map((i) => summary[i].company).join(', ')}`
    );
    await new Promise((resolve) => setTimeout(resolve, RETRY_COOLDOWN_MS));
    for (const i of retryIndexes) {
      const row = await scrapeCompany(companies[i], runStartedAt);
      summary[i] = { ...row, retried: true };
    }
  }

  try {
    const removed = await deactivateRemovedCompanies(companies.map((c) => c.id));
    const removedCompanyIds = [...new Set(removed.map((row) => row.company_id))];
    if (removed.length > 0) {
      console.log(
        `Deactivated ${removed.length} job(s) from companies no longer in companies.json: ${removedCompanyIds.join(', ')}`
      );
    }
  } catch (err) {
    const kind = err instanceof ScrapeError ? err.kind : 'db';
    summary.push({ company: '(removed companies cleanup)', global: true, status: 'error', kind, knownFailing: false, error: err.message });
    console.error(`Removed-companies cleanup: FAILED (${kind}) - ${err.message}`);
  }

  console.log('\n=== Scrape summary ===');
  console.table(summary.map(({ global, ...row }) => row));

  const verdict = evaluateRun(summary);

  if (verdict.fetchFailures.length > 0) {
    console.warn(
      `\n${verdict.fetchFailures.length} compan${verdict.fetchFailures.length === 1 ? 'y' : 'ies'} skipped ` +
        `(couldn't be fetched; existing jobs kept, not failing the run):`
    );
    for (const s of verdict.fetchFailures) {
      console.warn(`  - ${s.company}${s.knownFailing ? ' (known failing)' : ''}: ${s.error}`);
      annotate(s.knownFailing ? 'notice' : 'warning', `Skipped ${s.company}`, s.error);
    }
  }
  if (!verdict.ok) {
    console.error(`\nRun failed:`);
    for (const reason of verdict.reasons) {
      console.error(`  - ${reason}`);
      annotate('error', 'Scrape failed', reason);
    }
  }
  writeStepSummary(summary, verdict);
  return verdict.ok;
}

run()
  .then((ok) => {
    // Explicit exit: a timed-out adapter's requests may still be in flight and
    // would otherwise keep the process alive after the run has finished.
    process.exit(ok ? 0 : 1);
  })
  .catch((err) => {
    console.error('Fatal error in scraper:', err);
    process.exit(1);
  });
