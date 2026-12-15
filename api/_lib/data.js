// Anonymous, read-only access to the public job data (the same PostgREST
// endpoints and anon key the browser app uses), with small in-memory caches
// per function instance. Vercel's CDN caches the functions' responses on top
// (see Cache-Control in each function).
import { CITIES, REMOTE, ROLES, jobInCity, jobInRole } from '../../shared/job-taxonomy.mjs';

const TIMEOUT_MS = 8000;
const PAGE = 1000; // PostgREST max rows per response
const SNAPSHOT_TTL_MS = 10 * 60 * 1000;

export function supabaseConfig() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Supabase URL / anon key env vars are not set');
  return { url: url.replace(/\/+$/, ''), key };
}

/** GET a PostgREST path (e.g. "job_listings?select=id"); returns parsed JSON. */
export async function rest(path, { fetchImpl = fetch } = {}) {
  const { url, key } = supabaseConfig();
  const res = await fetchImpl(`${url}/rest/v1/${path}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Supabase ${res.status} for ${path.split('?')[0]}`);
  return res.json();
}

const LIGHT_COLUMNS =
  'id,title,company_id,company_name,location,job_type,experience_level,posted_date,is_remote,created_at';
const DETAIL_COLUMNS =
  'id,title,company_id,company_name,company_logo,location,job_type,experience_level,description,' +
  'salary_range,application_url,posted_date,department,is_remote,created_at,responsibilities,requirements,qualifications';

/** A job_listings row in the browser app's Job shape (src/types.ts). */
export function mapRow(row) {
  return {
    id: row.id,
    title: row.title,
    companyId: row.company_id,
    companyName: row.company_name,
    companyLogo: row.company_logo || '',
    location: row.location,
    jobType: row.job_type,
    experienceLevel: row.experience_level,
    description: row.description ?? '',
    responsibilities: row.responsibilities || [],
    requirements: row.requirements || [],
    qualifications: row.qualifications || [],
    salaryRange: row.salary_range ?? null,
    applicationUrl: row.application_url ?? '',
    postedDate: row.posted_date ?? null,
    isActive: true,
    department: row.department ?? undefined,
    isRemote: !!row.is_remote,
    createdAt: row.created_at,
  };
}

/** Job ids are "<company>-<external id>": URL-safe characters only. */
export const isValidJobId = (id) => typeof id === 'string' && /^[A-Za-z0-9._~-]{1,200}$/.test(id);

/**
 * The active job, or { removed: true } if the row exists but is no longer
 * active, or null if there is no such job.
 */
export async function fetchJob(id, opts) {
  const enc = encodeURIComponent(id);
  const rows = await rest(`job_listings?select=${DETAIL_COLUMNS}&id=eq.${enc}&limit=1`, opts);
  if (rows.length > 0) return { job: mapRow(rows[0]) };
  const any = await rest(`jobs?select=id&id=eq.${enc}&limit=1`, opts);
  return any.length > 0 ? { removed: true } : null;
}

let companiesCache = null;
export async function fetchCompanies(opts) {
  if (companiesCache && Date.now() - companiesCache.at < SNAPSHOT_TTL_MS) return companiesCache.data;
  const rows = await rest('companies?select=id,name,website_url', opts);
  const data = new Map(rows.map((r) => [r.id, { id: r.id, name: r.name, websiteUrl: r.website_url }]));
  companiesCache = { at: Date.now(), data };
  return data;
}

/** Company ids are URL path segments: same rule as scripts/prerender.mjs. */
export const isValidCompanyId = (id) => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,80}$/i.test(id);

/** One company in the browser app's Company shape (src/types.ts), or null. */
export async function fetchCompany(id, opts) {
  const rows = await rest(`companies?select=*&id=eq.${encodeURIComponent(id)}&limit=1`, opts);
  const r = rows[0];
  if (!r) return null;
  return {
    id: r.id,
    name: r.name,
    logoUrl: r.logo_url,
    about: r.about,
    websiteUrl: r.website_url,
    headquarters: r.headquarters,
    founded: r.founded,
    employees: r.employees,
    bannerGradient: r.banner_gradient,
  };
}

let snapshotCache = null;
/**
 * Every active job (light columns), newest first in the app's "recent"
 * order: posted_date desc (unknown last), then id.
 */
export async function fetchSnapshot(opts) {
  if (snapshotCache && Date.now() - snapshotCache.at < SNAPSHOT_TTL_MS) return snapshotCache.data;
  const rows = [];
  for (let offset = 0; ; offset += PAGE) {
    const batch = await rest(
      `job_listings?select=${LIGHT_COLUMNS}&order=posted_date.desc.nullslast,id.asc&limit=${PAGE}&offset=${offset}`,
      opts
    );
    rows.push(...batch);
    if (batch.length < PAGE) break;
  }
  const data = rows.map(mapRow);
  snapshotCache = { at: Date.now(), data };
  return data;
}

/** Test hook: forget cached data. */
export function clearCaches() {
  companiesCache = null;
  snapshotCache = null;
}

/** Jobs of a landing bucket, in snapshot order. */
export function bucketJobs(snapshot, kind, bucket) {
  return snapshot.filter((job) => (kind === 'city' ? jobInCity(job, bucket) : jobInRole(job, bucket)));
}

/** Companies of a job list, most jobs first: [{ name, count }]. */
export function companyCounts(jobs) {
  const counts = new Map();
  for (const job of jobs) counts.set(job.companyName, (counts.get(job.companyName) || 0) + 1);
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Every landing bucket with its jobs. */
export function allBuckets(snapshot) {
  return [
    ...[...CITIES, REMOTE].map((bucket) => ({ kind: 'city', bucket })),
    ...ROLES.map((bucket) => ({ kind: 'role', bucket })),
  ].map((b) => ({ ...b, jobs: bucketJobs(snapshot, b.kind, b.bucket) }));
}

/** Latest created_at among jobs, as an ISO string (or null). */
export function latestCreatedAt(jobs) {
  let max = null;
  for (const job of jobs) if (job.createdAt && (!max || job.createdAt > max)) max = job.createdAt;
  return max;
}
