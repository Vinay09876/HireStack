// Per-route SEO metadata: titles, descriptions, canonicals, robots and
// JSON-LD. Shared by the client head manager (src/seo/head.ts) and the
// build-time prerender (src/entry-server.tsx + scripts/prerender.mjs), so the
// initial HTML and the client-updated head always agree.
import { matchPath } from 'react-router-dom';
import type { Job } from '../types';

/** Production origin. Canonicals and sitemap URLs always point here. */
export const SITE_URL = 'https://hirestack.vinaycode.com';
export const SITE_NAME = 'HireStack';
export const OG_IMAGE = {
  url: `${SITE_URL}/og-image.jpg`,
  width: 1200,
  height: 630,
  alt: 'HireStack: all top tech company jobs in one place',
};
const LOGO_URL = `${SITE_URL}/icon-512.png`;

export type JsonLd = Record<string, unknown>;

export interface PageMeta {
  title: string;
  description: string;
  /** Path for the canonical URL / og:url. Ignored when noindex. */
  path: string;
  noindex?: boolean;
  /** Leave out canonical / og:url (generic shells whose URL isn't known). */
  omitCanonical?: boolean;
  ogType?: 'website' | 'article';
  jsonLd?: JsonLd[];
}

export interface CompanySeoInfo {
  id: string;
  name: string;
  about?: string;
  websiteUrl?: string;
}

export const absoluteUrl = (path: string) => `${SITE_URL}${path === '/' ? '/' : path}`;

/** Shortens text to at most `max` chars at a word boundary. */
export function truncate(text: string, max = 158): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const atWord = cut.slice(0, cut.lastIndexOf(' ') > max * 0.6 ? cut.lastIndexOf(' ') : cut.length);
  return `${atWord.replace(/[\s,.;:–—-]+$/, '')}…`;
}

/**
 * JSON for an inline <script type="application/ld+json">. Escapes the
 * characters that could end the script element or break the HTML parser.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function breadcrumbs(items: { name: string; path: string }[]): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

const HOME_DESCRIPTION =
  'Search open tech jobs from Amazon, Netflix, Uber, Wipro and 50+ top companies in one place. Browse India tech roles and apply directly on the official careers page.';

const STATIC_META: Record<string, PageMeta> = {
  '/': {
    title: 'HireStack: All Top Tech Company Jobs in One Place',
    description: HOME_DESCRIPTION,
    path: '/',
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'Organization',
            '@id': `${SITE_URL}/#organization`,
            name: SITE_NAME,
            url: `${SITE_URL}/`,
            logo: { '@type': 'ImageObject', url: LOGO_URL, width: 512, height: 512 },
          },
          {
            '@type': 'WebSite',
            '@id': `${SITE_URL}/#website`,
            name: SITE_NAME,
            url: `${SITE_URL}/`,
            description: HOME_DESCRIPTION,
            inLanguage: 'en',
            publisher: { '@id': `${SITE_URL}/#organization` },
          },
        ],
      },
    ],
  },
  '/jobs': {
    title: 'Tech Jobs in India at Top Companies | HireStack',
    description:
      'Browse and filter open software, data, cloud and product jobs in India from 50+ top tech companies. Search by role, skill, location and experience, then apply on the company site.',
    path: '/jobs',
    jsonLd: [breadcrumbs([{ name: 'Home', path: '/' }, { name: 'Jobs', path: '/jobs' }])],
  },
  '/companies': {
    title: 'Top Tech Companies Hiring in India | HireStack',
    description:
      'Explore 50+ top tech employers hiring in India, from Amazon and Uber to Wipro and Infosys. See company profiles and every open role with direct links to official careers pages.',
    path: '/companies',
    jsonLd: [breadcrumbs([{ name: 'Home', path: '/' }, { name: 'Companies', path: '/companies' }])],
  },
  '/job-alerts': {
    title: 'Free Tech Job Alerts by Email | HireStack',
    description:
      'Set your target role, skills and experience level and get one daily email with newly posted tech jobs that match, from 75+ top companies. Free, no spam.',
    path: '/job-alerts',
    jsonLd: [breadcrumbs([{ name: 'Home', path: '/' }, { name: 'Job Alerts', path: '/job-alerts' }])],
  },
  '/login': {
    title: 'Log In | HireStack',
    description: 'Log in to HireStack to save jobs, manage job alerts and track your preferences.',
    path: '/login',
    noindex: true,
  },
  '/signup': {
    title: 'Create a Free Account | HireStack',
    description: 'Create a free HireStack account to save jobs and get daily job alerts.',
    path: '/signup',
    noindex: true,
  },
  '/forgot-password': {
    title: 'Forgot Password | HireStack',
    description: 'Reset your HireStack password.',
    path: '/forgot-password',
    noindex: true,
  },
  '/reset-password': {
    title: 'Reset Password | HireStack',
    description: 'Choose a new HireStack password.',
    path: '/reset-password',
    noindex: true,
  },
  '/dashboard': {
    title: 'Your Dashboard | HireStack',
    description: 'Your saved jobs and job preferences on HireStack.',
    path: '/dashboard',
    noindex: true,
  },
};

export const NOT_FOUND_META: PageMeta = {
  title: 'Page Not Found | HireStack',
  description: 'This page does not exist. Browse open tech jobs from top companies on HireStack.',
  path: '/404',
  noindex: true,
};

/**
 * Initial head of the shared shell served for /jobs/:id and for companies
 * without a prerendered page. The page sets the real metadata once its data
 * loads; until then there is no canonical, so the shell can't be mistaken for
 * a duplicate of another URL.
 */
export const SHELL_META: PageMeta = {
  title: 'HireStack: Tech Jobs from Top Companies',
  description: HOME_DESCRIPTION,
  path: '/',
  omitCanonical: true,
};

/** Paths that get their own prerendered HTML file at build time. */
export const STATIC_ROUTE_PATHS = Object.keys(STATIC_META);

/** Indexable static paths, for the sitemap. */
export const INDEXABLE_STATIC_PATHS = STATIC_ROUTE_PATHS.filter((p) => !STATIC_META[p].noindex);

/** Routes whose metadata depends on loaded data; their pages set it. */
const DYNAMIC_PATTERNS = ['/jobs/:id', '/companies/:id'];

export const isDynamicRoute = (pathname: string) =>
  DYNAMIC_PATTERNS.some((pattern) => matchPath(pattern, pathname) !== null);

const normalizePath = (pathname: string) =>
  pathname.length > 1 ? pathname.replace(/\/+$/, '') || '/' : pathname;

/** Metadata for a non-dynamic route; unknown paths get the noindex 404 meta. */
export function getStaticRouteMeta(pathname: string): PageMeta {
  return STATIC_META[normalizePath(pathname)] ?? NOT_FOUND_META;
}

// ---- Companies ------------------------------------------------------------

export function companyMeta(company: CompanySeoInfo): PageMeta {
  const path = `/companies/${encodeURIComponent(company.id)}`;
  const lead = `Browse open tech jobs at ${company.name} in India, collected from ${company.name}'s official careers site.`;
  return {
    title: `${company.name} Jobs in India: Open Tech Roles | HireStack`,
    description: truncate(company.about ? `${lead} ${company.about}` : lead),
    path,
    jsonLd: [
      breadcrumbs([
        { name: 'Home', path: '/' },
        { name: 'Companies', path: '/companies' },
        { name: company.name, path },
      ]),
    ],
  };
}

export const COMPANY_NOT_FOUND_META: PageMeta = {
  ...NOT_FOUND_META,
  title: 'Company Not Found | HireStack',
};

// ---- Jobs -----------------------------------------------------------------

const EMPLOYMENT_TYPE: Record<string, string> = {
  'Full-time': 'FULL_TIME',
  Internship: 'INTERN',
  Contract: 'CONTRACTOR',
};

/**
 * schema.org JobPosting built only from fields the page shows. Returns null
 * when a field Google requires (datePosted) is unknown, rather than guessing.
 */
export function jobPostingJsonLd(job: Job, company?: CompanySeoInfo): JsonLd | null {
  if (!job.postedDate || !job.title || !job.description || !job.location) return null;
  const description = [
    `<p>${escapeHtml(job.description.trim()).replace(/\s*\n\s*\n\s*/g, '</p><p>').replace(/\n/g, '<br>')}</p>`,
    listSection('Key Responsibilities', job.responsibilities),
    listSection('Core Requirements', job.requirements),
    listSection('Preferred Qualifications', job.qualifications),
  ].join('');
  const address: JsonLd = { '@type': 'PostalAddress', addressLocality: job.location };
  // Only state the country when the listing itself says so.
  if (/\bindia\b/i.test(job.location)) address.addressCountry = 'IN';

  const posting: JsonLd = {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: job.title,
    description,
    datePosted: job.postedDate,
    hiringOrganization: {
      '@type': 'Organization',
      name: job.companyName,
      // No logo: the stored company images are generic placeholders, not logos.
      ...(company?.websiteUrl ? { sameAs: company.websiteUrl } : {}),
    },
    jobLocation: { '@type': 'Place', address },
    url: absoluteUrl(`/jobs/${encodeURIComponent(job.id)}`),
    directApply: false,
    identifier: { '@type': 'PropertyValue', name: job.companyName, value: job.id },
  };
  const employmentType = EMPLOYMENT_TYPE[job.jobType];
  if (employmentType) posting.employmentType = employmentType;
  return posting;
}

export function jobMeta(job: Job, company?: CompanySeoInfo): PageMeta {
  const path = `/jobs/${encodeURIComponent(job.id)}`;
  const posting = jobPostingJsonLd(job, company);
  return {
    title: truncate(`${job.title} at ${job.companyName}, ${job.location}`, 60 - ' | HireStack'.length) + ' | HireStack',
    description: truncate(
      `${job.companyName} is hiring a ${job.title} in ${job.location} (${job.jobType}, ${job.experienceLevel} level). ${job.description}`
    ),
    path,
    ogType: 'article',
    jsonLd: [
      ...(posting ? [posting] : []),
      breadcrumbs([
        { name: 'Home', path: '/' },
        { name: 'Jobs', path: '/jobs' },
        { name: job.title, path },
      ]),
    ],
  };
}

export const JOB_NOT_FOUND_META: PageMeta = {
  ...NOT_FOUND_META,
  title: 'Job Not Found | HireStack',
  description: 'This job may have been filled or expired. Browse other open tech jobs on HireStack.',
};

// ---- helpers --------------------------------------------------------------

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function listSection(heading: string, items?: string[]): string {
  if (!items || items.length === 0) return '';
  return `<h3>${heading}</h3><ul>${items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`;
}
