import { type RefObject, useEffect, useRef, useState } from 'react';

export interface PullToRefreshState {
  isPulling: boolean;
  pullPx: number;
  ready: boolean;
}

interface UsePullToRefreshOptions {
  /** Whole main pane (including header/masthead) so pulling anywhere at top triggers refresh */
  containerRef: RefObject<HTMLElement | null>;
  /** Inner scrollable element checked for scrollTop <= 2 */
  scrollRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
}

const TRIGGER_DY_PX = 74;
const MAX_VISUAL_PULL_PX = 88;

function isInteractiveInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/**
 * Smooth iOS-style pull-to-refresh gesture attached to the main Feedly / Newspaper pane.
 * Activates when the main scroll container is at the top and the user pulls downward,
 * allowing them to clear already-read items and fetch fresh feeds in one motion.
 */
export function usePullToRefresh({
  containerRef,
  scrollRef,
  enabled,
  isRefreshing,
  onRefresh,
}: UsePullToRefreshOptions): PullToRefreshState {
  const onRefreshRef = useRef(onRefresh);
  const isRefreshingRef = useRef(isRefreshing);
  const [state, setState] = useState<PullToRefreshState>({
    isPulling: false,
    pullPx: 0,
    ready: false,
  });

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    isRefreshingRef.current = isRefreshing;
  }, [isRefreshing]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !enabled) return;

    let active = false;
    let locked: 'none' | 'pull' | 'ignore' = 'none';
    let startX = 0;
    let startY = 0;
    let latestDy = 0;

    const reset = () => {
      active = false;
      locked = 'none';
      latestDy = 0;
      setState({ isPulling: false, pullPx: 0, ready: false });
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || isRefreshingRef.current || isInteractiveInput(e.target)) {
        active = false;
        return;
      }
      const scroller = scrollRef.current;
      const touchedHeader =
        Boolean(scroller) && e.target instanceof Node && !scroller!.contains(e.target);
      const atTop = !scroller || scroller.scrollTop <= 2 || touchedHeader;
      if (!atTop) {
        active = false;
        return;
      }
      const touch = e.touches[0];
      active = true;
      locked = 'none';
      startX = touch.clientX;
      startY = touch.clientY;
      latestDy = 0;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!active || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (locked === 'none') {
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        if (absX < 8 && absY < 8) return;

        const scroller = scrollRef.current;
        const touchedHeader =
          Boolean(scroller) && e.target instanceof Node && !scroller!.contains(e.target);
        const stillAtTop = !scroller || scroller.scrollTop <= 2 || touchedHeader;

        if (stillAtTop && dy > 10 && absY > absX * 1.25) {
          locked = 'pull';
        } else {
          locked = 'ignore';
          return;
        }
      }

      if (locked !== 'pull') return;

      if (dy <= 0) {
        reset();
        return;
      }

      if (e.cancelable) e.preventDefault();
      latestDy = dy;
      const pullPx = Math.min(MAX_VISUAL_PULL_PX, Math.round(dy * 0.48));
      setState({
        isPulling: true,
        pullPx,
        ready: dy >= TRIGGER_DY_PX,
      });
    };

    const onTouchEnd = () => {
      if (!active) return;
      const shouldRefresh = locked === 'pull' && latestDy >= TRIGGER_DY_PX;
      reset();
      if (shouldRefresh) {
        scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        onRefreshRef.current();
      }
    };

    container.addEventListener('touchstart', onTouchStart, { passive: true });
    container.addEventListener('touchmove', onTouchMove, { passive: false });
    container.addEventListener('touchend', onTouchEnd, { passive: true });
    container.addEventListener('touchcancel', reset, { passive: true });

    return () => {
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchmove', onTouchMove);
      container.removeEventListener('touchend', onTouchEnd);
      container.removeEventListener('touchcancel', reset);
    };
  }, [containerRef, scrollRef, enabled]);

  return state;
}
