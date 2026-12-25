import type { FeedSource } from './types';

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function decodeBasicXmlEntities(value: string): string {
  return value
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&#39;', "'")
    .trim();
}

export function slugifyFeedId(url: string): string {
  return (
    url
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || `feed-${Date.now()}`
  );
}

function buildFeedFromOutline(
  xmlUrl: string,
  title: string,
  htmlUrl: string,
  folder: string,
  description?: string,
): FeedSource {
  const cleanUrl = decodeBasicXmlEntities(xmlUrl).trim();
  const cleanHtmlUrl = decodeBasicXmlEntities(htmlUrl || cleanUrl).trim();
  let host = '';
  try {
    host = new URL(cleanHtmlUrl).hostname;
  } catch {
    try {
      host = new URL(cleanUrl).hostname;
    } catch {
      host = '';
    }
  }
  return {
    id: slugifyFeedId(cleanUrl),
    title: decodeBasicXmlEntities(title).trim() || host || 'ฟีดไม่มีชื่อ',
    feedUrl: cleanUrl,
    siteUrl: cleanHtmlUrl,
    folder: decodeBasicXmlEntities(folder).trim() || 'นำเข้าจาก OPML',
    favicon: host
      ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`
      : undefined,
    description: description ? decodeBasicXmlEntities(description) : undefined,
    addedAt: new Date().toISOString(),
  };
}

function parseOpmlFallbackRegex(xmlText: string): FeedSource[] {
  const results: FeedSource[] = [];
  const seen = new Set<string>();
  const outlineRegex = /<outline\b([^>]+)\/?>/gi;
  let match: RegExpExecArray | null;

  while ((match = outlineRegex.exec(xmlText)) !== null) {
    const attrs = match[1];
    const xmlUrl = attrs.match(/xmlUrl\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!xmlUrl) continue;
    const cleanUrl = decodeBasicXmlEntities(xmlUrl).trim();
    if (!cleanUrl || seen.has(cleanUrl.toLowerCase())) continue;
    seen.add(cleanUrl.toLowerCase());

    const title =
      attrs.match(/title\s*=\s*["']([^"']+)["']/i)?.[1] ||
      attrs.match(/text\s*=\s*["']([^"']+)["']/i)?.[1] ||
      cleanUrl;
    const htmlUrl =
      attrs.match(/htmlUrl\s*=\s*["']([^"']+)["']/i)?.[1] || cleanUrl;
    const description = attrs.match(/description\s*=\s*["']([^"']+)["']/i)?.[1];

    results.push(
      buildFeedFromOutline(cleanUrl, title, htmlUrl, 'นำเข้าจาก OPML', description),
    );
  }
  return results;
}

/**
 * Parse Feedly-compatible OPML 1.0 / 2.0 XML into FeedSource items.
 * Strips UTF-8 BOM, handles DOMParser quirks (such as unescaped ampersands in Feedly titles)
 * by sanitizing and falling back cleanly to regex extraction.
 */
export function parseOpml(rawXmlText: string): FeedSource[] {
  const xmlText = rawXmlText.replace(/^\uFEFF/, '').trim();
  if (!xmlText) {
    throw new Error('ไฟล์ OPML ว่างเปล่า');
  }

  if (typeof DOMParser !== 'undefined') {
    const results: FeedSource[] = [];
    const seen = new Set<string>();

    let doc = new DOMParser().parseFromString(xmlText, 'text/xml');
    if (doc.querySelector('parsererror')) {
      // Retry once after escaping stray unescaped '&' common in some RSS/OPML exports
      const repaired = xmlText.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;');
      doc = new DOMParser().parseFromString(repaired, 'text/xml');
    }

    if (!doc.querySelector('parsererror')) {
      const walk = (parent: Element, currentFolder: string) => {
        const children = Array.from(parent.children).filter(
          (el) => el.tagName.toLowerCase() === 'outline',
        );
        for (const outline of children) {
          const xmlUrl =
            outline.getAttribute('xmlUrl') ||
            outline.getAttribute('xmlurl') ||
            outline.getAttribute('XMLURL');
          const title =
            outline.getAttribute('title') ||
            outline.getAttribute('text') ||
            'ฟีดไม่มีชื่อ';
          if (xmlUrl) {
            const cleanUrl = xmlUrl.trim();
            if (!cleanUrl || seen.has(cleanUrl.toLowerCase())) continue;
            seen.add(cleanUrl.toLowerCase());
            const htmlUrl =
              outline.getAttribute('htmlUrl') ||
              outline.getAttribute('htmlurl') ||
              cleanUrl;
            results.push(
              buildFeedFromOutline(
                cleanUrl,
                title,
                htmlUrl,
                currentFolder || 'นำเข้าจาก OPML',
                outline.getAttribute('description') || undefined,
              ),
            );
          } else {
            walk(outline, title.trim() || currentFolder);
          }
        }
      };

      const body = doc.querySelector('body') || doc.documentElement;
      if (body) walk(body, 'นำเข้าจาก OPML');
      if (results.length > 0) return results;
    }
  }

  const fallback = parseOpmlFallbackRegex(xmlText);
  if (fallback.length === 0) {
    throw new Error('ไม่พบลิงก์ฟีด RSS/Atom ในไฟล์นี้ กรุณาตรวจสอบว่าเป็นไฟล์ OPML จาก Feedly');
  }
  return fallback;
}

/**
 * Export subscriptions to Feedly-compatible OPML 2.0 XML.
 */
export function exportToOpml(feeds: FeedSource[], title = 'DuoFeed Subscriptions'): string {
  const byFolder = new Map<string, FeedSource[]>();
  for (const feed of feeds) {
    const folder = feed.folder || 'ทั่วไป';
    const list = byFolder.get(folder) ?? [];
    list.push(feed);
    byFolder.set(folder, list);
  }

  const folderBlocks = Array.from(byFolder.entries())
    .map(([folder, items]) => {
      const outlines = items
        .map(
          (f) =>
            `      <outline type="rss" text="${escapeXml(f.title)}" title="${escapeXml(f.title)}" xmlUrl="${escapeXml(f.feedUrl)}" htmlUrl="${escapeXml(f.siteUrl)}" />`,
        )
        .join('\n');
      return `    <outline text="${escapeXml(folder)}" title="${escapeXml(folder)}">\n${outlines}\n    </outline>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head>
    <title>${escapeXml(title)}</title>
    <dateCreated>${new Date().toUTCString()}</dateCreated>
  </head>
  <body>
${folderBlocks}
  </body>
</opml>
`;
}
