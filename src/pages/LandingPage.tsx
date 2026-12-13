import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { LandingView } from '../../shared/landing-view.mjs';
import { LANDING_PAGE_SIZE, findCity, findRole } from '../../shared/job-taxonomy.mjs';
import { fetchLandingJobs } from '../lib/jobsApi';
import type { Job } from '../types';
import { usePageMeta } from '../seo/Seo';
import { NOT_FOUND_META, landingMeta } from '../seo/meta';
import { getInitialData } from '../seo/initialData';

/** What api/landing.js embeds in the page (see shared/landing-view.mjs). */
interface LandingData {
  jobs: Job[];
  total: number;
  companies: { name: string; count: number }[];
  now: string;
}

/**
 * City / role landing page (/jobs/in/:slug, /jobs/role/:slug): an intro, the
 * live list of matching jobs and links to related pages. The markup comes
 * from shared/landing-view.mjs, which the server also renders.
 */
const LandingPageInner: React.FC<{ kind: 'city' | 'role' }> = ({ kind }) => {
  const { slug = '' } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const bucket = kind === 'city' ? findCity(slug) : findRole(slug);
  const path = `/jobs/${kind === 'city' ? 'in' : 'role'}/${slug}`;

  const preloaded = getInitialData<LandingData>('landing', path);
  const [jobs, setJobs] = useState<Job[]>(preloaded?.jobs ?? []);
  const [total, setTotal] = useState(preloaded?.total ?? 0);
  const [companies, setCompanies] = useState(preloaded?.companies);
  const [now] = useState(preloaded?.now);
  const [loading, setLoading] = useState(!preloaded);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!bucket) return;
    if (getInitialData<LandingData>('landing', path) && reloadToken === 0) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setCompanies(undefined);
    fetchLandingJobs({ kind, bucket, page: 1, pageSize: LANDING_PAGE_SIZE })
      .then((result) => {
        if (cancelled) return;
        setJobs(result.jobs);
        setTotal(result.total);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load jobs.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [kind, path, reloadToken]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [path]);

  const loadMore = async () => {
    if (!bucket) return;
    setLoadingMore(true);
    try {
      const next = await fetchLandingJobs({
        kind,
        bucket,
        page: Math.floor(jobs.length / LANDING_PAGE_SIZE) + 1,
        pageSize: LANDING_PAGE_SIZE,
      });
      const seen = new Set(jobs.map((j) => j.id));
      setJobs([...jobs, ...next.jobs.filter((j) => !seen.has(j.id))]);
      setTotal(next.total);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingMore(false);
    }
  };

  usePageMeta(
    !bucket
      ? NOT_FOUND_META
      : loading || error
        ? null
        : landingMeta(kind, bucket, {
            total,
            companies: (companies ?? []).map((c) => c.name),
            jobs: jobs.slice(0, LANDING_PAGE_SIZE).map((j) => ({ id: j.id, title: j.title })),
          })
  );

  if (!bucket) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center text-center px-4">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Page not found</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-6">We don't have a page for this city or role.</p>
        <a
          href="/jobs"
          onClick={(e) => {
            e.preventDefault();
            navigate('/jobs');
          }}
          className="px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"
        >
          Browse All Jobs
        </a>
      </div>
    );
  }

  // Plain <a href> links in the shared view become client-side navigation.
  const onClick = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const href = a.getAttribute('href');
    if (!href || !href.startsWith('/') || a.target) return;
    e.preventDefault();
    navigate(href);
  };

  return (
    <div data-landing onClick={onClick}>
      <LandingView
        kind={kind}
        bucket={bucket}
        jobs={jobs}
        total={total}
        companies={companies}
        now={now}
        loading={loading}
        error={error}
        loadingMore={loadingMore}
        onMore={loadMore}
        onRetry={() => setReloadToken((t) => t + 1)}
      />
    </div>
  );
};

/** Keyed by slug so moving between landing pages starts from a clean state. */
export const LandingPage: React.FC<{ kind: 'city' | 'role' }> = ({ kind }) => {
  const { slug = '' } = useParams<{ slug: string }>();
  return <LandingPageInner key={`${kind}:${slug}`} kind={kind} />;
};
