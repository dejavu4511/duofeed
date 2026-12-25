import { useEffect, useState } from 'react';
import type { DuoEnvironment, DuoSimulationMode } from '../core/types';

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

function measureNativeDuo(simulation: DuoSimulationMode): DuoEnvironment {
  if (simulation === 'duo-outer' || simulation === 'duo-split-view') {
    return {
      mode: 'compact',
      posture: 'continuous',
      horizontalSegments: 1,
      verticalSegments: 1,
      hingeGapPx: 0,
      simulation,
    };
  }
  if (simulation === 'duo-inner-landscape') {
    return {
      mode: 'dual-pane',
      posture: 'folded',
      horizontalSegments: 2,
      verticalSegments: 1,
      hingeGapPx: 24,
      simulation,
    };
  }
  if (simulation === 'duo-inner-portrait') {
    return {
      mode: 'dual-pane',
      posture: 'continuous',
      horizontalSegments: 1,
      verticalSegments: 1,
      hingeGapPx: 0,
      simulation,
    };
  }

  // Real browser detection using Safari 27.1+ / Chromium Foldable Web APIs + fluid viewport size
  const width = window.innerWidth;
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
  // Outer Portrait (382px) & Split View Half (385px) & Outer Landscape (594px) -> compact (< 650px)
  // Inner Portrait (669px) & Inner Landscape (951px) -> dual-pane (650px..1179px or 2 horizontal segments)
  // Desktop / Large Tablet (>= 1180px) -> 3-column desktop
  let mode: DuoEnvironment['mode'] = 'compact';
  if (hasTwoHorizontalSegments) {
    mode = 'dual-pane';
  } else if (width >= 1180) {
    mode = 'desktop';
  } else if (width >= 650) {
    mode = 'dual-pane';
  }

  return {
    mode,
    posture,
    horizontalSegments: hasTwoHorizontalSegments ? 2 : 1,
    verticalSegments: hasTwoVerticalSegments ? 2 : 1,
    hingeGapPx,
    simulation,
  };
}

export function useDuoPosture(simulation: DuoSimulationMode): DuoEnvironment {
  const [env, setEnv] = useState<DuoEnvironment>(() => measureNativeDuo(simulation));

  useEffect(() => {
    const update = () => setEnv(measureNativeDuo(simulation));
    update();

    if (simulation !== 'auto') return;

    const hSegMq = window.matchMedia('(horizontal-viewport-segments: 2)');
    const vSegMq = window.matchMedia('(vertical-viewport-segments: 2)');
    const postureMq = window.matchMedia('(device-posture: folded)');

    window.addEventListener('resize', update);
    hSegMq.addEventListener('change', update);
    vSegMq.addEventListener('change', update);
    postureMq.addEventListener('change', update);
    navigator.devicePosture?.addEventListener('change', update);

    return () => {
      window.removeEventListener('resize', update);
      hSegMq.removeEventListener('change', update);
      vSegMq.removeEventListener('change', update);
      postureMq.removeEventListener('change', update);
      navigator.devicePosture?.removeEventListener('change', update);
    };
  }, [simulation]);

  return env;
}
