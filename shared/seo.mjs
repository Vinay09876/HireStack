// SEO building blocks shared by the browser app (src/seo), the build-time
// prerender (scripts/prerender.mjs via src/entry-server.tsx) and the Vercel
// functions (api/). Plain JavaScript so the functions can import it without a
// TypeScript build step.
import {
  CITIES,
  REMOTE,
  ROLES,
  MIN_JOBS_FOR_INDEX,
  cityPath,
  normalizeLocation,
  rolePath,
} from './job-taxonomy.mjs';

/** Production origin. Canonicals and sitemap URLs always point here. */
export const SITE_URL = 'https://hirestack.vinaycode.com';
export const SITE_NAME = 'HireStack';
export const OG_IMAGE = {
  url: `${SITE_URL}/og-image.jpg`,
  width: 1200,
  height: 630,
  alt: 'HireStack: all top tech company jobs in one place',
};
export const LOGO_URL = `${SITE_URL}/icon-512.png`;

export const absoluteUrl = (path) => `${SITE_URL}${path === '/' ? '/' : path}`;

export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Shortens text to at most `max` chars at a word boundary. */
export function truncate(text, max = 158) {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const atWord = cut.slice(0, cut.lastIndexOf(' ') > max * 0.6 ? cut.lastIndexOf(' ') : cut.length);
  return `${atWord.replace(/[\s,.;:–—-]+$/, '')}…`;
}

/**
 * JSON for an inline <script> (JSON-LD or initial data). Escapes the
 * characters that could end the script element or break the HTML parser.
 */
export function serializeJsonLd(data) {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function breadcrumbs(items) {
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

// ---- <head> tags ------------------------------------------------------------

const INDEX_ROBOTS = 'index, follow, max-image-preview:large';
const NOINDEX_ROBOTS = 'noindex, follow';

/**
 * The meta/link tags for a page meta object:
 * { title, description, path, noindex?, omitCanonical?, ogType?, jsonLd? }
 */
export function headTags(meta) {
  const url = absoluteUrl(meta.path);
  const m = (attr, key, content) => ({ kind: 'meta', attr, key, content });
  const tags = [
    m('name', 'description', meta.description),
    m('name', 'robots', meta.noindex ? NOINDEX_ROBOTS : INDEX_ROBOTS),
    m('property', 'og:type', meta.ogType ?? 'website'),
    m('property', 'og:site_name', SITE_NAME),
    m('property', 'og:locale', 'en_US'),
    m('property', 'og:title', meta.title),
    m('property', 'og:description', meta.description),
    m('property', 'og:image', OG_IMAGE.url),
    m('property', 'og:image:width', String(OG_IMAGE.width)),
    m('property', 'og:image:height', String(OG_IMAGE.height)),
    m('property', 'og:image:alt', OG_IMAGE.alt),
    m('name', 'twitter:card', 'summary_large_image'),
    m('name', 'twitter:title', meta.title),
    m('name', 'twitter:description', meta.description),
    m('name', 'twitter:image', OG_IMAGE.url),
    m('name', 'twitter:image:alt', OG_IMAGE.alt),
  ];
  // Noindexed pages get no canonical / og:url.
  if (!meta.noindex && !meta.omitCanonical) {
    tags.push(m('property', 'og:url', url), { kind: 'link', rel: 'canonical', href: url });
  }
  return tags;
}

/** Start/end markers around the managed head region (see scripts/prerender.mjs). */
export const HEAD_START = '<!-- seo:start -->';
export const HEAD_END = '<!-- seo:end -->';
export const HEAD_REGION_RE = /<!-- seo:start[\s\S]*?<!-- seo:end -->/;

/** The <title>, meta/link tags and JSON-LD for `meta`, wrapped in the markers. */
export function renderHeadHtml(meta) {
  const lines = [HEAD_START, `<title>${escapeHtml(meta.title)}</title>`];
  for (const tag of headTags(meta)) {
    lines.push(
      tag.kind === 'meta'
        ? `<meta ${tag.attr}="${tag.key}" content="${escapeHtml(tag.content)}" data-seo />`
        : `<link rel="${tag.rel}" href="${escapeHtml(tag.href)}" data-seo />`
    );
  }
  for (const data of meta.jsonLd ?? []) {
    lines.push(`<script type="application/ld+json" data-seo>${serializeJsonLd(data)}</script>`);
  }
  lines.push(HEAD_END);
  return lines.join('\n    ');
}

export const NOT_FOUND_META = {
  title: 'Page Not Found | HireStack',
  description: 'This page does not exist. Browse open tech jobs from top companies on HireStack.',
  path: '/404',
  noindex: true,
};

// ---- Jobs -------------------------------------------------------------------

const EMPLOYMENT_TYPE = { 'Full-time': 'FULL_TIME', Internship: 'INTERN', Contract: 'CONTRACTOR' };

/**
 * The date shown and used as datePosted: the source's posting date, or else
 * the day HireStack first listed the job (jobs.created_at), which is the date
 * this page was published. Both are real stored values; nothing is made up.
 * Returns { date: 'YYYY-MM-DD', firstSeen: boolean } or null.
 */
export function jobPostedDate(job) {
  if (job.postedDate) return { date: job.postedDate.slice(0, 10), firstSeen: false };
  if (job.createdAt) return { date: job.createdAt.slice(0, 10), firstSeen: true };
  return null;
}

function listSection(heading, items) {
  if (!items || items.length === 0) return '';
  return `<h3>${heading}</h3><ul>${items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`;
}

/** Job description as simple HTML (paragraphs + sections), as on the page. */
export function jobDescriptionHtml(job) {
  return [
    `<p>${escapeHtml(String(job.description || '').trim())
      .replace(/\s*\n\s*\n\s*/g, '</p><p>')
      .replace(/\n/g, '<br>')}</p>`,
    listSection('Key Responsibilities', job.responsibilities),
    listSection('Core Requirements', job.requirements),
    listSection('Preferred Qualifications', job.qualifications),
  ].join('');
}

/**
 * schema.org JobPosting, built only from stored data shown on the page.
 * Returns null when Google's required fields can't be filled truthfully.
 *
 * `job` uses the app's Job shape (camelCase). `company` is optional
 * { websiteUrl }.
 */
// Listings outside India (a few companies list global roles): split
// "City, State, USA; City, State, USA" into one Place each, taking the country
// only when the text names one we recognise. Nothing is guessed.
const FOREIGN_COUNTRIES = {
  usa: 'US', us: 'US', 'united states': 'US', 'united states of america': 'US',
  uk: 'GB', 'united kingdom': 'GB', gbr: 'GB', canada: 'CA', can: 'CA',
  singapore: 'SG', sgp: 'SG', indonesia: 'ID', idn: 'ID', germany: 'DE', deu: 'DE',
  ireland: 'IE', irl: 'IE', australia: 'AU', aus: 'AU', netherlands: 'NL', nld: 'NL',
  japan: 'JP', jpn: 'JP', philippines: 'PH', phl: 'PH', malaysia: 'MY', mys: 'MY',
  'united arab emirates': 'AE', uae: 'AE', are: 'AE', france: 'FR', fra: 'FR', poland: 'PL', pol: 'PL',
};
function foreignPlaces(location) {
  const places = location
    .split(/[;|]/)
    .map((segment) => segment.trim())
    .filter(Boolean)
    .slice(0, 20)
    .map((segment) => {
      const parts = segment.split(',').map((p) => p.trim()).filter(Boolean);
      const country = parts.length > 1 ? FOREIGN_COUNTRIES[parts[parts.length - 1].toLowerCase()] : undefined;
      if (!country) return { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: segment } };
      const address = { '@type': 'PostalAddress', addressLocality: parts[0], addressCountry: country };
      if (parts.length > 2) address.addressRegion = parts[parts.length - 2];
      return { '@type': 'Place', address };
    });
  return places.length ? places : [{ '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: location } }];
}

export function jobPostingJsonLd(job, company) {
  const posted = jobPostedDate(job);
  if (!posted || !job.title || !job.description || !job.location) return null;
  const loc = normalizeLocation(job.location);

  const posting = {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: job.title,
    description: jobDescriptionHtml(job),
    datePosted: posted.date,
    hiringOrganization: {
      '@type': 'Organization',
      name: job.companyName,
      // No logo: the stored company images are generic placeholders, not logos.
      ...(company?.websiteUrl ? { sameAs: company.websiteUrl } : {}),
    },
    url: absoluteUrl(`/jobs/${encodeURIComponent(job.id)}`),
    directApply: false,
    identifier: { '@type': 'PropertyValue', name: job.companyName, value: job.id },
  };

  // Locations: one Place per Indian city named in the listing; otherwise the
  // raw text (plus country only when the text says India).
  const places = loc.cities.length
    ? loc.cities.map((c) => ({
        '@type': 'Place',
        address: { '@type': 'PostalAddress', addressLocality: c.name, addressRegion: c.region, addressCountry: 'IN' },
      }))
    : loc.country
      ? // "India" / "IND-27, IND" style text: country only.
        [{ '@type': 'Place', address: { '@type': 'PostalAddress', addressCountry: loc.country } }]
      : foreignPlaces(job.location);

  // Remote: Google needs the country applicants must be in; only claimed when
  // the listing is in India (the scraper keeps India roles only).
  const remote = (job.isRemote || loc.remote) && loc.country === 'IN';
  if (remote) {
    posting.jobLocationType = 'TELECOMMUTE';
    posting.applicantLocationRequirements = { '@type': 'Country', name: 'India' };
    // Hybrid/remote listings that also name a city keep that office location.
    if (loc.cities.length) posting.jobLocation = places.length === 1 ? places[0] : places;
  } else {
    posting.jobLocation = places.length === 1 ? places[0] : places;
  }

  const employmentType = EMPLOYMENT_TYPE[job.jobType];
  if (employmentType) posting.employmentType = employmentType;
  return posting;
}

/** "<title> at <company>, <location> | HireStack", dropping parts to stay short. */
function jobTitle(job) {
  const max = 65 - ' | HireStack'.length;
  const full = `${job.title} at ${job.companyName}, ${job.location}`;
  const short = `${job.title} at ${job.companyName}`;
  const main = full.length <= max ? full : short.length <= max ? short : truncate(short, max);
  return `${main} | HireStack`;
}

export function jobMeta(job, company) {
  const path = `/jobs/${encodeURIComponent(job.id)}`;
  const posting = jobPostingJsonLd(job, company);
  return {
    title: jobTitle(job),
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

export const JOB_NOT_FOUND_META = {
  ...NOT_FOUND_META,
  title: 'Job Not Found | HireStack',
  description: 'This job may have been filled or expired. Browse other open tech jobs on HireStack.',
};

// ---- City / role landing pages ---------------------------------------------

/** Heading / title words for a landing bucket. */
export function landingCopy(kind, bucket) {
  if (kind === 'city') {
    return bucket.slug === REMOTE.slug
      ? { h1: 'Remote Tech Jobs in India', title: 'Remote Tech Jobs in India | HireStack', crumb: 'Remote' }
      : { h1: `Tech Jobs in ${bucket.label}`, title: `Tech Jobs in ${bucket.label} | HireStack`, crumb: bucket.name };
  }
  return {
    h1: `${bucket.plural} Jobs in India`,
    title: `${bucket.plural} Jobs in India | HireStack`,
    crumb: bucket.name,
  };
}

const pathFor = (kind, bucket) => (kind === 'city' ? cityPath(bucket) : rolePath(bucket));

/**
 * Page meta for a landing page. `stats` = { total, companies: [names by
 * count], jobs: [{ id, title }] (the listed jobs) }. Fewer than
 * MIN_JOBS_FOR_INDEX jobs -> noindex.
 */
export function landingMeta(kind, bucket, stats) {
  const copy = landingCopy(kind, bucket);
  const path = pathFor(kind, bucket);
  const top = stats.companies.slice(0, 3);
  const isRemote = kind === 'city' && bucket.slug === REMOTE.slug;
  const where = kind === 'city' && !isRemote ? `in ${bucket.name}` : 'in India';
  const what = isRemote ? 'remote tech jobs' : kind === 'city' ? 'tech jobs' : `${bucket.plural} jobs`;
  const description = truncate(
    stats.total > 0
      ? `Browse ${stats.total} open ${what} ${where}${top.length ? ` at ${top.join(', ')} and more` : ''}. Updated twice a day from official careers sites; apply directly with the company.`
      : `Open ${what} ${where} from top tech companies, updated twice a day from official careers sites.`
  );
  const noindex = stats.total < MIN_JOBS_FOR_INDEX;
  const jsonLd = [
    breadcrumbs([
      { name: 'Home', path: '/' },
      { name: 'Jobs', path: '/jobs' },
      { name: copy.crumb, path },
    ]),
  ];
  if (!noindex && stats.jobs.length > 0) {
    jsonLd.push({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: copy.h1,
      numberOfItems: stats.jobs.length,
      itemListElement: stats.jobs.map((j, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: absoluteUrl(`/jobs/${encodeURIComponent(j.id)}`),
        name: j.title,
      })),
    });
  }
  return { title: copy.title, description, path, noindex, jsonLd };
}

export const LANDING_NOT_FOUND_META = {
  ...NOT_FOUND_META,
  title: 'Page Not Found | HireStack',
};

/** Every landing bucket, for hubs and the sitemap. */
export const LANDING_BUCKETS = [
  ...CITIES.map((b) => ({ kind: 'city', bucket: b, path: cityPath(b) })),
  { kind: 'city', bucket: REMOTE, path: cityPath(REMOTE) },
  ...ROLES.map((b) => ({ kind: 'role', bucket: b, path: rolePath(b) })),
];
