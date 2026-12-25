import { type RefObject, useEffect, useRef, useState } from 'react';

export interface PushBackGestureState {
  mode: 'idle' | 'swipe-right' | 'pull-down';
  offsetX: number;
  offsetY: number;
  ready: boolean;
  isDragging: boolean;
}

interface UsePushBackGestureOptions {
  /** Element that listens to touch gestures (usually the pushed sheet container) */
  sheetRef: RefObject<HTMLElement | null>;
  /** Inner scroll container of the article, used to detect scrollTop === 0 for pull-down */
  scrollRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  onBack: () => void;
  /** Optional key that forces re-attaching listeners when the sheet DOM node remounts */
  reattachKey?: string | number | boolean;
}

const SWIPE_TRIGGER_PX = 88;
const PULL_TRIGGER_PX = 82;
const FLICK_VELOCITY = 0.45; // px/ms

function isInsideHorizontallyScrollable(target: EventTarget | null): boolean {
  let el = target instanceof HTMLElement ? target : null;
  while (el) {
    if (el.scrollWidth > el.clientWidth + 4 && el.scrollLeft > 0) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

/**
 * Native-feeling Feedly / iOS push-page back gesture hook:
 * - Swipe from left-to-right anywhere on the article sheet (tracking finger 1:1 horizontally)
 * - Pull down when scrolled to the top of the article (Feedly pull-to-dismiss)
 *
 * Uses touch listeners so desktop mouse text selection is never interfered with,
 * and leaves normal vertical 120Hz scrolling untouched.
 */
export function usePushBackGesture({
  sheetRef,
  scrollRef,
  enabled,
  onBack,
  reattachKey,
}: UsePushBackGestureOptions): PushBackGestureState {
  const onBackRef = useRef(onBack);
  const [state, setState] = useState<PushBackGestureState>({
    mode: 'idle',
    offsetX: 0,
    offsetY: 0,
    ready: false,
    isDragging: false,
  });

  useEffect(() => {
    onBackRef.current = onBack;
  }, [onBack]);

  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet || !enabled) return;

    let active = false;
    let lockedMode: 'none' | 'swipe-right' | 'pull-down' | 'scroll' = 'none';
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let startedAtTop = false;
    let latestDx = 0;
    let latestDy = 0;

    const reset = () => {
      active = false;
      lockedMode = 'none';
      latestDx = 0;
      latestDy = 0;
      setState({
        mode: 'idle',
        offsetX: 0,
        offsetY: 0,
        ready: false,
        isDragging: false,
      });
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        reset();
        return;
      }
      const touch = e.touches[0];
      active = true;
      lockedMode = 'none';
      startX = touch.clientX;
      startY = touch.clientY;
      startTime = performance.now();
      latestDx = 0;
      latestDy = 0;
      const scroller = scrollRef.current;
      startedAtTop = !scroller || scroller.scrollTop <= 2;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!active || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (lockedMode === 'none') {
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        if (absX < 10 && absY < 10) return;

        // Horizontal rightward swipe -> iOS push-back gesture
        if (dx > 12 && absX > absY * 1.25 && !isInsideHorizontallyScrollable(e.target)) {
          lockedMode = 'swipe-right';
        } else if (startedAtTop && dy > 12 && absY > absX * 1.2) {
          // Pull down from top of article -> Feedly pull-to-return gesture
          lockedMode = 'pull-down';
        } else {
          lockedMode = 'scroll';
          return;
        }
      }

      if (lockedMode === 'scroll') return;

      if (lockedMode === 'swipe-right') {
        if (e.cancelable) e.preventDefault();
        const clampedX = Math.max(0, dx);
        latestDx = clampedX;
        setState({
          mode: 'swipe-right',
          offsetX: clampedX,
          offsetY: 0,
          ready: clampedX >= SWIPE_TRIGGER_PX,
          isDragging: true,
        });
      } else if (lockedMode === 'pull-down') {
        if (dy <= 0) {
          // User reversed upward -> release back to normal scroll
          lockedMode = 'scroll';
          setState({
            mode: 'idle',
            offsetX: 0,
            offsetY: 0,
            ready: false,
            isDragging: false,
          });
          return;
        }
        if (e.cancelable) e.preventDefault();
        latestDy = dy;
        const dampenedY = Math.min(135, dy * 0.55);
        setState({
          mode: 'pull-down',
          offsetX: 0,
          offsetY: dampenedY,
          ready: dy >= PULL_TRIGGER_PX,
          isDragging: true,
        });
      }
    };

    const onTouchEnd = () => {
      if (!active) return;
      const elapsed = Math.max(1, performance.now() - startTime);
      const shouldPopSwipe =
        lockedMode === 'swipe-right' &&
        (latestDx >= SWIPE_TRIGGER_PX ||
          (latestDx >= 42 && latestDx / elapsed >= FLICK_VELOCITY));
      const shouldPopPull =
        lockedMode === 'pull-down' &&
        (latestDy >= PULL_TRIGGER_PX ||
          (latestDy >= 44 && latestDy / elapsed >= FLICK_VELOCITY));

      reset();
      if (shouldPopSwipe || shouldPopPull) {
        onBackRef.current();
      }
    };

    sheet.addEventListener('touchstart', onTouchStart, { passive: true });
    sheet.addEventListener('touchmove', onTouchMove, { passive: false });
    sheet.addEventListener('touchend', onTouchEnd, { passive: true });
    sheet.addEventListener('touchcancel', reset, { passive: true });

    return () => {
      sheet.removeEventListener('touchstart', onTouchStart);
      sheet.removeEventListener('touchmove', onTouchMove);
      sheet.removeEventListener('touchend', onTouchEnd);
      sheet.removeEventListener('touchcancel', reset);
    };
  }, [enabled, reattachKey, scrollRef, sheetRef]);

  return state;
}
