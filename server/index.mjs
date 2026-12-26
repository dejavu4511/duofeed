import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { XMLParser } from 'fast-xml-parser';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const FETCH_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024; // 5 MB

const app = express();
app.use(express.json({ limit: '512kb' }));

// CORS headers so Capacitor WebView / mobile dev clients can connect smoothly
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  trimValues: true,
  parseTagValue: false,
  processEntities: true,
});

const feedCache = new Map();

function isPrivateIp(ip) {
  if (!net.isIP(ip)) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  const normalized = ip.toLowerCase();
  return (
    normalized === '::1' ||
    normalized === '::' ||
    normalized.startsWith('fc') ||
    normalized.startsWith('fd') ||
    normalized.startsWith('fe80') ||
    normalized.startsWith('::ffff:127.') ||
    normalized.startsWith('::ffff:10.') ||
    normalized.startsWith('::ffff:192.168.') ||
    normalized.startsWith('::ffff:169.254.')
  );
}

async function assertSafeUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('URL ไม่ถูกต้อง กรุณาตรวจสอบรูปแบบ (เช่น https://...)');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('รองรับเฉพาะลิงก์ http หรือ https เท่านั้น');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('ไม่อนุญาตให้เรียกดู URL ภายในเครือข่าย');
  }
  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new Error('ไม่อนุญาตให้เรียกดู IP ภายในเครือข่าย');
    }
    return parsed.toString();
  }
  try {
    const addresses = await dns.lookup(hostname, { all: true });
    if (!addresses.length || addresses.some((entry) => isPrivateIp(entry.address))) {
      throw new Error('ปลายทางไม่อนุญาตให้เข้าถึง');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('ปลายทาง')) throw err;
    throw new Error(`ไม่พบโดเมน ${hostname}`);
  }
  return parsed.toString();
}

function textOf(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return textOf(value[0]);
  if (typeof value === 'object') {
    if ('#text' in value) return textOf(value['#text']);
    if ('__cdata' in value) return textOf(value.__cdata);
  }
  return '';
}

function asArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  copy: '©',
  reg: '®',
  trade: '™',
  zwnj: '',
  zwj: '',
  shy: '',
};

function decodeHtmlEntitiesOnce(str) {
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&([a-zA-Z]+);/g, (match, name) => {
      const key = name.toLowerCase();
      return key in NAMED_ENTITIES ? NAMED_ENTITIES[key] : match;
    });
}

function decodeHtmlEntities(str) {
  if (!str) return '';
  // Run twice to safely unwrap feeds that double-encode entities (e.g. &amp;#039;)
  return decodeHtmlEntitiesOnce(decodeHtmlEntitiesOnce(str))
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
}

function stripHtmlToSummary(html, maxLength = 220) {
  if (!html) return '';
  const withoutTags = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  const plain = decodeHtmlEntities(withoutTags).replace(/\s+/g, ' ').trim();
  if (plain.length <= maxLength) return plain;
  return `${plain.slice(0, maxLength - 1).trim()}…`;
}

function extractFirstImageFromHtml(html, baseUrl) {
  if (!html) return undefined;
  const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (!match?.[1]) return undefined;
  try {
    const resolved = new URL(match[1], baseUrl);
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      return resolved.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function resolveMaybeUrl(candidate, baseUrl) {
  if (!candidate) return undefined;
  try {
    const resolved = new URL(candidate, baseUrl);
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      return resolved.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function extractMediaImage(item, contentHtml, baseUrl) {
  // media:thumbnail or media:content
  const mediaThumbnails = asArray(item['media:thumbnail']);
  for (const m of mediaThumbnails) {
    const url = m?.['@_url'] || textOf(m);
    const resolved = resolveMaybeUrl(url, baseUrl);
    if (resolved) return resolved;
  }

  const mediaContents = asArray(item['media:content']);
  for (const m of mediaContents) {
    const medium = m?.['@_medium'];
    const type = m?.['@_type'] || '';
    const url = m?.['@_url'];
    if (url && (!medium || medium === 'image' || type.startsWith('image/'))) {
      const resolved = resolveMaybeUrl(url, baseUrl);
      if (resolved) return resolved;
    }
  }

  const mediaGroup = item['media:group'];
  if (mediaGroup) {
    const nested = extractMediaImage(mediaGroup, '', baseUrl);
    if (nested) return nested;
  }

  const enclosures = asArray(item.enclosure);
  for (const enc of enclosures) {
    const type = enc?.['@_type'] || '';
    const url = enc?.['@_url'];
    if (url && (type.startsWith('image/') || /\.(jpg|jpeg|png|webp|avif)(\?|$)/i.test(url))) {
      const resolved = resolveMaybeUrl(url, baseUrl);
      if (resolved) return resolved;
    }
  }

  return extractFirstImageFromHtml(contentHtml, baseUrl);
}

function parseDateIso(raw) {
  const s = textOf(raw);
  if (!s) return new Date().toISOString();
  const ts = Date.parse(s);
  if (Number.isNaN(ts)) return new Date().toISOString();
  return new Date(ts).toISOString();
}

function parseAtomLink(links, baseUrl) {
  const arr = asArray(links);
  const alt = arr.find((l) => l?.['@_rel'] === 'alternate' && l?.['@_href']);
  const first = alt || arr.find((l) => l?.['@_href']) || arr[0];
  if (!first) return baseUrl;
  const href = typeof first === 'string' ? first : first['@_href'];
  return resolveMaybeUrl(href, baseUrl) || baseUrl;
}

function normalizeFeedXml(xmlText, feedUrl) {
  const parsed = xmlParser.parse(xmlText);

  // RSS 2.0 / RDF
  const channel = parsed?.rss?.channel || parsed?.['rdf:RDF']?.channel;
  if (channel) {
    const rawItems = asArray(channel.item || parsed?.['rdf:RDF']?.item);
    const siteUrl = resolveMaybeUrl(textOf(channel.link), feedUrl) || new URL(feedUrl).origin;
    const feedTitle = decodeHtmlEntities(textOf(channel.title)) || new URL(feedUrl).hostname;
    const description = stripHtmlToSummary(textOf(channel.description), 260);
    const channelImg =
      resolveMaybeUrl(textOf(channel.image?.url), siteUrl) ||
      `https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(siteUrl).hostname)}&sz=64`;

    const items = rawItems.slice(0, 40).map((item, idx) => {
      const link = resolveMaybeUrl(textOf(item.link), siteUrl) || siteUrl;
      const contentHtml =
        textOf(item['content:encoded']) ||
        textOf(item.content) ||
        textOf(item.description) ||
        '';
      const summary = stripHtmlToSummary(
        textOf(item.description) || contentHtml,
        210,
      );
      const imageUrl = extractMediaImage(item, contentHtml, link);
      const author = decodeHtmlEntities(
        textOf(item['dc:creator']) ||
          textOf(item.author?.name) ||
          textOf(item.author) ||
          feedTitle,
      );
      const categories = asArray(item.category)
        .map((c) => textOf(c))
        .filter(Boolean)
        .slice(0, 4);
      const guid = textOf(item.guid) || link || `${feedUrl}#${idx}`;

      return {
        id: guid,
        title: stripHtmlToSummary(textOf(item.title) || 'ไม่มีหัวข้อ', 180),
        link,
        author,
        publishedAt: parseDateIso(item.pubDate || item['dc:date'] || item.updated),
        summary,
        contentHtml: contentHtml || `<p>${summary}</p>`,
        imageUrl,
        categories,
      };
    });

    return {
      feedUrl,
      siteUrl,
      title: feedTitle,
      description,
      favicon: channelImg,
      items,
    };
  }

  // Atom 1.0
  const atomFeed = parsed?.feed;
  if (atomFeed) {
    const siteUrl = parseAtomLink(atomFeed.link, feedUrl);
    const feedTitle = textOf(atomFeed.title) || new URL(feedUrl).hostname;
    const description = stripHtmlToSummary(textOf(atomFeed.subtitle), 260);
    const favicon =
      resolveMaybeUrl(textOf(atomFeed.icon) || textOf(atomFeed.logo), siteUrl) ||
      `https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(siteUrl).hostname)}&sz=64`;

    const entries = asArray(atomFeed.entry);
    const items = entries.slice(0, 40).map((entry, idx) => {
      const link = parseAtomLink(entry.link, siteUrl);
      const contentHtml = textOf(entry.content) || textOf(entry.summary) || '';
      const summary = stripHtmlToSummary(textOf(entry.summary) || contentHtml, 210);
      const imageUrl = extractMediaImage(entry, contentHtml, link);
      const author =
        textOf(entry.author?.name) ||
        textOf(entry.author) ||
        feedTitle;
      const categories = asArray(entry.category)
        .map((c) => c?.['@_label'] || c?.['@_term'] || textOf(c))
        .filter(Boolean)
        .slice(0, 4);
      const id = textOf(entry.id) || link || `${feedUrl}#${idx}`;

      return {
        id,
        title: stripHtmlToSummary(textOf(entry.title) || 'ไม่มีหัวข้อ', 180),
        link,
        author,
        publishedAt: parseDateIso(entry.published || entry.updated),
        summary,
        contentHtml: contentHtml || `<p>${summary}</p>`,
        imageUrl,
        categories,
      };
    });

    return {
      feedUrl,
      siteUrl,
      title: feedTitle,
      description,
      favicon,
      items,
    };
  }

  throw new Error('ไม่พบรูปแบบ RSS หรือ Atom ใน URL นี้');
}

function discoverFeedUrlFromHtml(html, baseUrl) {
  const linkRegex = /<link\b[^>]*>/gi;
  let match;
  while ((match = linkRegex.exec(html)) !== null) {
    const tag = match[0];
    const relMatch = tag.match(/rel=["']([^"']+)["']/i);
    const typeMatch = tag.match(/type=["']([^"']+)["']/i);
    const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
    if (
      relMatch?.[1]?.toLowerCase().includes('alternate') &&
      typeMatch?.[1] &&
      /application\/(rss|atom)\+xml/i.test(typeMatch[1]) &&
      hrefMatch?.[1]
    ) {
      return resolveMaybeUrl(hrefMatch[1], baseUrl);
    }
  }
  return undefined;
}

async function fetchTextSafe(url) {
  const safeUrl = await assertSafeUrl(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(safeUrl, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'DuoFeed/1.0 (+https://duofeed.local; RSS Reader)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.8',
      },
    });
    if (!response.ok) {
      throw new Error(`เซิร์ฟเวอร์ปลายทางตอบกลับ HTTP ${response.status}`);
    }
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > MAX_RESPONSE_BYTES) {
      throw new Error('ไฟล์ฟีดมีขนาดใหญ่เกินกำหนด');
    }
    const text = new TextDecoder('utf-8').decode(buffer);
    return { text, finalUrl: response.url || safeUrl, contentType: response.headers.get('content-type') || '' };
  } finally {
    clearTimeout(timer);
  }
}

async function loadFeed(rawUrl, forceFresh = false) {
  const key = rawUrl.trim();
  const cached = feedCache.get(key);
  if (!forceFresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.data;
  }

  let { text, finalUrl, contentType } = await fetchTextSafe(key);

  // If user pasted a website URL instead of direct XML feed URL, auto-discover <link rel="alternate">
  const looksLikeHtml =
    contentType.includes('text/html') || /^\s*<!doctype\s+html|^\s*<html/i.test(text);
  if (looksLikeHtml) {
    const discovered = discoverFeedUrlFromHtml(text, finalUrl);
    if (!discovered) {
      throw new Error('ไม่พบลิงก์ RSS/Atom อัตโนมัติบนหน้าเว็บนี้ กรุณาใส่ URL ของไฟล์ RSS โดยตรง');
    }
    const fetchedFeed = await fetchTextSafe(discovered);
    text = fetchedFeed.text;
    finalUrl = fetchedFeed.finalUrl;
  }

  const normalized = normalizeFeedXml(text, finalUrl);
  feedCache.set(key, { fetchedAt: Date.now(), data: normalized });
  return normalized;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'duofeed-rss-proxy' });
});

app.get('/api/feed', async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  const fresh = req.query.fresh === '1';
  if (!rawUrl) {
    res.status(400).json({ error: 'กรุณาระบุพารามิเตอร์ url' });
    return;
  }
  try {
    const data = await loadFeed(rawUrl, fresh);
    res.json(data);
  } catch (err) {
    res.status(422).json({
      error: err instanceof Error ? err.message : 'ไม่สามารถดึงข้อมูลฟีดได้',
      url: rawUrl,
    });
  }
});

app.post('/api/feeds/batch', async (req, res) => {
  const urls = Array.isArray(req.body?.urls) ? req.body.urls.slice(0, 20) : [];
  const fresh = Boolean(req.body?.fresh);
  const results = await Promise.all(
    urls.map(async (url) => {
      if (typeof url !== 'string' || !url.trim()) {
        return { url: String(url), ok: false, error: 'URL ว่าง' };
      }
      try {
        const data = await loadFeed(url, fresh);
        return { url, ok: true, data };
      } catch (err) {
        return {
          url,
          ok: false,
          error: err instanceof Error ? err.message : 'ดึงฟีดไม่สำเร็จ',
        };
      }
    }),
  );
  res.json({ results });
});

const translateCache = new Map();
const TRANSLATE_SEP = '\n[[[DUOFEED_SEP_9F2A]]]\n';

async function translateChunkGoogleGtx(text, targetLang = 'th') {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
    targetLang,
  )}&dt=t&q=${encodeURIComponent(text)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; DuoFeed/1.0)',
      },
    });
    if (!response.ok) {
      throw new Error(`Translate upstream HTTP ${response.status}`);
    }
    const data = await response.json();
    if (!Array.isArray(data) || !Array.isArray(data[0])) {
      throw new Error('Unexpected translate payload');
    }
    return data[0].map((seg) => (Array.isArray(seg) ? String(seg[0] || '') : '')).join('');
  } finally {
    clearTimeout(timer);
  }
}

async function translateTextsGoogleGtx(texts, targetLang = 'th') {
  const results = new Array(texts.length).fill('');
  const pending = [];

  for (let i = 0; i < texts.length; i++) {
    const raw = String(texts[i] ?? '').trim();
    if (!raw) {
      results[i] = '';
      continue;
    }
    const cacheKey = `${targetLang}:${raw}`;
    if (translateCache.has(cacheKey)) {
      results[i] = translateCache.get(cacheKey);
    } else {
      pending.push({ index: i, text: raw, cacheKey });
    }
  }

  let cursor = 0;
  while (cursor < pending.length) {
    const batch = [];
    let batchChars = 0;
    while (cursor < pending.length) {
      const next = pending[cursor];
      if (batch.length > 0 && batchChars + next.text.length > 1400) break;
      batch.push(next);
      batchChars += next.text.length + TRANSLATE_SEP.length;
      cursor++;
      if (batch.length >= 12) break;
    }

    const joined = batch.map((b) => b.text).join(TRANSLATE_SEP);
    try {
      const translatedJoined = await translateChunkGoogleGtx(joined, targetLang);
      const parts = translatedJoined.split(/\s*\[\[\[DUOFEED_SEP_9F2A\]\]\]\s*/);
      if (parts.length === batch.length) {
        for (let j = 0; j < batch.length; j++) {
          const clean = parts[j].trim();
          results[batch[j].index] = clean;
          translateCache.set(batch[j].cacheKey, clean);
        }
        continue;
      }
    } catch {
      // Fall through to per-item translation below
    }

    for (const item of batch) {
      try {
        const clean = (await translateChunkGoogleGtx(item.text, targetLang)).trim();
        results[item.index] = clean;
        translateCache.set(item.cacheKey, clean);
      } catch {
        results[item.index] = item.text;
      }
    }
  }

  return results;
}

app.post('/api/translate', async (req, res) => {
  const rawTexts = Array.isArray(req.body?.texts) ? req.body.texts.slice(0, 24) : [];
  const targetLang =
    typeof req.body?.targetLang === 'string' && /^[a-z]{2,5}(-[A-Za-z]{2,4})?$/.test(req.body.targetLang)
      ? req.body.targetLang
      : 'th';

  if (rawTexts.length === 0) {
    res.json({ translations: [], provider: 'google-gtx' });
    return;
  }

  const texts = rawTexts.map((t) => String(t ?? '').slice(0, 1800));
  try {
    const translations = await translateTextsGoogleGtx(texts, targetLang);
    res.json({ translations, provider: 'google-gtx' });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'ไม่สามารถแปลภาษาได้ในขณะนี้',
    });
  }
});

if (process.env.NODE_ENV === 'production') {
  const distPath = path.resolve(__dirname, '..', 'dist');
  app.use(express.static(distPath));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[DuoFeed API] listening on http://127.0.0.1:${PORT}`);
});
