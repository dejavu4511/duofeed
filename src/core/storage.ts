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
  READ_IDS: 'duofeed:read-ids:v1',
  SAVED_IDS: 'duofeed:saved-ids:v1',
  READER_SETTINGS: 'duofeed:reader-settings:v1',
  CACHED_ARTICLES: 'duofeed:cached-articles:v2',
  TRANSLATIONS: 'duofeed:translations:v1',
} as const;

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  fontSize: 17,
  fontFamily: 'sans',
  paper: 'default',
  density: 'magazine',
  themeStyle: 'editorial',
  layoutMode: 'feedly',
  photoStyle: 'halftone',
  autoMarkReadOnScroll: true,
  menuSide: 'auto',
  sideRail: true,
  autoTranslateHeadlines: true,
  translationStyle: 'thai',
  appIcon: 'editorial',
};

export function loadReaderSettings(): ReaderSettings {
  const stored = storage.get<Partial<ReaderSettings>>(STORAGE_KEYS.READER_SETTINGS, {});
  const merged: ReaderSettings = { ...DEFAULT_READER_SETTINGS, ...stored };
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
