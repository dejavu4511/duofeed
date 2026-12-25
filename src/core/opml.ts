import type { FeedSource } from './types';

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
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

/**
 * Parse Feedly-compatible OPML 1.0 / 2.0 XML into FeedSource items.
 * Uses browser DOMParser when available; pure XML regex fallback for non-DOM runtimes.
 */
export function parseOpml(xmlText: string): FeedSource[] {
  const results: FeedSource[] = [];
  const seen = new Set<string>();

  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
    const parseError = doc.querySelector('parsererror');
    if (parseError) {
      throw new Error('ไฟล์ OPML มีรูปแบบ XML ไม่ถูกต้อง');
    }

    const walk = (parent: Element, currentFolder: string) => {
      const children = Array.from(parent.children).filter(
        (el) => el.tagName.toLowerCase() === 'outline',
      );
      for (const outline of children) {
        const xmlUrl = outline.getAttribute('xmlUrl') || outline.getAttribute('xmlurl');
        const title =
          outline.getAttribute('title') ||
          outline.getAttribute('text') ||
          'ฟีดไม่มีชื่อ';
        if (xmlUrl) {
          const cleanUrl = xmlUrl.trim();
          if (seen.has(cleanUrl)) continue;
          seen.add(cleanUrl);
          const htmlUrl =
            outline.getAttribute('htmlUrl') ||
            outline.getAttribute('htmlurl') ||
            cleanUrl;
          let host = '';
          try {
            host = new URL(htmlUrl).hostname;
          } catch {
            host = '';
          }
          results.push({
            id: slugifyFeedId(cleanUrl),
            title: title.trim(),
            feedUrl: cleanUrl,
            siteUrl: htmlUrl,
            folder: currentFolder || 'นำเข้าจาก OPML',
            favicon: host
              ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`
              : undefined,
            description: outline.getAttribute('description') || undefined,
            addedAt: new Date().toISOString(),
          });
        } else {
          // Folder outline
          walk(outline, title.trim() || currentFolder);
        }
      }
    };

    const body = doc.querySelector('body');
    if (body) walk(body, 'นำเข้าจาก OPML');
    return results;
  }

  // Fallback for non-DOM environments
  const outlineRegex = /<outline\b([^>]+)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = outlineRegex.exec(xmlText)) !== null) {
    const attrs = match[1];
    const xmlUrl = attrs.match(/xmlUrl=["']([^"']+)["']/i)?.[1];
    if (!xmlUrl || seen.has(xmlUrl)) continue;
    seen.add(xmlUrl);
    const title =
      attrs.match(/title=["']([^"']+)["']/i)?.[1] ||
      attrs.match(/text=["']([^"']+)["']/i)?.[1] ||
      xmlUrl;
    const htmlUrl = attrs.match(/htmlUrl=["']([^"']+)["']/i)?.[1] || xmlUrl;
    results.push({
      id: slugifyFeedId(xmlUrl),
      title,
      feedUrl: xmlUrl,
      siteUrl: htmlUrl,
      folder: 'นำเข้าจาก OPML',
      addedAt: new Date().toISOString(),
    });
  }
  return results;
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
