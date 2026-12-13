// The body of a city / role landing page (/jobs/in/:city, /jobs/role/:role).
//
// One React component (written without JSX so plain Node can import it) used
// in two places:
//   - api/landing.js renders it with react-dom/server into the HTML Google and
//     link previews get, and
//   - src/pages/LandingPage.tsx renders it in the browser.
// Because both render the same component from the same data, the browser's
// first render replaces the server markup with identical markup (no flicker).
// Links are plain <a href>; the browser page turns clicks into client-side
// navigation.
import { createElement as h } from 'react';
import { CITIES, REMOTE, ROLES, cityPath, rolePath } from './job-taxonomy.mjs';
import { landingCopy } from './seo.mjs';

const MS_PER_DAY = 86400000;

/** "Posted 3 days ago" style text (same wording as the job cards). */
export function postedText(job, now = new Date()) {
  const source = job.postedDate || job.createdAt;
  if (!source) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(source);
  if (!m) return '';
  const then = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = Math.round((today - then) / MS_PER_DAY);
  const verb = job.postedDate ? 'Posted' : 'Listed';
  if (days <= 0) return `${verb} today`;
  if (days === 1) return `${verb} 1 day ago`;
  if (days < 30) return `${verb} ${days} days ago`;
  const months = Math.floor(days / 30);
  return `${verb} ${months} ${months === 1 ? 'month' : 'months'} ago`;
}

/** Links to the other landing pages, for hubs and cross-linking. */
export function relatedLinks(kind, slug) {
  const cities = [...CITIES, REMOTE]
    .filter((c) => !(kind === 'city' && c.slug === slug))
    .map((c) => ({ path: cityPath(c), label: c.slug === REMOTE.slug ? 'Remote jobs' : `Jobs in ${c.name}` }));
  const roles = ROLES.filter((r) => !(kind === 'role' && r.slug === slug)).map((r) => ({
    path: rolePath(r),
    label: `${r.name} jobs`,
  }));
  return { cities, roles };
}

/** One sentence of real numbers about the page, from data the page lists. */
export function statsLine(total, companies) {
  if (!total) return 'There are no open roles here right now. New jobs are added twice a day.';
  const roles = `${total} open ${total === 1 ? 'role' : 'roles'}`;
  if (!companies || companies.length === 0) return `${roles}, newest first.`;
  const top = companies.slice(0, 3).map((c) => c.name);
  const count = companies.length;
  return `${roles} from ${count} ${count === 1 ? 'company' : 'companies'}${
    top.length ? `, including ${top.join(', ')}` : ''
  }. Newest first; updated twice a day.`;
}

const chip =
  'px-3 py-1.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 text-xs text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors';

function JobRow({ job, now }) {
  const meta = [job.jobType, job.experienceLevel ? `${job.experienceLevel} level` : '', postedText(job, now)]
    .filter(Boolean)
    .join(' · ');
  return h(
    'li',
    { className: 'py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-4' },
    h(
      'div',
      { className: 'min-w-0' },
      h(
        'a',
        {
          href: `/jobs/${encodeURIComponent(job.id)}`,
          className:
            'font-semibold text-sm text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors',
        },
        job.title
      ),
      h(
        'p',
        { className: 'text-xs text-slate-500 dark:text-slate-400 mt-0.5' },
        `${job.companyName} · ${job.location}`
      )
    ),
    h('span', { className: 'text-[11px] text-slate-500 dark:text-slate-400 shrink-0' }, meta)
  );
}

function LinkSection({ title, links }) {
  if (!links.length) return null;
  return h(
    'section',
    { className: 'mt-8' },
    h('h2', { className: 'text-sm font-bold text-slate-900 dark:text-white mb-3' }, title),
    h(
      'div',
      { className: 'flex flex-wrap gap-2' },
      links.map((l) => h('a', { key: l.path, href: l.path, className: chip }, l.label))
    )
  );
}

/**
 * Props: { kind, bucket, jobs, total, companies?, now?, loading?, error?,
 *          loadingMore?, onMore?, onRetry? }
 * `companies` = [{ name, count }] (only when known for the whole page).
 */
export function LandingView(props) {
  const { kind, bucket, jobs, total, companies, loading, error, loadingMore, onMore, onRetry } = props;
  const now = props.now ? new Date(props.now) : new Date();
  const copy = landingCopy(kind, bucket);
  const links = relatedLinks(kind, bucket.slug);

  let list;
  if (error) {
    list = h(
      'div',
      { className: 'p-8 text-center' },
      h('p', { className: 'text-sm text-rose-600 dark:text-rose-400 mb-4' }, error),
      h(
        'button',
        {
          type: 'button',
          onClick: onRetry,
          className: 'px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 transition-colors',
        },
        'Try again'
      )
    );
  } else if (loading) {
    list = h('p', { className: 'p-8 text-center text-sm text-slate-500 dark:text-slate-400' }, 'Loading jobs...');
  } else if (jobs.length === 0) {
    list = h(
      'p',
      { className: 'p-8 text-center text-sm text-slate-500 dark:text-slate-400' },
      'No open roles right now. Check back soon, or browse all jobs.'
    );
  } else {
    list = h(
      'ul',
      { className: 'divide-y divide-slate-100 dark:divide-slate-800' },
      jobs.map((job) => h(JobRow, { key: job.id, job, now }))
    );
  }

  return h(
    'div',
    { className: 'min-h-screen bg-slate-50/60 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-10 transition-colors' },
    h(
      'div',
      { className: 'max-w-5xl mx-auto px-4 sm:px-6 lg:px-8' },
      h(
        'nav',
        { 'aria-label': 'Breadcrumb', className: 'text-xs text-slate-500 dark:text-slate-400 mb-4' },
        h('a', { href: '/', className: 'hover:text-indigo-600 dark:hover:text-indigo-400' }, 'Home'),
        ' / ',
        h('a', { href: '/jobs', className: 'hover:text-indigo-600 dark:hover:text-indigo-400' }, 'Jobs'),
        ' / ',
        h('span', { className: 'text-slate-700 dark:text-slate-300' }, copy.crumb)
      ),
      h('h1', { className: 'text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white' }, copy.h1),
      h('p', { className: 'mt-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl' }, bucket.intro),
      loading || error
        ? null
        : h(
            'p',
            { className: 'mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl' },
            statsLine(total, companies)
          ),
      h(
        'section',
        {
          className:
            'mt-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 px-5 sm:px-6 shadow-xs',
        },
        list
      ),
      !loading && !error && jobs.length < total
        ? h(
            'div',
            { className: 'mt-5 text-center' },
            h(
              'button',
              {
                type: 'button',
                onClick: onMore,
                disabled: !!loadingMore,
                className:
                  'px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-indigo-300 dark:hover:border-indigo-700 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors disabled:opacity-60',
              },
              loadingMore ? 'Loading...' : `Show more (${total - jobs.length} more)`
            )
          )
        : null,
      h(LinkSection, { title: kind === 'city' ? 'Popular roles' : 'Browse by role', links: links.roles }),
      h(LinkSection, { title: kind === 'city' ? 'Other locations' : 'Browse by city', links: links.cities })
    )
  );
}
