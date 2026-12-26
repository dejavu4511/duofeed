import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getCachedThai,
  needsThaiTranslation,
  translateTextsToThai,
} from '../core/translateClient';
import type { Article } from '../core/types';

export interface TranslatedHeadline {
  title: string;
  summary: string;
}

const MAX_AUTO_TRANSLATE_ITEMS = 32;
const BATCH_ARTICLE_SIZE = 6;

/**
 * Progressively translates foreign-language article headlines and summaries
 * in the active view using cached entries first, then small background batches.
 * Thai-language articles are skipped automatically.
 */
export function useAutoTranslateHeadlines(
  articles: Article[],
  enabled: boolean,
): {
  translatedMap: Record<string, TranslatedHeadline>;
  isTranslating: boolean;
} {
  const [liveMap, setLiveMap] = useState<Record<string, TranslatedHeadline>>({});
  const [isTranslating, setIsTranslating] = useState(false);
  const inFlightIdsRef = useRef<Set<string>>(new Set());

  // Build deterministic signature of top foreign articles so we only re-run when visible list changes
  const candidates = useMemo(() => {
    if (!enabled) return [];
    return articles
      .filter((a) => needsThaiTranslation(a.title) || needsThaiTranslation(a.summary))
      .slice(0, MAX_AUTO_TRANSLATE_ITEMS);
  }, [articles, enabled]);

  const candidateSig = useMemo(
    () => candidates.map((a) => a.id).join('|'),
    [candidates],
  );

  // Combine instant synchronous localStorage cache hits with live fetched results
  const translatedMap = useMemo(() => {
    if (!enabled) return {};
    const merged: Record<string, TranslatedHeadline> = { ...liveMap };
    for (const art of candidates) {
      if (merged[art.id]) continue;
      const cachedTitle = needsThaiTranslation(art.title)
        ? getCachedThai(art.title)
        : art.title;
      const cachedSummary = needsThaiTranslation(art.summary)
        ? getCachedThai(art.summary)
        : art.summary;
      if (cachedTitle) {
        merged[art.id] = {
          title: cachedTitle,
          summary: cachedSummary || art.summary,
        };
      }
    }
    return merged;
  }, [candidates, enabled, liveMap]);

  useEffect(() => {
    if (!enabled || candidates.length === 0) return;

    const missing = candidates.filter((art) => {
      if (inFlightIdsRef.current.has(art.id)) return false;
      const titleHit = !needsThaiTranslation(art.title) || Boolean(getCachedThai(art.title));
      const summaryHit =
        !needsThaiTranslation(art.summary) || Boolean(getCachedThai(art.summary));
      return !titleHit || !summaryHit;
    });

    if (missing.length === 0) return;

    const controller = new AbortController();
    let cancelled = false;

    const run = async () => {
      setIsTranslating(true);
      for (const art of missing) inFlightIdsRef.current.add(art.id);

      try {
        for (let i = 0; i < missing.length; i += BATCH_ARTICLE_SIZE) {
          if (cancelled) break;
          const chunk = missing.slice(i, i + BATCH_ARTICLE_SIZE);
          const payloadTexts: string[] = [];
          for (const art of chunk) {
            payloadTexts.push(art.title);
            payloadTexts.push(art.summary);
          }

          try {
            const { translations } = await translateTextsToThai(
              payloadTexts,
              'headlines',
              controller.signal,
            );
            if (cancelled) break;

            setLiveMap((prev) => {
              const next = { ...prev };
              for (let j = 0; j < chunk.length; j++) {
                const art = chunk[j];
                const translatedTitle = translations[j * 2] || art.title;
                const translatedSummary = translations[j * 2 + 1] || art.summary;
                next[art.id] = {
                  title: translatedTitle,
                  summary: translatedSummary,
                };
              }
              return next;
            });
          } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') break;
            // Stop remaining batches on upstream outage rather than spamming
            break;
          }
        }
      } finally {
        for (const art of missing) inFlightIdsRef.current.delete(art.id);
        if (!cancelled) setIsTranslating(false);
      }
    };

    void run();

    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidateSig, enabled]);

  return { translatedMap, isTranslating };
}
