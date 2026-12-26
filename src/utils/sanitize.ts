let domPurifyPromise: Promise<typeof import('dompurify')['default']> | undefined;

function loadDOMPurify() {
  domPurifyPromise ??= import('dompurify').then((mod) => mod.default ?? (mod as unknown as typeof import('dompurify')['default']));
  return domPurifyPromise;
}

const ALLOWED_ELEMENTS = [
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'blockquote',
  'pre',
  'code',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'a',
  'img',
  'figure',
  'figcaption',
  'hr',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'span',
  'div',
  'article',
  'section',
  'mark',
  'sub',
  'sup',
];

const ALLOWED_ATTRIBUTES = [
  'href',
  'src',
  'alt',
  'title',
  'width',
  'height',
  'colspan',
  'rowspan',
  'class',
];

/**
 * Safely render untrusted RSS/Atom HTML into a container element.
 * Uses the native Sanitizer API (Element.setHTML) when available,
 * and lazy-loads DOMPurify only as a fallback (e.g., on Safari).
 */
export async function safeRenderArticleHtml(
  container: HTMLElement,
  rawHtml: string,
  baseUrl?: string,
): Promise<void> {
  if ('setHTML' in Element.prototype && typeof container.setHTML === 'function') {
    container.setHTML(rawHtml, {
      sanitizer: {
        elements: ALLOWED_ELEMENTS,
        attributes: ALLOWED_ATTRIBUTES,
      },
    });
  } else {
    const DOMPurify = await loadDOMPurify();
    container.innerHTML = DOMPurify.sanitize(rawHtml, {
      ALLOWED_TAGS: [...ALLOWED_ELEMENTS, '#text'],
      ALLOWED_ATTR: ALLOWED_ATTRIBUTES,
      ALLOW_ARIA_ATTR: false,
      ALLOW_DATA_ATTR: false,
      KEEP_CONTENT: false,
    });
  }

  // Strip all untrusted RSS classes, preserving only our internal bilingual translation wrapper
  for (const el of container.querySelectorAll('[class]')) {
    if (el.getAttribute('class') !== 'bilingual-th') {
      el.removeAttribute('class');
    }
  }

  // Harden external links and optimize images after sanitization
  const links = container.querySelectorAll('a[href]');
  for (const link of links) {
    const href = link.getAttribute('href') || '';
    try {
      const resolved = new URL(href, baseUrl || window.location.href);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
        link.setAttribute('href', resolved.toString());
        link.setAttribute('target', '_blank');
        link.setAttribute('rel', 'noopener noreferrer');
      } else {
        link.removeAttribute('href');
      }
    } catch {
      link.removeAttribute('href');
    }
  }

  const images = container.querySelectorAll('img');
  for (const img of images) {
    const src = img.getAttribute('src') || '';
    try {
      const resolved = new URL(src, baseUrl || window.location.href);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
        img.setAttribute('src', resolved.toString());
        img.setAttribute('loading', 'lazy');
        img.setAttribute('decoding', 'async');
        img.setAttribute('referrerpolicy', 'no-referrer');
      } else {
        img.remove();
      }
    } catch {
      img.remove();
    }
  }
}
