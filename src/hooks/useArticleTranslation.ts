import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  needsThaiTranslation,
  type TranslatedArticleBundle,
  translateArticleToThai,
} from '../core/translateClient';
import type { Article, TranslationDisplayMode } from '../core/types';

export type ArticleTranslationView = 'original' | 'thai' | 'bilingual';

export interface ArticleTranslationController {
  isForeign: boolean;
  viewMode: ArticleTranslationView;
  isTranslating: boolean;
  error: string | null;
  bundle: TranslatedArticleBundle | null;
  selectViewMode: (next: ArticleTranslationView) => void;
  cycleViewMode: () => void;
}

/**
 * Manages on-demand full-article Thai / Bilingual translation with in-memory
 * per-article bundle caching and safe AbortController cancellation.
 */
export function useArticleTranslation(
  article: Article | null,
  preferredStyle: TranslationDisplayMode,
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
  const bundle = articleId ? (bundlesById[articleId] ?? null) : null;
  const viewMode: ArticleTranslationView = articleId
    ? (modeById[articleId] ?? 'original')
    : 'original';
  const isTranslating = Boolean(articleId && loadingId === articleId);
  const error = articleId ? (errorById[articleId] ?? null) : null;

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

      // Already translated for this article -> instant switch!
      if (bundlesById[article.id]) {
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
    [article, bundlesById],
  );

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
    selectViewMode,
    cycleViewMode,
  };
}
