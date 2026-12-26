import { STORAGE_KEYS, storage } from './storage';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
const MAX_LOCAL_CACHE_ENTRIES = 600;

export type TranslationProvider =
  | 'workers-ai'
  | 'workers-ai-sealion'
  | 'google-gtx'
  | 'cache';

export interface TranslatedArticleBundle {
  translatedTitle: string;
  translatedHtml: string;
  bilingualHtml: string;
  provider: TranslationProvider;
}

// Fast, non-cryptographic deterministic key for localStorage cache
function hashTextKey(text: string): string {
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(36)}_${(h1 >>> 0).toString(36)}`;
}

let memoryCache: Map<string, string> | null = null;
let persistTimer: number | null = null;

function getCache(): Map<string, string> {
  if (!memoryCache) {
    // Clean up legacy v1 cache with older literal translations
    storage.remove('duofeed:translations:v1');
    const stored = storage.get<Array<[string, string]>>(STORAGE_KEYS.TRANSLATIONS, []);
    memoryCache = new Map(Array.isArray(stored) ? stored : []);
  }
  return memoryCache;
}

function scheduleCachePersist() {
  if (persistTimer !== null) return;
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    const cache = getCache();
    while (cache.size > MAX_LOCAL_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
      else break;
    }
    storage.set(STORAGE_KEYS.TRANSLATIONS, Array.from(cache.entries()));
  }, 400);
}

/**
 * Returns true if the text is predominantly non-Thai (English, Japanese, etc.)
 * so Thai articles are skipped with zero network calls.
 */
export function needsThaiTranslation(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const cleaned = raw
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[0-9\s\p{P}\p{S}]+/gu, '')
    .trim();
  if (cleaned.length < 3) return false;
  const thaiChars = (cleaned.match(/[\u0E00-\u0E7F]/g) || []).length;
  return thaiChars / cleaned.length < 0.18;
}

export function getCachedThai(text: string): string | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  return getCache().get(hashTextKey(trimmed));
}

function setCachedThai(source: string, translated: string) {
  const trimmed = source.trim();
  if (!trimmed || !translated.trim()) return;
  const cache = getCache();
  const key = hashTextKey(trimmed);
  if (cache.has(key)) cache.delete(key);
  cache.set(key, translated.trim());
  scheduleCachePersist();
}

export async function translateTextsToThai(
  texts: string[],
  mode: 'headlines' | 'article',
  signal?: AbortSignal,
): Promise<{ translations: string[]; provider: TranslationProvider }> {
  const results = new Array<string>(texts.length).fill('');
  const uncached: Array<{ index: number; text: string }> = [];

  for (let i = 0; i < texts.length; i++) {
    const raw = (texts[i] || '').trim();
    if (!raw || !needsThaiTranslation(raw)) {
      results[i] = raw;
      continue;
    }
    const hit = getCachedThai(raw);
    if (hit) {
      results[i] = hit;
    } else {
      uncached.push({ index: i, text: raw });
    }
  }

  if (uncached.length === 0) {
    return { translations: results, provider: 'cache' };
  }

  let latestProvider: TranslationProvider = 'workers-ai';
  const maxBatchItems = mode === 'headlines' ? 14 : 8;
  const maxBatchChars = mode === 'headlines' ? 1800 : 2400;

  let cursor = 0;
  while (cursor < uncached.length) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    const batch: Array<{ index: number; text: string }> = [];
    let batchChars = 0;
    while (cursor < uncached.length && batch.length < maxBatchItems) {
      const next = uncached[cursor];
      if (batch.length > 0 && batchChars + next.text.length > maxBatchChars) break;
      batch.push(next);
      batchChars += next.text.length;
      cursor++;
    }

    const response = await fetch(`${API_BASE}/api/translate`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        texts: batch.map((b) => b.text),
        targetLang: 'th',
        mode,
      }),
    });

    const rawText = await response.text();
    interface TranslateApiResponse {
      translations?: string[];
      provider?: 'workers-ai' | 'workers-ai-sealion' | 'google-gtx';
      error?: string;
    }
    let payload: TranslateApiResponse | null = null;
    try {
      payload = rawText ? (JSON.parse(rawText) as TranslateApiResponse) : null;
    } catch {
      payload = null;
    }

    if (!response.ok || !payload || !Array.isArray(payload.translations)) {
      throw new Error(payload?.error || `แปลภาษาไม่สำเร็จ (HTTP ${response.status})`);
    }

    if (payload.provider) {
      latestProvider = payload.provider;
    }

    for (let j = 0; j < batch.length; j++) {
      const translated = (payload.translations[j] || batch[j].text).trim();
      results[batch[j].index] = translated;
      if (translated && translated !== batch[j].text) {
        setCachedThai(batch[j].text, translated);
      }
    }
  }

  return { translations: results, provider: latestProvider };
}

const BLOCK_SELECTOR = 'p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption';

export interface CachedArticleInspection {
  cachedTitle: string | null;
  cachedSummary: string | null;
  translatedBlockCount: number;
  totalBlockCount: number;
  remainingBlockCount: number;
  /** Non-null when at least one paragraph was already cached locally */
  partialThaiHtml: string | null;
  /** Non-null when ALL readable blocks in the article are already cached locally */
  completeBundle: TranslatedArticleBundle | null;
}

function parseArticleDocs(contentHtml: string): {
  thaiDoc: Document;
  biDoc: Document;
  thaiBlocks: HTMLElement[];
  biBlocks: HTMLElement[];
} {
  const parser = new DOMParser();
  const thaiDoc = parser.parseFromString(`<body>${contentHtml}</body>`, 'text/html');
  const biDoc = parser.parseFromString(`<body>${contentHtml}</body>`, 'text/html');

  const collectLeafBlocks = (doc: Document): HTMLElement[] => {
    const candidates = Array.from(doc.body.querySelectorAll<HTMLElement>(BLOCK_SELECTOR));
    return candidates.filter((el) => {
      // Skip containers that wrap nested block elements (e.g. <blockquote><p>...</p></blockquote>)
      if (el.querySelector(BLOCK_SELECTOR)) return false;
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      return text.length >= 2 && needsThaiTranslation(text);
    });
  };

  let thaiBlocks = collectLeafBlocks(thaiDoc);
  let biBlocks = collectLeafBlocks(biDoc);

  // Fallback for plain text / <div>-only RSS content with no semantic <p> tags
  if (thaiBlocks.length === 0) {
    const plain = (thaiDoc.body.textContent || '').trim();
    if (plain && needsThaiTranslation(plain)) {
      const paras = plain
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean);
      const wrapHtml = paras
        .map((p) => `<p>${p.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
        .join('');
      thaiDoc.body.innerHTML = wrapHtml;
      biDoc.body.innerHTML = wrapHtml;
      thaiBlocks = collectLeafBlocks(thaiDoc);
      biBlocks = collectLeafBlocks(biDoc);
    }
  }

  return {
    thaiDoc,
    biDoc,
    thaiBlocks: thaiBlocks.slice(0, 40),
    biBlocks: biBlocks.slice(0, 40),
  };
}

function applyTranslationsToDocs(
  thaiDoc: Document,
  biDoc: Document,
  thaiBlocks: HTMLElement[],
  biBlocks: HTMLElement[],
  blockTranslations: Array<string | undefined>,
): { translatedHtml: string; bilingualHtml: string } {
  for (let i = 0; i < thaiBlocks.length; i++) {
    const translatedText = blockTranslations[i];
    if (!translatedText) continue;

    // 1. Pure Thai DOM: replace text content while preserving any embedded <img> inside the block
    const thaiEl = thaiBlocks[i];
    const preservedImages = Array.from(thaiEl.querySelectorAll('img')).map((img) =>
      img.cloneNode(true),
    );
    thaiEl.textContent = translatedText;
    for (const img of preservedImages) {
      thaiEl.prepend(img);
    }

    // 2. Bilingual DOM: keep original block intact and insert Thai translation right after it
    const biEl = biBlocks[i];
    if (biEl) {
      const translationNode = biDoc.createElement(
        biEl.tagName === 'LI' || biEl.tagName === 'FIGCAPTION' ? 'div' : 'p',
      );
      translationNode.className = 'bilingual-th';
      translationNode.textContent = translatedText;
      if (biEl.tagName === 'LI' || biEl.tagName === 'FIGCAPTION') {
        biEl.appendChild(translationNode);
      } else {
        biEl.insertAdjacentElement('afterend', translationNode);
      }
    }
  }

  return {
    translatedHtml: thaiDoc.body.innerHTML,
    bilingualHtml: biDoc.body.innerHTML,
  };
}

/**
 * Synchronously inspects local cache for an article's headline, summary, and paragraphs.
 * Allows the reader to display already-translated parts immediately with zero API calls,
 * and restore full articles instantly when all blocks were previously translated.
 */
export function inspectCachedArticleTranslation(
  title: string,
  summary: string,
  contentHtml: string,
): CachedArticleInspection {
  const cachedTitle = getCachedThai(title) ?? null;
  const cachedSummary = getCachedThai(summary) ?? null;

  if (typeof DOMParser === 'undefined') {
    return {
      cachedTitle,
      cachedSummary,
      translatedBlockCount: 0,
      totalBlockCount: 0,
      remainingBlockCount: 0,
      partialThaiHtml: null,
      completeBundle: null,
    };
  }

  const { thaiDoc, biDoc, thaiBlocks, biBlocks } = parseArticleDocs(contentHtml);
  const blockHits = thaiBlocks.map((el) => {
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    return getCachedThai(text);
  });

  const translatedBlockCount = blockHits.filter(Boolean).length;
  const totalBlockCount = thaiBlocks.length;
  const remainingBlockCount = Math.max(0, totalBlockCount - translatedBlockCount);

  if (translatedBlockCount === 0) {
    return {
      cachedTitle,
      cachedSummary,
      translatedBlockCount: 0,
      totalBlockCount,
      remainingBlockCount,
      partialThaiHtml: null,
      completeBundle: null,
    };
  }

  const { translatedHtml, bilingualHtml } = applyTranslationsToDocs(
    thaiDoc,
    biDoc,
    thaiBlocks,
    biBlocks,
    blockHits,
  );

  const isComplete =
    remainingBlockCount === 0 && (Boolean(cachedTitle) || !needsThaiTranslation(title));

  return {
    cachedTitle,
    cachedSummary,
    translatedBlockCount,
    totalBlockCount,
    remainingBlockCount,
    partialThaiHtml: translatedHtml,
    completeBundle: isComplete
      ? {
          translatedTitle: cachedTitle || title,
          translatedHtml,
          bilingualHtml,
          provider: 'cache',
        }
      : null,
  };
}

/**
 * Translates an article's title and readable HTML blocks into both:
 * - Pure Thai HTML (preserving images, figures, and structure)
 * - Bilingual HTML (original block + Thai translation paragraph underneath)
 * Already-cached title or paragraphs are automatically reused from local cache with zero API calls.
 */
export async function translateArticleToThai(
  title: string,
  contentHtml: string,
  signal?: AbortSignal,
): Promise<TranslatedArticleBundle> {
  const { thaiDoc, biDoc, thaiBlocks, biBlocks } = parseArticleDocs(contentHtml);

  const textsToTranslate = [
    title.trim(),
    ...thaiBlocks.map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim()),
  ];

  const { translations, provider } = await translateTextsToThai(
    textsToTranslate,
    'article',
    signal,
  );

  const translatedTitle = translations[0] || title;
  const { translatedHtml, bilingualHtml } = applyTranslationsToDocs(
    thaiDoc,
    biDoc,
    thaiBlocks,
    biBlocks,
    translations.slice(1),
  );

  return {
    translatedTitle,
    translatedHtml,
    bilingualHtml,
    provider,
  };
}
