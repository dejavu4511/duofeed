import { type RefObject, useEffect, useRef } from 'react';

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
 * Feedly-style "mark as read on scroll" hook.
 * Only triggers when the user actively scrolls downward and an item's bottom edge
 * passes above the scroll viewport's top edge (never fires on initial render or upward scroll).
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

  useEffect(() => {
    readIdsRef.current = readIds;
  }, [readIds]);

  useEffect(() => {
    onMarkReadRef.current = onMarkRead;
  }, [onMarkRead]);

  useEffect(() => {
    lastScrollTopRef.current = containerRef.current?.scrollTop ?? 0;
  }, [containerRef, resetKey]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !enabled) return;

    let rafId = 0;

    const scanPassedItems = () => {
      rafId = 0;
      const currentTop = container.scrollTop;
      const isScrollingDown = currentTop > lastScrollTopRef.current;
      lastScrollTopRef.current = currentTop;

      if (!isScrollingDown || currentTop < 16) return;

      const containerRect = container.getBoundingClientRect();
      const cutoffY = containerRect.top + thresholdPx;
      const nodes = container.querySelectorAll<HTMLElement>(itemSelector);
      const passed: string[] = [];

      for (const el of nodes) {
        const id = el.dataset.articleId;
        if (!id || readIdsRef.current.has(id)) continue;
        const rect = el.getBoundingClientRect();
        // Skip hidden/zero-height elements
        if (rect.height === 0) continue;
        if (rect.bottom <= cutoffY) {
          passed.push(id);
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
