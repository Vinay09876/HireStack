// "Hiring at <Company> in India": a summary of a company's open roles built
// only from the live job data (counts by role, city and experience level,
// how many are new this week), plus a short FAQ answered from the same
// numbers. Gives each company page real, page-specific text instead of a
// bare job list.
//
// One React component (no JSX, so plain Node can import it), rendered by
// api/company.js into the server HTML and by src/pages/CompanyDetailPage.tsx
// in the browser, from the same data, so both show identical content.
import { createElement as h } from 'react';
import { CITIES, REMOTE, ROLES, cityPath, jobInCity, jobInRole, rolePath } from './job-taxonomy.mjs';
import { absoluteUrl, breadcrumbs, truncate } from './seo.mjs';

const MS_PER_DAY = 86400000;
const LEVELS = ['Entry', 'Mid', 'Senior', 'Lead'];
const LEVEL_WORDS = { Entry: 'entry-level', Mid: 'mid-level', Senior: 'senior', Lead: 'lead / principal' };

function daysAgo(job, now) {
  const source = job.postedDate || job.createdAt;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(source || '');
  if (!m) return Infinity;
  const then = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((today - then) / MS_PER_DAY);
}

const byCount = (a, b) => b.count - a.count || a.name.localeCompare(b.name);

/**
 * Numbers about a company's open jobs (light job objects: title, location,
 * isRemote, experienceLevel, jobType, postedDate/createdAt).
 */
export function companyInsights(jobs, now = new Date()) {
  const total = jobs.length;
  const roles = ROLES.map((r) => ({ name: r.name, path: rolePath(r), count: jobs.filter((j) => jobInRole(j, r)).length }))
    .filter((r) => r.count > 0)
    .sort(byCount);
  const cities = [...CITIES, REMOTE]
    .map((c) => ({ name: c.slug === REMOTE.slug ? 'Remote' : c.name, path: cityPath(c), count: jobs.filter((j) => jobInCity(j, c)).length }))
    .filter((c) => c.count > 0)
    .sort(byCount);
  const levels = LEVELS.map((level) => ({ level, count: jobs.filter((j) => j.experienceLevel === level).length })).filter(
    (l) => l.count > 0
  );
  const internships = jobs.filter((j) => j.jobType === 'Internship').length;
  const newThisWeek = jobs.filter((j) => daysAgo(j, now) <= 7).length;
  return { total, roles, cities, levels, internships, newThisWeek };
}

const num = (n) => n.toLocaleString('en-IN');
const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const listText = (items) =>
  items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

/** Paragraphs of plain text describing the company's hiring right now. */
export function insightParagraphs(name, ins) {
  if (ins.total === 0) {
    return [
      `${name} has no open tech roles listed on HireStack right now. We check ${name}'s official careers site twice a day, so new openings appear here soon after they are posted.`,
    ];
  }
  const out = [];
  const topRoles = ins.roles.slice(0, 3).map((r) => `${r.name.toLowerCase()} (${num(r.count)})`);
  out.push(
    `${name} currently has ${plural(ins.total, 'open tech role')} in India listed on HireStack` +
      (topRoles.length ? `. The most common are ${listText(topRoles)} positions.` : '.') +
      (ins.newThisWeek > 0 ? ` ${plural(ins.newThisWeek, 'role was', 'roles were')} posted in the last 7 days.` : '')
  );
  const named = ins.cities.filter((c) => c.name !== 'Remote').slice(0, 4);
  const remote = ins.cities.find((c) => c.name === 'Remote');
  if (named.length || remote) {
    out.push(
      (named.length
        ? `Most openings are in ${listText(named.map((c) => `${c.name} (${num(c.count)})`))}.`
        : '') +
        (remote ? ` ${plural(remote.count, 'role is', 'roles are')} listed as remote.` : '')
    );
  }
  if (ins.levels.length) {
    const lv = [...ins.levels].sort((a, b) => b.count - a.count).map((l) => `${num(l.count)} ${LEVEL_WORDS[l.level]}`);
    out.push(
      `By experience: ${listText(lv)}.` +
        (ins.internships > 0 ? ` There ${ins.internships === 1 ? 'is 1 internship' : `are ${ins.internships} internships`} open.` : '')
    );
  }
  return out.map((p) => p.trim()).filter(Boolean);
}

/** FAQ items answered only from the numbers above. */
export function companyFaq(name, ins) {
  const faq = [
    {
      q: `How many jobs does ${name} have open in India?`,
      a:
        ins.total > 0
          ? `${name} has ${plural(ins.total, 'open tech role')} in India on HireStack right now, refreshed twice a day from ${name}'s official careers site.`
          : `None at the moment. HireStack checks ${name}'s careers site twice a day and lists new roles as soon as they appear.`,
    },
  ];
  if (ins.cities.length) {
    faq.push({
      q: `Where is ${name} hiring in India?`,
      a: `Current openings are in ${listText(ins.cities.slice(0, 5).map((c) => (c.name === 'Remote' ? `remote roles (${num(c.count)})` : `${c.name} (${num(c.count)})`)))}.`,
    });
  }
  if (ins.levels.some((l) => l.level === 'Entry') || ins.internships > 0) {
    const entry = ins.levels.find((l) => l.level === 'Entry')?.count ?? 0;
    faq.push({
      q: `Does ${name} hire freshers in India?`,
      a: `Yes. There ${entry === 1 ? 'is 1 entry-level role' : `are ${entry} entry-level roles`}${
        ins.internships > 0 ? ` and ${plural(ins.internships, 'internship')}` : ''
      } open right now.`,
    });
  }
  faq.push({
    q: `How do I apply for ${name} jobs?`,
    a: `Open any role below and use "Apply Now". It takes you to the job on ${name}'s official careers site, where you apply directly. HireStack never charges or collects applications.`,
  });
  return faq;
}

/**
 * Page meta for a company page. `jobs` = the listed jobs ({ id, title }),
 * `ins` = companyInsights(...) or null when unknown.
 */
export function companyMeta(company, ins = null, jobs = []) {
  const path = `/companies/${encodeURIComponent(company.id)}`;
  const where = ins?.cities?.filter((c) => c.name !== 'Remote').slice(0, 3).map((c) => c.name) ?? [];
  const lead =
    ins && ins.total > 0
      ? `${num(ins.total)} open tech ${ins.total === 1 ? 'job' : 'jobs'} at ${company.name} in India${
          where.length ? ` (${where.join(', ')})` : ''
        }, updated twice a day from ${company.name}'s official careers site. Apply directly.`
      : `Browse open tech jobs at ${company.name} in India, collected from ${company.name}'s official careers site.`;
  const jsonLd = [
    breadcrumbs([
      { name: 'Home', path: '/' },
      { name: 'Companies', path: '/companies' },
      { name: company.name, path },
    ]),
  ];
  if (jobs.length > 0) {
    jsonLd.push({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: `${company.name} jobs in India`,
      numberOfItems: jobs.length,
      itemListElement: jobs.map((j, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: absoluteUrl(`/jobs/${encodeURIComponent(j.id)}`),
        name: j.title,
      })),
    });
  }
  return {
    title: `${company.name} Jobs in India: Open Tech Roles | HireStack`,
    description: truncate(ins && ins.total > 0 ? lead : company.about ? `${lead} ${company.about}` : lead),
    path,
    jsonLd,
  };
}

const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-8 shadow-xs';
const chip =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700 text-xs text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors';

function ChipRow({ title, items }) {
  if (!items.length) return null;
  return h(
    'div',
    { className: 'mt-5' },
    h('h3', { className: 'text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2' }, title),
    h(
      'div',
      { className: 'flex flex-wrap gap-2' },
      items.map((it) =>
        h(
          'a',
          { key: it.path, href: it.path, className: chip },
          it.name,
          h('span', { className: 'font-semibold text-slate-500 dark:text-slate-400' }, num(it.count))
        )
      )
    )
  );
}

/** Props: { name, insights }. */
export function CompanyInsightsView({ name, insights }) {
  const paragraphs = insightParagraphs(name, insights);
  const faq = companyFaq(name, insights);
  return h(
    'section',
    { id: 'company-insights', className: `${card} mb-8` },
    h('h2', { className: 'text-xl font-bold text-slate-900 dark:text-white' }, `Hiring at ${name} in India`),
    paragraphs.map((p, i) =>
      h('p', { key: i, className: 'mt-3 text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-4xl' }, p)
    ),
    h(ChipRow, { title: 'Roles hiring now', items: insights.roles.slice(0, 8) }),
    h(ChipRow, { title: 'Locations', items: insights.cities.slice(0, 8) }),
    h(
      'div',
      { className: 'mt-7 pt-6 border-t border-slate-100 dark:border-slate-800' },
      h('h2', { className: 'text-base font-bold text-slate-900 dark:text-white mb-3' }, `${name} jobs: common questions`),
      h(
        'dl',
        { className: 'space-y-4' },
        faq.map((f, i) =>
          h(
            'div',
            { key: i },
            h('dt', { className: 'text-sm font-semibold text-slate-900 dark:text-slate-100' }, f.q),
            h('dd', { className: 'mt-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed' }, f.a)
          )
        )
      )
    )
  );
}
