// Renders PageMeta into <head>: as an HTML string for the build-time
// prerender, and as DOM updates on client-side navigation. Both manage the
// same set of tags (marked with data-seo), so the client simply updates what
// the prerendered HTML already contains.
import { OG_IMAGE, SITE_NAME, absoluteUrl, escapeHtml, serializeJsonLd, type PageMeta } from './meta';

const INDEX_ROBOTS = 'index, follow, max-image-preview:large';
const NOINDEX_ROBOTS = 'noindex, follow';

type Tag =
  | { kind: 'meta'; attr: 'name' | 'property'; key: string; content: string }
  | { kind: 'link'; rel: string; href: string };

function tagsFor(meta: PageMeta): Tag[] {
  const url = absoluteUrl(meta.path);
  const m = (attr: 'name' | 'property', key: string, content: string): Tag => ({ kind: 'meta', attr, key, content });
  const tags: Tag[] = [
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
  // Noindexed pages get no canonical / og:url (they shouldn't point search
  // engines anywhere).
  if (!meta.noindex && !meta.omitCanonical) {
    tags.push(m('property', 'og:url', url), { kind: 'link', rel: 'canonical', href: url });
  }
  return tags;
}

/** The <title>, meta/link tags and JSON-LD for `meta`, as HTML. */
export function renderHeadHtml(meta: PageMeta): string {
  const lines = [`<title>${escapeHtml(meta.title)}</title>`];
  for (const tag of tagsFor(meta)) {
    lines.push(
      tag.kind === 'meta'
        ? `<meta ${tag.attr}="${tag.key}" content="${escapeHtml(tag.content)}" data-seo />`
        : `<link rel="${tag.rel}" href="${escapeHtml(tag.href)}" data-seo />`
    );
  }
  for (const data of meta.jsonLd ?? []) {
    lines.push(`<script type="application/ld+json" data-seo>${serializeJsonLd(data)}</script>`);
  }
  return lines.join('\n    ');
}

/** Brings document.head in line with `meta` (client-side navigation). */
export function applyHeadMeta(meta: PageMeta): void {
  if (typeof document === 'undefined') return;
  const head = document.head;
  document.title = meta.title;

  const wanted = tagsFor(meta);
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
