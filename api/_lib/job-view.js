// Server markup for /jobs/:id: the visible job details for crawlers and link
// previews, laid out with the same classes as src/pages/JobDetailPage.tsx so
// the browser app's first render (which uses the embedded job data) replaces
// it with near-identical content.
import { escapeHtml as e } from '../../shared/seo.mjs';
import { postedText } from '../../shared/landing-view.mjs';

const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-8 shadow-xs';

function list(title, items, dot) {
  if (!items || items.length === 0) return '';
  return (
    `<div class="${card}"><h2 class="text-base font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-4">${e(title)}</h2>` +
    `<ul class="space-y-3 text-sm text-slate-700 dark:text-slate-300">` +
    items
      .map(
        (item) =>
          `<li class="flex items-start gap-3"><span class="w-1.5 h-1.5 rounded-full ${dot} shrink-0 mt-2"></span><span class="leading-relaxed">${e(item)}</span></li>`
      )
      .join('') +
    `</ul></div>`
  );
}

const initials = (name) => e(String(name || '').slice(0, 2).toUpperCase());

export function jobMainHtml(job, now = new Date()) {
  const posted = postedText(job, now) || 'Date not listed';
  const isHttp = /^https?:\/\//i.test(job.applicationUrl || '');
  const apply = isHttp
    ? `<a href="${e(job.applicationUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center justify-center font-semibold px-6 py-3 text-base gap-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-md transition-all">Apply Now</a>`
    : '';
  return (
    `<div class="min-h-screen bg-slate-50/60 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-8 transition-colors">` +
    `<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">` +
    `<div class="mb-6"><a href="/jobs" class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">Back to listings</a></div>` +
    `<div class="${card} mb-8"><div class="flex flex-col lg:flex-row lg:items-center justify-between gap-6">` +
    `<div class="flex items-start gap-5">` +
    (/^https:\/\//i.test(job.companyLogo || '')
      ? `<div class="relative overflow-hidden shrink-0 border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-center w-20 h-20 text-2xl font-bold rounded-2xl shadow-xs"><img src="${e(job.companyLogo)}" alt="${e(job.companyName)} logo" class="w-full h-full object-cover" referrerpolicy="no-referrer" /></div>`
      : `<div class="flex items-center justify-center border shrink-0 w-20 h-20 text-2xl font-bold rounded-2xl bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800" aria-label="${e(job.companyName)} logo"><span>${initials(job.companyName)}</span></div>`) +
    `<div><div class="flex flex-wrap items-center gap-2 mb-2">` +
    `<a href="/companies/${encodeURIComponent(job.companyId)}" class="text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">${e(job.companyName)}</a>` +
    `<span class="text-slate-300 dark:text-slate-700">•</span><span class="text-xs text-slate-500 dark:text-slate-400">${e(posted)}</span>` +
    `</div>` +
    `<h1 class="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">${e(job.title)}</h1>` +
    `<div class="flex flex-wrap items-center gap-y-2 gap-x-5 text-xs text-slate-600 dark:text-slate-400 mt-3">` +
    `<span>${e(job.location)}</span>` +
    (job.salaryRange ? `<span class="font-semibold text-slate-800 dark:text-slate-200">${e(job.salaryRange)}</span>` : '') +
    `<span>${e(job.jobType)} (${e(job.experienceLevel)} Level)</span>` +
    `</div></div></div>` +
    `<div class="flex items-center gap-2.5 shrink-0">${apply}</div>` +
    `</div></div>` +
    `<div class="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start"><div class="lg:col-span-2 space-y-8">` +
    `<div class="${card}"><h2 class="text-base font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-3">Role Overview</h2>` +
    `<p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${e(job.description)}</p></div>` +
    list('Key Responsibilities', job.responsibilities, 'bg-indigo-600 dark:bg-indigo-400') +
    list('Core Requirements', job.requirements, 'bg-indigo-600 dark:bg-indigo-400') +
    list('Preferred Qualifications', job.qualifications, 'bg-emerald-500') +
    `</div></div>` +
    `</div></div>`
  );
}

/** Same as JobDetailPage's "not found" state. */
export function jobNotFoundHtml() {
  return (
    `<div class="min-h-[70vh] flex flex-col items-center justify-center text-center px-4">` +
    `<h2 class="text-xl font-bold text-slate-900 dark:text-white mb-2">Job listing not found</h2>` +
    `<p class="text-xs text-slate-500 dark:text-slate-400 mb-6">The position you are looking for might have been filled or expired.</p>` +
    `<a href="/jobs" class="px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 transition-colors">Browse All Available Jobs</a>` +
    `</div>`
  );
}
