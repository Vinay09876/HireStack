// Renders PageMeta into <head>: as an HTML string for the build-time
// prerender (shared/seo.mjs renderHeadHtml), and as DOM updates on
// client-side navigation. Both manage the same set of tags (marked with
// data-seo), so the client simply updates what the served HTML contains.
import { headTags, renderHeadHtml as sharedRenderHeadHtml, serializeJsonLd } from '../../shared/seo.mjs';
import type { PageMeta } from './meta';

type Tag =
  | { kind: 'meta'; attr: 'name' | 'property'; key: string; content: string }
  | { kind: 'link'; rel: string; href: string };

export const renderHeadHtml = (meta: PageMeta): string => sharedRenderHeadHtml(meta);

/** Brings document.head in line with `meta` (client-side navigation). */
export function applyHeadMeta(meta: PageMeta): void {
  if (typeof document === 'undefined') return;
  const head = document.head;
  document.title = meta.title;

  const wanted = headTags(meta) as Tag[];
  const keep = new Set<Element>();
  for (const tag of wanted) {
    const selector =
      tag.kind === 'meta' ? `meta[${tag.attr}="${tag.key}"]` : `link[rel="${tag.rel}"]`;
    let el = head.querySelector(selector);
    if (!el) {
      el = document.createElement(tag.kind);
      if (tag.kind === 'meta') el.setAttribute(tag.attr, tag.key);
      else el.setAttribute('rel', tag.rel);
      el.setAttribute('data-seo', '');
      head.appendChild(el);
    }
    if (tag.kind === 'meta') el.setAttribute('content', tag.content);
    else el.setAttribute('href', tag.href);
    keep.add(el);
  }
  // Drop managed tags this page doesn't use (e.g. canonical on a noindex page).
  head.querySelectorAll('meta[data-seo], link[data-seo]').forEach((el) => {
    if (!keep.has(el)) el.remove();
  });

  head.querySelectorAll('script[type="application/ld+json"][data-seo]').forEach((el) => el.remove());
  for (const data of meta.jsonLd ?? []) {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-seo', '');
    script.textContent = serializeJsonLd(data);
    head.appendChild(script);
  }
}
