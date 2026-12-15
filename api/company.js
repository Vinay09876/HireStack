// GET /companies/:id (rewritten to /api/company?id=:id in vercel.json).
//
// Company pages, rendered at request time from live data: the company's own
// head tags (with real open-role numbers) and BreadcrumbList + ItemList
// JSON-LD, the profile, a "Hiring at <Company> in India" summary with FAQ
// (shared/company-insights.mjs) and every open role, plus the data the
// browser app needs to render the same content on its first render.
// Unknown companies get 404 + noindex.
import { NOT_FOUND_META, renderHeadHtml } from '../shared/seo.mjs';
import { companyInsights, companyMeta } from '../shared/company-insights.mjs';
import { fetchCompany, fetchSnapshot, isValidCompanyId } from './_lib/data.js';
import { cacheFor, getTemplate, queryOf, renderPage, send } from './_lib/html.js';
import { companyMainHtml, companyNotFoundHtml } from './_lib/company-view.js';

const PAGE_CACHE = cacheFor(1800, 86400); // jobs are refreshed twice a day
const NOT_FOUND_CACHE = cacheFor(3600, 86400);
const COMPANY_NOT_FOUND_META = { ...NOT_FOUND_META, title: 'Company Not Found | HireStack' };
/** Jobs listed in the ItemList JSON-LD. */
const JSON_LD_JOBS = 30;
/**
 * Newest jobs rendered in the HTML and embedded for the browser (which then
 * loads the rest). Big employers have 1,000+ roles; listing all of them made
 * the page ~850 KB. Insights and counts still use every job.
 */
const SERVER_JOBS = 50;

export default async function handler(req, res, deps = {}) {
  const id = String(queryOf(req).id ?? '');
  const path = `/companies/${id}`;

  let template;
  try {
    template = await getTemplate(req, deps);
  } catch (err) {
    console.error('company: template unavailable:', err.message);
    return send(res, 503, 'Temporarily unavailable. Please reload in a moment.', {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'Retry-After': '60',
    });
  }

  const notFound = () =>
    send(res, 404, renderPage(template, { headHtml: renderHeadHtml(COMPANY_NOT_FOUND_META), mainHtml: companyNotFoundHtml() }), {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': NOT_FOUND_CACHE,
      'X-Robots-Tag': 'noindex',
    });

  if (!isValidCompanyId(id)) return notFound();

  let company;
  let jobs;
  try {
    company = await fetchCompany(id, deps);
    if (!company) return notFound();
    jobs = (await fetchSnapshot(deps)).filter((j) => j.companyId === company.id);
  } catch (err) {
    // Database unreachable: plain shell (the app loads the data itself), retryable.
    console.error('company: data unavailable:', err.message);
    return send(res, 503, template, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Retry-After': '120',
    });
  }

  const now = deps.now ?? new Date();
  const insights = companyInsights(jobs, now);
  const meta = companyMeta(company, insights, jobs.slice(0, JSON_LD_JOBS));

  return send(
    res,
    200,
    renderPage(template, {
      headHtml: renderHeadHtml(meta),
      mainHtml: companyMainHtml(company, jobs.slice(0, SERVER_JOBS), insights, now),
      initialData: {
        kind: 'company',
        path,
        data: { company, jobs: jobs.slice(0, SERVER_JOBS), total: jobs.length, insights, now: now.toISOString() },
      },
    }),
    { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': PAGE_CACHE }
  );
}
