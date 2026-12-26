import { XMLParser } from 'fast-xml-parser';

export interface Env {
  ASSETS?: Fetcher;
  AI?: Ai;
}

const CACHE_TTL_SECONDS = 300; // 5 minutes at Cloudflare Edge
const FETCH_TIMEOUT_MS = 9_000;
const MAX_RESPONSE_BYTES = 3 * 1024 * 1024; // 3 MB

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  trimValues: true,
  parseTagValue: false,
  processEntities: true,
});

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const NAMED_ENTITIES: Record<string, string> = {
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

function decodeHtmlEntitiesOnce(str: string): string {
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff
        ? String.fromCodePoint(cp)
        : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff
        ? String.fromCodePoint(cp)
        : '';
    })
    .replace(/&([a-zA-Z]+);/g, (match, name: string) => {
      const key = name.toLowerCase();
      return key in NAMED_ENTITIES ? NAMED_ENTITIES[key] : match;
    });
}

function decodeHtmlEntities(str: string): string {
  if (!str) return '';
  return decodeHtmlEntitiesOnce(decodeHtmlEntitiesOnce(str))
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
}

function textOf(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return textOf(value[0]);
  if (typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    if ('#text' in rec) return textOf(rec['#text']);
    if ('__cdata' in rec) return textOf(rec['__cdata']);
  }
  return '';
}

type XmlNode = Record<string, unknown>;

function isXmlNode(value: unknown): value is XmlNode {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asArray(value: unknown): unknown[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function asNodeArray(value: unknown): XmlNode[] {
  return asArray(value).filter(isXmlNode);
}

function stripHtmlToSummary(html: string, maxLength = 220): string {
  if (!html) return '';
  const withoutTags = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  const plain = decodeHtmlEntities(withoutTags).replace(/\s+/g, ' ').trim();
  if (plain.length <= maxLength) return plain;
  return `${plain.slice(0, maxLength - 1).trim()}…`;
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '::1' ||
    host === '::' ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80')
  ) {
    return true;
  }

  // Check IPv4 literal
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  return false;
}

function assertSafeUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('URL ไม่ถูกต้อง กรุณาตรวจสอบรูปแบบ (เช่น https://...)');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('รองรับเฉพาะลิงก์ http หรือ https เท่านั้น');
  }
  if (isPrivateOrLocalHostname(parsed.hostname)) {
    throw new Error('ไม่อนุญาตให้เรียกดู URL ภายในเครือข่าย');
  }
  return parsed.toString();
}

function resolveMaybeUrl(candidate: string | undefined, baseUrl: string): string | undefined {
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

function extractFirstImageFromHtml(html: string, baseUrl: string): string | undefined {
  if (!html) return undefined;
  const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  return resolveMaybeUrl(match?.[1], baseUrl);
}

function extractMediaImage(
  item: XmlNode,
  contentHtml: string,
  baseUrl: string,
): string | undefined {
  for (const m of asArray(item['media:thumbnail'])) {
    const url = (isXmlNode(m) ? (m['@_url'] as string | undefined) : undefined) || textOf(m);
    const resolved = resolveMaybeUrl(url, baseUrl);
    if (resolved) return resolved;
  }

  for (const m of asNodeArray(item['media:content'])) {
    const medium = (m['@_medium'] as string | undefined) || '';
    const type = (m['@_type'] as string | undefined) || '';
    const url = m['@_url'] as string | undefined;
    if (url && (!medium || medium === 'image' || type.startsWith('image/'))) {
      const resolved = resolveMaybeUrl(url, baseUrl);
      if (resolved) return resolved;
    }
  }

  if (isXmlNode(item['media:group'])) {
    const nested = extractMediaImage(item['media:group'], '', baseUrl);
    if (nested) return nested;
  }

  for (const enc of asNodeArray(item.enclosure)) {
    const type = (enc['@_type'] as string | undefined) || '';
    const url = enc['@_url'] as string | undefined;
    if (url && (type.startsWith('image/') || /\.(jpg|jpeg|png|webp|avif)(\?|$)/i.test(url))) {
      const resolved = resolveMaybeUrl(url, baseUrl);
      if (resolved) return resolved;
    }
  }

  return extractFirstImageFromHtml(contentHtml, baseUrl);
}

function parseDateIso(raw: unknown): string {
  const s = textOf(raw);
  if (!s) return new Date().toISOString();
  const ts = Date.parse(s);
  if (Number.isNaN(ts)) return new Date().toISOString();
  return new Date(ts).toISOString();
}

function parseAtomLink(links: unknown, baseUrl: string): string {
  const arr = asArray(links);
  const alt = arr.find(
    (l): l is XmlNode => isXmlNode(l) && l['@_rel'] === 'alternate' && Boolean(l['@_href']),
  );
  const first =
    alt || arr.find((l): l is XmlNode => isXmlNode(l) && Boolean(l['@_href'])) || arr[0];
  if (!first) return baseUrl;
  const href =
    typeof first === 'string'
      ? first
      : isXmlNode(first)
        ? (first['@_href'] as string | undefined)
        : undefined;
  return resolveMaybeUrl(href, baseUrl) || baseUrl;
}

function normalizeFeedXml(xmlText: string, feedUrl: string) {
  const parsed = xmlParser.parse(xmlText) as XmlNode;

  const rssRoot = isXmlNode(parsed.rss) ? parsed.rss : undefined;
  const rdfRoot = isXmlNode(parsed['rdf:RDF']) ? parsed['rdf:RDF'] : undefined;
  const rssChannel =
    (rssRoot && isXmlNode(rssRoot.channel) ? rssRoot.channel : undefined) ||
    (rdfRoot && isXmlNode(rdfRoot.channel) ? rdfRoot.channel : undefined);

  if (rssChannel) {
    const rawItems = asNodeArray(rssChannel.item ?? rdfRoot?.item);
    const siteUrl =
      resolveMaybeUrl(textOf(rssChannel.link), feedUrl) || new URL(feedUrl).origin;
    const feedTitle =
      decodeHtmlEntities(textOf(rssChannel.title)) || new URL(feedUrl).hostname;
    const description = stripHtmlToSummary(textOf(rssChannel.description), 260);
    const imageObj = isXmlNode(rssChannel.image) ? rssChannel.image : undefined;
    const favicon =
      resolveMaybeUrl(textOf(imageObj?.url), siteUrl) ||
      `https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(siteUrl).hostname)}&sz=64`;

    const items = rawItems.slice(0, 35).map((item, idx) => {
      const link = resolveMaybeUrl(textOf(item.link), siteUrl) || siteUrl;
      const contentHtml =
        textOf(item['content:encoded']) ||
        textOf(item.content) ||
        textOf(item.description) ||
        '';
      const summary = stripHtmlToSummary(textOf(item.description) || contentHtml, 210);
      const imageUrl = extractMediaImage(item, contentHtml, link);
      const authorObj = isXmlNode(item.author) ? item.author : undefined;
      const author = decodeHtmlEntities(
        textOf(item['dc:creator']) ||
          textOf(authorObj?.name) ||
          textOf(item.author) ||
          feedTitle,
      );
      const categories = asArray(item.category)
        .map((c) => decodeHtmlEntities(textOf(c)))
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

    return { feedUrl, siteUrl, title: feedTitle, description, favicon, items };
  }

  const atomFeed = isXmlNode(parsed.feed) ? parsed.feed : undefined;
  if (atomFeed) {
    const siteUrl = parseAtomLink(atomFeed.link, feedUrl);
    const feedTitle =
      decodeHtmlEntities(textOf(atomFeed.title)) || new URL(feedUrl).hostname;
    const description = stripHtmlToSummary(textOf(atomFeed.subtitle), 260);
    const favicon =
      resolveMaybeUrl(textOf(atomFeed.icon) || textOf(atomFeed.logo), siteUrl) ||
      `https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(siteUrl).hostname)}&sz=64`;

    const entries = asNodeArray(atomFeed.entry);
    const items = entries.slice(0, 35).map((entry, idx) => {
      const link = parseAtomLink(entry.link, siteUrl);
      const contentHtml = textOf(entry.content) || textOf(entry.summary) || '';
      const summary = stripHtmlToSummary(textOf(entry.summary) || contentHtml, 210);
      const imageUrl = extractMediaImage(entry, contentHtml, link);
      const authorObj = isXmlNode(entry.author) ? entry.author : undefined;
      const author = decodeHtmlEntities(
        textOf(authorObj?.name) || textOf(entry.author) || feedTitle,
      );
      const categories = asArray(entry.category)
        .map((c) =>
          decodeHtmlEntities(
            (isXmlNode(c)
              ? (c['@_label'] as string | undefined) || (c['@_term'] as string | undefined)
              : undefined) || textOf(c),
          ),
        )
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

    return { feedUrl, siteUrl, title: feedTitle, description, favicon, items };
  }

  throw new Error('ไม่พบรูปแบบ RSS หรือ Atom ใน URL นี้');
}

function discoverFeedUrlFromHtml(html: string, baseUrl: string): string | undefined {
  const linkRegex = /<link\b[^>]*>/gi;
  let match: RegExpExecArray | null;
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

async function fetchTextSafe(rawUrl: string) {
  const safeUrl = assertSafeUrl(rawUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(safeUrl, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'DuoFeed/1.0 (+https://duofeed.workers.dev; RSS Reader)',
        Accept:
          'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.8',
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
    return {
      text,
      finalUrl: response.url || safeUrl,
      contentType: response.headers.get('content-type') || '',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function loadFeed(rawUrl: string) {
  let { text, finalUrl, contentType } = await fetchTextSafe(rawUrl);

  const looksLikeHtml =
    contentType.includes('text/html') || /^\s*<!doctype\s+html|^\s*<html/i.test(text);
  if (looksLikeHtml) {
    const discovered = discoverFeedUrlFromHtml(text, finalUrl);
    if (!discovered) {
      throw new Error(
        'ไม่พบลิงก์ RSS/Atom อัตโนมัติบนหน้าเว็บนี้ กรุณาใส่ URL ของไฟล์ RSS โดยตรง',
      );
    }
    const fetchedFeed = await fetchTextSafe(discovered);
    text = fetchedFeed.text;
    finalUrl = fetchedFeed.finalUrl;
  }

  return normalizeFeedXml(text, finalUrl);
}

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

const TRANSLATE_CACHE_TTL_SECONDS = 86_400; // 24 hours at Cloudflare Edge
const TRANSLATE_SEP = '\n[[[DUOFEED_SEP_9F2A]]]\n';
const WORKERS_AI_TRANSLATE_MODEL = '@cf/google/gemma-4-26b-a4b-it';

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function extractJsonStringArray(raw: string, expectedLength: number): string[] | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const tryParse = (candidate: string): string[] | null => {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (
        Array.isArray(parsed) &&
        parsed.length === expectedLength &&
        parsed.every((item) => typeof item === 'string')
      ) {
        return parsed.map((item) => item.trim());
      }
    } catch {
      // Ignore parse error
    }
    return null;
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start >= 0 && end > start) {
    return tryParse(cleaned.slice(start, end + 1));
  }
  return null;
}

async function translateWithWorkersAi(
  ai: Ai,
  texts: string[],
  targetLang: string,
  mode: 'headlines' | 'article',
): Promise<string[] | null> {
  const langName = targetLang === 'th' ? 'Thai' : targetLang;
  const styleHint =
    mode === 'headlines'
      ? 'Use crisp, natural Thai news headline and summary phrasing.'
      : 'Use fluent, readable Thai editorial prose that preserves meaning accurately.';

  const systemPrompt = [
    `You are an expert news translator translating foreign news into ${langName}.`,
    styleHint,
    'Keep brand names, product names (e.g., iPhone, Apple, OpenAI, AI, API), proper nouns, and numbers natural and accurate.',
    `Return ONLY a valid JSON array of ${texts.length} translated strings in the EXACT same order as the input array.`,
    'Do not include markdown code fences, explanations, or extra keys.',
  ].join(' ');

  const rawResult = (await ai.run(
    WORKERS_AI_TRANSLATE_MODEL as Parameters<Ai['run']>[0],
    {
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: JSON.stringify(texts) },
      ],
      max_tokens: mode === 'headlines' ? 1400 : 2800,
      temperature: 0.2,
    } as Record<string, unknown>,
  )) as {
    response?: string;
    choices?: Array<{ message?: { content?: string } }>;
  };

  const outputText =
    typeof rawResult?.response === 'string'
      ? rawResult.response
      : rawResult?.choices?.[0]?.message?.content || '';

  if (!outputText) return null;
  return extractJsonStringArray(outputText, texts.length);
}

async function translateChunkGoogleGtx(text: string, targetLang = 'th'): Promise<string> {
  const endpoint = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
    targetLang,
  )}&dt=t&q=${encodeURIComponent(text)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(endpoint, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; DuoFeed/1.0)',
      },
    });
    if (!response.ok) {
      throw new Error(`Translate upstream HTTP ${response.status}`);
    }
    const data = (await response.json()) as unknown;
    if (!Array.isArray(data) || !Array.isArray(data[0])) {
      throw new Error('Unexpected translate payload');
    }
    return (data[0] as unknown[])
      .map((seg) => (Array.isArray(seg) ? String(seg[0] || '') : ''))
      .join('');
  } finally {
    clearTimeout(timer);
  }
}

async function translateTextsGoogleGtx(texts: string[], targetLang = 'th'): Promise<string[]> {
  const results = new Array<string>(texts.length).fill('');
  const pending: Array<{ index: number; text: string }> = [];

  for (let i = 0; i < texts.length; i++) {
    const raw = texts[i].trim();
    if (!raw) {
      results[i] = '';
    } else {
      pending.push({ index: i, text: raw });
    }
  }

  let cursor = 0;
  while (cursor < pending.length) {
    const batch: Array<{ index: number; text: string }> = [];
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
          results[batch[j].index] = parts[j].trim();
        }
        continue;
      }
    } catch {
      // Fallback to individual item requests below
    }

    for (const item of batch) {
      try {
        results[item.index] = (await translateChunkGoogleGtx(item.text, targetLang)).trim();
      } catch {
        results[item.index] = item.text;
      }
    }
  }

  return results;
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (url.pathname === '/api/health') {
      return jsonResponse({
        ok: true,
        service: 'duofeed-cloudflare-worker',
        aiBound: Boolean(env.AI),
      });
    }

    if (url.pathname === '/api/translate' && request.method === 'POST') {
      try {
        const body = (await request.json()) as {
          texts?: unknown;
          targetLang?: unknown;
          mode?: unknown;
        };
        const rawTexts = Array.isArray(body?.texts) ? body.texts.slice(0, 24) : [];
        const targetLang =
          typeof body?.targetLang === 'string' &&
          /^[a-z]{2,5}(-[A-Za-z]{2,4})?$/.test(body.targetLang)
            ? body.targetLang
            : 'th';
        const mode: 'headlines' | 'article' =
          body?.mode === 'article' ? 'article' : 'headlines';

        if (rawTexts.length === 0) {
          return jsonResponse({ translations: [], provider: 'workers-ai' });
        }

        const texts = rawTexts.map((t) => String(t ?? '').slice(0, 1800));
        const hash = await sha256Hex(JSON.stringify({ texts, targetLang, mode }));
        const cacheKeyUrl = new URL('/api/translate', url.origin);
        cacheKeyUrl.searchParams.set('h', hash);
        const cacheKey = new Request(cacheKeyUrl.toString(), { method: 'GET' });
        const cache = caches.default;

        const cached = await cache.match(cacheKey);
        if (cached) {
          return cached;
        }

        let translations: string[] | null = null;
        let provider: 'workers-ai' | 'google-gtx' = 'workers-ai';

        // 1. Primary: Cloudflare Workers AI (10,000 free Neurons/day, natural Thai news tone)
        if (env.AI) {
          try {
            translations = await translateWithWorkersAi(env.AI, texts, targetLang, mode);
          } catch {
            translations = null;
          }
        }

        // 2. Automatic Fallback: free Google Translate public gtx endpoint
        if (!translations) {
          provider = 'google-gtx';
          translations = await translateTextsGoogleGtx(texts, targetLang);
        }

        const res = jsonResponse({ translations, provider }, 200, {
          'Cache-Control': `public, max-age=${TRANSLATE_CACHE_TTL_SECONDS}`,
        });
        ctx.waitUntil(cache.put(cacheKey, res.clone()));
        return res;
      } catch (err) {
        return jsonResponse(
          {
            error: err instanceof Error ? err.message : 'ไม่สามารถแปลภาษาได้ในขณะนี้',
          },
          502,
        );
      }
    }

    if (url.pathname === '/api/feed' && request.method === 'GET') {
      const feedUrl = (url.searchParams.get('url') || '').trim();
      const fresh = url.searchParams.get('fresh') === '1';

      if (!feedUrl) {
        return jsonResponse({ error: 'กรุณาระบุพารามิเตอร์ url' }, 400);
      }

      // Normalize cache key (ignoring ?fresh=1)
      const cacheKeyUrl = new URL('/api/feed', url.origin);
      cacheKeyUrl.searchParams.set('url', feedUrl);
      const cacheKey = new Request(cacheKeyUrl.toString(), { method: 'GET' });
      const cache = caches.default;

      if (!fresh) {
        const cached = await cache.match(cacheKey);
        if (cached) {
          return cached;
        }
      }

      try {
        const data = await loadFeed(feedUrl);
        const res = jsonResponse(data, 200, {
          'Cache-Control': `public, max-age=${CACHE_TTL_SECONDS}, stale-while-revalidate=600`,
        });
        ctx.waitUntil(cache.put(cacheKey, res.clone()));
        return res;
      } catch (err) {
        return jsonResponse(
          {
            error: err instanceof Error ? err.message : 'ไม่สามารถดึงข้อมูลฟีดได้',
            url: feedUrl,
          },
          422,
        );
      }
    }

    if (url.pathname === '/api/feeds/batch' && request.method === 'POST') {
      try {
        const body = (await request.json()) as { urls?: unknown };
        // Cap batch size to stay well within Cloudflare Free Tier CPU limits
        const urls = Array.isArray(body?.urls) ? body.urls.slice(0, 5) : [];
        const results = await Promise.all(
          urls.map(async (raw) => {
            if (typeof raw !== 'string' || !raw.trim()) {
              return { url: String(raw), ok: false, error: 'URL ว่าง' };
            }
            try {
              const data = await loadFeed(raw.trim());
              return { url: raw, ok: true, data };
            } catch (err) {
              return {
                url: raw,
                ok: false,
                error: err instanceof Error ? err.message : 'ดึงฟีดไม่สำเร็จ',
              };
            }
          }),
        );
        return jsonResponse({ results });
      } catch {
        return jsonResponse({ error: 'รูปแบบข้อมูลคำขอไม่ถูกต้อง' }, 400);
      }
    }

    // Fallback to static SPA assets when available
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;
