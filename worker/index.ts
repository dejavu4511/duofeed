import { XMLParser } from 'fast-xml-parser';

export interface Env {
  ASSETS?: Fetcher;
  AI?: Ai;
  GEMINI_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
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
  'Access-Control-Allow-Headers': 'Content-Type, X-Gemini-Api-Key, X-OpenRouter-Api-Key',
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
const TRANSLATE_CACHE_VERSION = 2;
const TRANSLATE_SEP = '\n[[[DUOFEED_SEP_9F2A]]]\n';
const WORKERS_AI_PRIMARY_MODEL = '@cf/google/gemma-4-26b-a4b-it';
const WORKERS_AI_THAI_FALLBACK_MODEL = '@cf/aisingapore/gemma-sea-lion-v4-27b-it';

/**
 * Protects unambiguous IT, Dev, AI, Apple, and Security technical terms from being
 * translated literally into nonsensical Thai by rule-based / generic MT fallbacks
 * (e.g. "backdoor" -> "ประตูหลัง", "pull request" -> "คำขอดึง", "Rust" -> "สนิม").
 */
const TECH_PHRASES_INSENSITIVE = [
  'pull request',
  'merge request',
  'prompt injection',
  'zero-day',
  'zero day',
  'memory leak',
  'buffer overflow',
  'race condition',
  'open source',
  'open-source',
  'open weight',
  'open-weight',
  'closed source',
  'machine learning',
  'deep learning',
  'reinforcement learning',
  'context window',
  'fine-tuning',
  'fine tuning',
  'system prompt',
  'function calling',
  'tool calling',
  'vibe coding',
  'agentic ai',
  'supply chain attack',
  'dark mode',
  'light mode',
  'dynamic island',
  'always-on display',
  'apple silicon',
  'apple intelligence',
  'app store',
  'face id',
  'touch id',
  'iphone duo',
  'macbook pro',
  'macbook air',
  'mac studio',
  'mac mini',
  'ipad pro',
  'ipad air',
  'apple watch',
  'vision pro',
  'airpods pro',
  'airpods max',
  'claude code',
  'claude sonnet',
  'claude opus',
  'claude haiku',
  'github actions',
  'github copilot',
  'visual studio code',
  'vs code',
  'cloudflare workers',
  'workers ai',
  'edge computing',
  'web assembly',
  'service worker',
  'progressive web app',
  'single page application',
  'command line',
  'source code',
  'code review',
  'unit test',
  'end-to-end',
  'smart home',
  'mixed reality',
  'augmented reality',
  'virtual reality',
  'spatial computing',
  'solid-state',
  'neural engine',
  'ray tracing',
];

const TECH_TERMS_INSENSITIVE = [
  'backdoor',
  'ransomware',
  'malware',
  'spyware',
  'phishing',
  'rootkit',
  'botnet',
  'keylogger',
  'jailbreak',
  'sideloading',
  'sideload',
  'sandboxing',
  'sandbox',
  'kernel',
  'bootloader',
  'firmware',
  'middleware',
  'serverless',
  'microservices',
  'microservice',
  'kubernetes',
  'docker',
  'containers',
  'container',
  'virtualization',
  'hypervisor',
  'webhook',
  'webhooks',
  'endpoint',
  'endpoints',
  'payload',
  'codebase',
  'repository',
  'repositories',
  'monorepo',
  'changelog',
  'roadmap',
  'refactor',
  'refactoring',
  'deprecated',
  'deprecation',
  'compiler',
  'transpiler',
  'bundler',
  'linter',
  'formatter',
  'debugger',
  'profiler',
  'runtime',
  'benchmark',
  'benchmarks',
  'overclock',
  'overclocking',
  'latency',
  'throughput',
  'inference',
  'quantization',
  'embedding',
  'embeddings',
  'tokenizer',
  'tokenization',
  'hallucination',
  'hallucinations',
  'multimodal',
  'agentic',
  'chatbot',
  'chatbots',
  'typescript',
  'javascript',
  'webassembly',
  'graphql',
  'postgresql',
  'postgres',
  'sqlite',
  'mongodb',
  'redis',
  'nextjs',
  'next.js',
  'node.js',
  'nodejs',
  'tailwind',
  'webpack',
  'esbuild',
  'homebrew',
  'systemd',
  'anacron',
  'crontab',
  'openssl',
  'wireguard',
  'tailscale',
  'cloudflare',
  'vercel',
  'supabase',
  'firebase',
  'firestore',
  'bigquery',
  'xcode',
  'testflight',
  'swiftui',
  'airdrop',
  'carplay',
  'magsafe',
  'icloud',
  'imessage',
  'facetime',
  'macos',
  'ipados',
  'watchos',
  'visionos',
  'tvos',
  'ios',
  'android',
  'linux',
  'debian',
  'ubuntu',
  'fedora',
  'archlinux',
  'windows',
  'chromium',
  'webkit',
  'firefox',
  'safari',
  'oled',
  'microled',
  'miniled',
  'ltpo',
  'usb-c',
  'thunderbolt',
  'wi-fi',
  'bluetooth',
  'esim',
  'nvme',
  'ddr5',
  'lpddr5x',
  'pcie',
  'chatgpt',
  'openai',
  'anthropic',
  'deepmind',
  'deepseek',
  'perplexity',
  'midjourney',
  'huggingface',
  'langchain',
  'ollama',
  'vllm',
  'pytorch',
  'tensorflow',
  'cuda',
  'rocm',
  'vulkan',
  'webgpu',
  'webgl',
  'opengl',
  'directx',
  'github',
  'gitlab',
  'bitbucket',
  'stackoverflow',
  'hackernews',
  'subagent',
  'subagents',
  'worktree',
  'opml',
  'rss',
  'pwa',
  'spa',
  'ssr',
  'ssg',
  'cdn',
  'dns',
  'tls',
  'ssl',
  'ssh',
  'vpn',
  'http',
  'https',
  'grpc',
  'json',
  'yaml',
  'toml',
  'wasm',
  'html',
  'css',
  'sql',
  'nosql',
  'llm',
  'llms',
  'vlm',
  'rag',
  'mcp',
  'api',
  'apis',
  'sdk',
  'cli',
  'ide',
  'gpu',
  'gpus',
  'cpu',
  'cpus',
  'npu',
  'tpu',
  'soc',
  'ram',
  'ssd',
  'hdd',
  'ci/cd',
  'devops',
  'mlops',
  'saas',
  'paas',
  'iaas',
  'zero-trust',
  'oauth',
  'passkey',
  'passkeys',
  'webauthn',
  '2fa',
  'mfa',
  'sso',
];

// Terms that are ordinary English words when lowercase ("rust", "swift", "sonnet", "cursor", "branch", "react")
// so only protect them when capitalized as proper tech names or model/language names!
const TECH_PROPER_CASE_SENSITIVE = [
  'Rust',
  'Swift',
  'React',
  'Vue',
  'Svelte',
  'Angular',
  'SolidJS',
  'Astro',
  'Vite',
  'Bun',
  'Deno',
  'Python',
  'Ruby',
  'Kotlin',
  'Scala',
  'Elixir',
  'Zig',
  'Mojo',
  'Claude',
  'Sonnet',
  'Opus',
  'Haiku',
  'Gemini',
  'Gemma',
  'Llama',
  'Qwen',
  'Mistral',
  'Codex',
  'Copilot',
  'Cursor',
  'Windsurf',
  'Devin',
  'Sora',
  'Grok',
  'Nvidia',
  'NVIDIA',
  'Apple',
  'Google',
  'Meta',
  'Microsoft',
  'Amazon',
  'AWS',
  'Azure',
  'GCP',
  'Intel',
  'AMD',
  'Qualcomm',
  'Snapdragon',
  'TSMC',
  'ARM',
  'RISC-V',
  'Git',
  'Siri',
  'Finder',
  'Spotlight',
  'Shortcuts',
  'Metal',
  'CoreML',
  'Tensor',
  'Pixel',
  'Galaxy',
  'ThinkPad',
  'Steam',
  'Nintendo',
  'PlayStation',
  'Xbox',
];

function escapeRegExp(str: string): string {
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

// Inline code, CLI flags (--foo), version tags (v2.4.1), and Apple chip SKUs (M4 Pro / A19 Pro)
const TECHNICAL_TOKEN_REGEX =
  /(`[^`]{1,60}`|(?:^|\s)--[a-z0-9][a-z0-9-]{1,30}|\b(?:M[1-9]|A1[0-9]|A2[0-9])(?:\s+(?:Pro|Max|Ultra))?\b|\bv\d+\.\d+(?:\.\d+)?(?:-[a-z0-9.]+)?\b)/g;

function protectTechTerms(text: string): { protectedText: string; tokens: string[] } {
  const tokens: string[] = [];
  const stash = (match: string) => {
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

function restoreTechTerms(translated: string, tokens: string[]): string {
  if (tokens.length === 0) return translated;
  let out = translated.replace(/ZXQ\s*(\d+)\s*ZXQ/gi, (_m, rawIdx: string) => {
    const idx = Number(rawIdx);
    return Number.isInteger(idx) && idx >= 0 && idx < tokens.length ? tokens[idx] : _m;
  });
  // Clean up double spaces introduced around restored English tokens
  out = out.replace(/\s{2,}/g, ' ').trim();
  return out;
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function stripThinkingBlocks(raw: string): string {
  return raw
    .replace(/<thought>[\s\S]*?<\/thought>/gi, '')
    .replace(/<\|thought\|>[\s\S]*?<\|\/thought\|>/gi, '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();
}

function extractTranslatedStrings(raw: string, expectedLength: number): string[] | null {
  const cleaned = stripThinkingBlocks(raw)
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const validateArray = (arr: unknown): string[] | null => {
    if (
      Array.isArray(arr) &&
      arr.length === expectedLength &&
      arr.every((item) => typeof item === 'string')
    ) {
      return arr.map((item) => item.trim());
    }
    return null;
  };

  const tryParse = (candidate: string): string[] | null => {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      const directArr = validateArray(parsed);
      if (directArr) return directArr;
      if (parsed && typeof parsed === 'object' && 'translations' in parsed) {
        return validateArray((parsed as { translations?: unknown }).translations);
      }
    } catch {
      // Ignore parse error
    }
    return null;
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const objStart = cleaned.indexOf('{');
  const objEnd = cleaned.lastIndexOf('}');
  if (objStart >= 0 && objEnd > objStart) {
    const fromObj = tryParse(cleaned.slice(objStart, objEnd + 1));
    if (fromObj) return fromObj;
  }

  const arrStart = cleaned.indexOf('[');
  const arrEnd = cleaned.lastIndexOf(']');
  if (arrStart >= 0 && arrEnd > arrStart) {
    return tryParse(cleaned.slice(arrStart, arrEnd + 1));
  }
  return null;
}

function buildThaiTechSystemPrompt(count: number, mode: 'headlines' | 'article'): string {
  const styleHint =
    mode === 'headlines'
      ? 'Write crisp, natural Thai tech/business news headlines and summaries in the editorial style of Blognone, MacThai, and Brand Inside.'
      : 'Write fluent, accurate Thai editorial prose in the style of leading Thai tech and business journalism (like Blognone / The Standard).';

  return [
    'You are a senior Thai technology & business news editor translating English/foreign news into natural Thai.',
    styleHint,
    'CRITICAL TERMINOLOGY RULES:',
    '1. NEVER translate IT, software engineering, cybersecurity, AI, or hardware technical terms literally into awkward Thai.',
    '   Keep technical terms in English OR standard Thai tech loanwords (ทับศัพท์) as Thai tech readers actually use them:',
    '   - Examples to KEEP in English: backdoor (NOT ประตูหลัง), zero-day (NOT ศูนย์วัน), pull request / PR (NOT คำขอดึง), commit, branch (NOT กิ่ง), merge, fork, repo, kernel (NOT เมล็ด), container (NOT ภาชนะ), sandbox (NOT กระบะทราย), pipeline (NOT ท่อส่ง), framework (NOT กรอบงาน), runtime, compiler, middleware, serverless, webhook, endpoint, payload, memory leak, prompt injection, jailbreak, ransomware, malware, phishing, exploit, firmware, bootloader, sideloading, benchmark, latency, throughput, inference, fine-tuning, context window, token, agent, API, SDK, CLI, MCP, LLM, RAG, GPU, CPU, NPU, SoC, OLED, USB-C, dark mode, widget, plugin.',
    '   - Examples of standard Thai loanwords (ทับศัพท์) or English: patch → แพตช์/patch (NOT แผ่นแปะ), bug → บั๊ก (NOT แมลง), cache → แคช, cloud → คลาวด์ (NOT เมฆ), server → เซิร์ฟเวอร์, chip → ชิป (NOT มันฝรั่งทอด), open-source → โอเพ่นซอร์ส / open-source, startup → สตาร์ทอัพ.',
    '2. NEVER translate brand names, product names, programming languages, frameworks, or AI model names:',
    '   e.g., Apple, iPhone, MacBook, iOS, macOS, Android, Google, OpenAI, Anthropic, Claude, Sonnet (NOT โคลง), Opus, Haiku, Gemini, Gemma, ChatGPT, Cursor, Copilot, Rust (NOT สนิม), Swift (NOT รวดเร็ว), React (NOT ตอบสนอง), Go, Python, Docker, Kubernetes, Linux, Debian, Cloudflare.',
    '3. Keep version numbers, CLI flags, package names, and numbers exact.',
    `4. Return ONLY a JSON object of the form {"translations": [...]} with EXACTLY ${count} Thai strings matching the input order. No markdown fences or commentary.`,
  ].join('\n');
}

async function runWorkersAiModel(
  ai: Ai,
  model: string,
  texts: string[],
  targetLang: string,
  mode: 'headlines' | 'article',
  useStructuredThinkingOff: boolean,
): Promise<string[] | null> {
  const systemPrompt =
    targetLang === 'th'
      ? buildThaiTechSystemPrompt(texts.length, mode)
      : [
          `You are a senior technology news translator translating into ${targetLang}.`,
          'Preserve technical terms, product names, programming languages, and brand names naturally without literal mistranslation.',
          `Return ONLY a JSON object {"translations": [...]} with EXACTLY ${texts.length} strings in input order.`,
        ].join('\n');

  const payload: Record<string, unknown> = {
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: JSON.stringify({ items: texts }) },
    ],
    temperature: 0.15,
  };

  if (useStructuredThinkingOff) {
    payload.max_completion_tokens = mode === 'headlines' ? 1800 : 3400;
    payload.chat_template_kwargs = { enable_thinking: false };
    payload.response_format = {
      type: 'json_schema',
      json_schema: {
        name: 'thai_translations',
        schema: {
          type: 'object',
          properties: {
            translations: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['translations'],
        },
      },
    };
  } else {
    payload.max_tokens = mode === 'headlines' ? 1800 : 3400;
  }

  const rawResult = (await ai.run(
    model as Parameters<Ai['run']>[0],
    payload,
  )) as {
    response?: string;
    choices?: Array<{ message?: { content?: string } }>;
  };

  const outputText =
    typeof rawResult?.response === 'string'
      ? rawResult.response
      : rawResult?.choices?.[0]?.message?.content || '';

  if (!outputText) return null;
  return extractTranslatedStrings(outputText, texts.length);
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
  const pending: Array<{ index: number; raw: string; protectedText: string; tokens: string[] }> =
    [];

  for (let i = 0; i < texts.length; i++) {
    const raw = texts[i].trim();
    if (!raw) {
      results[i] = '';
    } else if (targetLang === 'th') {
      const { protectedText, tokens } = protectTechTerms(raw);
      pending.push({ index: i, raw, protectedText, tokens });
    } else {
      pending.push({ index: i, raw, protectedText: raw, tokens: [] });
    }
  }

  let cursor = 0;
  while (cursor < pending.length) {
    const batch: typeof pending = [];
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
          results[batch[j].index] = restoreTechTerms(parts[j].trim(), batch[j].tokens);
        }
        continue;
      }
    } catch {
      // Fallback to individual item requests below
    }

    for (const item of batch) {
      try {
        const translated = (await translateChunkGoogleGtx(item.protectedText, targetLang)).trim();
        results[item.index] = restoreTechTerms(translated, item.tokens);
      } catch {
        results[item.index] = item.raw;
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
        const hash = await sha256Hex(
          JSON.stringify({ v: TRANSLATE_CACHE_VERSION, texts, targetLang, mode }),
        );
        const cacheKeyUrl = new URL('/api/translate', url.origin);
        cacheKeyUrl.searchParams.set('h', hash);
        const cacheKey = new Request(cacheKeyUrl.toString(), { method: 'GET' });
        const cache = caches.default;

        const cached = await cache.match(cacheKey);
        if (cached) {
          return cached;
        }

        let translations: string[] | null = null;
        let provider: 'workers-ai' | 'workers-ai-sealion' | 'google-gtx' = 'workers-ai';

        // 1. Primary: Cloudflare Workers AI Gemma 4 (thinking disabled + JSON schema + Thai tech prompt)
        if (env.AI) {
          try {
            translations = await runWorkersAiModel(
              env.AI,
              WORKERS_AI_PRIMARY_MODEL,
              texts,
              targetLang,
              mode,
              true,
            );
          } catch {
            translations = null;
          }

          // 2. Secondary AI: SEA-LION v4 27B (Southeast Asian & Thai specialist on Cloudflare Workers AI)
          if (!translations && targetLang === 'th') {
            try {
              translations = await runWorkersAiModel(
                env.AI,
                WORKERS_AI_THAI_FALLBACK_MODEL,
                texts,
                targetLang,
                mode,
                false,
              );
              if (translations) provider = 'workers-ai-sealion';
            } catch {
              translations = null;
            }
          }
        }

        // 3. Automatic Fallback: Google Translate gtx protected by Tech Term Glossary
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

    if (url.pathname === '/api/jarvis/config' && request.method === 'GET') {
      const hasGeminiServerKey = Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 10);
      const hasOpenRouterServerKey = Boolean(
        env.OPENROUTER_API_KEY && env.OPENROUTER_API_KEY.trim().length > 10,
      );
      return jsonResponse({
        hasServerKey: hasGeminiServerKey || hasOpenRouterServerKey,
        hasGeminiServerKey,
        hasOpenRouterServerKey,
        model: 'gemini-3.8-flash-tts',
      });
    }

    if (url.pathname === '/api/jarvis/brief' && request.method === 'POST') {
      try {
        const body = (await request.json()) as {
          title?: unknown;
          content?: unknown;
          source?: unknown;
        };
        const title = String(body?.title ?? '').trim().slice(0, 300);
        const content = String(body?.content ?? '').trim().slice(0, 4000);
        const source = String(body?.source ?? 'DuoFeed').trim().slice(0, 80) || 'DuoFeed';

        if (!title && !content) {
          return jsonResponse({ error: 'ไม่มีเนื้อหาสำหรับสรุปเสียง' }, 400);
        }

        const hash = await sha256Hex(
          JSON.stringify({ v: 2, title, content: content.slice(0, 1800), source, lang: 'th' }),
        );
        const cacheKeyUrl = new URL('/api/jarvis/brief', url.origin);
        cacheKeyUrl.searchParams.set('h', hash);
        const cacheKey = new Request(cacheKeyUrl.toString(), { method: 'GET' });
        const cache = caches.default;

        const cached = await cache.match(cacheKey);
        if (cached) {
          return cached;
        }

        const extractScriptFromRaw = (raw: string): string | null => {
          const cleaned = stripThinkingBlocks(raw)
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/i, '')
            .trim();
          try {
            const parsed = JSON.parse(cleaned) as { script?: unknown };
            if (typeof parsed?.script === 'string' && parsed.script.trim().length > 20) {
              return parsed.script.trim();
            }
          } catch {
            const start = cleaned.indexOf('{');
            const end = cleaned.lastIndexOf('}');
            if (start >= 0 && end > start) {
              try {
                const parsed = JSON.parse(cleaned.slice(start, end + 1)) as { script?: unknown };
                if (typeof parsed?.script === 'string' && parsed.script.trim().length > 20) {
                  return parsed.script.trim();
                }
              } catch {
                // Fall through
              }
            }
          }
          if (cleaned.length > 25 && !cleaned.startsWith('{') && !cleaned.startsWith('[')) {
            return cleaned;
          }
          return null;
        };

        const cleanSpokenScript = (raw: string): string =>
          raw
            .replace(/[*_#`~>]/g, '')
            .replace(/https?:\/\/\S+/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 1100);

        const systemPrompt = [
          'คุณคือ J.A.R.V.I.S. ผู้ช่วย AI อัจฉริยะ สุขุม สุภาพ และเฉียบคม คอยสรุปรายงานข่าวเป็นภาษาไทยให้เจ้านาย ("ท่าน") ฟัง',
          'สรุปบทความนี้เป็นบทพูดรายงานข่าวภาษาไทยที่ฟังลื่นไหลเหมือนคนจริง ยาวประมาณ 3–5 ประโยค (อ่านออกเสียงราว 30–45 วินาที)',
          'เริ่มด้วยคำทักสั้นๆ ที่ระบุแหล่งข่าว เช่น "เรียนท่านครับ รายงานสรุปจาก [ชื่อแหล่งข่าว]..." สรุปแก่นสำคัญและผลกระทบให้ชัดเจน คงศัพท์เทคนิคไอทีมาตรฐานไว้ตามธรรมชาติแบบข่าวไอทีไทย (เช่น iPhone, AI, Apple, API, kernel, แพตช์) เว้นจังหวะวรรคให้พูดสบายหู และปิดท้ายสั้นๆ เช่น "จบการรายงานครับท่าน"',
          'เขียนเป็นประโยคพูดล้วนๆ ห้ามใช้สัญลักษณ์มาร์กดาวน์ ขีดหัวข้อ อีโมจิ หรือลิงก์ URL',
          'ตอบกลับเป็น JSON รูปแบบเดียวเท่านั้น: {"script": "..."}',
        ].join('\n');

        let script: string | null = null;
        let provider: 'workers-ai' | 'workers-ai-sealion' | 'fallback' = 'workers-ai';

        const userContent = `Source: ${source}\nTitle: ${title}\nArticle:\n${content}`;

        if (env.AI) {
          try {
            const rawResult = (await env.AI.run(
              WORKERS_AI_PRIMARY_MODEL as Parameters<Ai['run']>[0],
              {
                messages: [
                  { role: 'system', content: systemPrompt },
                  { role: 'user', content: userContent },
                ],
                max_completion_tokens: 520,
                temperature: 0.35,
                chat_template_kwargs: { enable_thinking: false },
                response_format: {
                  type: 'json_schema',
                  json_schema: {
                    name: 'jarvis_briefing',
                    schema: {
                      type: 'object',
                      properties: {
                        script: { type: 'string' },
                      },
                      required: ['script'],
                    },
                  },
                },
              } as Record<string, unknown>,
            )) as { response?: string; choices?: Array<{ message?: { content?: string } }> };
            const out =
              typeof rawResult?.response === 'string'
                ? rawResult.response
                : rawResult?.choices?.[0]?.message?.content || '';
            const extracted = out ? extractScriptFromRaw(out) : null;
            if (extracted) script = cleanSpokenScript(extracted);
          } catch {
            script = null;
          }

          if (!script) {
            try {
              const rawResult = (await env.AI.run(
                WORKERS_AI_THAI_FALLBACK_MODEL as Parameters<Ai['run']>[0],
                {
                  messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userContent },
                  ],
                  max_tokens: 520,
                  temperature: 0.35,
                } as Record<string, unknown>,
              )) as { response?: string; choices?: Array<{ message?: { content?: string } }> };
              const out =
                typeof rawResult?.response === 'string'
                  ? rawResult.response
                  : rawResult?.choices?.[0]?.message?.content || '';
              const extracted = out ? extractScriptFromRaw(out) : null;
              if (extracted) {
                script = cleanSpokenScript(extracted);
                provider = 'workers-ai-sealion';
              }
            } catch {
              script = null;
            }
          }
        }

        if (!script) {
          provider = 'fallback';
          const lead = content.split(/(?<=[.!?。])\s+/).slice(0, 3).join(' ').slice(0, 400);
          const hasThai = (title.match(/[\u0E00-\u0E7F]/g) || []).length > 4;
          if (hasThai) {
            script = cleanSpokenScript(
              `เรียนท่านครับ รายงานสรุปข่าวจาก ${source} เรื่อง ${title} ${lead} จบการรายงานครับท่าน`,
            );
          } else {
            const [tTitle, tLead] = await translateTextsGoogleGtx([title, lead], 'th');
            script = cleanSpokenScript(
              `เรียนท่านครับ รายงานสรุปข่าวจาก ${source} เรื่อง ${tTitle || title} ${
                tLead || ''
              } จบการรายงานครับท่าน`,
            );
          }
        }

        const res = jsonResponse({ script, provider }, 200, {
          'Cache-Control': `public, max-age=${TRANSLATE_CACHE_TTL_SECONDS}`,
        });
        ctx.waitUntil(cache.put(cacheKey, res.clone()));
        return res;
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'ไม่สามารถสร้างบทสรุปเสียงได้' },
          502,
        );
      }
    }

    if (url.pathname === '/api/jarvis/tts' && request.method === 'POST') {
      try {
        const body = (await request.json()) as {
          text?: unknown;
          voice?: unknown;
          style?: unknown;
          provider?: unknown;
        };
        const text = String(body?.text ?? '').trim().slice(0, 1400);
        const rawVoice = typeof body?.voice === 'string' ? body.voice.trim() : '';
        const voice = /^[A-Za-z0-9_.-]{2,128}$/.test(rawVoice) ? rawVoice : 'Charon';
        const rawStyle = typeof body?.style === 'string' ? body.style.trim().slice(0, 160) : '';
        const style =
          rawStyle ||
          'calm, polished, composed male AI assistant delivering a clear natural Thai news briefing';
        const providerMode: 'auto' | 'gemini' | 'openrouter' =
          body?.provider === 'gemini' || body?.provider === 'openrouter' ? body.provider : 'auto';

        if (!text) {
          return jsonResponse({ error: 'ไม่มีข้อความสำหรับสร้างเสียง' }, 400);
        }

        const headerGeminiKey = (request.headers.get('X-Gemini-Api-Key') || '').trim();
        const geminiKey = (env.GEMINI_API_KEY || '').trim() || headerGeminiKey;

        const headerOpenRouterKey = (request.headers.get('X-OpenRouter-Api-Key') || '').trim();
        const openRouterKey = (env.OPENROUTER_API_KEY || '').trim() || headerOpenRouterKey;

        const canUseGemini = Boolean(geminiKey) && providerMode !== 'openrouter';
        const canUseOpenRouter = Boolean(openRouterKey) && providerMode !== 'gemini';

        if (!canUseGemini && !canUseOpenRouter) {
          return jsonResponse({ needsApiKey: true }, 200);
        }

        const hash = await sha256Hex(
          JSON.stringify({ v: 4, providerMode, text, voice, style }),
        );
        const cacheKeyUrl = new URL('/api/jarvis/tts', url.origin);
        cacheKeyUrl.searchParams.set('h', hash);
        const cacheKey = new Request(cacheKeyUrl.toString(), { method: 'GET' });
        const cache = caches.default;

        const cached = await cache.match(cacheKey);
        if (cached) {
          return cached;
        }

        interface TtsAttemptResult {
          ok: boolean;
          bytes?: Uint8Array;
          contentType?: string;
          voiceHeader?: string;
          status?: number;
          error?: string;
        }

        const wrapPcmToWav = (rawBytes: Uint8Array, sampleRate = 24000): Uint8Array => {
          const numChannels = 1;
          const bitsPerSample = 16;
          const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
          const blockAlign = (numChannels * bitsPerSample) / 8;
          const wav = new Uint8Array(44 + rawBytes.byteLength);
          const view = new DataView(wav.buffer);
          const writeStr = (offset: number, s: string) => {
            for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
          };
          writeStr(0, 'RIFF');
          view.setUint32(4, 36 + rawBytes.byteLength, true);
          writeStr(8, 'WAVE');
          writeStr(12, 'fmt ');
          view.setUint32(16, 16, true);
          view.setUint16(20, 1, true);
          view.setUint16(22, numChannels, true);
          view.setUint32(24, sampleRate, true);
          view.setUint32(28, byteRate, true);
          view.setUint16(32, blockAlign, true);
          view.setUint16(34, bitsPerSample, true);
          writeStr(36, 'data');
          view.setUint32(40, rawBytes.byteLength, true);
          wav.set(rawBytes, 44);
          return wav;
        };

        const tryGemini = async (): Promise<TtsAttemptResult> => {
          const geminiRes = await fetch(
            'https://generativelanguage.googleapis.com/v1beta/interactions',
            {
              method: 'POST',
              headers: {
                'x-goog-api-key': geminiKey,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                model: 'gemini-3.8-flash-tts',
                input: [
                  {
                    type: 'user_input',
                    content: [
                      {
                        type: 'text',
                        text,
                        annotations: [{ type: 'speech_metadata', style }],
                      },
                    ],
                  },
                ],
                response_format: { type: 'audio', mime_type: 'audio/wav', sample_rate: 24000 },
                generation_config: { speech_config: [{ voice }] },
              }),
            },
          );

          if (!geminiRes.ok) {
            const errText = await geminiRes.text().catch(() => '');
            let detail = '';
            try {
              const parsed = JSON.parse(errText) as { error?: { message?: string } };
              detail = parsed?.error?.message || '';
            } catch {
              detail = errText.slice(0, 160);
            }
            if (geminiRes.status === 401 || geminiRes.status === 403) {
              return {
                ok: false,
                status: 401,
                error: 'Gemini API Key ไม่ถูกต้องหรือไม่มีสิทธิ์เรียกใช้งาน',
              };
            }
            if (geminiRes.status === 429) {
              return {
                ok: false,
                status: 429,
                error:
                  'โควตา Gemini TTS ฟรีช่วงนี้เต็ม — แนะนำใส่ OpenRouter API Key ฟรีในตั้งค่าเพื่อสลับอัตโนมัติ',
              };
            }
            return {
              ok: false,
              status: 502,
              error: `Gemini TTS สร้างเสียงไม่สำเร็จ (HTTP ${geminiRes.status})${detail ? `: ${detail.slice(0, 100)}` : ''}`,
            };
          }

          interface GeminiContentPart {
            type?: string;
            data?: string;
            mime_type?: string;
          }
          interface GeminiInteractionResponse {
            steps?: Array<{ type?: string; content?: GeminiContentPart[] }>;
            outputs?: GeminiContentPart[];
            output_audio?: { data?: string; mime_type?: string };
          }

          const payload = (await geminiRes.json()) as GeminiInteractionResponse;
          let audioB64 = '';
          let mimeType = 'audio/wav';

          if (Array.isArray(payload.steps)) {
            for (let i = payload.steps.length - 1; i >= 0; i--) {
              const step = payload.steps[i];
              if (step?.type !== 'model_output' || !Array.isArray(step.content)) continue;
              for (let j = step.content.length - 1; j >= 0; j--) {
                const part = step.content[j];
                if (part?.type === 'audio' && typeof part.data === 'string' && part.data.length > 64) {
                  audioB64 = part.data;
                  if (typeof part.mime_type === 'string' && part.mime_type) mimeType = part.mime_type;
                  break;
                }
              }
              if (audioB64) break;
            }
          }
          if (!audioB64 && Array.isArray(payload.outputs)) {
            const hit = [...payload.outputs]
              .reverse()
              .find((p) => p?.type === 'audio' && typeof p.data === 'string' && p.data.length > 64);
            if (hit?.data) {
              audioB64 = hit.data;
              if (hit.mime_type) mimeType = hit.mime_type;
            }
          }
          if (!audioB64 && typeof payload.output_audio?.data === 'string') {
            audioB64 = payload.output_audio.data;
            if (payload.output_audio.mime_type) mimeType = payload.output_audio.mime_type;
          }

          if (!audioB64) {
            return { ok: false, status: 502, error: 'Gemini TTS ไม่ได้ส่งไฟล์เสียงกลับมา' };
          }

          const cleanB64 = audioB64.replace(/\s+/g, '');
          const binary = atob(cleanB64);
          const rawBytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) rawBytes[i] = binary.charCodeAt(i);

          const isRiffWav =
            rawBytes.byteLength >= 12 &&
            rawBytes[0] === 0x52 &&
            rawBytes[1] === 0x49 &&
            rawBytes[2] === 0x46 &&
            rawBytes[3] === 0x46;

          const outBytes =
            !isRiffWav && (mimeType.includes('l16') || mimeType.includes('pcm') || mimeType === 'audio/wav')
              ? wrapPcmToWav(rawBytes, 24000)
              : rawBytes;

          return {
            ok: true,
            bytes: outBytes,
            contentType: mimeType.startsWith('audio/wav') || isRiffWav ? 'audio/wav' : mimeType,
            voiceHeader: `gemini-3.8-flash-tts:${voice}`,
          };
        };

        const tryOpenRouterFree = async (): Promise<TtsAttemptResult> => {
          const freeModels = ['fish-audio/s3-pro:free', 'fish-audio/s2.1-pro:free'];
          let lastStatus = 502;
          let lastError = 'OpenRouter Free TTS ไม่สามารถสร้างเสียงได้ในขณะนี้';

          for (const modelId of freeModels) {
            try {
              const orRes = await fetch('https://openrouter.ai/api/v1/audio/speech', {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${openRouterKey}`,
                  'Content-Type': 'application/json',
                  'HTTP-Referer': 'https://duofeed.app',
                  'X-Title': 'DuoFeed',
                },
                body: JSON.stringify({
                  model: modelId,
                  input: text,
                  response_format: 'mp3',
                }),
              });

              const ct = orRes.headers.get('content-type') || '';
              if (orRes.ok && (ct.includes('audio/') || ct.includes('octet-stream'))) {
                const rawBuf = new Uint8Array(await orRes.arrayBuffer());
                if (rawBuf.byteLength > 256) {
                  const isPcm = ct.includes('pcm') || ct.includes('l16');
                  const finalBytes = isPcm ? wrapPcmToWav(rawBuf, 24000) : rawBuf;
                  return {
                    ok: true,
                    bytes: finalBytes,
                    contentType: isPcm ? 'audio/wav' : ct.includes('audio/') ? ct : 'audio/mpeg',
                    voiceHeader: `openrouter:${modelId}`,
                  };
                }
              }

              lastStatus = orRes.status;
              const errText = await orRes.text().catch(() => '');
              let detail = '';
              try {
                const parsed = JSON.parse(errText) as { error?: { message?: string } };
                detail = parsed?.error?.message || '';
              } catch {
                detail = errText.slice(0, 140);
              }
              if (orRes.status === 401 || orRes.status === 403) {
                return {
                  ok: false,
                  status: 401,
                  error: 'OpenRouter API Key ไม่ถูกต้อง (ตรวจสอบที่ openrouter.ai/keys)',
                };
              }
              if (orRes.status === 429) {
                lastError = 'โควตา OpenRouter ฟรีเต็มชั่วคราว (ฟรี 50 ครั้ง/วัน) กรุณาลองใหม่ภายหลัง';
                continue;
              }
              lastError = `OpenRouter TTS ไม่สำเร็จ (HTTP ${orRes.status})${detail ? `: ${detail.slice(0, 100)}` : ''}`;
            } catch (err) {
              lastError = err instanceof Error ? err.message : lastError;
            }
          }

          return { ok: false, status: lastStatus, error: lastError };
        };

        let result: TtsAttemptResult = { ok: false, status: 502, error: 'ไม่สามารถสังเคราะห์เสียงได้' };

        if (providerMode === 'openrouter') {
          result = await tryOpenRouterFree();
        } else if (providerMode === 'gemini') {
          result = await tryGemini();
        } else {
          // Auto mode: prefer Gemini when key exists, and seamlessly fail over to OpenRouter Free on 429/error
          if (canUseGemini) {
            result = await tryGemini();
          }
          if (!result.ok && canUseOpenRouter) {
            result = await tryOpenRouterFree();
          }
        }

        if (!result.ok || !result.bytes) {
          return jsonResponse(
            { error: result.error || 'ไม่สามารถสังเคราะห์เสียง AI ได้ในขณะนี้' },
            result.status || 502,
          );
        }

        const outRes = new Response(result.bytes, {
          status: 200,
          headers: {
            'Content-Type': result.contentType || 'audio/mpeg',
            'Cache-Control': `public, max-age=${TRANSLATE_CACHE_TTL_SECONDS}`,
            'X-Jarvis-Voice': result.voiceHeader || 'jarvis-ai',
            ...CORS_HEADERS,
          },
        });
        ctx.waitUntil(cache.put(cacheKey, outRes.clone()));
        return outRes;
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'เชื่อมต่อบริการเสียง AI ไม่สำเร็จ' },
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
