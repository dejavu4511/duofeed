import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  inspectCachedArticleTranslation,
  needsThaiTranslation,
  type TranslatedArticleBundle,
  translateArticleToThai,
} from '../core/translateClient';
import type { Article, TranslationDisplayMode } from '../core/types';
import type { TranslatedHeadline } from './useAutoTranslateHeadlines';

export type ArticleTranslationView = 'original' | 'thai' | 'bilingual';

export interface ArticleTranslationController {
  isForeign: boolean;
  viewMode: ArticleTranslationView;
  isTranslating: boolean;
  error: string | null;
  bundle: TranslatedArticleBundle | null;
  /** Ready-to-render headline (uses full translation, or already-cached Thai headline, or original) */
  displayTitle: string;
  /** Ready-to-render HTML (uses full translation, or partial cached Thai paragraphs, or original) */
  activeHtml: string;
  /** Already-translated Thai summary from list view when body hasn't been fully translated yet */
  cachedSummaryPreview: string | null;
  /** True when showing cached Thai headline/summary/partial blocks before full-article translation */
  hasPartialCachedView: boolean;
  /** Number of remaining untranslated paragraphs if user taps "แปลส่วนที่เหลือ" */
  remainingBlocks: number;
  selectViewMode: (next: ArticleTranslationView) => void;
  translateRemaining: () => void;
  cycleViewMode: () => void;
}

/**
 * Manages full-article Thai / Bilingual translation while immediately reusing any
 * headline, summary, or paragraphs already cached locally from the feed list —
 * so opening an article never flashes back to untranslated English and never
 * pays to re-translate already-cached text.
 */
export function useArticleTranslation(
  article: Article | null,
  preferredStyle: TranslationDisplayMode,
  autoTranslateHeadlines: boolean,
  translatedHeadline?: TranslatedHeadline,
): ArticleTranslationController {
  const [bundlesById, setBundlesById] = useState<Record<string, TranslatedArticleBundle>>({});
  const [modeById, setModeById] = useState<Record<string, ArticleTranslationView>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [errorById, setErrorById] = useState<Record<string, string>>({});
  const abortRef = useRef<AbortController | null>(null);

  const isForeign = useMemo(() => {
    if (!article) return false;
    return needsThaiTranslation(article.title) || needsThaiTranslation(article.summary);
  }, [article]);

  const articleId = article?.id ?? '';

  const cachedInspection = useMemo(() => {
    if (!article || !isForeign) return null;
    return inspectCachedArticleTranslation(article.title, article.summary, article.contentHtml);
    // Re-evaluate if translatedHeadline updates when list auto-translate completes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [article, isForeign, translatedHeadline?.title, translatedHeadline?.summary]);

  const bundle = articleId
    ? (bundlesById[articleId] ?? cachedInspection?.completeBundle ?? null)
    : null;

  const hasExplicitMode = Boolean(articleId && articleId in modeById);
  const explicitMode = articleId ? modeById[articleId] : undefined;

  // If the entire article is already in local cache and auto-translate is enabled,
  // display it in the user's preferred Thai/Bilingual style immediately with zero API calls.
  const viewMode: ArticleTranslationView = !articleId
    ? 'original'
    : hasExplicitMode
      ? explicitMode!
      : autoTranslateHeadlines && cachedInspection?.completeBundle
        ? preferredStyle
        : 'original';

  const isTranslating = Boolean(articleId && loadingId === articleId);
  const error = articleId ? (errorById[articleId] ?? null) : null;

  const cachedTitle = cachedInspection?.cachedTitle || translatedHeadline?.title || null;
  const cachedSummary = cachedInspection?.cachedSummary || translatedHeadline?.summary || null;

  // When the user hasn't explicitly switched to "ต้นฉบับ", reuse any already-cached
  // Thai headline, summary, or cached paragraphs right away.
  const allowCachedPreview =
    Boolean(article) &&
    isForeign &&
    autoTranslateHeadlines &&
    !hasExplicitMode &&
    !bundle &&
    !isTranslating;

  const hasPartialCachedView = Boolean(
    allowCachedPreview &&
      (cachedTitle || cachedSummary || cachedInspection?.partialThaiHtml),
  );

  const displayTitle = !article
    ? ''
    : viewMode !== 'original' && bundle
      ? bundle.translatedTitle
      : allowCachedPreview && cachedTitle
        ? cachedTitle
        : article.title;

  const activeHtml = !article
    ? ''
    : viewMode === 'thai' && bundle
      ? bundle.translatedHtml
      : viewMode === 'bilingual' && bundle
        ? bundle.bilingualHtml
        : allowCachedPreview && cachedInspection?.partialThaiHtml
          ? cachedInspection.partialThaiHtml
          : article.contentHtml;

  const cachedSummaryPreview =
    allowCachedPreview &&
    cachedSummary &&
    cachedSummary !== article?.summary &&
    (cachedInspection?.translatedBlockCount ?? 0) === 0
      ? cachedSummary
      : null;

  const remainingBlocks =
    allowCachedPreview && cachedInspection
      ? cachedInspection.remainingBlockCount
      : 0;

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, [articleId]);

  const selectViewMode = useCallback(
    (next: ArticleTranslationView) => {
      if (!article) return;

      if (next === 'original') {
        abortRef.current?.abort();
        setLoadingId((cur) => (cur === article.id ? null : cur));
        setModeById((prev) => ({ ...prev, [article.id]: 'original' }));
        return;
      }

      // Already translated (in-memory or fully cached locally) -> instant switch!
      const existingBundle = bundlesById[article.id] ?? cachedInspection?.completeBundle;
      if (existingBundle) {
        if (!bundlesById[article.id]) {
          setBundlesById((prev) => ({ ...prev, [article.id]: existingBundle }));
        }
        setModeById((prev) => ({ ...prev, [article.id]: next }));
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoadingId(article.id);
      setErrorById((prev) => {
        if (!(article.id in prev)) return prev;
        const copy = { ...prev };
        delete copy[article.id];
        return copy;
      });
      setModeById((prev) => ({ ...prev, [article.id]: next }));

      void translateArticleToThai(article.title, article.contentHtml, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return;
          setBundlesById((prev) => ({ ...prev, [article.id]: result }));
          setLoadingId((cur) => (cur === article.id ? null : cur));
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          setLoadingId((cur) => (cur === article.id ? null : cur));
          setModeById((prev) => ({ ...prev, [article.id]: 'original' }));
          setErrorById((prev) => ({
            ...prev,
            [article.id]:
              err instanceof Error ? err.message : 'ไม่สามารถแปลบทความนี้ได้ในขณะนี้',
          }));
        });
    },
    [article, bundlesById, cachedInspection?.completeBundle],
  );

  const translateRemaining = useCallback(() => {
    if (!article || !isForeign) return;
    selectViewMode(preferredStyle);
  }, [article, isForeign, preferredStyle, selectViewMode]);

  const cycleViewMode = useCallback(() => {
    if (!article || !isForeign) return;
    const secondary: ArticleTranslationView =
      preferredStyle === 'bilingual' ? 'thai' : 'bilingual';
    if (viewMode === 'original') {
      selectViewMode(preferredStyle);
    } else if (viewMode === preferredStyle) {
      selectViewMode(secondary);
    } else {
      selectViewMode('original');
    }
  }, [article, isForeign, preferredStyle, selectViewMode, viewMode]);

  return {
    isForeign,
    viewMode,
    isTranslating,
    error,
    bundle,
    displayTitle,
    activeHtml,
    cachedSummaryPreview,
    hasPartialCachedView,
    remainingBlocks,
    selectViewMode,
    translateRemaining,
    cycleViewMode,
  };
}
