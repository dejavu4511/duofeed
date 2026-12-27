import { type RefObject, useEffect, useRef, useState } from 'react';

export interface EdgeArticleNavState {
  edge: 'idle' | 'top' | 'bottom';
  offsetY: number;
  progress: number;
  ready: boolean;
  isDragging: boolean;
}

interface UseEdgeArticleNavOptions {
  scrollRef: RefObject<HTMLElement | null>;
  /** Allow pulling/overscrolling down at top to open previous article */
  enableTopPrev: boolean;
  /** Allow pulling/overscrolling up at bottom to open next article */
  enableBottomNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  /** Changes whenever the active article changes (resets gestures & adds inertia cooldown) */
  articleKey?: string | null;
}

const EDGE_START_TRIGGER_PX = 54;
const MID_DRAG_TRIGGER_PX = 78;
const FLICK_MIN_PX = 36;
const FLICK_VELOCITY = 0.42; // px/ms
const WHEEL_TRIGGER_PX = 148;
const WHEEL_DECAY_MS = 340;
const REAL_SCROLL_INERTIA_GUARD_MS = 190;
const POST_NAV_COOLDOWN_MS = 600;

const IDLE_STATE: EdgeArticleNavState = {
  edge: 'idle',
  offsetY: 0,
  progress: 0,
  ready: false,
  isDragging: false,
};

function isAtTop(el: HTMLElement): boolean {
  return el.scrollTop <= 2;
}

function isAtBottom(el: HTMLElement): boolean {
  return el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
}

function isInteractiveInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

/**
 * Edge overscroll navigation for the article reader:
 * - Touch: pull down past the top edge -> previous article; pull up past the bottom edge -> next article.
 *   Works smoothly for both short non-scrolling articles and long scrollable articles.
 * - Wheel / Trackpad: deliberate scroll past the top or bottom boundary triggers prev/next
 *   while ignoring momentum tail right after reaching the edge.
 */
export function useEdgeArticleNav({
  scrollRef,
  enableTopPrev,
  enableBottomNext,
  onPrev,
  onNext,
  articleKey,
}: UseEdgeArticleNavOptions): EdgeArticleNavState {
  const onPrevRef = useRef(onPrev);
  const onNextRef = useRef(onNext);
  const enableTopRef = useRef(enableTopPrev);
  const enableBottomRef = useRef(enableBottomNext);
  const [state, setState] = useState<EdgeArticleNavState>(IDLE_STATE);

  useEffect(() => {
    onPrevRef.current = onPrev;
  }, [onPrev]);

  useEffect(() => {
    onNextRef.current = onNext;
  }, [onNext]);

  useEffect(() => {
    enableTopRef.current = enableTopPrev;
  }, [enableTopPrev]);

  useEffect(() => {
    enableBottomRef.current = enableBottomNext;
  }, [enableBottomNext]);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;

    let cooldownUntil = performance.now() + 360;
    let lastScrollTop = scroller.scrollTop;
    let lastRealScrollAt = 0;

    // Touch gesture state
    let touchActive = false;
    let ignoreTouch = false;
    let startX = 0;
    let startY = 0;
    let startedTop = false;
    let startedBottom = false;
    let activeEdge: 'none' | 'top' | 'bottom' = 'none';
    let edgeAnchorY = 0;
    let edgeStartTime = 0;
    let requiredPull = EDGE_START_TRIGGER_PX;
    let startedAtEdge = false;
    let latestPull = 0;

    // Wheel overscroll state
    let wheelEdge: 'none' | 'top' | 'bottom' = 'none';
    let wheelAccum = 0;
    let wheelResetTimer: number | null = null;

    const clearWheelTimer = () => {
      if (wheelResetTimer !== null) {
        window.clearTimeout(wheelResetTimer);
        wheelResetTimer = null;
      }
    };

    const resetWheel = () => {
      clearWheelTimer();
      wheelEdge = 'none';
      wheelAccum = 0;
      setState((prev) => (prev.edge === 'idle' ? prev : IDLE_STATE));
    };

    const resetTouch = () => {
      touchActive = false;
      ignoreTouch = false;
      activeEdge = 'none';
      latestPull = 0;
      setState((prev) => (prev.edge === 'idle' ? prev : IDLE_STATE));
    };

    const onScroll = () => {
      const nextTop = scroller.scrollTop;
      if (Math.abs(nextTop - lastScrollTop) > 1) {
        lastScrollTop = nextTop;
        lastRealScrollAt = performance.now();
        if (wheelEdge !== 'none') {
          resetWheel();
        }
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || isInteractiveInput(e.target)) {
        resetTouch();
        return;
      }
      if (!enableTopRef.current && !enableBottomRef.current) return;

      clearWheelTimer();
      wheelEdge = 'none';
      wheelAccum = 0;

      const touch = e.touches[0];
      touchActive = true;
      ignoreTouch = false;
      activeEdge = 'none';
      startX = touch.clientX;
      startY = touch.clientY;
      edgeAnchorY = touch.clientY;
      edgeStartTime = performance.now();
      startedTop = isAtTop(scroller);
      startedBottom = isAtBottom(scroller);
      startedAtEdge = false;
      requiredPull = EDGE_START_TRIGGER_PX;
      latestPull = 0;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!touchActive || ignoreTouch || e.touches.length !== 1) return;
      if (performance.now() < cooldownUntil) return;

      const touch = e.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (activeEdge === 'none') {
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        if (absX < 8 && absY < 8) return;

        // Horizontal gesture (e.g. swiping a wide code block/table) -> ignore
        if (absX > absY * 1.25) {
          ignoreTouch = true;
          return;
        }

        // Case 1: Finger started already at the top or bottom edge
        if (startedTop && dy > 10 && enableTopRef.current && isAtTop(scroller)) {
          activeEdge = 'top';
          edgeAnchorY = startY;
          edgeStartTime = performance.now();
          startedAtEdge = true;
          requiredPull = EDGE_START_TRIGGER_PX;
        } else if (startedBottom && dy < -10 && enableBottomRef.current && isAtBottom(scroller)) {
          activeEdge = 'bottom';
          edgeAnchorY = startY;
          edgeStartTime = performance.now();
          startedAtEdge = true;
          requiredPull = EDGE_START_TRIGGER_PX;
        } else {
          // Case 2: Finger started mid-article and dragged continuously to a boundary
          if (dy > 0 && isAtTop(scroller) && enableTopRef.current) {
            if (edgeAnchorY === startY) {
              edgeAnchorY = touch.clientY;
              edgeStartTime = performance.now();
            } else if (touch.clientY - edgeAnchorY > 12) {
              activeEdge = 'top';
              startedAtEdge = false;
              requiredPull = MID_DRAG_TRIGGER_PX;
            }
          } else if (dy < 0 && isAtBottom(scroller) && enableBottomRef.current) {
            if (edgeAnchorY === startY) {
              edgeAnchorY = touch.clientY;
              edgeStartTime = performance.now();
            } else if (edgeAnchorY - touch.clientY > 12) {
              activeEdge = 'bottom';
              startedAtEdge = false;
              requiredPull = MID_DRAG_TRIGGER_PX;
            }
          } else {
            edgeAnchorY = startY;
          }
          if (activeEdge === 'none') return;
        }
      }

      const rawPull =
        activeEdge === 'top' ? touch.clientY - edgeAnchorY : edgeAnchorY - touch.clientY;

      if (rawPull <= 0) {
        // User reversed back into the article -> release to normal scroll
        activeEdge = 'none';
        latestPull = 0;
        setState(IDLE_STATE);
        return;
      }

      if (e.cancelable) e.preventDefault();
      latestPull = rawPull;
      const progress = Math.min(1, rawPull / requiredPull);
      const dampened = Math.min(72, rawPull * 0.42);
      const signedOffset = activeEdge === 'top' ? dampened : -dampened;

      setState({
        edge: activeEdge,
        offsetY: signedOffset,
        progress,
        ready: rawPull >= requiredPull,
        isDragging: true,
      });
    };

    const onTouchEnd = () => {
      if (!touchActive) return;
      const edge = activeEdge;
      const pull = latestPull;
      const elapsed = Math.max(1, performance.now() - edgeStartTime);
      const isFlick = startedAtEdge && pull >= FLICK_MIN_PX && pull / elapsed >= FLICK_VELOCITY;
      const shouldTrigger = edge !== 'none' && (pull >= requiredPull || isFlick);

      resetTouch();

      if (shouldTrigger) {
        cooldownUntil = performance.now() + POST_NAV_COOLDOWN_MS;
        if (edge === 'top' && enableTopRef.current) {
          onPrevRef.current();
        } else if (edge === 'bottom' && enableBottomRef.current) {
          onNextRef.current();
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) < 1) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;

      const now = performance.now();
      if (now < cooldownUntil) return;

      // Normalize line/page wheel deltas to pixels
      const unitScale = e.deltaMode === 1 ? 28 : e.deltaMode === 2 ? 240 : 1;
      const dy = e.deltaY * unitScale;

      const wantTop = dy < 0 && enableTopRef.current && isAtTop(scroller);
      const wantBottom = dy > 0 && enableBottomRef.current && isAtBottom(scroller);

      if (!wantTop && !wantBottom) {
        if (wheelEdge !== 'none') resetWheel();
        return;
      }

      // Guard against macOS/iPadOS trackpad momentum right as the page hits the edge
      if (wheelEdge === 'none' && now - lastRealScrollAt < REAL_SCROLL_INERTIA_GUARD_MS) {
        return;
      }

      const nextEdge: 'top' | 'bottom' = wantTop ? 'top' : 'bottom';
      if (wheelEdge !== nextEdge) {
        wheelEdge = nextEdge;
        wheelAccum = 0;
      }

      // Clamp per-event delta so a single high-velocity tick still requires deliberate continuation
      wheelAccum += Math.min(72, Math.abs(dy));
      const progress = Math.min(1, wheelAccum / WHEEL_TRIGGER_PX);
      const ready = wheelAccum >= WHEEL_TRIGGER_PX;

      clearWheelTimer();

      if (ready) {
        cooldownUntil = now + POST_NAV_COOLDOWN_MS;
        wheelEdge = 'none';
        wheelAccum = 0;
        setState(IDLE_STATE);
        if (nextEdge === 'top') onPrevRef.current();
        else onNextRef.current();
        return;
      }

      const dampened = Math.min(28, progress * 24);
      setState({
        edge: nextEdge,
        offsetY: nextEdge === 'top' ? dampened : -dampened,
        progress,
        ready: false,
        isDragging: false,
      });

      wheelResetTimer = window.setTimeout(resetWheel, WHEEL_DECAY_MS);
    };

    scroller.addEventListener('scroll', onScroll, { passive: true });
    scroller.addEventListener('touchstart', onTouchStart, { passive: true });
    scroller.addEventListener('touchmove', onTouchMove, { passive: false });
    scroller.addEventListener('touchend', onTouchEnd, { passive: true });
    scroller.addEventListener('touchcancel', resetTouch, { passive: true });
    scroller.addEventListener('wheel', onWheel, { passive: true });

    return () => {
      clearWheelTimer();
      scroller.removeEventListener('scroll', onScroll);
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
      scroller.removeEventListener('touchend', onTouchEnd);
      scroller.removeEventListener('touchcancel', resetTouch);
      scroller.removeEventListener('wheel', onWheel);
    };
  }, [articleKey, scrollRef]);

  return state;
}
