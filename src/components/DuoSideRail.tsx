import {
  ArrowLeft,
  AudioLines,
  Bookmark,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Circle,
  CircleCheck,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Languages,
  LayoutList,
  Loader2,
  Menu,
  Newspaper,
  RefreshCw,
  Rows3,
  Settings,
} from 'lucide-react';
import type { AppLayoutMode, FeedDensity, PhotoStyle } from '../core/types';
import type { ArticleTranslationView } from '../hooks/useArticleTranslation';

interface DuoSideRailProps {
  edge: 'left' | 'right';
  widthPx: number;
  topInsetPx: number;
  layoutMode: AppLayoutMode;
  density: FeedDensity;
  photoStyle: PhotoStyle;
  autoMarkReadOnScroll: boolean;
  isLoading: boolean;
  /** True when a pushed article sheet is open in compact mode */
  isReaderOpen: boolean;
  /** True when inline dual-pane reader is visible alongside the list */
  showInlineArticleNav?: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  isCurrentSaved: boolean;
  isCurrentRead: boolean;
  currentArticleLink: string | null;
  canTranslate: boolean;
  translationMode: ArticleTranslationView;
  isTranslating: boolean;
  onCycleTranslate: () => void;
  isJarvisActive: boolean;
  isJarvisLoading: boolean;
  onTriggerJarvis: () => void;
  onOpenDrawer: () => void;
  onToggleLayout: () => void;
  onToggleScrollRead: () => void;
  onToggleDensity: () => void;
  onTogglePhotoStyle: () => void;
  onMarkAllRead: () => void;
  onOpenSettings: () => void;
  onRefresh: () => void;
  onCloseReader: () => void;
  onPrevArticle: () => void;
  onNextArticle: () => void;
  onToggleSave: () => void;
  onToggleRead: () => void;
}

/**
 * Native-feeling vertical action rail docked inside the iPhone Duo's 84pt
 * trailing status column directly beneath the clock / Wi-Fi / signal cluster.
 * Frees up the cramped 382px top header while keeping primary controls in the
 * natural right-thumb reach zone.
 */
export function DuoSideRail({
  edge,
  widthPx,
  topInsetPx,
  layoutMode,
  density,
  photoStyle,
  autoMarkReadOnScroll,
  isLoading,
  isReaderOpen,
  showInlineArticleNav = false,
  hasPrev,
  hasNext,
  isCurrentSaved,
  isCurrentRead,
  currentArticleLink,
  canTranslate,
  translationMode,
  isTranslating,
  onCycleTranslate,
  isJarvisActive,
  isJarvisLoading,
  onTriggerJarvis,
  onOpenDrawer,
  onToggleLayout,
  onToggleScrollRead,
  onToggleDensity,
  onTogglePhotoStyle,
  onMarkAllRead,
  onOpenSettings,
  onRefresh,
  onCloseReader,
  onPrevArticle,
  onNextArticle,
  onToggleSave,
  onToggleRead,
}: DuoSideRailProps) {
  const translateLabel =
    isTranslating
      ? 'กำลังแปล'
      : translationMode === 'thai'
        ? 'แปลไทย'
        : translationMode === 'bilingual'
          ? '2 ภาษา'
          : 'แปลไทย';

  return (
    <aside
      className="duo-side-rail"
      id="duo-side-rail"
      data-edge={edge}
      data-context={isReaderOpen ? 'reader' : 'list'}
      data-inline-nav={!isReaderOpen && showInlineArticleNav ? 'true' : undefined}
      aria-label="แถบเครื่องมือด้านข้าง iPhone Duo"
      style={{
        width: `${widthPx}px`,
        paddingTop: `${topInsetPx}px`,
      }}
    >
      {isReaderOpen ? (
        <>
          <div className="duo-rail-group">
            <button
              type="button"
              className="duo-rail-btn duo-rail-btn-accent"
              id="rail-btn-back"
              aria-label="กลับรายการข่าว"
              onClick={onCloseReader}
            >
              <ArrowLeft size={20} aria-hidden="true" />
              <span className="duo-rail-label">กลับ</span>
            </button>
            <button
              type="button"
              className="duo-rail-btn duo-rail-btn-jarvis"
              id="rail-btn-jarvis"
              aria-label="ให้ J.A.R.V.I.S. สรุปและอ่านข่าวให้ฟัง"
              aria-pressed={isJarvisActive}
              onClick={onTriggerJarvis}
            >
              {isJarvisLoading ? (
                <Loader2 size={19} className="spin" aria-hidden="true" />
              ) : (
                <AudioLines size={19} aria-hidden="true" />
              )}
              <span className="duo-rail-label">JARVIS</span>
            </button>
            {canTranslate && (
              <button
                type="button"
                className="duo-rail-btn"
                id="rail-btn-translate"
                aria-label="สลับโหมดแปลไทย / 2 ภาษา / ต้นฉบับ"
                aria-pressed={translationMode !== 'original'}
                disabled={isTranslating}
                onClick={onCycleTranslate}
              >
                {isTranslating ? (
                  <Loader2 size={19} className="spin" aria-hidden="true" />
                ) : (
                  <Languages size={19} aria-hidden="true" />
                )}
                <span className="duo-rail-label">{translateLabel}</span>
              </button>
            )}
            <button
              type="button"
              className="duo-rail-btn"
              id="rail-btn-prev-article"
              aria-label="บทความก่อนหน้า"
              disabled={!hasPrev}
              onClick={onPrevArticle}
            >
              <ChevronUp size={20} aria-hidden="true" />
              <span className="duo-rail-label">ก่อนหน้า</span>
            </button>
            <button
              type="button"
              className="duo-rail-btn"
              id="rail-btn-next-article"
              aria-label="บทความถัดไป"
              disabled={!hasNext}
              onClick={onNextArticle}
            >
              <ChevronDown size={20} aria-hidden="true" />
              <span className="duo-rail-label">ถัดไป</span>
            </button>
          </div>

          <div className="duo-rail-group">
            <button
              type="button"
              className="duo-rail-btn"
              aria-label={isCurrentSaved ? 'เอาออกจากที่บันทึกไว้' : 'บันทึกไว้อ่านทีหลัง'}
              aria-pressed={isCurrentSaved}
              onClick={onToggleSave}
            >
              <Bookmark
                size={19}
                fill={isCurrentSaved ? 'currentColor' : 'none'}
                aria-hidden="true"
              />
              <span className="duo-rail-label">บันทึก</span>
            </button>
            <button
              type="button"
              className="duo-rail-btn"
              aria-label={isCurrentRead ? 'ทำเครื่องหมายยังไม่ได้อ่าน' : 'ทำเครื่องหมายอ่านแล้ว'}
              aria-pressed={isCurrentRead}
              onClick={onToggleRead}
            >
              {isCurrentRead ? (
                <CircleCheck size={19} aria-hidden="true" />
              ) : (
                <Circle size={19} aria-hidden="true" />
              )}
              <span className="duo-rail-label">{isCurrentRead ? 'อ่านแล้ว' : 'ยังไม่อ่าน'}</span>
            </button>
            {currentArticleLink && (
              <a
                href={currentArticleLink}
                target="_blank"
                rel="noopener noreferrer"
                className="duo-rail-btn"
                aria-label="เปิดต้นฉบับในเบราว์เซอร์"
              >
                <ExternalLink size={19} aria-hidden="true" />
                <span className="duo-rail-label">ต้นฉบับ</span>
              </a>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="duo-rail-group">
            <button
              type="button"
              className="duo-rail-btn"
              id="rail-btn-open-drawer"
              aria-label="เปิดเมนูฟีดและหมวดหมู่"
              onClick={onOpenDrawer}
            >
              <Menu size={20} aria-hidden="true" />
              <span className="duo-rail-label">เมนู</span>
            </button>
            <button
              type="button"
              className="duo-rail-btn"
              id="rail-btn-toggle-layout"
              aria-label={
                layoutMode === 'newspaper'
                  ? 'สลับเป็นมุมมองฟีดข่าว'
                  : 'สลับเป็นมุมมองหนังสือพิมพ์'
              }
              onClick={onToggleLayout}
            >
              {layoutMode === 'newspaper' ? (
                <LayoutList size={19} aria-hidden="true" />
              ) : (
                <Newspaper size={19} aria-hidden="true" />
              )}
              <span className="duo-rail-label">
                {layoutMode === 'newspaper' ? 'ฟีด' : 'นสพ.'}
              </span>
            </button>
            <button
              type="button"
              className="duo-rail-btn"
              id="rail-btn-toggle-scroll-read"
              aria-label={
                autoMarkReadOnScroll
                  ? 'ปิดการอ่านอัตโนมัติเมื่อเลื่อนผ่าน'
                  : 'เปิดการอ่านอัตโนมัติเมื่อเลื่อนผ่าน'
              }
              aria-pressed={autoMarkReadOnScroll}
              onClick={onToggleScrollRead}
            >
              {autoMarkReadOnScroll ? (
                <Eye size={19} aria-hidden="true" />
              ) : (
                <EyeOff size={19} aria-hidden="true" />
              )}
              <span className="duo-rail-label">อ่านผ่าน</span>
            </button>
            {layoutMode === 'newspaper' ? (
              <button
                type="button"
                className="duo-rail-btn"
                aria-label={
                  photoStyle === 'halftone' ? 'เปลี่ยนภาพเป็นสีปกติ' : 'เปลี่ยนภาพเป็น Halftone'
                }
                aria-pressed={photoStyle === 'halftone'}
                onClick={onTogglePhotoStyle}
              >
                <ImageIcon size={19} aria-hidden="true" />
                <span className="duo-rail-label">ภาพพิมพ์</span>
              </button>
            ) : (
              <button
                type="button"
                className="duo-rail-btn"
                aria-label={density === 'magazine' ? 'มุมมองกะทัดรัด' : 'มุมมองนิตยสาร'}
                onClick={onToggleDensity}
              >
                {density === 'magazine' ? (
                  <Rows3 size={19} aria-hidden="true" />
                ) : (
                  <LayoutList size={19} aria-hidden="true" />
                )}
                <span className="duo-rail-label">มุมมอง</span>
              </button>
            )}
          </div>

          {showInlineArticleNav && (
            <div className="duo-rail-group duo-rail-nav-group" role="group" aria-label="เปลี่ยนข่าวก่อนหน้าและถัดไป">
              <div className="duo-rail-nav-pill">
                <button
                  type="button"
                  className="duo-rail-nav-btn"
                  id="rail-btn-prev-article"
                  aria-label="ข่าวก่อนหน้า (ปุ่ม K)"
                  title="ข่าวก่อนหน้า (K)"
                  disabled={!hasPrev}
                  onClick={onPrevArticle}
                >
                  <ChevronUp size={20} aria-hidden="true" />
                  <span className="duo-rail-label">ก่อนหน้า</span>
                </button>
                <span className="duo-rail-nav-divider" aria-hidden="true" />
                <button
                  type="button"
                  className="duo-rail-nav-btn"
                  id="rail-btn-next-article"
                  aria-label="ข่าวถัดไป (ปุ่ม J)"
                  title="ข่าวถัดไป (J)"
                  disabled={!hasNext}
                  onClick={onNextArticle}
                >
                  <ChevronDown size={20} aria-hidden="true" />
                  <span className="duo-rail-label">ถัดไป</span>
                </button>
              </div>
            </div>
          )}

          <div className="duo-rail-group">
            {layoutMode === 'newspaper' ? (
              <button
                type="button"
                className="duo-rail-btn"
                aria-label="ตั้งค่าหนังสือพิมพ์และธีม"
                onClick={onOpenSettings}
              >
                <Settings size={19} aria-hidden="true" />
                <span className="duo-rail-label">ตั้งค่า</span>
              </button>
            ) : (
              <button
                type="button"
                className="duo-rail-btn"
                aria-label="ทำเครื่องหมายว่าอ่านแล้วทั้งหมด"
                onClick={onMarkAllRead}
              >
                <CheckCheck size={19} aria-hidden="true" />
                <span className="duo-rail-label">อ่านหมด</span>
              </button>
            )}
            <button
              type="button"
              className="duo-rail-btn"
              id="rail-btn-refresh"
              aria-label="รีเฟรชข่าวล่าสุด"
              disabled={isLoading}
              onClick={onRefresh}
            >
              <RefreshCw
                size={19}
                className={isLoading ? 'spin' : undefined}
                aria-hidden="true"
              />
              <span className="duo-rail-label">รีเฟรช</span>
            </button>
          </div>
        </>
      )}
    </aside>
  );
}
