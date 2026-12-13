// Per-route SEO metadata: titles, descriptions, canonicals, robots and
// JSON-LD. The builders live in shared/seo.mjs (also used by the Vercel
// functions in api/ and the build-time prerender); this module adds types and
// the static route table used by the client head manager.
import { matchPath } from 'react-router-dom';
import type { Job } from '../types';
import {
  SITE_URL,
  SITE_NAME,
  LOGO_URL,
  NOT_FOUND_META as SHARED_NOT_FOUND,
  JOB_NOT_FOUND_META as SHARED_JOB_NOT_FOUND,
  absoluteUrl,
  breadcrumbs,
  escapeHtml,
  jobMeta as sharedJobMeta,
  landingMeta as sharedLandingMeta,
  serializeJsonLd,
  truncate,
} from '../../shared/seo.mjs';

export { SITE_URL, SITE_NAME, absoluteUrl, escapeHtml, serializeJsonLd, truncate };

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

export const NOT_FOUND_META: PageMeta = SHARED_NOT_FOUND;

/**
 * Initial head of the generic shells (job / company / landing templates).
 * The page or the serving function sets the real metadata; until then there
 * is no canonical, so a shell can't be mistaken for a duplicate of another URL.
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
const DYNAMIC_PATTERNS = ['/jobs/:id', '/companies/:id', '/jobs/in/:slug', '/jobs/role/:slug'];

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

// ---- Jobs / landing pages ---------------------------------------------------

export const jobMeta = (job: Job, company?: CompanySeoInfo): PageMeta => sharedJobMeta(job, company) as PageMeta;

export const JOB_NOT_FOUND_META: PageMeta = SHARED_JOB_NOT_FOUND;

export const landingMeta = (
  kind: 'city' | 'role',
  bucket: unknown,
  stats: { total: number; companies: string[]; jobs: { id: string; title: string }[] }
): PageMeta => sharedLandingMeta(kind, bucket, stats) as PageMeta;
