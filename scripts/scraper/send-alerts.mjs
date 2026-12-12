import { createClient } from '@supabase/supabase-js';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import dotenv from 'dotenv';
import { matchJobsToAlert } from '../../shared/job-match.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '.env') });

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const RESEND_API_KEY = process.env.RESEND_API_KEY;
// Must be an address on a domain verified in Resend (vinaycode.com).
const ALERT_FROM_EMAIL = process.env.ALERT_FROM_EMAIL || 'HireStack Alerts <alerts@vinaycode.com>';
const SITE_URL = (process.env.SITE_URL || 'https://hirestack.vinaycode.com').replace(/\/+$/, '');

// Jobs first seen within this window (and not emailed to the user before)
// are candidates, so a missed or failed daily run doesn't lose matches.
const NEW_JOB_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
// Most jobs listed in one email; the rest are on the Job Alerts page.
const MAX_JOBS_PER_EMAIL = 20;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.');
  process.exit(1);
}
if (!RESEND_API_KEY) {
  // Not configured yet: skip without failing the scheduled workflow.
  console.log('::warning::RESEND_API_KEY is not set - job alert emails are not being sent.');
  process.exit(0);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

const escapeHtml = (text) =>
  String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function renderEmailHtml({ name, matches, totalMatches }) {
  const rows = matches
    .map(
      ({ job }) => `
      <tr>
        <td style="padding:16px 0;border-bottom:1px solid #e2e8f0;">
          <a href="${SITE_URL}/jobs/${encodeURIComponent(job.id)}" style="font-size:15px;font-weight:700;color:#4338ca;text-decoration:none;">
            ${escapeHtml(job.title)}
          </a>
          <div style="font-size:13px;color:#64748b;margin-top:4px;">
            ${escapeHtml(job.company_name)} &middot; ${escapeHtml(job.location)} &middot; ${escapeHtml(job.experience_level)}
          </div>
          <a href="${SITE_URL}/jobs/${encodeURIComponent(job.id)}" style="display:inline-block;margin-top:10px;font-size:12px;font-weight:600;color:#ffffff;background:#4f46e5;padding:8px 14px;border-radius:8px;text-decoration:none;">
            View job on HireStack &rarr;
          </a>
        </td>
      </tr>`
    )
    .join('');

  return `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#0f172a;">
    <div style="padding:24px 0;">
      <span style="font-size:20px;font-weight:800;color:#0f172a;">Hire<span style="color:#4f46e5;">Stack</span></span>
    </div>
    <h1 style="font-size:18px;margin:0 0 8px;">Hi ${escapeHtml(name || 'there')}, we found ${totalMatches} new match${totalMatches === 1 ? '' : 'es'} for you</h1>
    <p style="font-size:13px;color:#475569;line-height:1.6;margin:0 0 8px;">
      Based on your job alert, here ${totalMatches === 1 ? 'is a newly posted role' : 'are newly posted roles'} that fit what you're looking for.
    </p>
    <table style="width:100%;border-collapse:collapse;margin-top:8px;">
      ${rows}
    </table>
    ${
      totalMatches > matches.length
        ? `<p style="font-size:13px;margin-top:16px;"><a href="${SITE_URL}/job-alerts" style="color:#4f46e5;font-weight:600;">See all ${totalMatches} matches on HireStack &rarr;</a></p>`
        : ''
    }
    <p style="font-size:11px;color:#94a3b8;margin-top:28px;line-height:1.6;">
      You're receiving this because you set up a job alert on HireStack. Manage or turn off your alert anytime from
      <a href="${SITE_URL}/job-alerts" style="color:#4f46e5;">your job alerts page</a>.
    </p>
  </div>`;
}

async function sendEmail(to, subject, html) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: ALERT_FROM_EMAIL, to, subject, html }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Resend API error (${res.status}): ${text}`);
  }
}

async function main() {
  console.log('Loading saved job alerts...');
  const { data: alerts, error: alertsError } = await supabase.from('job_alerts').select('*');
  if (alertsError) throw new Error(`Failed to load job_alerts: ${alertsError.message}`);
  if (!alerts || alerts.length === 0) {
    console.log('No saved job alerts. Nothing to do.');
    return;
  }
  console.log(`Loaded ${alerts.length} saved job alert(s).`);

  const since = new Date(Date.now() - NEW_JOB_WINDOW_MS).toISOString();
  console.log(`Loading jobs first seen since ${since}...`);
  // job_listings (active jobs only) has the company name and the same
  // search_text the website's Job Alerts page matches against. PostgREST caps
  // a select at 1000 rows, so page through with a stable order.
  const PAGE_SIZE = 1000;
  const newJobs = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('job_listings')
      .select('id, title, company_name, location, experience_level, search_text, created_at')
      .gte('created_at', since)
      .order('id')
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`Failed to load new jobs: ${error.message}`);
    newJobs.push(...(data || []).map((job) => ({ ...job, text: job.search_text })));
    if (!data || data.length < PAGE_SIZE) break;
  }
  if (newJobs.length === 0) {
    console.log('No new jobs in the window. Nothing to do.');
    return;
  }
  console.log(`Loaded ${newJobs.length} new job(s).`);

  const { data: userRows, error: usersError } = await supabase.auth.admin.listUsers({ perPage: 1000 });
  if (usersError) throw new Error(`Failed to load users: ${usersError.message}`);
  const userById = new Map((userRows?.users || []).map((u) => [u.id, u]));

  let emailsSent = 0;

  for (const alert of alerts) {
    const user = userById.get(alert.user_id);
    if (!user || !user.email) continue;

    const candidateMatches = matchJobsToAlert(alert, newJobs);
    if (candidateMatches.length === 0) continue;

    // Filter out jobs we've already emailed this user (avoid duplicates
    // across daily runs if a job stays "new" longer than expected).
    const { data: alreadySentRows, error: alreadySentError } = await supabase
      .from('job_alert_sent')
      .select('job_id')
      .eq('user_id', alert.user_id)
      .in(
        'job_id',
        candidateMatches.map((m) => m.job.id)
      );
    if (alreadySentError) {
      console.error(`Failed to check job_alert_sent for user ${alert.user_id}: ${alreadySentError.message}`);
      continue;
    }
    const alreadySentIds = new Set((alreadySentRows || []).map((r) => r.job_id));
    // Best matches first (matchJobsToAlert's order).
    const unsent = candidateMatches.filter((m) => !alreadySentIds.has(m.job.id));
    if (unsent.length === 0) continue;
    const matches = unsent.slice(0, MAX_JOBS_PER_EMAIL);

    const name = user.user_metadata?.full_name || user.email.split('@')[0];
    const html = renderEmailHtml({ name, matches, totalMatches: unsent.length });

    try {
      await sendEmail(user.email, `${unsent.length} new job match${unsent.length === 1 ? '' : 'es'} on HireStack`, html);
      emailsSent += 1;

      // Every match counts as sent (the ones past the email cap are listed on
      // the Job Alerts page), so the next email only has newer jobs.
      const sentRows = unsent.map((m) => ({ user_id: alert.user_id, job_id: m.job.id }));
      const { error: insertError } = await supabase.from('job_alert_sent').insert(sentRows);
      if (insertError) {
        console.error(`Failed to record job_alert_sent for user ${alert.user_id}: ${insertError.message}`);
      }
      console.log(`Sent ${unsent.length} match(es) to user ${alert.user_id}`);
    } catch (err) {
      console.error(`Failed to send email to user ${alert.user_id}:`, err instanceof Error ? err.message : err);
    }
  }

  console.log(`Done. Sent ${emailsSent} digest email(s).`);
}

main().catch((err) => {
  console.error('Fatal error in send-alerts:', err);
  process.exit(1);
});
