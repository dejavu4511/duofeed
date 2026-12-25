import { useEffect, useState } from 'react';
import type { DuoEnvironment } from '../core/types';

interface DevicePostureLike extends EventTarget {
  type: 'continuous' | 'folded';
}

interface ViewportSegmentsLike {
  segments?: DOMRect[];
}

declare global {
  interface Navigator {
    devicePosture?: DevicePostureLike;
  }
  interface Window {
    viewport?: ViewportSegmentsLike;
  }
}

function readSafeAreaInsets(): { right: number; left: number } {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { right: 0, left: 0 };
  }
  try {
    const frame = document.querySelector<HTMLElement>('.device-frame');
    if (frame) {
      const style = getComputedStyle(frame);
      const right = Math.round(Number.parseFloat(style.paddingRight) || 0);
      const left = Math.round(Number.parseFloat(style.paddingLeft) || 0);
      return { right: Math.max(0, right), left: Math.max(0, left) };
    }

    const probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;visibility:hidden;pointer-events:none;padding-right:var(--safe-right,env(safe-area-inset-right,0px));padding-left:var(--safe-left,env(safe-area-inset-left,0px));';
    document.documentElement.appendChild(probe);
    const style = getComputedStyle(probe);
    const right = Math.round(Number.parseFloat(style.paddingRight) || 0);
    const left = Math.round(Number.parseFloat(style.paddingLeft) || 0);
    probe.remove();
    return { right: Math.max(0, right), left: Math.max(0, left) };
  } catch {
    return { right: 0, left: 0 };
  }
}

function measureNativeDuo(): DuoEnvironment {
  // Real browser detection using Safari 27.1+ / Chromium Foldable Web APIs + fluid viewport size
  const width = window.innerWidth;
  const { right: safeRight, left: safeLeft } = readSafeAreaInsets();
  const usableWidth = Math.max(0, width - safeRight - safeLeft);

  const posture: 'continuous' | 'folded' =
    navigator.devicePosture?.type === 'folded' ||
    window.matchMedia('(device-posture: folded)').matches
      ? 'folded'
      : 'continuous';

  const hasTwoHorizontalSegments = window.matchMedia(
    '(horizontal-viewport-segments: 2)',
  ).matches;
  const hasTwoVerticalSegments = window.matchMedia(
    '(vertical-viewport-segments: 2)',
  ).matches;

  let hingeGapPx = 0;
  const segments = window.viewport?.segments;
  if (segments && segments.length >= 2) {
    const first = segments[0];
    const second = segments[1];
    if (second.left > first.right) {
      hingeGapPx = Math.max(0, Math.round(second.left - first.right));
    }
  } else if (hasTwoHorizontalSegments) {
    hingeGapPx = 20;
  }

  // Matches WebKit Safari 27.1 iPhone Duo viewport ranges:
  // Outer Portrait (usable 382px + 84px right column = 466px) & Split View (385px) & Outer Landscape (594px) -> compact (< 650px usable)
  // Inner Portrait (669px) & Inner Landscape (usable 867px + 84px = 951px) -> dual-pane (650px..1179px or 2 horizontal segments)
  // Desktop / Large Tablet (>= 1180px) -> 3-column desktop
  let mode: DuoEnvironment['mode'] = 'compact';
  if (hasTwoHorizontalSegments) {
    mode = 'dual-pane';
  } else if (usableWidth >= 1180) {
    mode = 'desktop';
  } else if (usableWidth >= 650) {
    mode = 'dual-pane';
  }

  // Detect iPhone Duo's 84pt vertical status-bar column (present in Home Screen PWA / WebView
  // when closed upright -> right: 84px, closed sideways -> left: 84px, open landscape -> right: 84px).
  let sideRailEdge: DuoEnvironment['sideRailEdge'] = null;
  let sideRailWidth = 0;
  if (safeRight >= 56) {
    sideRailEdge = 'right';
    sideRailWidth = safeRight;
  } else if (safeLeft >= 56) {
    sideRailEdge = 'left';
    sideRailWidth = safeLeft;
  }

  // Top clearance below the camera + clock + battery/Wi-Fi ring + signal dots:
  // Closed outer display occlusion is 174pt -> start rail cleanly at 192px;
  // Open landscape occlusion is 124pt -> start rail cleanly at 142px.
  const sideRailTopInset = mode === 'compact' ? 192 : 142;

  return {
    mode,
    posture,
    horizontalSegments: hasTwoHorizontalSegments ? 2 : 1,
    verticalSegments: hasTwoVerticalSegments ? 2 : 1,
    hingeGapPx,
    sideRailEdge,
    sideRailWidth,
    sideRailTopInset,
  };
}

export function useDuoPosture(): DuoEnvironment {
  const [env, setEnv] = useState<DuoEnvironment>(() => measureNativeDuo());

  useEffect(() => {
    const update = () => setEnv(measureNativeDuo());
    update();
    // Re-measure after layout paint because iOS PWA safe-area env() settles on first frame
    const rafId = window.requestAnimationFrame(update);
    const timerId = window.setTimeout(update, 180);

    const hSegMq = window.matchMedia('(horizontal-viewport-segments: 2)');
    const vSegMq = window.matchMedia('(vertical-viewport-segments: 2)');
    const postureMq = window.matchMedia('(device-posture: folded)');

    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    hSegMq.addEventListener('change', update);
    vSegMq.addEventListener('change', update);
    postureMq.addEventListener('change', update);
    navigator.devicePosture?.addEventListener('change', update);

    const frame = document.querySelector<HTMLElement>('.device-frame');
    const resizeObserver =
      frame && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    if (frame && resizeObserver) {
      resizeObserver.observe(frame);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
      hSegMq.removeEventListener('change', update);
      vSegMq.removeEventListener('change', update);
      postureMq.removeEventListener('change', update);
      navigator.devicePosture?.removeEventListener('change', update);
    };
  }, []);

  return env;
}
