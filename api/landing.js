// GET /jobs/in/:slug and /jobs/role/:slug (rewritten to
// /api/landing?kind=city|role&slug=:slug in vercel.json).
//
// City / role landing pages, rendered at request time from live data so the
// HTML Google gets is never more than the cache lifetime old: unique head
// tags, intro, the newest matching jobs (rendered with the same React
// component the browser uses, shared/landing-view.mjs), BreadcrumbList and
// ItemList JSON-LD. Pages under MIN_JOBS_FOR_INDEX jobs are noindex.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LANDING_PAGE_SIZE, findCity, findRole } from '../shared/job-taxonomy.mjs';
import { LandingView } from '../shared/landing-view.mjs';
import { LANDING_NOT_FOUND_META, landingMeta, renderHeadHtml } from '../shared/seo.mjs';
import { bucketJobs, companyCounts, fetchSnapshot } from './_lib/data.js';
import { cacheFor, getTemplate, queryOf, renderPage, send } from './_lib/html.js';

const PAGE_CACHE = cacheFor(1800, 86400);

/** Same markup as LandingPage's not-found state. */
const notFoundHtml =
  '<div class="min-h-[70vh] flex flex-col items-center justify-center text-center px-4">' +
  '<h1 class="text-xl font-bold text-slate-900 dark:text-white mb-2">Page not found</h1>' +
  '<p class="text-xs text-slate-500 dark:text-slate-400 mb-6">We don&#x27;t have a page for this city or role.</p>' +
  '<a href="/jobs" class="px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 transition-colors">Browse All Jobs</a>' +
  '</div>';

export default async function handler(req, res, deps = {}) {
  const q = queryOf(req);
  const kind = q.kind === 'role' ? 'role' : 'city';
  const slug = String(q.slug ?? '');
  const bucket = kind === 'city' ? findCity(slug) : findRole(slug);
  const path = `/jobs/${kind === 'city' ? 'in' : 'role'}/${slug}`;

  let template;
  try {
    template = await getTemplate(req, deps);
  } catch (err) {
    console.error('landing: template unavailable:', err.message);
    return send(res, 503, 'Temporarily unavailable. Please reload in a moment.', {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'Retry-After': '60',
    });
  }

  if (!bucket) {
    return send(
      res,
      404,
      renderPage(template, { headHtml: renderHeadHtml(LANDING_NOT_FOUND_META), mainHtml: notFoundHtml }),
      { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cacheFor(3600, 86400), 'X-Robots-Tag': 'noindex' }
    );
  }

  let snapshot;
  try {
    snapshot = await fetchSnapshot(deps);
  } catch (err) {
    console.error('landing: data unavailable:', err.message);
    return send(res, 503, template, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Retry-After': '120',
    });
  }

  const matching = bucketJobs(snapshot, kind, bucket);
  const jobs = matching.slice(0, LANDING_PAGE_SIZE);
  const companies = companyCounts(matching);
  const now = (deps.now ?? new Date()).toISOString();
  const meta = landingMeta(kind, bucket, {
    total: matching.length,
    companies: companies.map((c) => c.name),
    jobs: jobs.map((j) => ({ id: j.id, title: j.title })),
  });

  const view = renderToStaticMarkup(
    createElement(LandingView, { kind, bucket, jobs, total: matching.length, companies, now })
  );
  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': PAGE_CACHE };
  if (meta.noindex) headers['X-Robots-Tag'] = 'noindex';

  return send(
    res,
    200,
    renderPage(template, {
      headHtml: renderHeadHtml(meta),
      mainHtml: `<div data-landing="true">${view}</div>`,
      initialData: { kind: 'landing', path, data: { jobs, total: matching.length, companies, now } },
    }),
    headers
  );
}
