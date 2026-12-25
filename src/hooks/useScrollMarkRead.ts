import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';

interface UseScrollMarkReadOptions {
  containerRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  readIds: Set<string>;
  onMarkRead: (ids: string[]) => void;
  resetKey: string;
  itemSelector?: string;
  /** Extra px below container top edge before an item counts as scrolled past */
  thresholdPx?: number;
}

/**
 * Feedly-style "mark as read on scroll" hook with tab-switch safety:
 * 1. Resets scroll position cleanly to the top whenever `resetKey` (section/folder/filter) changes,
 *    preventing inherited scroll offsets from falsely marking unseen top stories as read.
 * 2. Suppresses auto-marking briefly during tab/layout transitions.
 * 3. Only marks an article when it was actually seen in the viewport OR genuinely crossed
 *    from below `prevScrollTop` to above the top edge during an active downward scroll.
 */
export function useScrollMarkRead({
  containerRef,
  enabled,
  readIds,
  onMarkRead,
  resetKey,
  itemSelector = '[data-article-id]',
  thresholdPx = 12,
}: UseScrollMarkReadOptions) {
  const readIdsRef = useRef(readIds);
  const onMarkReadRef = useRef(onMarkRead);
  const lastScrollTopRef = useRef(0);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const suppressUntilRef = useRef(0);

  useEffect(() => {
    readIdsRef.current = readIds;
  }, [readIds]);

  useEffect(() => {
    onMarkReadRef.current = onMarkRead;
  }, [onMarkRead]);

  // Reset scroll to top before paint whenever switching tabs, sections, folders, or filters
  useLayoutEffect(() => {
    const container = containerRef.current;
    seenIdsRef.current.clear();
    lastScrollTopRef.current = 0;
    suppressUntilRef.current = performance.now() + 260;

    if (!container) return;

    container.scrollTop = 0;

    const rafId = window.requestAnimationFrame(() => {
      if (!container) return;
      if (container.scrollTop !== 0) {
        container.scrollTop = 0;
      }
      lastScrollTopRef.current = container.scrollTop;

      // Record initially visible articles on the newly opened tab as seen
      const containerRect = container.getBoundingClientRect();
      const nodes = container.querySelectorAll<HTMLElement>(itemSelector);
      for (const el of nodes) {
        const id = el.dataset.articleId;
        if (!id) continue;
        const rect = el.getBoundingClientRect();
        if (
          rect.height > 0 &&
          rect.top < containerRect.bottom &&
          rect.bottom > containerRect.top
        ) {
          seenIdsRef.current.add(id);
        }
      }
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [containerRef, itemSelector, resetKey]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !enabled) return;

    let rafId = 0;

    const scanPassedItems = () => {
      rafId = 0;
      const currentTop = container.scrollTop;
      const prevTop = lastScrollTopRef.current;
      const isScrollingDown = currentTop > prevTop;
      lastScrollTopRef.current = currentTop;

      const containerRect = container.getBoundingClientRect();
      const nodes = container.querySelectorAll<HTMLElement>(itemSelector);

      // Always record items currently visible in viewport
      for (const el of nodes) {
        const id = el.dataset.articleId;
        if (!id) continue;
        const rect = el.getBoundingClientRect();
        if (
          rect.height > 0 &&
          rect.top < containerRect.bottom &&
          rect.bottom > containerRect.top
        ) {
          seenIdsRef.current.add(id);
        }
      }

      if (performance.now() < suppressUntilRef.current) return;
      if (!isScrollingDown || currentTop < 16) return;

      const cutoffY = containerRect.top + thresholdPx;
      const passed: string[] = [];

      for (const el of nodes) {
        const id = el.dataset.articleId;
        if (!id || readIdsRef.current.has(id)) continue;
        const rect = el.getBoundingClientRect();
        if (rect.height === 0) continue;

        if (rect.bottom <= cutoffY) {
          // Only mark as read if the user actually saw it OR actively scrolled across it
          // (its bottom in scroll-content coordinates was below prevTop before this scroll).
          const elBottomInContent = rect.bottom - containerRect.top + currentTop;
          const wasCrossedByThisScroll = elBottomInContent > prevTop + thresholdPx;
          if (seenIdsRef.current.has(id) || wasCrossedByThisScroll) {
            passed.push(id);
          }
        }
      }

      if (passed.length > 0) {
        onMarkReadRef.current(passed);
      }
    };

    const handleScroll = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(scanPassedItems);
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', handleScroll);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    };
  }, [containerRef, enabled, itemSelector, resetKey, thresholdPx]);
}
