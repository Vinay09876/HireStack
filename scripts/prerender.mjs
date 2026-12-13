// Post-build prerender: turns the single SPA index.html into one static HTML
// file per public route, each with its own <title>, description, canonical,
// Open Graph / Twitter tags and JSON-LD, plus the route's initial markup
// rendered with react-dom/server. Also writes sitemap-pages.xml.
//
// /sitemap.xml itself (a sitemap index) and the job / landing sitemaps are
// served at request time by api/sitemap.js; job and landing pages by
// api/job.js and api/landing.js, which use dist/job-detail.html as their
// template (its <head> region between the seo markers and its <main> are
// replaced per request).
//
// Runs after `vite build` (client, -> dist/) and
// `vite build --ssr src/entry-server.tsx --outDir .ssr-build`. See vercel.json
// for how these files are served.
//
// Company pages: the companies the site actually shows are read from the
// public, read-only `companies` table and `company_job_counts` view (the same
// anonymous queries every visitor's browser makes). If that fails (no network,
// no env), it falls back to scripts/scraper/companies.json, which the scraper
// upserts into that table, so the build never breaks because of it.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadEnv } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = join(root, 'dist');
const ssrDir = join(root, '.ssr-build');

const ssr = await import(pathToFileURL(join(ssrDir, 'entry-server.js')).href);
const template = readFileSync(join(distDir, 'index.html'), 'utf8');
const { companies, openRoles } = await loadCompanies();

/**
 * Companies with open-role counts. openRoles is null when counts are unknown
 * (fallback), in which case every company goes in the sitemap.
 */
async function loadCompanies() {
  const env = loadEnv('production', root, 'VITE_');
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_ANON_KEY;
  if (url && key) {
    try {
      const get = async (query) => {
        const res = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/${query}`, {
          headers: { apikey: key, Authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${query.split('?')[0]}`);
        return res.json();
      };
      const [rows, counts] = await Promise.all([
        get('companies?select=id,name,about,website_url&order=created_at.asc,id.asc'),
        get('company_job_counts?select=company_id,open_roles'),
      ]);
      if (!Array.isArray(rows) || rows.length === 0) throw new Error('no companies returned');
      console.log(`prerender: ${rows.length} companies from the database`);
      return {
        companies: rows.map((r) => ({ id: r.id, name: r.name, about: r.about, websiteUrl: r.website_url })),
        openRoles: new Map(counts.map((c) => [c.company_id, c.open_roles])),
      };
    } catch (err) {
      console.warn(`prerender: couldn't load companies from the database (${err.message}); using companies.json`);
    }
  } else {
    console.warn('prerender: Supabase env vars not set; using companies.json');
  }
  const list = JSON.parse(readFileSync(join(root, 'scripts', 'scraper', 'companies.json'), 'utf8'));
  return { companies: list, openRoles: null };
}

const HEAD_RE = /<!-- seo:start[\s\S]*?<!-- seo:end -->/;
// The functions' template must keep the region markers and a single <main>.
const MAIN_RE = /<main\b[^>]*>[\s\S]*<\/main>/;
for (const marker of [HEAD_RE, '<!--app-html-->', '<!--app-noscript-->']) {
  const found = typeof marker === 'string' ? template.includes(marker) : marker.test(template);
  if (!found) throw new Error(`prerender: dist/index.html is missing the ${marker} marker`);
}

const esc = ssr.escapeHtml;

function page({ meta, url, noscript = '' }) {
  const appHtml = ssr.render(url);
  return template
    .replace(HEAD_RE, () => ssr.renderHeadHtml(meta))
    .replace('<!--app-html-->', () => appHtml)
    .replace('<!--app-noscript-->', () => (noscript ? `<noscript>${noscript}</noscript>` : ''));
}

const written = [];
function write(relPath, html) {
  const file = join(distDir, relPath);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  written.push(relPath.replace(/\\/g, '/'));
}

/** dist file for a route path: "/" -> index.html, "/jobs" -> jobs/index.html */
const fileFor = (path) => (path === '/' ? 'index.html' : join(path.slice(1), 'index.html'));

// Company ids become URL path segments and directory names.
const SAFE_ID = /^[a-z0-9][a-z0-9-]*$/i;
const validCompanies = companies.filter((c) => {
  const ok = c && typeof c.id === 'string' && SAFE_ID.test(c.id) && typeof c.name === 'string';
  if (!ok) console.warn(`prerender: skipping company with unusable id: ${JSON.stringify(c?.id)}`);
  return ok;
});

const companyLinks = validCompanies
  .map((c) => `<li><a href="/companies/${c.id}">${esc(c.name)} jobs</a></li>`)
  .join('');

// 1. Static routes (public pages and the noindexed auth/app pages).
for (const path of ssr.STATIC_ROUTE_PATHS) {
  const meta = ssr.getStaticRouteMeta(path);
  const noscript =
    path === '/companies'
      ? `<nav aria-label="Companies"><ul>${companyLinks}</ul></nav>`
      : '';
  // "/" is written last: dist/index.html is the template for everything else.
  if (path !== '/') write(fileFor(path), page({ meta, url: path, noscript }));
}

// 2. One page per company.
for (const company of validCompanies) {
  const path = `/companies/${company.id}`;
  const careers = /^https?:\/\//.test(company.websiteUrl || '')
    ? `<p><a href="${esc(company.websiteUrl)}" rel="noopener">${esc(company.name)} official careers site</a></p>`
    : '';
  const noscript =
    `<h1>${esc(company.name)} jobs in India</h1>` +
    (company.about ? `<p>${esc(company.about)}</p>` : '') +
    careers +
    `<p><a href="/companies">All companies</a> · <a href="/jobs">All jobs</a></p>`;
  write(fileFor(path), page({ meta: ssr.companyMeta(company), url: path, noscript }));
}

// 3. Shells for data-driven URLs without their own file (served via
//    vercel.json rewrites) and the 404 page (unknown URLs; the SPA still
//    boots there and renders its fallback route).
write('job-detail.html', page({ meta: ssr.SHELL_META, url: '/jobs/_' }));
{
  const shell = readFileSync(join(distDir, 'job-detail.html'), 'utf8');
  if (!HEAD_RE.test(shell) || (shell.match(/<main\b/g) || []).length !== 1 || !MAIN_RE.test(shell)) {
    throw new Error('prerender: job-detail.html must contain the seo markers and exactly one <main>');
  }
}
write('company-detail.html', page({ meta: ssr.SHELL_META, url: '/companies/_' }));
write('404.html', page({ meta: ssr.NOT_FOUND_META, url: '/404' }));

// 4. Home last (it overwrites the template).
write('index.html', page({ meta: ssr.getStaticRouteMeta('/'), url: '/' }));

// 5. sitemap-pages.xml: indexable static pages + company pages that currently
//    have open roles (empty ones still get a page, just aren't advertised).
//    Job pages change daily and are discovered through links on these pages.
const sitemapCompanies = validCompanies.filter((c) => !openRoles || (openRoles.get(c.id) ?? 0) > 0);
const urls = [...ssr.INDEXABLE_STATIC_PATHS, ...sitemapCompanies.map((c) => `/companies/${c.id}`)];
const sitemap =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls.map((p) => `  <url><loc>${esc(ssr.SITE_URL + (p === '/' ? '/' : p))}</loc></url>`).join('\n') +
  '\n</urlset>\n';
write('sitemap-pages.xml', sitemap);

if (existsSync(ssrDir)) rmSync(ssrDir, { recursive: true, force: true });

console.log(
  `prerender: wrote ${written.length} files (${ssr.STATIC_ROUTE_PATHS.length} static routes, ` +
    `${validCompanies.length} company pages, shells, 404.html, sitemap-pages.xml with ${urls.length} URLs)`
);
