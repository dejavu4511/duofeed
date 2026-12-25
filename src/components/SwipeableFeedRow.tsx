import { type PointerEvent as ReactPointerEvent, useRef, useState } from 'react';
import { AlertCircle, Rss, Trash2 } from 'lucide-react';
import type { FeedSource } from '../core/types';

interface SwipeableFeedRowProps {
  feed: FeedSource;
  isSelected: boolean;
  unreadCount: number;
  errorMessage?: string;
  isOpen: boolean;
  onOpenChange: (feedId: string | null) => void;
  onSelect: () => void;
  onRemove: (feedId: string) => void;
}

const ACTION_WIDTH = 76;
const FULL_DELETE_THRESHOLD = 164;

/**
 * iOS-style swipe-left-to-delete feed row for the Sidebar & Drawer.
 * - Uses touch-action: pan-y so vertical sidebar scrolling stays 120Hz native.
 * - Swipe left reveals the red "ลบ" action button (or full-swipe deletes immediately).
 * - Desktop hover and failed-feed state also expose an instant delete button.
 */
export function SwipeableFeedRow({
  feed,
  isSelected,
  unreadCount,
  errorMessage,
  isOpen,
  onOpenChange,
  onSelect,
  onRemove,
}: SwipeableFeedRowProps) {
  const [dragOffset, setDragOffset] = useState<number | null>(null);
  const gestureRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    baseOffset: number;
    locked: 'none' | 'swipe' | 'scroll';
    latestOffset: number;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    baseOffset: 0,
    locked: 'none',
    latestOffset: 0,
  });
  const suppressClickRef = useRef(false);

  const currentOffset = dragOffset !== null ? dragOffset : isOpen ? -ACTION_WIDTH : 0;
  const isDragging = dragOffset !== null;
  const isFullDeleteReady = currentOffset <= -FULL_DELETE_THRESHOLD;
  const isFailed = Boolean(errorMessage);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;

    const baseOffset = isOpen ? -ACTION_WIDTH : 0;
    gestureRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseOffset,
      locked: 'none',
      latestOffset: baseOffset,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g.active || g.pointerId !== e.pointerId) return;

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;

    if (g.locked === 'none') {
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      if (absX < 8 && absY < 8) return;

      if (absY > absX * 1.15) {
        g.locked = 'scroll';
        return;
      }

      // Only initiate swipe if dragging left (or dragging right while open)
      if (dx < 0 || isOpen) {
        g.locked = 'swipe';
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if capture is unsupported
        }
      } else {
        g.locked = 'scroll';
        return;
      }
    }

    if (g.locked !== 'swipe') return;

    const nextOffset = Math.max(-192, Math.min(0, g.baseOffset + dx));
    g.latestOffset = nextOffset;
    setDragOffset(nextOffset);
  };

  const finishGesture = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g.active || g.pointerId !== e.pointerId) return;

    const wasSwipe = g.locked === 'swipe';
    const finalOffset = g.latestOffset;
    g.active = false;
    g.locked = 'none';

    if (wasSwipe) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 60);
      setDragOffset(null);

      if (finalOffset <= -FULL_DELETE_THRESHOLD) {
        onOpenChange(null);
        onRemove(feed.id);
      } else if (finalOffset <= -(ACTION_WIDTH * 0.45)) {
        onOpenChange(feed.id);
      } else {
        onOpenChange(null);
      }
    } else {
      setDragOffset(null);
    }
  };

  return (
    <div
      className="swipe-row"
      data-feed-id={feed.id}
      data-open={isOpen || isDragging}
      data-failed={isFailed}
      data-full-delete={isFullDeleteReady}
    >
      <div className="swipe-row-actions">
        <button
          type="button"
          className="swipe-delete-btn"
          aria-label={`ลบฟีด ${feed.title}`}
          tabIndex={isOpen ? 0 : -1}
          onClick={() => {
            onOpenChange(null);
            onRemove(feed.id);
          }}
        >
          <Trash2 size={15} aria-hidden="true" />
          <span>{isFullDeleteReady ? 'ปล่อยลบ' : 'ลบ'}</span>
        </button>
      </div>

      <div
        className="swipe-row-content"
        style={{
          transform: currentOffset !== 0 ? `translate3d(${currentOffset}px, 0, 0)` : undefined,
          transition: isDragging ? 'none' : undefined,
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishGesture}
        onPointerCancel={finishGesture}
      >
        <button
          type="button"
          className="nav-item"
          aria-current={isSelected ? 'page' : undefined}
          title={
            errorMessage
              ? `${feed.title} — เชื่อมต่อไม่ได้ (${errorMessage})`
              : `${feed.title} (ปัดซ้ายเพื่อลบ)`
          }
          onClick={() => {
            if (suppressClickRef.current) return;
            if (isOpen) {
              onOpenChange(null);
              return;
            }
            onSelect();
          }}
        >
          <span className="nav-item-main">
            {isFailed ? (
              <AlertCircle
                size={15}
                className="nav-error-icon"
                aria-hidden="true"
              />
            ) : feed.favicon ? (
              <img
                src={feed.favicon}
                alt=""
                className="nav-favicon"
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            ) : (
              <Rss size={15} aria-hidden="true" />
            )}
            <span className="nav-item-label">{feed.title}</span>
          </span>
          {isFailed ? (
            <span className="feed-error-pill" title={errorMessage}>
              เชื่อมไม่ได้
            </span>
          ) : (
            unreadCount > 0 && <span className="nav-count">{unreadCount}</span>
          )}
        </button>

        <button
          type="button"
          className={isFailed ? 'feed-remove-btn feed-remove-btn-error' : 'feed-remove-btn'}
          aria-label={`ลบฟีด ${feed.title}`}
          title={
            errorMessage
              ? `เชื่อมต่อไม่ได้ (${errorMessage}) — กดเพื่อลบฟีดนี้`
              : `ลบฟีด ${feed.title}`
          }
          onClick={() => {
            if (suppressClickRef.current) return;
            onRemove(feed.id);
          }}
        >
          <Trash2 size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
