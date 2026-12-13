// Data embedded in the HTML by the Vercel functions (api/job.js,
// api/landing.js) as <script id="hs-initial-data" type="application/json">.
// The page renders it on its first render, so the server-rendered content is
// replaced by the same content instead of a loading state.
//
// Only valid for the page the browser loaded: after the first in-app
// navigation (see RouteSeo) pages fetch their data as usual.

interface InitialPayload {
  kind: string;
  path: string;
  data: unknown;
}

let payload: InitialPayload | null | undefined;
let navigated = false;

function read(): InitialPayload | null {
  if (payload !== undefined) return payload;
  payload = null;
  if (typeof document === 'undefined') return payload;
  const el = document.getElementById('hs-initial-data');
  if (el?.textContent) {
    try {
      payload = JSON.parse(el.textContent) as InitialPayload;
    } catch {
      payload = null;
    }
  }
  return payload;
}

/** The embedded data for `kind` at `path`, or null. */
export function getInitialData<T>(kind: string, path: string): T | null {
  if (navigated) return null;
  const p = read();
  if (!p || p.kind !== kind || p.path !== path) return null;
  return p.data as T;
}

/** Called on the first client-side navigation: the embedded data is stale from then on. */
export function markNavigated(): void {
  navigated = true;
}
