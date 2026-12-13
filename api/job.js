// GET /jobs/:id (rewritten to /api/job?id=:id in vercel.json).
//
// Serves the app shell with the job's own <title>, description, canonical,
// Open Graph / Twitter tags and JobPosting JSON-LD in the raw HTML, the job
// details in <main>, and the job data for the browser app's first render.
// Jobs that no longer exist get 410 (removed) or 404 (never existed) with
// noindex; the SPA still boots on those responses and shows "not found".
import { JOB_NOT_FOUND_META, jobMeta, renderHeadHtml } from '../shared/seo.mjs';
import { fetchCompanies, fetchJob, isValidJobId } from './_lib/data.js';
import { cacheFor, getTemplate, queryOf, renderPage, send } from './_lib/html.js';
import { jobMainHtml, jobNotFoundHtml } from './_lib/job-view.js';

const FOUND_CACHE = cacheFor(900, 3600); // jobs are refreshed twice a day
const GONE_CACHE = cacheFor(900, 3600);

export default async function handler(req, res, deps = {}) {
  const id = String(queryOf(req).id ?? '');
  const path = `/jobs/${id}`;

  let template;
  try {
    template = await getTemplate(req, deps);
  } catch (err) {
    console.error('job: template unavailable:', err.message);
    return send(res, 503, 'Temporarily unavailable. Please reload in a moment.', {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'Retry-After': '60',
    });
  }

  const notFound = (status) =>
    send(
      res,
      status,
      renderPage(template, {
        headHtml: renderHeadHtml(JOB_NOT_FOUND_META),
        mainHtml: jobNotFoundHtml(),
        initialData: { kind: 'job', path, data: { job: null } },
      }),
      {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': GONE_CACHE,
        'X-Robots-Tag': 'noindex',
      }
    );

  if (!isValidJobId(id)) return notFound(404);

  let result;
  let company;
  try {
    result = await fetchJob(id, deps);
    if (result?.job) company = (await fetchCompanies(deps).catch(() => new Map())).get(result.job.companyId);
  } catch (err) {
    // Database unreachable: serve the plain shell (the app loads the job
    // itself) with a retryable status, never a cached soft page.
    console.error('job: data unavailable:', err.message);
    return send(res, 503, template, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Retry-After': '120',
    });
  }

  if (!result) return notFound(404);
  if (result.removed) return notFound(410);

  const { job } = result;
  return send(
    res,
    200,
    renderPage(template, {
      headHtml: renderHeadHtml(jobMeta(job, company)),
      mainHtml: jobMainHtml(job),
      initialData: { kind: 'job', path, data: { job } },
    }),
    { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': FOUND_CACHE }
  );
}
