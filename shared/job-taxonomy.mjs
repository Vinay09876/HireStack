// City and role buckets for the SEO landing pages (/jobs/in/:city and
// /jobs/role/:role), and location normalisation for JobPosting structured
// data. Shared by the browser app (src/), the Vercel functions (api/) and the
// build-time prerender, so every place agrees on which jobs a page lists.
//
// Each bucket is defined by a list of regex alternatives that is valid both as
// a JavaScript RegExp and as a Postgres ARE (used through PostgREST `imatch`,
// i.e. `~*`), so the server-rendered list and the browser's live query match
// the same jobs. Word boundaries are written as (^|[^a-z0-9]) / ($|[^a-z0-9])
// because \b doesn't exist in Postgres.

/** Pages with fewer open jobs than this are served with noindex (thin content). */
export const MIN_JOBS_FOR_INDEX = 10;

/** Jobs shown in a landing page's initial HTML / first page of results. */
export const LANDING_PAGE_SIZE = 30;

const IN = 'IN';

/**
 * @typedef {{ slug: string, name: string, label: string, region?: string, alts: string[], intro: string }} CityBucket
 * @typedef {{ slug: string, name: string, plural: string, alts: string[], intro: string }} RoleBucket
 */

/** @type {CityBucket[]} */
export const CITIES = [
  {
    slug: 'bangalore', name: 'Bengaluru', label: 'Bengaluru (Bangalore)', region: 'Karnataka',
    alts: ['bengaluru', 'bangalore', 'banglore'],
    intro: "Bengaluru is India's largest tech hiring hub, home to engineering centres of global product companies and fast-growing Indian startups.",
  },
  {
    slug: 'hyderabad', name: 'Hyderabad', label: 'Hyderabad', region: 'Telangana',
    alts: ['hyderabad', 'secunderabad'],
    intro: 'Hyderabad hosts large engineering and global capability centres, with many roles in cloud, data and enterprise software.',
  },
  {
    slug: 'mumbai', name: 'Mumbai', label: 'Mumbai', region: 'Maharashtra',
    alts: ['mumbai', 'bombay'],
    intro: 'Mumbai, including Navi Mumbai, combines fintech, banking technology and consumer internet companies.',
  },
  {
    slug: 'pune', name: 'Pune', label: 'Pune', region: 'Maharashtra',
    alts: ['pune'],
    intro: 'Pune has a large base of product engineering, IT services and embedded / automotive software teams.',
  },
  {
    slug: 'noida', name: 'Noida', label: 'Noida', region: 'Uttar Pradesh',
    alts: ['noida'],
    intro: 'Noida and Greater Noida, part of the Delhi NCR region, host many product, payments and IT services engineering teams.',
  },
  {
    slug: 'gurgaon', name: 'Gurugram', label: 'Gurugram (Gurgaon)', region: 'Haryana',
    alts: ['gurugram', 'gurgaon'],
    intro: 'Gurugram, in Delhi NCR, is a major base for consumer internet, consulting and global technology companies.',
  },
  {
    slug: 'chennai', name: 'Chennai', label: 'Chennai', region: 'Tamil Nadu',
    alts: ['chennai', 'madras'],
    intro: 'Chennai is a long-standing centre for SaaS, IT services and hardware / semiconductor engineering.',
  },
  {
    slug: 'kochi', name: 'Kochi', label: 'Kochi', region: 'Kerala',
    alts: ['kochi', 'cochin'],
    intro: 'Kochi has a growing technology sector, with IT services and product engineering teams.',
  },
  {
    slug: 'kolkata', name: 'Kolkata', label: 'Kolkata', region: 'West Bengal',
    alts: ['kolkata', 'calcutta'],
    intro: 'Kolkata is home to IT services and consulting delivery centres serving clients worldwide.',
  },
  {
    slug: 'delhi', name: 'Delhi', label: 'Delhi', region: 'Delhi',
    alts: ['new delhi', 'delhi'],
    intro: 'Delhi, at the centre of the NCR region, has openings across consulting, fintech and enterprise technology.',
  },
  {
    slug: 'ahmedabad', name: 'Ahmedabad', label: 'Ahmedabad', region: 'Gujarat',
    alts: ['ahmedabad'],
    intro: 'Ahmedabad has a growing number of IT services and product engineering roles.',
  },
  {
    slug: 'coimbatore', name: 'Coimbatore', label: 'Coimbatore', region: 'Tamil Nadu',
    alts: ['coimbatore'],
    intro: 'Coimbatore hosts IT services and engineering delivery centres.',
  },
];

/** Remote roles: flagged remote by the source, or "remote" in the location. */
export const REMOTE = {
  slug: 'remote', name: 'Remote', label: 'Remote (India)',
  alts: ['remote', 'work from home', 'wfh'],
  intro: 'These roles are listed as remote or work-from-home by the hiring company. Check each listing for eligibility rules, such as being based in India.',
};

/** @type {RoleBucket[]} */
export const ROLES = [
  {
    slug: 'software-engineer', name: 'Software Engineer', plural: 'Software Engineer',
    alts: ['software (engineer|developer|development engineer|dev engineer|engineering)', 'sde', 'swe', 'member of technical staff'],
    intro: 'Software engineering roles that build and maintain products and services, from new-graduate SDE positions to staff and principal engineers.',
  },
  {
    slug: 'frontend-developer', name: 'Frontend Developer', plural: 'Frontend Developer',
    alts: ['front[- ]?end', 'ui (engineer|developer)', 'javascript', 'typescript', 'react(\\.?js)?', 'angular', 'vue(\\.?js)?', 'web developer'],
    intro: 'Frontend roles focused on web interfaces, typically with JavaScript or TypeScript and frameworks such as React or Angular.',
  },
  {
    slug: 'backend-developer', name: 'Backend Developer', plural: 'Backend Developer',
    alts: ['back[- ]?end', 'java', 'node(\\.?js)?', 'golang', '\\.net', 'c#', 'spring boot', 'python developer', 'api developer'],
    intro: 'Backend roles building APIs, services and data stores, commonly in Java, Go, Node.js, Python or .NET.',
  },
  {
    slug: 'full-stack-developer', name: 'Full Stack Developer', plural: 'Full Stack Developer',
    alts: ['full[- ]?stack'],
    intro: 'Full stack roles that span both the user interface and the server side of an application.',
  },
  {
    slug: 'mobile-developer', name: 'Mobile Developer', plural: 'Mobile Developer',
    alts: ['android', 'ios', 'mobile (engineer|developer|application)', 'flutter', 'react native'],
    intro: 'Mobile engineering roles for Android and iOS apps, including cross-platform frameworks.',
  },
  {
    slug: 'data-scientist', name: 'Data Scientist', plural: 'Data Scientist',
    alts: ['data scien(tist|ce)', 'applied scientist', 'research scientist'],
    intro: 'Data science and applied research roles that use statistics and machine learning to solve product and business problems.',
  },
  {
    slug: 'data-engineer', name: 'Data Engineer', plural: 'Data Engineer',
    alts: ['data engineer(ing)?', 'etl', 'big data', 'data platform', 'databricks', 'spark'],
    intro: 'Data engineering roles that build pipelines, warehouses and data platforms.',
  },
  {
    slug: 'data-analyst', name: 'Data Analyst', plural: 'Data Analyst',
    alts: ['data analyst', 'business analyst', 'analytics', 'bi (developer|analyst|engineer)', 'business intelligence', 'power bi', 'tableau'],
    intro: 'Analytics roles turning data into reports, dashboards and decisions, often with SQL and BI tools.',
  },
  {
    slug: 'machine-learning-engineer', name: 'Machine Learning / AI Engineer', plural: 'Machine Learning and AI',
    alts: ['machine learning', 'ml engineer', 'mlops', 'ai engineer', 'artificial intelligence', 'deep learning', 'genai', 'gen ai', 'llm', 'nlp', 'computer vision', 'ai/ml', 'ml/ai'],
    intro: 'Machine learning and AI engineering roles, from model training and MLOps to LLM and generative AI applications.',
  },
  {
    slug: 'devops-engineer', name: 'DevOps / Cloud Engineer', plural: 'DevOps and Cloud',
    alts: ['devops', 'devsecops', 'site reliability', 'sre', 'platform engineer', 'cloud (engineer|architect|infrastructure)', 'kubernetes', 'infrastructure engineer', 'aws', 'azure', 'gcp'],
    intro: 'DevOps, SRE and cloud roles that run infrastructure, CI/CD and production reliability.',
  },
  {
    slug: 'qa-engineer', name: 'QA / Test Engineer', plural: 'QA and Testing',
    alts: ['qa', 'quality assurance', 'test(ing)? engineer', 'sdet', 'automation test', 'test automation', 'tester', 'quality engineer'],
    intro: 'Quality assurance and test automation roles, including SDET positions.',
  },
  {
    slug: 'security-engineer', name: 'Cybersecurity Engineer', plural: 'Cybersecurity',
    alts: ['security', 'cyber ?security', 'soc analyst', 'penetration', 'appsec', 'iam', 'identity and access'],
    intro: 'Security roles across application security, identity and access management, security operations and cloud security.',
  },
  {
    slug: 'product-manager', name: 'Product Manager', plural: 'Product Manager',
    alts: ['product manager', 'product management', 'product owner'],
    intro: 'Product management roles at technology companies, responsible for what gets built and why.',
  },
  {
    slug: 'program-manager', name: 'Technical Program Manager', plural: 'Program Manager',
    alts: ['technical program manager', 'tpm', 'program manager'],
    intro: 'Program management roles that coordinate cross-team engineering projects and launches.',
  },
  {
    slug: 'engineering-manager', name: 'Engineering Manager', plural: 'Engineering Manager',
    alts: ['engineering manager', 'manager,? (software|engineering)', 'director of engineering', 'head of engineering'],
    intro: 'Engineering leadership roles managing software teams.',
  },
  {
    slug: 'solutions-architect', name: 'Solutions Architect', plural: 'Solutions Architect',
    alts: ['solutions? architect', 'technical architect', 'enterprise architect'],
    intro: 'Architecture roles designing systems and solutions for products and customers.',
  },
  {
    slug: 'sap-consultant', name: 'SAP Consultant', plural: 'SAP',
    alts: ['sap'],
    intro: 'SAP roles across functional and technical modules, mostly at consulting and IT services firms.',
  },
  {
    slug: 'vlsi-engineer', name: 'VLSI / Chip Design Engineer', plural: 'VLSI and Chip Design',
    alts: ['asic', 'vlsi', 'rtl', 'design verification', 'physical design', 'silicon', 'soc design', 'dft', 'analog', 'fpga'],
    intro: 'Semiconductor roles in RTL design, verification, physical design and DFT at chip companies.',
  },
  {
    slug: 'embedded-engineer', name: 'Embedded Engineer', plural: 'Embedded',
    alts: ['embedded', 'firmware'],
    intro: 'Embedded and firmware roles writing low-level software for devices and hardware.',
  },
  {
    slug: 'support-engineer', name: 'Support Engineer', plural: 'Technical Support',
    alts: ['support engineer', 'technical support', 'customer support engineer', 'it support'],
    intro: 'Technical support roles helping customers and internal teams resolve product and infrastructure issues.',
  },
  {
    slug: 'ui-ux-designer', name: 'UI / UX Designer', plural: 'UI/UX Design',
    alts: ['ux', 'ui/ux', 'product designer', 'visual designer', 'interaction designer'],
    intro: 'Design roles covering user research, interaction and visual design for digital products.',
  },
  {
    slug: 'network-engineer', name: 'Network Engineer', plural: 'Network Engineer',
    alts: ['network(ing)? (engineer|administrator|admin)'],
    intro: 'Networking roles that design and operate enterprise and data-centre networks.',
  },
  {
    slug: 'salesforce-developer', name: 'Salesforce Developer', plural: 'Salesforce',
    alts: ['salesforce'],
    intro: 'Salesforce platform roles, from developers to administrators and consultants.',
  },
];

/** Regex source matching any alternative as a whole word (JS and Postgres). */
export function bucketPattern(alts) {
  return `(^|[^a-z0-9])(${alts.join('|')})($|[^a-z0-9])`;
}

const cache = new Map();
function re(alts) {
  const key = alts.join('\u0000');
  if (!cache.has(key)) cache.set(key, new RegExp(bucketPattern(alts), 'i'));
  return cache.get(key);
}

export const findCity = (slug) => (slug === REMOTE.slug ? REMOTE : CITIES.find((c) => c.slug === slug));
export const findRole = (slug) => ROLES.find((r) => r.slug === slug);

/** Whether a job (with `location`, `title`, `is_remote`/`isRemote`) belongs to a bucket. */
export function jobInCity(job, city) {
  if (city.slug === REMOTE.slug && (job.is_remote || job.isRemote)) return true;
  return re(city.alts).test(job.location || '');
}
export const jobInRole = (job, role) => re(role.alts).test(job.title || '');

/** Landing-page path for a bucket. */
export const cityPath = (city) => `/jobs/in/${city.slug}`;
export const rolePath = (role) => `/jobs/role/${role.slug}`;

/**
 * Structured location for a raw location string, for JobPosting data.
 * Returns the Indian cities it mentions (with region) and whether it's in
 * India - derived only from the text; nothing is guessed.
 */
export function normalizeLocation(location) {
  const text = location || '';
  const cities = CITIES.filter((c) => re(c.alts).test(text)).map((c) => ({ name: c.name, region: c.region }));
  const mentionsIndia = /(^|[^a-z])(india|ind)($|[^a-z])/i.test(text) || /(^|[^a-z])in($|[^a-z])/.test(text);
  return {
    cities,
    country: cities.length > 0 || mentionsIndia ? IN : null,
    remote: re(REMOTE.alts).test(text),
  };
}
