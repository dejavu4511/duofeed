import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArticleReaderPane } from './components/ArticleReaderPane';
import { DuoSideRail } from './components/DuoSideRail';
import { FeedListPane } from './components/FeedListPane';
import { FeedManagerDialog } from './components/FeedManagerDialog';
import { NewspaperView } from './components/NewspaperView';
import { SettingsDialog } from './components/SettingsDialog';
import { type ActiveSelection, SidebarContent } from './components/SidebarContent';
import { STARTER_FEEDS } from './core/defaultFeeds';
import { fetchFeedsBatch } from './core/feedClient';
import {
  loadReaderSettings,
  loadStoredFeeds,
  moveFolderInOrder,
  sortFoldersByOrder,
  STORAGE_KEYS,
  storage,
} from './core/storage';
import type { Article, FeedSource, ReaderSettings, SmartFilter } from './core/types';
import { useArticleTranslation } from './hooks/useArticleTranslation';
import { useAutoTranslateHeadlines } from './hooks/useAutoTranslateHeadlines';
import { useDuoPosture } from './hooks/useDuoPosture';
import { useJarvisBriefing } from './hooks/useJarvisBriefing';
import { useTheme } from './hooks/useTheme';
import { applyAppIcon } from './utils/appIcon';

export function App() {
  const { theme, setTheme, systemDark } = useTheme();

  const [feeds, setFeeds] = useState<FeedSource[]>(() => loadStoredFeeds(STARTER_FEEDS));
  const [deletedFeeds, setDeletedFeeds] = useState<FeedSource[]>(() =>
    storage.get<FeedSource[]>(STORAGE_KEYS.DELETED_FEEDS, []),
  );
  const [folderOrder, setFolderOrder] = useState<string[]>(() =>
    storage.get<string[]>(STORAGE_KEYS.FOLDER_ORDER, []),
  );
  const [undoFeed, setUndoFeed] = useState<FeedSource | null>(null);
  const [articles, setArticles] = useState<Article[]>(() =>
    storage.get<Article[]>(STORAGE_KEYS.CACHED_ARTICLES, []),
  );
  const [readIds, setReadIds] = useState<Set<string>>(
    () => new Set(storage.get<string[]>(STORAGE_KEYS.READ_IDS, [])),
  );
  const [savedIds, setSavedIds] = useState<Set<string>>(
    () => new Set(storage.get<string[]>(STORAGE_KEYS.SAVED_IDS, [])),
  );
  const [readerSettings, setReaderSettings] = useState<ReaderSettings>(() =>
    loadReaderSettings(),
  );

  const [selection, setSelection] = useState<ActiveSelection>({ kind: 'unread' });
  const [smartFilter, setSmartFilter] = useState<SmartFilter>('unread');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);
  const [paperStoryId, setPaperStoryId] = useState<string | null>(null);
  const [compactView, setCompactView] = useState<'list' | 'reader'>('list');
  // Keep items marked read during the current session visible in Unread filter to avoid scroll jumps
  const [sessionAutoReadIds, setSessionAutoReadIds] = useState<Set<string>>(() => new Set());

  const [isLoading, setIsLoading] = useState(false);
  const [failedFeeds, setFailedFeeds] = useState<Record<string, string>>({});
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  const [isAddFeedOpen, setIsAddFeedOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsFocusSection, setSettingsFocusSection] = useState<'jarvis' | null>(null);

  const drawerRef = useRef<HTMLDialogElement>(null);
  const undoTimerRef = useRef<number | null>(null);
  const duoEnv = useDuoPosture();

  // Persist user data via swappable storage adapter
  useEffect(() => {
    storage.set(STORAGE_KEYS.FEEDS, feeds);
  }, [feeds]);

  useEffect(() => {
    storage.set(STORAGE_KEYS.DELETED_FEEDS, deletedFeeds);
  }, [deletedFeeds]);

  useEffect(() => {
    storage.set(STORAGE_KEYS.FOLDER_ORDER, folderOrder);
  }, [folderOrder]);

  const orderedFolders = useMemo(
    () => sortFoldersByOrder(feeds, folderOrder),
    [feeds, folderOrder],
  );

  const handleMoveFolder = useCallback(
    (folder: string, direction: 'up' | 'down') => {
      setFolderOrder((prev) =>
        moveFolderInOrder(sortFoldersByOrder(feeds, prev), folder, direction),
      );
    },
    [feeds],
  );

  useEffect(() => {
    storage.set(STORAGE_KEYS.READ_IDS, Array.from(readIds));
  }, [readIds]);

  useEffect(() => {
    storage.set(STORAGE_KEYS.SAVED_IDS, Array.from(savedIds));
  }, [savedIds]);

  useEffect(() => {
    storage.set(STORAGE_KEYS.READER_SETTINGS, readerSettings);
  }, [readerSettings]);

  useEffect(() => {
    applyAppIcon(readerSettings.appIcon);
  }, [readerSettings.appIcon]);

  const toFailedMap = (errors: Array<{ feedId: string; message: string }>) => {
    const map: Record<string, string> = {};
    for (const err of errors) {
      map[err.feedId] = err.message;
    }
    return map;
  };

  const mergeBatchArticles = (
    prevArticles: Article[],
    nextArticles: Article[],
    targetFeeds: FeedSource[],
    failedMap: Record<string, string>,
  ): Article[] => {
    const activeIds = new Set(targetFeeds.map((f) => f.id));
    const keptFromFailed = prevArticles.filter(
      (a) => activeIds.has(a.feedId) && Boolean(failedMap[a.feedId]),
    );
    const merged = [...nextArticles, ...keptFromFailed];
    merged.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    return merged;
  };

  const loadAllFeeds = useCallback(
    async (targetFeeds: FeedSource[], fresh = false) => {
      setIsLoading(true);
      setSessionAutoReadIds(new Set());
      try {
        const result = await fetchFeedsBatch(targetFeeds, fresh);
        const failedMap = toFailedMap(result.errors);
        setFailedFeeds(failedMap);
        setArticles((prev) => {
          const merged = mergeBatchArticles(prev, result.articles, targetFeeds, failedMap);
          storage.set(STORAGE_KEYS.CACHED_ARTICLES, merged.slice(0, 120));
          return merged;
        });
        setLastUpdatedAt(new Date().toISOString());

        if (Object.keys(result.updatedFavicons).length > 0) {
          setFeeds((prev) =>
            prev.map((f) =>
              result.updatedFavicons[f.id]
                ? { ...f, favicon: result.updatedFavicons[f.id] }
                : f,
            ),
          );
        }
      } catch {
        const fallback: Record<string, string> = {};
        for (const f of targetFeeds) fallback[f.id] = 'ไม่สามารถเชื่อมต่อได้';
        setFailedFeeds(fallback);
      } finally {
        setIsLoading(false);
      }
    },
    [],
  );

  // Initial feed load & reload when subscription list changes
  const feedUrlSignature = useMemo(
    () => feeds.map((f) => f.feedUrl).join('|'),
    [feeds],
  );

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const result = await fetchFeedsBatch(feeds, false);
        if (cancelled) return;
        const failedMap = toFailedMap(result.errors);
        setFailedFeeds(failedMap);
        setArticles((prev) => {
          const merged = mergeBatchArticles(prev, result.articles, feeds, failedMap);
          storage.set(STORAGE_KEYS.CACHED_ARTICLES, merged.slice(0, 120));
          return merged;
        });
        setLastUpdatedAt(new Date().toISOString());

        if (Object.keys(result.updatedFavicons).length > 0) {
          setFeeds((prev) =>
            prev.map((f) =>
              result.updatedFavicons[f.id]
                ? { ...f, favicon: result.updatedFavicons[f.id] }
                : f,
            ),
          );
        }
      } catch {
        if (!cancelled) {
          const fallback: Record<string, string> = {};
          for (const f of feeds) fallback[f.id] = 'ไม่สามารถเชื่อมต่อได้';
          setFailedFeeds(fallback);
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedUrlSignature]);

  const isNewspaperLayout = readerSettings.layoutMode === 'newspaper';
  const showDrawerDialog = duoEnv.mode !== 'desktop' || isNewspaperLayout;

  // Drawer backdrop click-outside handling
  useEffect(() => {
    const dialog = drawerRef.current;
    if (!dialog) return;
    const onPointerClick = (e: MouseEvent) => {
      if (e.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (e.clientX > rect.right || e.clientX < rect.left) {
        dialog.close();
      }
    };
    dialog.addEventListener('click', onPointerClick);
    return () => dialog.removeEventListener('click', onPointerClick);
  }, [showDrawerDialog]);

  const openDrawer = () => {
    const dialog = drawerRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  };

  const closeDrawer = () => {
    const dialog = drawerRef.current;
    if (dialog && dialog.open) dialog.close();
  };

  // Unread counters
  const { totalUnread, savedCount, unreadByFeed, unreadByFolder } = useMemo(() => {
    let unread = 0;
    let saved = 0;
    const byFeed: Record<string, number> = {};
    const byFolder: Record<string, number> = {};

    for (const art of articles) {
      if (savedIds.has(art.id)) saved += 1;
      if (!readIds.has(art.id)) {
        unread += 1;
        byFeed[art.feedId] = (byFeed[art.feedId] || 0) + 1;
        byFolder[art.folder] = (byFolder[art.folder] || 0) + 1;
      }
    }
    return {
      totalUnread: unread,
      savedCount: saved,
      unreadByFeed: byFeed,
      unreadByFolder: byFolder,
    };
  }, [articles, readIds, savedIds]);

  // Filtered articles for the active sidebar selection + filter tab + search
  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return articles.filter((art) => {
      const isHiddenAsRead = readIds.has(art.id) && !sessionAutoReadIds.has(art.id);
      if (selection.kind === 'unread' && smartFilter !== 'all' && isHiddenAsRead) return false;
      if (selection.kind === 'saved' && !savedIds.has(art.id)) return false;
      if (selection.kind === 'folder' && art.folder !== selection.folder) return false;
      if (selection.kind === 'feed' && art.feedId !== selection.feedId) return false;

      if (selection.kind !== 'saved') {
        if (smartFilter === 'unread' && isHiddenAsRead) return false;
        if (smartFilter === 'saved' && !savedIds.has(art.id)) return false;
      }

      if (!isNewspaperLayout && q) {
        const hay = `${art.title} ${art.summary} ${art.feedTitle} ${art.author}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    articles,
    isNewspaperLayout,
    selection,
    smartFilter,
    searchQuery,
    readIds,
    savedIds,
    sessionAutoReadIds,
  ]);

  const activeArticle = useMemo(() => {
    if (selectedArticleId) {
      const found =
        filteredArticles.find((a) => a.id === selectedArticleId) ||
        articles.find((a) => a.id === selectedArticleId);
      if (found) return found;
    }
    if (duoEnv.mode !== 'compact' && filteredArticles.length > 0) {
      return filteredArticles[0];
    }
    return null;
  }, [articles, duoEnv.mode, filteredArticles, selectedArticleId]);

  const activePaperStory = useMemo(() => {
    if (!paperStoryId) return null;
    return (
      filteredArticles.find((a) => a.id === paperStoryId) ||
      articles.find((a) => a.id === paperStoryId) ||
      null
    );
  }, [articles, filteredArticles, paperStoryId]);

  const activeIndex = useMemo(
    () =>
      activeArticle
        ? filteredArticles.findIndex((a) => a.id === activeArticle.id)
        : -1,
    [activeArticle, filteredArticles],
  );

  const handleSelectArticle = useCallback(
    (article: Article) => {
      setSelectedArticleId(article.id);
      setReadIds((prev) => {
        if (prev.has(article.id)) return prev;
        const next = new Set(prev);
        next.add(article.id);
        return next;
      });
      setSessionAutoReadIds((prev) => {
        if (prev.has(article.id)) return prev;
        const next = new Set(prev);
        next.add(article.id);
        return next;
      });
      if (duoEnv.mode === 'compact') {
        setCompactView('reader');
      }
    },
    [duoEnv.mode],
  );

  const handleSelectPaperStory = useCallback((article: Article) => {
    setPaperStoryId(article.id);
    setSelectedArticleId(article.id);
    setReadIds((prev) => {
      if (prev.has(article.id)) return prev;
      const next = new Set(prev);
      next.add(article.id);
      return next;
    });
    setSessionAutoReadIds((prev) => {
      if (prev.has(article.id)) return prev;
      const next = new Set(prev);
      next.add(article.id);
      return next;
    });
  }, []);

  const handleMarkReadBatch = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setReadIds((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const id of ids) {
        if (!next.has(id)) {
          next.add(id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setSessionAutoReadIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      return next;
    });
  }, []);

  const handleToggleRead = useCallback((articleId: string) => {
    setReadIds((prev) => {
      const next = new Set(prev);
      if (next.has(articleId)) next.delete(articleId);
      else next.add(articleId);
      return next;
    });
  }, []);

  const handleToggleSave = useCallback((articleId: string) => {
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (next.has(articleId)) next.delete(articleId);
      else next.add(articleId);
      return next;
    });
  }, []);

  const handleMarkAllRead = useCallback(() => {
    setSessionAutoReadIds(new Set());
    setReadIds((prev) => {
      const next = new Set(prev);
      for (const art of filteredArticles) next.add(art.id);
      return next;
    });
  }, [filteredArticles]);

  const handleSelectSidebar = useCallback((next: ActiveSelection) => {
    setSelection(next);
    setSessionAutoReadIds(new Set());
    if (next.kind === 'all') setSmartFilter('all');
    else if (next.kind === 'saved') setSmartFilter('saved');
    else setSmartFilter('unread');
    setCompactView('list');
    setPaperStoryId(null);
  }, []);

  const handleAddFeeds = useCallback((newFeeds: FeedSource[]) => {
    setFeeds((prev) => {
      const existing = new Set(prev.map((f) => f.feedUrl.toLowerCase().replace(/\/+$/, '')));
      const additions = newFeeds.filter(
        (f) => !existing.has(f.feedUrl.toLowerCase().replace(/\/+$/, '')),
      );
      return [...prev, ...additions];
    });
  }, []);

  const handleReplaceFeeds = useCallback((updatedFeeds: FeedSource[]) => {
    setFeeds(updatedFeeds);
    const folderById = new Map(updatedFeeds.map((f) => [f.id, f.folder]));
    setArticles((prev) =>
      prev.map((art) => {
        const nextFolder = folderById.get(art.feedId);
        return nextFolder && nextFolder !== art.folder ? { ...art, folder: nextFolder } : art;
      }),
    );
  }, []);

  const handleRemoveFeed = useCallback(
    (feedId: string) => {
      const target = feeds.find((f) => f.id === feedId);
      setFeeds((prev) => prev.filter((f) => f.id !== feedId));
      setArticles((prev) => prev.filter((a) => a.feedId !== feedId));
      setFailedFeeds((prev) => {
        if (!(feedId in prev)) return prev;
        const next = { ...prev };
        delete next[feedId];
        return next;
      });
      if (target) {
        setDeletedFeeds((prev) => {
          const url = target.feedUrl.toLowerCase().replace(/\/+$/, '');
          const filtered = prev.filter((f) => f.feedUrl.toLowerCase().replace(/\/+$/, '') !== url);
          return [target, ...filtered].slice(0, 30);
        });
        setUndoFeed(target);
        if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
        undoTimerRef.current = window.setTimeout(() => {
          setUndoFeed(null);
          undoTimerRef.current = null;
        }, 6000);
      }
      if (selection.kind === 'feed' && selection.feedId === feedId) {
        setSelection({ kind: 'unread' });
      }
    },
    [feeds, selection],
  );

  const restorableFeeds = useMemo(() => {
    const activeUrls = new Set(feeds.map((f) => f.feedUrl.toLowerCase().replace(/\/+$/, '')));
    const combined: FeedSource[] = [];
    const seen = new Set<string>();
    for (const candidate of [...deletedFeeds, ...STARTER_FEEDS]) {
      const key = candidate.feedUrl.toLowerCase().replace(/\/+$/, '');
      if (activeUrls.has(key) || seen.has(key)) continue;
      seen.add(key);
      combined.push(candidate);
    }
    return combined;
  }, [deletedFeeds, feeds]);

  const handleRestoreFeeds = useCallback(() => {
    if (restorableFeeds.length === 0) return;
    setFeeds((prev) => {
      const existing = new Set(prev.map((f) => f.feedUrl.toLowerCase().replace(/\/+$/, '')));
      const additions = restorableFeeds.filter(
        (f) => !existing.has(f.feedUrl.toLowerCase().replace(/\/+$/, '')),
      );
      return [...prev, ...additions];
    });
    setDeletedFeeds([]);
    setUndoFeed(null);
  }, [restorableFeeds]);

  const handleUndoDelete = useCallback(() => {
    if (!undoFeed) return;
    const feedToRestore = undoFeed;
    setFeeds((prev) => {
      const existing = new Set(prev.map((f) => f.feedUrl.toLowerCase().replace(/\/+$/, '')));
      const key = feedToRestore.feedUrl.toLowerCase().replace(/\/+$/, '');
      return existing.has(key) ? prev : [...prev, feedToRestore];
    });
    setDeletedFeeds((prev) =>
      prev.filter(
        (f) =>
          f.feedUrl.toLowerCase().replace(/\/+$/, '') !==
          feedToRestore.feedUrl.toLowerCase().replace(/\/+$/, ''),
      ),
    );
    setUndoFeed(null);
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  }, [undoFeed]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    };
  }, []);

  const handleUpdateReaderSettings = useCallback((patch: Partial<ReaderSettings>) => {
    setReaderSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  // Feedly & Newspaper keyboard shortcuts (j/k next/prev, s save, v open original, r refresh, Escape close paper story)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (isAddFeedOpen || isSettingsOpen) return;

      const currentStory = isNewspaperLayout ? activePaperStory : activeArticle;

      if (e.key === 'Escape' && isNewspaperLayout && paperStoryId) {
        setPaperStoryId(null);
      } else if (e.key === 'Escape' && !isNewspaperLayout && duoEnv.mode === 'compact' && compactView === 'reader') {
        setCompactView('list');
      } else if (e.key === 'j' && filteredArticles.length > 0) {
        const curIdx = currentStory
          ? filteredArticles.findIndex((a) => a.id === currentStory.id)
          : -1;
        const nextIdx = Math.min(filteredArticles.length - 1, curIdx + 1);
        if (isNewspaperLayout) handleSelectPaperStory(filteredArticles[nextIdx]);
        else handleSelectArticle(filteredArticles[nextIdx]);
      } else if (e.key === 'k' && filteredArticles.length > 0) {
        const curIdx = currentStory
          ? filteredArticles.findIndex((a) => a.id === currentStory.id)
          : 0;
        const prevIdx = Math.max(0, curIdx - 1);
        if (isNewspaperLayout) handleSelectPaperStory(filteredArticles[prevIdx]);
        else handleSelectArticle(filteredArticles[prevIdx]);
      } else if (e.key === 's' && currentStory) {
        handleToggleSave(currentStory.id);
      } else if (e.key === 'v' && currentStory) {
        window.open(currentStory.link, '_blank', 'noopener,noreferrer');
      } else if (e.key === 'r' && !e.metaKey && !e.ctrlKey) {
        void loadAllFeeds(feeds, true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeArticle,
    activePaperStory,
    compactView,
    duoEnv.mode,
    feeds,
    filteredArticles,
    handleSelectArticle,
    handleSelectPaperStory,
    handleToggleSave,
    isAddFeedOpen,
    isNewspaperLayout,
    isSettingsOpen,
    loadAllFeeds,
    paperStoryId,
  ]);

  const currentHeading = useMemo(() => {
    switch (selection.kind) {
      case 'all':
        return 'ข่าวทั้งหมด';
      case 'unread':
        return 'ยังไม่ได้อ่าน';
      case 'saved':
        return 'บันทึกไว้อ่านทีหลัง';
      case 'folder':
        return selection.folder;
      case 'feed':
        return feeds.find((f) => f.id === selection.feedId)?.title || 'ฟีดข่าว';
    }
  }, [feeds, selection]);

  const showReaderOverlay = duoEnv.mode === 'compact' && compactView === 'reader';
  const showInlineReader = duoEnv.mode !== 'compact';
  const hasVisibleHinge = duoEnv.horizontalSegments >= 2;
  const effectiveThemeStyle = isNewspaperLayout ? 'newspaper' : readerSettings.themeStyle;
  const hasSideRail = readerSettings.sideRail && duoEnv.sideRailEdge !== null;
  const effectiveMenuSide: 'left' | 'right' =
    readerSettings.menuSide === 'auto'
      ? duoEnv.sideRailEdge ?? (duoEnv.mode === 'compact' ? 'right' : 'left')
      : readerSettings.menuSide;
  const scrollResetKey = `${selection.kind}:${
    'folder' in selection ? selection.folder : 'feedId' in selection ? selection.feedId : ''
  }:${smartFilter}:${readerSettings.layoutMode}`;

  // Sync active theme palette & browser theme-color to <html> so iPhone Duo edges & top chrome blend seamlessly
  useEffect(() => {
    document.documentElement.dataset.themeStyle = effectiveThemeStyle;
    document.documentElement.dataset.paperEdition = readerSettings.newspaperTheme;

    const isDarkActive = theme === 'dark' || (theme === 'system' && systemDark);
    let themeColor = isDarkActive ? '#191c21' : '#ffffff';
    if (effectiveThemeStyle === 'newspaper') {
      const editionColors: Record<typeof readerSettings.newspaperTheme, [string, string]> = {
        classic: ['#f4efe4', '#171614'],
        emerald: ['#007e3a', '#065f46'],
        crimson: ['#9e162a', '#6b1523'],
        navy: ['#123e82', '#173366'],
        magenta: ['#c2185b', '#831843'],
        orange: ['#f47521', '#9a3412'],
      };
      const pair = editionColors[readerSettings.newspaperTheme] ?? editionColors.classic;
      themeColor = isDarkActive ? pair[1] : pair[0];
    }

    const meta = document.getElementById('theme-color-meta') as HTMLMetaElement | null;
    if (meta) {
      meta.content = themeColor;
    }
  }, [effectiveThemeStyle, readerSettings.newspaperTheme, systemDark, theme]);

  const isCompactReaderOpen = isNewspaperLayout
    ? duoEnv.mode === 'compact' && Boolean(activePaperStory)
    : showReaderOverlay;

  const railArticle = isNewspaperLayout ? activePaperStory : activeArticle;
  const railArticleIndex = railArticle
    ? filteredArticles.findIndex((a) => a.id === railArticle.id)
    : -1;

  const { translatedMap: translatedHeadlines, isTranslating: isTranslatingHeadlines } =
    useAutoTranslateHeadlines(filteredArticles, readerSettings.autoTranslateHeadlines);

  const activeArticleTranslation = useArticleTranslation(
    railArticle,
    readerSettings.translationStyle,
    readerSettings.autoTranslateHeadlines,
    railArticle ? translatedHeadlines[railArticle.id] : undefined,
  );

  const jarvisBriefing = useJarvisBriefing(railArticle, () => {
    setSettingsFocusSection('jarvis');
    setIsSettingsOpen(true);
  });

  const desktopSidebar =
    duoEnv.mode === 'desktop' ? (
      <aside className="sidebar-pane" aria-label="แถบนำทางฟีดข่าว">
        <SidebarContent
          feeds={feeds}
          orderedFolders={orderedFolders}
          selection={selection}
          onSelect={handleSelectSidebar}
          totalUnread={totalUnread}
          savedCount={savedCount}
          unreadByFeed={unreadByFeed}
          unreadByFolder={unreadByFolder}
          failedFeeds={failedFeeds}
          restorableCount={restorableFeeds.length}
          onRetryFailed={() => void loadAllFeeds(feeds, true)}
          onRestoreFeeds={handleRestoreFeeds}
          onMoveFolder={handleMoveFolder}
          onOpenAddFeed={() => setIsAddFeedOpen(true)}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onRemoveFeed={handleRemoveFeed}
        />
      </aside>
    ) : null;

  return (
    <div
      className="app-stage"
      data-theme-style={effectiveThemeStyle}
      data-paper-edition={readerSettings.newspaperTheme}
      data-side-rail={hasSideRail ? duoEnv.sideRailEdge : 'none'}
    >
      <div className="device-frame">
        {isNewspaperLayout ? (
          <NewspaperView
            feeds={feeds}
            orderedFolders={orderedFolders}
            articles={filteredArticles}
            selection={selection}
            smartFilter={smartFilter}
            onChangeFilter={(next) => {
              setSessionAutoReadIds(new Set());
              setSmartFilter(next);
              if (next === 'all' && selection.kind === 'unread') {
                setSelection({ kind: 'all' });
              } else if (next === 'unread' && selection.kind === 'all') {
                setSelection({ kind: 'unread' });
              }
            }}
            onSelectSection={handleSelectSidebar}
            selectedArticle={activePaperStory}
            onSelectArticle={handleSelectPaperStory}
            onCloseArticle={() => setPaperStoryId(null)}
            readIds={readIds}
            savedIds={savedIds}
            savedCount={savedCount}
            onToggleSave={handleToggleSave}
            onToggleRead={handleToggleRead}
            onMarkReadBatch={handleMarkReadBatch}
            scrollResetKey={scrollResetKey}
            readerSettings={readerSettings}
            onUpdateSettings={handleUpdateReaderSettings}
            translatedHeadlines={translatedHeadlines}
            storyTranslation={activeArticleTranslation}
            jarvis={jarvisBriefing}
            duoEnv={duoEnv}
            menuSide={effectiveMenuSide}
            hasSideRail={hasSideRail}
            isLoading={isLoading}
            onOpenDrawer={openDrawer}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onOpenAddFeed={() => setIsAddFeedOpen(true)}
            onRefresh={() => void loadAllFeeds(feeds, true)}
          />
        ) : (
          <div
            className="duofeed-shell"
            data-layout={duoEnv.mode}
            data-hinge={hasVisibleHinge}
            data-menu-side={effectiveMenuSide}
          >
            {effectiveMenuSide === 'left' && desktopSidebar}

            <FeedListPane
              heading={currentHeading}
              articles={filteredArticles}
              selectedArticleId={activeArticle?.id ?? null}
              readIds={readIds}
              savedIds={savedIds}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              smartFilter={smartFilter}
              onSmartFilterChange={(next) => {
                setSessionAutoReadIds(new Set());
                setSmartFilter(next);
              }}
              density={readerSettings.density}
              onToggleDensity={() =>
                handleUpdateReaderSettings({
                  density: readerSettings.density === 'magazine' ? 'compact' : 'magazine',
                })
              }
              autoMarkReadOnScroll={
                readerSettings.autoMarkReadOnScroll && !showReaderOverlay
              }
              onToggleAutoMarkReadOnScroll={() =>
                handleUpdateReaderSettings({
                  autoMarkReadOnScroll: !readerSettings.autoMarkReadOnScroll,
                })
              }
              autoTranslateHeadlines={readerSettings.autoTranslateHeadlines}
              onToggleAutoTranslateHeadlines={() =>
                handleUpdateReaderSettings({
                  autoTranslateHeadlines: !readerSettings.autoTranslateHeadlines,
                })
              }
              translatedHeadlines={translatedHeadlines}
              isTranslatingHeadlines={isTranslatingHeadlines}
              onMarkReadBatch={handleMarkReadBatch}
              scrollResetKey={scrollResetKey}
              isLoading={isLoading}
              lastUpdatedAt={lastUpdatedAt}
              duoEnv={duoEnv}
              showMenuButton={duoEnv.mode !== 'desktop'}
              menuSide={effectiveMenuSide}
              hasSideRail={hasSideRail}
              onOpenDrawer={openDrawer}
              onSwitchToNewspaper={() => {
                setPaperStoryId(null);
                setSessionAutoReadIds(new Set());
                handleUpdateReaderSettings({
                  layoutMode: 'newspaper',
                  themeStyle: 'newspaper',
                });
              }}
              onRefresh={() => void loadAllFeeds(feeds, true)}
              onMarkAllRead={handleMarkAllRead}
              onSelectArticle={handleSelectArticle}
            />

            {duoEnv.mode === 'dual-pane' && (
              <div className="duo-hinge-gutter" aria-hidden="true">
                {hasVisibleHinge && <span className="duo-hinge-pill">HINGE</span>}
              </div>
            )}

            {showInlineReader && (
              <ArticleReaderPane
                article={activeArticle}
                isRead={activeArticle ? readIds.has(activeArticle.id) : false}
                isSaved={activeArticle ? savedIds.has(activeArticle.id) : false}
                isCompact={false}
                hasSideRail={hasSideRail}
                hasPrev={activeIndex > 0}
                hasNext={activeIndex >= 0 && activeIndex < filteredArticles.length - 1}
                prevArticleTitle={
                  activeIndex > 0
                    ? translatedHeadlines[filteredArticles[activeIndex - 1].id]?.title ||
                      filteredArticles[activeIndex - 1].title
                    : null
                }
                nextArticleTitle={
                  activeIndex >= 0 && activeIndex < filteredArticles.length - 1
                    ? translatedHeadlines[filteredArticles[activeIndex + 1].id]?.title ||
                      filteredArticles[activeIndex + 1].title
                    : null
                }
                settings={readerSettings}
                translation={activeArticleTranslation}
                jarvis={jarvisBriefing}
                onBack={() => setCompactView('list')}
                onPrev={() => {
                  if (activeIndex > 0) handleSelectArticle(filteredArticles[activeIndex - 1]);
                }}
                onNext={() => {
                  if (activeIndex >= 0 && activeIndex < filteredArticles.length - 1) {
                    handleSelectArticle(filteredArticles[activeIndex + 1]);
                  }
                }}
                onToggleRead={() => {
                  if (activeArticle) handleToggleRead(activeArticle.id);
                }}
                onToggleSave={() => {
                  if (activeArticle) handleToggleSave(activeArticle.id);
                }}
                onUpdateSettings={handleUpdateReaderSettings}
              />
            )}

            {effectiveMenuSide === 'right' && desktopSidebar}

            {showReaderOverlay && (
              <div className="pushed-sheet-backdrop" role="presentation">
                <ArticleReaderPane
                  article={activeArticle}
                  isRead={activeArticle ? readIds.has(activeArticle.id) : false}
                  isSaved={activeArticle ? savedIds.has(activeArticle.id) : false}
                  isCompact={true}
                  hasSideRail={hasSideRail}
                  hasPrev={activeIndex > 0}
                  hasNext={activeIndex >= 0 && activeIndex < filteredArticles.length - 1}
                  prevArticleTitle={
                    activeIndex > 0
                      ? translatedHeadlines[filteredArticles[activeIndex - 1].id]?.title ||
                        filteredArticles[activeIndex - 1].title
                      : null
                  }
                  nextArticleTitle={
                    activeIndex >= 0 && activeIndex < filteredArticles.length - 1
                      ? translatedHeadlines[filteredArticles[activeIndex + 1].id]?.title ||
                        filteredArticles[activeIndex + 1].title
                      : null
                  }
                  settings={readerSettings}
                  translation={activeArticleTranslation}
                  jarvis={jarvisBriefing}
                  onBack={() => setCompactView('list')}
                  onPrev={() => {
                    if (activeIndex > 0) handleSelectArticle(filteredArticles[activeIndex - 1]);
                  }}
                  onNext={() => {
                    if (activeIndex >= 0 && activeIndex < filteredArticles.length - 1) {
                      handleSelectArticle(filteredArticles[activeIndex + 1]);
                    }
                  }}
                  onToggleRead={() => {
                    if (activeArticle) handleToggleRead(activeArticle.id);
                  }}
                  onToggleSave={() => {
                    if (activeArticle) handleToggleSave(activeArticle.id);
                  }}
                  onUpdateSettings={handleUpdateReaderSettings}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Native-feeling iPhone Duo Vertical Side Rail tucked cleanly beneath the Wi-Fi/status icons */}
      {hasSideRail && duoEnv.sideRailEdge && (
        <DuoSideRail
          edge={duoEnv.sideRailEdge}
          widthPx={duoEnv.sideRailWidth}
          topInsetPx={duoEnv.sideRailTopInset}
          layoutMode={readerSettings.layoutMode}
          density={readerSettings.density}
          photoStyle={readerSettings.photoStyle}
          autoMarkReadOnScroll={readerSettings.autoMarkReadOnScroll}
          isLoading={isLoading}
          isReaderOpen={isCompactReaderOpen}
          showInlineArticleNav={showInlineReader && !isNewspaperLayout && Boolean(activeArticle)}
          hasPrev={railArticleIndex > 0}
          hasNext={railArticleIndex >= 0 && railArticleIndex < filteredArticles.length - 1}
          isCurrentSaved={railArticle ? savedIds.has(railArticle.id) : false}
          isCurrentRead={railArticle ? readIds.has(railArticle.id) : false}
          currentArticleLink={railArticle?.link ?? null}
          canTranslate={activeArticleTranslation.isForeign}
          translationMode={activeArticleTranslation.viewMode}
          isTranslating={activeArticleTranslation.isTranslating}
          onCycleTranslate={activeArticleTranslation.cycleViewMode}
          isJarvisActive={jarvisBriefing.isOpen && jarvisBriefing.status === 'playing'}
          isJarvisLoading={
            jarvisBriefing.status === 'briefing' || jarvisBriefing.status === 'synthesizing'
          }
          onTriggerJarvis={() =>
            jarvisBriefing.isOpen
              ? jarvisBriefing.togglePlayPause()
              : jarvisBriefing.startBriefing()
          }
          onOpenDrawer={openDrawer}
          onToggleLayout={() => {
            if (isNewspaperLayout) {
              handleUpdateReaderSettings({ layoutMode: 'feedly' });
            } else {
              setPaperStoryId(null);
              setSessionAutoReadIds(new Set());
              handleUpdateReaderSettings({
                layoutMode: 'newspaper',
                themeStyle: 'newspaper',
              });
            }
          }}
          onToggleScrollRead={() =>
            handleUpdateReaderSettings({
              autoMarkReadOnScroll: !readerSettings.autoMarkReadOnScroll,
            })
          }
          onToggleDensity={() =>
            handleUpdateReaderSettings({
              density: readerSettings.density === 'magazine' ? 'compact' : 'magazine',
            })
          }
          onTogglePhotoStyle={() =>
            handleUpdateReaderSettings({
              photoStyle: readerSettings.photoStyle === 'halftone' ? 'color' : 'halftone',
            })
          }
          onMarkAllRead={handleMarkAllRead}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onRefresh={() => void loadAllFeeds(feeds, true)}
          onCloseReader={() => {
            if (isNewspaperLayout) setPaperStoryId(null);
            else setCompactView('list');
          }}
          onPrevArticle={() => {
            if (railArticleIndex > 0) {
              const prev = filteredArticles[railArticleIndex - 1];
              if (isNewspaperLayout) handleSelectPaperStory(prev);
              else handleSelectArticle(prev);
            }
          }}
          onNextArticle={() => {
            if (railArticleIndex >= 0 && railArticleIndex < filteredArticles.length - 1) {
              const next = filteredArticles[railArticleIndex + 1];
              if (isNewspaperLayout) handleSelectPaperStory(next);
              else handleSelectArticle(next);
            }
          }}
          onToggleSave={() => {
            if (railArticle) handleToggleSave(railArticle.id);
          }}
          onToggleRead={() => {
            if (railArticle) handleToggleRead(railArticle.id);
          }}
        />
      )}

      {/* Native <dialog> Navigation Drawer for iPhone Duo, Mobile, and Newspaper Mode */}
      {showDrawerDialog && (
        <dialog
          ref={drawerRef}
          id="drawer-sidebar"
          className="drawer-dialog"
          data-side={effectiveMenuSide}
          aria-label="เมนูฟีดและหมวดหมู่ข่าว"
        >
          <SidebarContent
            feeds={feeds}
            orderedFolders={orderedFolders}
            selection={selection}
            onSelect={handleSelectSidebar}
            totalUnread={totalUnread}
            savedCount={savedCount}
            unreadByFeed={unreadByFeed}
            unreadByFolder={unreadByFolder}
            failedFeeds={failedFeeds}
            restorableCount={restorableFeeds.length}
            onRetryFailed={() => void loadAllFeeds(feeds, true)}
            onRestoreFeeds={handleRestoreFeeds}
            onMoveFolder={handleMoveFolder}
            onOpenAddFeed={() => setIsAddFeedOpen(true)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onRemoveFeed={handleRemoveFeed}
            onCloseDrawer={closeDrawer}
            idPrefix={isNewspaperLayout ? 'drawer-' : ''}
          />
        </dialog>
      )}

      {undoFeed && (
        <div className="undo-toast" role="status" aria-live="polite">
          <span className="undo-toast-text">ลบ &ldquo;{undoFeed.title}&rdquo; แล้ว</span>
          <button
            type="button"
            className="undo-toast-btn"
            id="btn-undo-delete-feed"
            onClick={handleUndoDelete}
          >
            เลิกทำ
          </button>
        </div>
      )}

      <FeedManagerDialog
        open={isAddFeedOpen}
        feeds={feeds}
        orderedFolders={orderedFolders}
        onClose={() => setIsAddFeedOpen(false)}
        onAddFeeds={handleAddFeeds}
        onReplaceFeeds={handleReplaceFeeds}
        onMoveFolder={handleMoveFolder}
      />

      <SettingsDialog
        open={isSettingsOpen}
        focusSection={settingsFocusSection}
        theme={theme}
        systemDark={systemDark}
        readerSettings={readerSettings}
        onChangeTheme={setTheme}
        onUpdateReaderSettings={handleUpdateReaderSettings}
        onClose={() => {
          setIsSettingsOpen(false);
          setSettingsFocusSection(null);
        }}
      />
    </div>
  );
}

export default App;
