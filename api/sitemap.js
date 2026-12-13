// Sitemaps, generated at request time from live data (rewrites in vercel.json):
//   /sitemap.xml          -> ?type=index    sitemap index
//   /sitemap-landing.xml  -> ?type=landing  city / role pages with enough jobs
//   /sitemap-jobs.xml     -> ?type=jobs     open jobs (&page=N past 45,000)
// The static pages and company pages are in /sitemap-pages.xml, written at
// build time by scripts/prerender.mjs.
//
// Limits: a sitemap may hold 50,000 URLs / 50 MB; job sitemaps hold at most
// 45,000 URLs (~5 MB), and the index lists as many pages as needed.
import { MIN_JOBS_FOR_INDEX, cityPath, rolePath } from '../shared/job-taxonomy.mjs';
import { SITE_URL, absoluteUrl, escapeHtml } from '../shared/seo.mjs';
import { allBuckets, fetchSnapshot, isValidJobId, latestCreatedAt } from './_lib/data.js';
import { cacheFor, queryOf, send } from './_lib/html.js';

export const JOBS_PER_SITEMAP = 45000;
const CACHE = cacheFor(3600, 86400);
const XML = 'application/xml; charset=utf-8';

const url = (loc, lastmod) =>
  `  <url><loc>${escapeHtml(loc)}</loc>${lastmod ? `<lastmod>${escapeHtml(lastmod)}</lastmod>` : ''}</url>`;
const urlset = (entries) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`;
const sitemapEntry = (loc, lastmod) =>
  `  <sitemap><loc>${escapeHtml(loc)}</loc>${lastmod ? `<lastmod>${escapeHtml(lastmod)}</lastmod>` : ''}</sitemap>`;

/** Open jobs that can go in a sitemap, most recently listed first. */
export function sitemapJobs(snapshot) {
  return snapshot
    .filter((job) => isValidJobId(job.id) && job.title)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '') || a.id.localeCompare(b.id));
}

export function indexXml(snapshot) {
  const entries = [sitemapEntry(`${SITE_URL}/sitemap-pages.xml`)];
  if (!snapshot) {
    // Data unavailable: still a valid index (the child sitemaps report their
    // own errors).
    entries.push(sitemapEntry(`${SITE_URL}/sitemap-landing.xml`), sitemapEntry(`${SITE_URL}/sitemap-jobs.xml`));
  } else {
    const jobs = sitemapJobs(snapshot);
    entries.push(sitemapEntry(`${SITE_URL}/sitemap-landing.xml`, latestCreatedAt(jobs)));
    const pages = Math.max(1, Math.ceil(jobs.length / JOBS_PER_SITEMAP));
    for (let page = 1; page <= pages; page++) {
      const slice = jobs.slice((page - 1) * JOBS_PER_SITEMAP, page * JOBS_PER_SITEMAP);
      const loc = page === 1 ? `${SITE_URL}/sitemap-jobs.xml` : `${SITE_URL}/sitemap-jobs.xml?page=${page}`;
      entries.push(sitemapEntry(loc, latestCreatedAt(slice)));
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</sitemapindex>\n`;
}

export function jobsXml(snapshot, page) {
  const jobs = sitemapJobs(snapshot).slice((page - 1) * JOBS_PER_SITEMAP, page * JOBS_PER_SITEMAP);
  if (jobs.length === 0 && page > 1) return null;
  return urlset(jobs.map((job) => url(absoluteUrl(`/jobs/${encodeURIComponent(job.id)}`), job.createdAt)));
}

export function landingXml(snapshot) {
  const entries = allBuckets(snapshot)
    .filter((b) => b.jobs.length >= MIN_JOBS_FOR_INDEX)
    .map((b) => url(absoluteUrl(b.kind === 'city' ? cityPath(b.bucket) : rolePath(b.bucket)), latestCreatedAt(b.jobs)));
  return urlset(entries);
}

export default async function handler(req, res, deps = {}) {
  const q = queryOf(req);
  const type = String(q.type || 'index');
  const page = Math.max(1, Number.parseInt(String(q.page || '1'), 10) || 1);

  let snapshot = null;
  try {
    snapshot = await fetchSnapshot(deps);
  } catch (err) {
    console.error('sitemap: data unavailable:', err.message);
  }

  if (type === 'index') {
    return send(res, 200, indexXml(snapshot), {
      'Content-Type': XML,
      'Cache-Control': snapshot ? CACHE : 'public, max-age=0, s-maxage=300',
    });
  }
  if (!snapshot) {
    return send(res, 503, 'Sitemap temporarily unavailable', {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'Retry-After': '300',
    });
  }
  if (type === 'landing') return send(res, 200, landingXml(snapshot), { 'Content-Type': XML, 'Cache-Control': CACHE });
  if (type === 'jobs') {
    const xml = jobsXml(snapshot, page);
    if (xml === null) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': CACHE });
    return send(res, 200, xml, { 'Content-Type': XML, 'Cache-Control': CACHE });
  }
  return send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
}
