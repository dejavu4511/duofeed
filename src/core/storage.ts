import type { FeedSource, ReaderSettings } from './types';

export interface StorageAdapter {
  get<T>(key: string, fallback: T): T;
  set<T>(key: string, value: T): void;
  remove(key: string): void;
}

/**
 * Default web storage adapter.
 * When migrating to Capacitor iOS or React Native, swap this implementation
 * with @capacitor/preferences, SQLite, or AsyncStorage without touching UI/core logic.
 */
export const storage: StorageAdapter = {
  get<T>(key: string, fallback: T): T {
    try {
      const raw = globalThis.localStorage?.getItem(key);
      if (raw == null) return fallback;
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  },
  set<T>(key: string, value: T): void {
    try {
      globalThis.localStorage?.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore quota / privacy mode errors gracefully
    }
  },
  remove(key: string): void {
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      // Ignore
    }
  },
};

export const STORAGE_KEYS = {
  FEEDS: 'duofeed:feeds:v2',
  DELETED_FEEDS: 'duofeed:deleted-feeds:v1',
  FOLDER_ORDER: 'duofeed:folder-order:v1',
  READ_IDS: 'duofeed:read-ids:v1',
  SAVED_IDS: 'duofeed:saved-ids:v1',
  READER_SETTINGS: 'duofeed:reader-settings:v1',
  CACHED_ARTICLES: 'duofeed:cached-articles:v2',
  TRANSLATIONS: 'duofeed:translations:v2',
} as const;

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  fontSize: 17,
  fontFamily: 'sans',
  paper: 'default',
  density: 'magazine',
  themeStyle: 'editorial',
  newspaperTheme: 'classic',
  layoutMode: 'feedly',
  photoStyle: 'halftone',
  autoMarkReadOnScroll: true,
  menuSide: 'auto',
  sideRail: true,
  autoTranslateHeadlines: true,
  translationStyle: 'thai',
  appIcon: 'editorial',
};

const LEGACY_PAPER_THEME_MAP: Record<string, ReaderSettings['newspaperTheme']> = {
  thairath: 'emerald',
  matichon: 'crimson',
  khaosod: 'navy',
  dailynews: 'magenta',
};

const VALID_PAPER_THEMES = new Set<ReaderSettings['newspaperTheme']>([
  'classic',
  'emerald',
  'crimson',
  'navy',
  'magenta',
  'orange',
]);

export function loadReaderSettings(): ReaderSettings {
  const stored = storage.get<Partial<ReaderSettings>>(STORAGE_KEYS.READER_SETTINGS, {});
  const merged: ReaderSettings = { ...DEFAULT_READER_SETTINGS, ...stored };
  const rawTheme = String(merged.newspaperTheme ?? 'classic');
  if (rawTheme in LEGACY_PAPER_THEME_MAP) {
    merged.newspaperTheme = LEGACY_PAPER_THEME_MAP[rawTheme];
  } else if (!VALID_PAPER_THEMES.has(merged.newspaperTheme)) {
    merged.newspaperTheme = 'classic';
  }
  try {
    const directIcon = globalThis.localStorage?.getItem('duofeed:app-icon');
    if (directIcon === 'editorial' || directIcon === 'modern' || directIcon === 'newsprint') {
      merged.appIcon = directIcon;
    }
  } catch {
    // Ignore storage access errors
  }
  return merged;
}

export function loadStoredFeeds(starter: FeedSource[]): FeedSource[] {
  const stored = storage.get<FeedSource[] | null>(STORAGE_KEYS.FEEDS, null);
  return stored && stored.length > 0 ? stored : starter;
}

export function sortFoldersByOrder(feeds: FeedSource[], folderOrder: string[]): string[] {
  const unique = Array.from(new Set(feeds.map((f) => f.folder || 'ทั่วไป')));
  if (folderOrder.length === 0) return unique;
  const rank = new Map<string, number>();
  folderOrder.forEach((name, idx) => rank.set(name, idx));
  return unique.sort((a, b) => {
    const ra = rank.has(a) ? rank.get(a)! : Number.MAX_SAFE_INTEGER;
    const rb = rank.has(b) ? rank.get(b)! : Number.MAX_SAFE_INTEGER;
    if (ra !== rb) return ra - rb;
    return 0;
  });
}

export function moveFolderInOrder(
  orderedFolders: string[],
  folder: string,
  direction: 'up' | 'down',
): string[] {
  const idx = orderedFolders.indexOf(folder);
  if (idx === -1) return orderedFolders;
  const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= orderedFolders.length) return orderedFolders;
  const next = [...orderedFolders];
  [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
  return next;
}
