import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { applyHeadMeta } from './head';
import { SHELL_META, getStaticRouteMeta, isDynamicRoute, type PageMeta } from './meta';
import { markNavigated } from './initialData';

/**
 * Keeps <head> in sync with the current route on client-side navigation.
 * Data-driven routes (/jobs/:id, /companies/:id) get their real metadata from
 * their pages (usePageMeta) once data has loaded. On first load the
 * prerendered HTML already has it, so nothing is touched; after an in-app
 * navigation the previous page's tags are replaced by the generic shell
 * (no canonical) until the page sets its own.
 */
export function RouteSeo(): null {
  const { pathname } = useLocation();
  const isFirstRun = useRef(true);
  useEffect(() => {
    const first = isFirstRun.current;
    isFirstRun.current = false;
    if (!first) markNavigated();
    if (isDynamicRoute(pathname)) {
      if (!first) applyHeadMeta(SHELL_META);
      return;
    }
    applyHeadMeta(getStaticRouteMeta(pathname));
  }, [pathname]);
  return null;
}

/** Sets the page's head metadata; pass null to leave the head as it is. */
export function usePageMeta(meta: PageMeta | null): void {
  const key = meta ? JSON.stringify(meta) : null;
  useEffect(() => {
    if (meta) applyHeadMeta(meta);
    // Re-apply only when the metadata actually changes.
  }, [key]);
}
