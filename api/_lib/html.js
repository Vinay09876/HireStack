// HTML template handling for the page functions (api/job.js, api/landing.js).
//
// The template is the built SPA shell dist/job-detail.html (written by
// scripts/prerender.mjs): the real app's <head> assets and its Header/Footer
// markup, with a marked <head> region and one <main>. Each request replaces
// the head region with page-specific tags, the <main> content with the page's
// markup, and adds the data the browser app needs to render the same content
// on its first render.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { HEAD_REGION_RE, SITE_URL, serializeJsonLd } from '../../shared/seo.mjs';

const TEMPLATE_PATH = '/job-detail.html';
const TEMPLATE_TTL_MS = 5 * 60 * 1000;
const MAIN_RE = /(<main\b[^>]*>)[\s\S]*(<\/main>)/;
const templates = new Map();

const header = (req, name) => {
  const v = req.headers?.[name];
  return Array.isArray(v) ? v[0] : v;
};

/**
 * Origin to load the template from. Only hosts that are this deployment (or
 * the production site) are trusted, so a forged Host header can't make the
 * function fetch and serve someone else's HTML.
 */
export function templateOrigin(req, env = process.env) {
  const host = String(header(req, 'x-forwarded-host') || header(req, 'host') || '').toLowerCase();
  const siteHost = new URL(SITE_URL).host;
  const trusted = new Set(
    [siteHost, env.VERCEL_URL, env.VERCEL_BRANCH_URL, env.VERCEL_PROJECT_PRODUCTION_URL]
      .filter(Boolean)
      .map((h) => h.toLowerCase())
  );
  if (host && trusted.has(host)) return `https://${host}`;
  // Local testing (vite preview / node) only: never on Vercel.
  if (!env.VERCEL && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return `http://${host}`;
  return SITE_URL;
}

/** The shell HTML: from disk when available (local), else from the deployment itself. */
export async function getTemplate(req, { fetchImpl = fetch, env = process.env } = {}) {
  const origin = templateOrigin(req, env);
  const cached = templates.get(origin);
  if (cached && Date.now() - cached.at < TEMPLATE_TTL_MS) return cached.html;

  let html = null;
  if (!env.VERCEL) {
    try {
      html = await readFile(join(process.cwd(), 'dist', TEMPLATE_PATH), 'utf8');
    } catch {
      html = null;
    }
  }
  if (!html) {
    // Forward cookies so a preview deployment behind Vercel Authentication
    // can still read its own static file for a signed-in visitor.
    const cookie = origin !== SITE_URL ? header(req, 'cookie') : undefined;
    const res = await fetchImpl(`${origin}${TEMPLATE_PATH}`, {
      headers: cookie ? { cookie } : {},
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`template fetch failed: ${res.status}`);
    html = await res.text();
  }
  if (!HEAD_REGION_RE.test(html) || !MAIN_RE.test(html)) throw new Error('template is missing its markers');
  templates.set(origin, { at: Date.now(), html });
  return html;
}

/** Test hook. */
export const clearTemplateCache = () => templates.clear();

/**
 * Fills the template: head region, <main> content (optional) and the
 * embedded initial data (optional) for the browser app.
 */
export function renderPage(template, { headHtml, mainHtml, initialData }) {
  let html = template.replace(HEAD_REGION_RE, () => headHtml);
  if (mainHtml !== undefined) html = html.replace(MAIN_RE, (_, open, close) => `${open}${mainHtml}${close}`);
  if (initialData !== undefined) {
    const script = `<script id="hs-initial-data" type="application/json">${serializeJsonLd(initialData)}</script>`;
    html = html.replace('</body>', () => `${script}\n  </body>`);
  }
  return html;
}

export function send(res, status, body, headers = {}) {
  res.statusCode = status;
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(body);
}

/** CDN caching: fresh for `fresh` s, then served stale while revalidating. */
export const cacheFor = (fresh, stale) => `public, max-age=0, s-maxage=${fresh}, stale-while-revalidate=${stale}`;

/** Query parameters of a function request (Vercel's req.query, or parsed). */
export function queryOf(req) {
  if (req.query && typeof req.query === 'object') return req.query;
  return Object.fromEntries(new URL(req.url || '/', 'http://x').searchParams);
}
