// Server markup for /companies/:id: profile, "Hiring at <Company> in India"
// insights and the open roles, laid out like src/pages/CompanyDetailPage.tsx
// so the browser app's first render (which uses the embedded data) replaces
// it with near-identical content.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { escapeHtml as e } from '../../shared/seo.mjs';
import { postedText } from '../../shared/landing-view.mjs';
import { CompanyInsightsView } from '../../shared/company-insights.mjs';

const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-8 shadow-xs';
const SAFE_GRADIENT = /^[a-z0-9 :/_\-[\]#.]+$/i;

export function companyMainHtml(company, jobs, insights, now = new Date()) {
  const gradient = SAFE_GRADIENT.test(company.bannerGradient || '') ? company.bannerGradient : 'from-indigo-600 to-violet-600';
  const facts = [company.headquarters, company.employees && `${company.employees} employees`, company.founded && `Founded ${company.founded}`]
    .filter(Boolean)
    .map((f) => `<span>${e(f)}</span>`)
    .join('<span>•</span>');
  const careers = /^https?:\/\//i.test(company.websiteUrl || '')
    ? `<a href="${e(company.websiteUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 shadow-xs">Official Careers Portal</a>`
    : '';
  const rows = jobs.length
    ? `<ul class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 px-6 sm:px-8 shadow-xs divide-y divide-slate-100 dark:divide-slate-800">` +
      jobs
        .map((job) => {
          const meta = [job.location, job.jobType, job.experienceLevel ? `${job.experienceLevel} level` : '', postedText(job, now)]
            .filter(Boolean)
            .map(e)
            .join(' · ');
          return (
            `<li class="py-4"><a href="/jobs/${encodeURIComponent(job.id)}" class="font-semibold text-sm text-slate-900 dark:text-slate-100 hover:text-indigo-600">${e(job.title)}</a>` +
            `<p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">${meta}</p></li>`
          );
        })
        .join('') +
      `</ul>`
    : `<div class="${card} text-center"><p class="text-sm text-slate-600 dark:text-slate-400">No currently open jobs listed for ${e(company.name)}. Check back soon!</p></div>`;

  return (
    `<div class="min-h-screen bg-slate-50/60 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-16 transition-colors">` +
    `<div class="h-48 md:h-64 w-full bg-linear-to-r ${e(gradient)} relative"><div class="absolute inset-0 bg-black/20"></div></div>` +
    `<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-16 relative z-10">` +
    `<nav aria-label="Breadcrumb" class="sr-only"><a href="/">Home</a> / <a href="/companies">Companies</a> / ${e(company.name)}</nav>` +
    `<div class="${card} mb-8"><div class="flex flex-col sm:flex-row sm:items-end justify-between gap-6"><div>` +
    `<h1 class="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">${e(company.name)}</h1>` +
    `<div class="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-1">${facts}</div>` +
    `</div><div>${careers}</div></div>` +
    (company.about
      ? `<div class="mt-6 pt-6 border-t border-slate-100 dark:border-slate-800"><h2 class="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">About ${e(company.name)}</h2>` +
        `<p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-4xl">${e(company.about)}</p></div>`
      : '') +
    `</div>` +
    renderToStaticMarkup(createElement(CompanyInsightsView, { name: company.name, insights })) +
    `<div class="mb-12"><h2 class="text-xl font-bold text-slate-900 dark:text-white mb-6">Open Positions at ${e(company.name)} ` +
    `<span class="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">${insights.total.toLocaleString('en-IN')} ${insights.total === 1 ? 'role' : 'roles'}</span></h2>` +
    rows +
    (insights.total > jobs.length
      ? `<p class="mt-4 text-xs text-slate-500 dark:text-slate-400">Showing the ${jobs.length} newest of ${insights.total.toLocaleString('en-IN')} roles.</p>`
      : '') +
    `</div>` +
    `<p class="text-sm"><a href="/companies" class="text-indigo-600 hover:underline">All companies</a> · <a href="/jobs" class="text-indigo-600 hover:underline">All jobs</a></p>` +
    `</div></div>`
  );
}

/** Same as CompanyDetailPage's "not found" state. */
export function companyNotFoundHtml() {
  return (
    `<div class="min-h-[70vh] flex flex-col items-center justify-center text-center px-4">` +
    `<h2 class="text-xl font-bold text-slate-900 dark:text-white mb-2">Company not found</h2>` +
    `<p class="text-xs text-slate-500 dark:text-slate-400 mb-6">We couldn't locate the requested company profile.</p>` +
    `<a href="/companies" class="px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 transition-colors">View All Companies</a>` +
    `</div>`
  );
}
