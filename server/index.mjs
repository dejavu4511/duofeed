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

const TECH_PHRASES_INSENSITIVE = [
  'pull request', 'merge request', 'prompt injection', 'zero-day', 'zero day',
  'memory leak', 'buffer overflow', 'race condition', 'open source', 'open-source',
  'open weight', 'open-weight', 'closed source', 'machine learning', 'deep learning',
  'reinforcement learning', 'context window', 'fine-tuning', 'fine tuning',
  'system prompt', 'function calling', 'tool calling', 'vibe coding', 'agentic ai',
  'supply chain attack', 'dark mode', 'light mode', 'dynamic island', 'always-on display',
  'apple silicon', 'apple intelligence', 'app store', 'face id', 'touch id', 'iphone duo',
  'macbook pro', 'macbook air', 'mac studio', 'mac mini', 'ipad pro', 'ipad air',
  'apple watch', 'vision pro', 'airpods pro', 'airpods max', 'claude code',
  'claude sonnet', 'claude opus', 'claude haiku', 'github actions', 'github copilot',
  'visual studio code', 'vs code', 'cloudflare workers', 'workers ai', 'edge computing',
  'web assembly', 'service worker', 'progressive web app', 'single page application',
  'command line', 'source code', 'code review', 'unit test', 'end-to-end',
  'smart home', 'mixed reality', 'augmented reality', 'virtual reality',
  'spatial computing', 'solid-state', 'neural engine', 'ray tracing',
];

const TECH_TERMS_INSENSITIVE = [
  'backdoor', 'ransomware', 'malware', 'spyware', 'phishing', 'rootkit', 'botnet',
  'keylogger', 'jailbreak', 'sideloading', 'sideload', 'sandboxing', 'sandbox', 'kernel',
  'bootloader', 'firmware', 'middleware', 'serverless', 'microservices', 'microservice',
  'kubernetes', 'docker', 'containers', 'container', 'virtualization', 'hypervisor',
  'webhook', 'webhooks', 'endpoint', 'endpoints', 'payload', 'codebase', 'repository',
  'repositories', 'monorepo', 'changelog', 'roadmap', 'refactor', 'refactoring',
  'deprecated', 'deprecation', 'compiler', 'transpiler', 'bundler', 'linter', 'formatter',
  'debugger', 'profiler', 'runtime', 'benchmark', 'benchmarks', 'overclock', 'overclocking',
  'latency', 'throughput', 'inference', 'quantization', 'embedding', 'embeddings',
  'tokenizer', 'tokenization', 'hallucination', 'hallucinations', 'multimodal', 'agentic',
  'chatbot', 'chatbots', 'typescript', 'javascript', 'webassembly', 'graphql',
  'postgresql', 'postgres', 'sqlite', 'mongodb', 'redis', 'nextjs', 'next.js', 'node.js',
  'nodejs', 'tailwind', 'webpack', 'esbuild', 'homebrew', 'systemd', 'anacron', 'crontab',
  'openssl', 'wireguard', 'tailscale', 'cloudflare', 'vercel', 'supabase', 'firebase',
  'firestore', 'bigquery', 'xcode', 'testflight', 'swiftui', 'airdrop', 'carplay',
  'magsafe', 'icloud', 'imessage', 'facetime', 'macos', 'ipados', 'watchos', 'visionos',
  'tvos', 'ios', 'android', 'linux', 'debian', 'ubuntu', 'fedora', 'archlinux', 'windows',
  'chromium', 'webkit', 'firefox', 'safari', 'oled', 'microled', 'miniled', 'ltpo',
  'usb-c', 'thunderbolt', 'wi-fi', 'bluetooth', 'esim', 'nvme', 'ddr5', 'lpddr5x', 'pcie',
  'chatgpt', 'openai', 'anthropic', 'deepmind', 'deepseek', 'perplexity', 'midjourney',
  'huggingface', 'langchain', 'ollama', 'vllm', 'pytorch', 'tensorflow', 'cuda', 'rocm',
  'vulkan', 'webgpu', 'webgl', 'opengl', 'directx', 'github', 'gitlab', 'bitbucket',
  'stackoverflow', 'hackernews', 'subagent', 'subagents', 'worktree', 'opml', 'rss',
  'pwa', 'spa', 'ssr', 'ssg', 'cdn', 'dns', 'tls', 'ssl', 'ssh', 'vpn', 'http', 'https',
  'grpc', 'json', 'yaml', 'toml', 'wasm', 'html', 'css', 'sql', 'nosql', 'llm', 'llms',
  'vlm', 'rag', 'mcp', 'api', 'apis', 'sdk', 'cli', 'ide', 'gpu', 'gpus', 'cpu', 'cpus',
  'npu', 'tpu', 'soc', 'ram', 'ssd', 'hdd', 'ci/cd', 'devops', 'mlops', 'saas', 'paas',
  'iaas', 'zero-trust', 'oauth', 'passkey', 'passkeys', 'webauthn', '2fa', 'mfa', 'sso',
];

const TECH_PROPER_CASE_SENSITIVE = [
  'Rust', 'Swift', 'React', 'Vue', 'Svelte', 'Angular', 'SolidJS', 'Astro', 'Vite', 'Bun',
  'Deno', 'Python', 'Ruby', 'Kotlin', 'Scala', 'Elixir', 'Zig', 'Mojo', 'Claude', 'Sonnet',
  'Opus', 'Haiku', 'Gemini', 'Gemma', 'Llama', 'Qwen', 'Mistral', 'Codex', 'Copilot',
  'Cursor', 'Windsurf', 'Devin', 'Sora', 'Grok', 'Nvidia', 'NVIDIA', 'Apple', 'Google',
  'Meta', 'Microsoft', 'Amazon', 'AWS', 'Azure', 'GCP', 'Intel', 'AMD', 'Qualcomm',
  'Snapdragon', 'TSMC', 'ARM', 'RISC-V', 'Git', 'Siri', 'Finder', 'Spotlight', 'Shortcuts',
  'Metal', 'CoreML', 'Tensor', 'Pixel', 'Galaxy', 'ThinkPad', 'Steam', 'Nintendo',
  'PlayStation', 'Xbox',
];

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const INSENSITIVE_TECH_REGEX = new RegExp(
  `(?<![A-Za-z0-9_])(${[...TECH_PHRASES_INSENSITIVE, ...TECH_TERMS_INSENSITIVE]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join('|')})(?![A-Za-z0-9_])`,
  'gi',
);

const SENSITIVE_TECH_REGEX = new RegExp(
  `(?<![A-Za-z0-9_])(${[...TECH_PROPER_CASE_SENSITIVE]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join('|')})(?![A-Za-z0-9_])`,
  'g',
);

const TECHNICAL_TOKEN_REGEX =
  /(`[^`]{1,60}`|(?:^|\s)--[a-z0-9][a-z0-9-]{1,30}|\b(?:M[1-9]|A1[0-9]|A2[0-9])(?:\s+(?:Pro|Max|Ultra))?\b|\bv\d+\.\d+(?:\.\d+)?(?:-[a-z0-9.]+)?\b)/g;

function protectTechTerms(text) {
  const tokens = [];
  const stash = (match) => {
    const idx = tokens.length;
    tokens.push(match);
    return `ZXQ${idx}ZXQ`;
  };
  let out = text.replace(TECHNICAL_TOKEN_REGEX, (m) => {
    if (m.startsWith(' ')) return ` ${stash(m.slice(1))}`;
    return stash(m);
  });
  out = out.replace(INSENSITIVE_TECH_REGEX, stash);
  out = out.replace(SENSITIVE_TECH_REGEX, stash);
  return { protectedText: out, tokens };
}

function restoreTechTerms(translated, tokens) {
  if (!tokens || tokens.length === 0) return translated;
  return translated
    .replace(/ZXQ\s*(\d+)\s*ZXQ/gi, (_m, rawIdx) => {
      const idx = Number(rawIdx);
      return Number.isInteger(idx) && idx >= 0 && idx < tokens.length ? tokens[idx] : _m;
    })
    .replace(/\s{2,}/g, ' ')
    .trim();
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
    const cacheKey = `v2:${targetLang}:${raw}`;
    if (translateCache.has(cacheKey)) {
      results[i] = translateCache.get(cacheKey);
    } else if (targetLang === 'th') {
      const { protectedText, tokens } = protectTechTerms(raw);
      pending.push({ index: i, raw, protectedText, tokens, cacheKey });
    } else {
      pending.push({ index: i, raw, protectedText: raw, tokens: [], cacheKey });
    }
  }

  let cursor = 0;
  while (cursor < pending.length) {
    const batch = [];
    let batchChars = 0;
    while (cursor < pending.length) {
      const next = pending[cursor];
      if (batch.length > 0 && batchChars + next.protectedText.length > 1400) break;
      batch.push(next);
      batchChars += next.protectedText.length + TRANSLATE_SEP.length;
      cursor++;
      if (batch.length >= 12) break;
    }

    const joined = batch.map((b) => b.protectedText).join(TRANSLATE_SEP);
    try {
      const translatedJoined = await translateChunkGoogleGtx(joined, targetLang);
      const parts = translatedJoined.split(/\s*\[\[\[DUOFEED_SEP_9F2A\]\]\]\s*/);
      if (parts.length === batch.length) {
        for (let j = 0; j < batch.length; j++) {
          const clean = restoreTechTerms(parts[j].trim(), batch[j].tokens);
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
        const translated = (await translateChunkGoogleGtx(item.protectedText, targetLang)).trim();
        const clean = restoreTechTerms(translated, item.tokens);
        results[item.index] = clean;
        translateCache.set(item.cacheKey, clean);
      } catch {
        results[item.index] = item.raw;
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

app.get('/api/jarvis/config', (_req, res) => {
  const hasGeminiServerKey = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 10,
  );
  const hasOpenRouterServerKey = Boolean(
    process.env.OPENROUTER_API_KEY && process.env.OPENROUTER_API_KEY.trim().length > 10,
  );
  res.json({
    hasServerKey: hasGeminiServerKey || hasOpenRouterServerKey,
    hasGeminiServerKey,
    hasOpenRouterServerKey,
    model: 'gemini-3.8-flash-tts',
  });
});

app.post('/api/jarvis/brief', async (req, res) => {
  const title = String(req.body?.title ?? '').trim().slice(0, 300);
  const content = String(req.body?.content ?? '').trim().slice(0, 4000);
  const source = String(req.body?.source ?? 'DuoFeed').trim().slice(0, 80) || 'DuoFeed';

  if (!title && !content) {
    res.status(400).json({ error: 'ไม่มีเนื้อหาสำหรับสรุปเสียง' });
    return;
  }

  const clean = (s) =>
    s
      .replace(/[*_#`~>]/g, '')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 1100);

  const lead = content
    .split(/(?<=[.!?。])\s+/)
    .slice(0, 3)
    .join(' ')
    .slice(0, 400);

  try {
    const hasThai = (title.match(/[\u0E00-\u0E7F]/g) || []).length > 4;
    let script;
    if (hasThai) {
      script = clean(
        `เรียนท่านครับ รายงานสรุปข่าวจาก ${source} เรื่อง ${title} ${lead} จบการรายงานครับท่าน`,
      );
    } else {
      const [tTitle, tLead] = await translateTextsGoogleGtx([title, lead], 'th');
      script = clean(
        `เรียนท่านครับ รายงานสรุปข่าวจาก ${source} เรื่อง ${tTitle || title} ${
          tLead || ''
        } จบการรายงานครับท่าน`,
      );
    }
    res.json({ script, provider: 'fallback' });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'ไม่สามารถสร้างบทสรุปเสียงได้',
    });
  }
});

app.post('/api/jarvis/tts', async (req, res) => {
  const text = String(req.body?.text ?? '').trim().slice(0, 1400);
  const rawVoice = typeof req.body?.voice === 'string' ? req.body.voice.trim() : '';
  const voice = /^[A-Za-z0-9_.-]{2,128}$/.test(rawVoice) ? rawVoice : 'Charon';
  const rawStyle = typeof req.body?.style === 'string' ? req.body.style.trim().slice(0, 160) : '';
  const style =
    rawStyle ||
    'calm, polished, composed male AI assistant delivering a clear natural Thai news briefing';
  const providerMode =
    req.body?.provider === 'gemini' || req.body?.provider === 'openrouter'
      ? req.body.provider
      : 'auto';

  if (!text) {
    res.status(400).json({ error: 'ไม่มีข้อความสำหรับสร้างเสียง' });
    return;
  }

  const headerGeminiKey = String(req.headers['x-gemini-api-key'] ?? '').trim();
  const geminiKey = String(process.env.GEMINI_API_KEY ?? '').trim() || headerGeminiKey;

  const headerOpenRouterKey = String(req.headers['x-openrouter-api-key'] ?? '').trim();
  const openRouterKey = String(process.env.OPENROUTER_API_KEY ?? '').trim() || headerOpenRouterKey;

  const canUseGemini = Boolean(geminiKey) && providerMode !== 'openrouter';
  const canUseOpenRouter = Boolean(openRouterKey) && providerMode !== 'gemini';

  if (!canUseGemini && !canUseOpenRouter) {
    res.json({ needsApiKey: true });
    return;
  }

  const tryGemini = async () => {
    const geminiRes = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: { 'x-goog-api-key': geminiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gemini-3.8-flash-tts',
        input: [
          {
            type: 'user_input',
            content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style }] }],
          },
        ],
        response_format: { type: 'audio', mime_type: 'audio/wav', sample_rate: 24000 },
        generation_config: { speech_config: [{ voice }] },
      }),
    });
    if (!geminiRes.ok) {
      if (geminiRes.status === 401 || geminiRes.status === 403) {
        return { ok: false, status: 401, error: 'Gemini API Key ไม่ถูกต้องหรือไม่มีสิทธิ์เรียกใช้งาน' };
      }
      if (geminiRes.status === 429) {
        return {
          ok: false,
          status: 429,
          error: 'โควตา Gemini TTS ฟรีช่วงนี้เต็ม — แนะนำใส่ OpenRouter API Key ฟรีในตั้งค่าเพื่อสลับอัตโนมัติ',
        };
      }
      return { ok: false, status: 502, error: `Gemini TTS สร้างเสียงไม่สำเร็จ (HTTP ${geminiRes.status})` };
    }
    const payload = await geminiRes.json();
    let audioB64 = '';
    if (Array.isArray(payload?.steps)) {
      for (let i = payload.steps.length - 1; i >= 0; i--) {
        const step = payload.steps[i];
        if (step?.type !== 'model_output' || !Array.isArray(step.content)) continue;
        const part = [...step.content].reverse().find((p) => p?.type === 'audio' && p?.data);
        if (part?.data) {
          audioB64 = part.data;
          break;
        }
      }
    }
    if (!audioB64 && payload?.output_audio?.data) audioB64 = payload.output_audio.data;
    if (!audioB64) return { ok: false, status: 502, error: 'Gemini TTS ไม่ได้ส่งไฟล์เสียงกลับมา' };
    return {
      ok: true,
      buf: Buffer.from(audioB64, 'base64'),
      contentType: 'audio/wav',
      voiceHeader: `gemini-3.8-flash-tts:${voice}`,
    };
  };

  const tryOpenRouterFree = async () => {
    const freeModels = ['fish-audio/s3-pro:free', 'fish-audio/s2.1-pro:free'];
    let lastStatus = 502;
    let lastError = 'OpenRouter Free TTS ไม่สามารถสร้างเสียงได้ในขณะนี้';
    for (const modelId of freeModels) {
      const orRes = await fetch('https://openrouter.ai/api/v1/audio/speech', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openRouterKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://duofeed.app',
          'X-Title': 'DuoFeed',
        },
        body: JSON.stringify({ model: modelId, input: text, response_format: 'mp3' }),
      });
      const ct = orRes.headers.get('content-type') || '';
      if (orRes.ok && (ct.includes('audio/') || ct.includes('octet-stream'))) {
        const buf = Buffer.from(await orRes.arrayBuffer());
        if (buf.byteLength > 256) {
          return {
            ok: true,
            buf,
            contentType: ct.includes('audio/') ? ct : 'audio/mpeg',
            voiceHeader: `openrouter:${modelId}`,
          };
        }
      }
      lastStatus = orRes.status;
      if (orRes.status === 401 || orRes.status === 403) {
        return { ok: false, status: 401, error: 'OpenRouter API Key ไม่ถูกต้อง' };
      }
      if (orRes.status === 429) {
        lastError = 'โควตา OpenRouter ฟรีเต็มชั่วคราว (ฟรี 50 ครั้ง/วัน)';
        continue;
      }
      lastError = `OpenRouter TTS ไม่สำเร็จ (HTTP ${orRes.status})`;
    }
    return { ok: false, status: lastStatus, error: lastError };
  };

  try {
    let result = { ok: false, status: 502, error: 'ไม่สามารถสังเคราะห์เสียงได้' };
    if (providerMode === 'openrouter') {
      result = await tryOpenRouterFree();
    } else if (providerMode === 'gemini') {
      result = await tryGemini();
    } else {
      if (canUseGemini) result = await tryGemini();
      if (!result.ok && canUseOpenRouter) result = await tryOpenRouterFree();
    }
    if (!result.ok || !result.buf) {
      res.status(result.status || 502).json({ error: result.error });
      return;
    }
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('X-Jarvis-Voice', result.voiceHeader);
    res.send(result.buf);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'เชื่อมต่อบริการเสียง AI ไม่สำเร็จ',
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
