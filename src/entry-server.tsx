// Build-time prerender entry (never shipped to the browser). Bundled by
// `vite build --ssr` and used by scripts/prerender.mjs to write a static HTML
// file per public route, so crawlers get route-specific <head> tags and the
// page's initial markup without running JavaScript.
//
// Effects don't run during renderToString, so nothing here fetches data or
// touches Supabase: pages render their initial (loading) state, which is
// exactly what the browser renders first, before createRoot replaces it.
import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { AppLayout, AppProviders } from './App';

export function render(url: string): string {
  return renderToString(
    <StrictMode>
      <AppProviders>
        <StaticRouter location={url}>
          <AppLayout />
        </StaticRouter>
      </AppProviders>
    </StrictMode>
  );
}

export { renderHeadHtml } from './seo/head';
export {
  SITE_URL,
  STATIC_ROUTE_PATHS,
  INDEXABLE_STATIC_PATHS,
  NOT_FOUND_META,
  SHELL_META,
  getStaticRouteMeta,
  companyMeta,
  escapeHtml,
} from './seo/meta';
