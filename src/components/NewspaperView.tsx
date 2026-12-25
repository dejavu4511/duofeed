import { useEffect, useMemo, useRef } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  Bookmark,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  LayoutList,
  Menu,
  Minus,
  Plus,
  RefreshCw,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { estimateReadingMinutes, formatRelativeTimeThai } from '../core/feedClient';
import type {
  Article,
  DuoEnvironment,
  FeedSource,
  ReaderSettings,
  SmartFilter,
} from '../core/types';
import { usePushBackGesture } from '../hooks/usePushBackGesture';
import { useScrollMarkRead } from '../hooks/useScrollMarkRead';
import { safeRenderArticleHtml } from '../utils/sanitize';
import type { FailedFeedItem } from './FeedListPane';
import type { ActiveSelection } from './SidebarContent';

interface NewspaperViewProps {
  feeds: FeedSource[];
  articles: Article[];
  selection: ActiveSelection;
  smartFilter: SmartFilter;
  onChangeFilter: (next: SmartFilter) => void;
  onSelectSection: (sel: ActiveSelection) => void;
  selectedArticle: Article | null;
  onSelectArticle: (article: Article) => void;
  onCloseArticle: () => void;
  readIds: Set<string>;
  savedIds: Set<string>;
  savedCount: number;
  onToggleSave: (articleId: string) => void;
  onToggleRead: (articleId: string) => void;
  onMarkReadBatch: (ids: string[]) => void;
  scrollResetKey: string;
  readerSettings: ReaderSettings;
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void;
  duoEnv: DuoEnvironment;
  menuSide: 'left' | 'right';
  hasSideRail: boolean;
  isLoading: boolean;
  failedFeeds: FailedFeedItem[];
  onRemoveFeed: (feedId: string) => void;
  onRemoveFailedFeeds: () => void;
  onOpenDrawer: () => void;
  onOpenSettings: () => void;
  onOpenAddFeed: () => void;
  onRefresh: () => void;
}

function formatThaiNewspaperDate(): string {
  try {
    return new Intl.DateTimeFormat('th-TH', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date());
  } catch {
    return new Date().toLocaleDateString('th-TH');
  }
}

export function NewspaperView({
  feeds,
  articles,
  selection,
  smartFilter,
  onChangeFilter,
  onSelectSection,
  selectedArticle,
  onSelectArticle,
  onCloseArticle,
  readIds,
  savedIds,
  savedCount,
  onToggleSave,
  onToggleRead,
  onMarkReadBatch,
  scrollResetKey,
  readerSettings,
  onUpdateSettings,
  duoEnv,
  menuSide,
  hasSideRail,
  isLoading,
  failedFeeds,
  onRemoveFeed,
  onRemoveFailedFeeds,
  onOpenDrawer,
  onOpenSettings,
  onOpenAddFeed,
  onRefresh,
}: NewspaperViewProps) {
  const storySheetRef = useRef<HTMLDivElement>(null);
  const storyBodyRef = useRef<HTMLDivElement>(null);
  const storyScrollRef = useRef<HTMLDivElement>(null);
  const leftPageRef = useRef<HTMLElement>(null);
  const rightPageRef = useRef<HTMLDivElement>(null);

  const folders = useMemo(
    () => Array.from(new Set(feeds.map((f) => f.folder || 'ทั่วไป'))),
    [feeds],
  );

  const dateLine = useMemo(() => formatThaiNewspaperDate(), []);

  const storyGesture = usePushBackGesture({
    sheetRef: storySheetRef,
    scrollRef: storyScrollRef,
    enabled: Boolean(selectedArticle),
    onBack: onCloseArticle,
    reattachKey: `${selectedArticle?.id ?? ''}:${duoEnv.mode === 'compact'}`,
  });

  useEffect(() => {
    const container = storyBodyRef.current;
    if (!container || !selectedArticle) return;
    let cancelled = false;
    void safeRenderArticleHtml(container, selectedArticle.contentHtml, selectedArticle.link).then(
      () => {
        if (!cancelled) {
          storyScrollRef.current?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [selectedArticle]);

  const isCompact = duoEnv.mode === 'compact';
  const hasHinge = duoEnv.horizontalSegments >= 2;
  const activeIndex = selectedArticle
    ? articles.findIndex((a) => a.id === selectedArticle.id)
    : -1;

  // Track scroll-past reading on BOTH Left Page and Right Page independently!
  // Reset keys depend ONLY on section/filter switches (NOT selectedArticle) so closing a story
  // preserves exact scroll position on both Left Page and Right Page.
  useScrollMarkRead({
    containerRef: leftPageRef,
    enabled: readerSettings.autoMarkReadOnScroll && !(isCompact && Boolean(selectedArticle)),
    readIds,
    onMarkRead: onMarkReadBatch,
    resetKey: `${scrollResetKey}:left`,
  });

  useScrollMarkRead({
    containerRef: rightPageRef,
    enabled: readerSettings.autoMarkReadOnScroll && !isCompact && !selectedArticle,
    readIds,
    onMarkRead: onMarkReadBatch,
    resetKey: `${scrollResetKey}:right`,
  });

  // Partition articles into broadsheet editorial slots
  const leadStory = articles[0] ?? null;
  const subLeadStories = articles.slice(1, 3);
  const leftExtraStories = articles.slice(3, 6);
  const rightFeatureStory = articles[6] ?? articles[3] ?? null;
  const rightColumnStories = articles.slice(7, 11);
  const briefStories = articles.slice(11, 28);

  const leftPageArticles = useMemo(() => {
    const list: Article[] = [];
    if (leadStory) list.push(leadStory);
    list.push(...subLeadStories);
    list.push(...(isCompact ? articles.slice(3, 24) : leftExtraStories));
    return list;
  }, [articles, isCompact, leadStory, leftExtraStories, subLeadStories]);

  const rightPageArticles = useMemo(() => {
    const list: Article[] = [];
    if (rightFeatureStory) list.push(rightFeatureStory);
    list.push(...rightColumnStories, ...briefStories);
    return list;
  }, [briefStories, rightColumnStories, rightFeatureStory]);

  const leftUnreadIds = leftPageArticles
    .filter((a) => !readIds.has(a.id))
    .map((a) => a.id);
  const rightUnreadIds = rightPageArticles
    .filter((a) => !readIds.has(a.id))
    .map((a) => a.id);
  const allUnreadIds = articles.filter((a) => !readIds.has(a.id)).map((a) => a.id);

  const renderPrintedStory = (story: Article, compactMode: boolean) => {
    const isSaved = savedIds.has(story.id);
    const isRead = readIds.has(story.id);
    const readMins = estimateReadingMinutes(story.contentHtml);
    const showHero =
      Boolean(story.imageUrl) && !story.contentHtml.includes(story.imageUrl || '');

    const dragStyle = storyGesture.isDragging
      ? {
          transform: `translate3d(${storyGesture.offsetX}px, ${storyGesture.offsetY}px, 0)`,
          transition: 'none',
        }
      : undefined;

    return (
      <div
        className="paper-pushed-sheet pushed-sheet-pane"
        ref={storySheetRef}
        data-dragging={storyGesture.isDragging}
        style={dragStyle}
      >
        {storyGesture.mode === 'pull-down' && (
          <div className="pull-back-pill" data-ready={storyGesture.ready} role="status">
            {storyGesture.ready ? (
              <>
                <Check size={14} aria-hidden="true" />
                {compactMode ? 'ปล่อยเพื่อกลับหน้าหนึ่ง' : 'ปล่อยเพื่อกลับหน้าสอง'}
              </>
            ) : (
              <>
                <ArrowDown size={14} aria-hidden="true" />
                {compactMode ? 'ดึงลงเพื่อกลับหน้าหนึ่ง' : 'ดึงลงเพื่อกลับหน้าสอง'}
              </>
            )}
          </div>
        )}

        {storyGesture.mode === 'swipe-right' && (
          <div className="swipe-edge-pill" data-ready={storyGesture.ready} aria-hidden="true">
            <ArrowLeft size={15} />
            {storyGesture.ready ? 'ปล่อยเพื่อย้อนกลับ' : 'ปัดขวาเพื่อย้อนกลับ'}
          </div>
        )}

        <div className="paper-story-scroll" ref={storyScrollRef}>
          <div className="paper-story-sheet">
        <div className="paper-story-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="paper-action-pill"
              id={compactMode ? 'btn-reader-back' : 'btn-paper-close-story'}
              onClick={onCloseArticle}
            >
              {compactMode ? (
                <>
                  <ArrowLeft size={15} aria-hidden="true" />
                  กลับหน้าหนึ่ง
                </>
              ) : (
                <>
                  <X size={15} aria-hidden="true" />
                  กลับสู่หน้าสอง
                </>
              )}
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="ข่าวก่อนหน้า"
              disabled={activeIndex <= 0}
              style={{ opacity: activeIndex <= 0 ? 0.35 : 1 }}
              onClick={() => {
                if (activeIndex > 0) onSelectArticle(articles[activeIndex - 1]);
              }}
            >
              <ChevronUp size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="ข่าวถัดไป"
              disabled={activeIndex < 0 || activeIndex >= articles.length - 1}
              style={{
                opacity: activeIndex < 0 || activeIndex >= articles.length - 1 ? 0.35 : 1,
              }}
              onClick={() => {
                if (activeIndex >= 0 && activeIndex < articles.length - 1) {
                  onSelectArticle(articles[activeIndex + 1]);
                }
              }}
            >
              <ChevronDown size={17} aria-hidden="true" />
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              className="icon-btn"
              aria-label="ลดขนาดตัวอักษร"
              onClick={() =>
                onUpdateSettings({
                  fontSize: Math.max(14, readerSettings.fontSize - 1),
                })
              }
            >
              <Minus size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="เพิ่มขนาดตัวอักษร"
              onClick={() =>
                onUpdateSettings({
                  fontSize: Math.min(23, readerSettings.fontSize + 1),
                })
              }
            >
              <Plus size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="paper-action-pill"
              aria-pressed={isSaved}
              onClick={() => onToggleSave(story.id)}
            >
              <Bookmark
                size={14}
                style={isSaved ? { fill: 'currentColor' } : undefined}
                aria-hidden="true"
              />
              {isSaved ? 'ตัดเก็บแล้ว' : 'ตัดเก็บ'}
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={isRead ? 'ทำเครื่องหมายว่ายังไม่อ่าน' : 'ทำเครื่องหมายว่าอ่านแล้ว'}
              aria-pressed={isRead}
              onClick={() => onToggleRead(story.id)}
            >
              <Check size={16} aria-hidden="true" />
            </button>
            <a
              href={story.link}
              target="_blank"
              rel="noopener noreferrer"
              className="icon-btn"
              aria-label="เปิดต้นฉบับบนเว็บ"
            >
              <ExternalLink size={15} aria-hidden="true" />
            </a>
          </div>
        </div>

        <article
          className="paper-story-article"
          style={{ ['--reader-font-size' as string]: `${readerSettings.fontSize}px` }}
        >
          <div className="paper-kicker">
            <span>{story.folder}</span>
            <span aria-hidden="true">·</span>
            <span>{story.feedTitle}</span>
          </div>
          <h2 className="paper-story-headline">{story.title}</h2>
          <div className="paper-byline">
            <span>โดย {story.author}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={story.publishedAt}>
              {formatRelativeTimeThai(story.publishedAt)}
            </time>
            <span aria-hidden="true">·</span>
            <span>อ่าน ~{readMins} นาที</span>
          </div>

          {showHero && story.imageUrl && (
            <figure className="paper-figure" data-photo={readerSettings.photoStyle}>
              <img
                src={story.imageUrl}
                alt=""
                className="paper-photo"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
              <figcaption className="paper-caption">ภาพประกอบจาก {story.feedTitle}</figcaption>
            </figure>
          )}

          <div
            ref={storyBodyRef}
            className="paper-story-body reader-content"
            data-photo={readerSettings.photoStyle}
          />

          <div className="paper-story-footer">
            <span>พิมพ์จากฟีดต้นฉบับ · {story.feedTitle}</span>
            <a
              href={story.link}
              target="_blank"
              rel="noopener noreferrer"
              className="paper-action-pill"
              style={{ textDecoration: 'none' }}
            >
              อ่านต้นฉบับเต็ม
              <ExternalLink size={13} aria-hidden="true" />
            </a>
          </div>
        </article>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className="newspaper-root"
      data-compact={isCompact}
      data-hinge={hasHinge}
      data-photo={readerSettings.photoStyle}
    >
      {/* Classic Broadsheet Masthead */}
      <header className="paper-masthead" data-side-rail={hasSideRail}>
        {hasSideRail ? (
          <div className="paper-masthead-solo">
            <h1 className="paper-masthead-title">THE DUO TIMES</h1>
          </div>
        ) : (
          <div className="paper-masthead-top">
            <div className="paper-masthead-controls">
              {menuSide === 'left' && (
                <button
                  type="button"
                  className="icon-btn"
                  id="btn-open-drawer"
                  aria-label="เปิดแหล่งข่าวและฟีด"
                  title="แหล่งข่าว & โฟลเดอร์"
                  onClick={onOpenDrawer}
                >
                  <Menu size={19} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className="paper-mode-switch"
                id="btn-switch-to-feedly"
                onClick={() => onUpdateSettings({ layoutMode: 'feedly' })}
                title="สลับกลับเป็นมุมมอง Feedly"
              >
                <LayoutList size={14} aria-hidden="true" />
                <span>Feedly</span>
              </button>
            </div>

            <div className="paper-title-block">
              <h1 className="paper-masthead-title">THE DUO TIMES</h1>
            </div>

            <div className="paper-masthead-controls" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="icon-btn"
                id="btn-toggle-scroll-read"
                aria-label={
                  readerSettings.autoMarkReadOnScroll
                    ? 'ปิดการทำเครื่องหมายอ่านแล้วเมื่อเลื่อนผ่าน'
                    : 'เปิดการทำเครื่องหมายอ่านแล้วเมื่อเลื่อนผ่าน'
                }
                aria-pressed={readerSettings.autoMarkReadOnScroll}
                title={
                  readerSettings.autoMarkReadOnScroll
                    ? 'สกอลล์ผ่าน = อ่านแล้ว (เปิดอยู่ — กดเพื่อปิด)'
                    : 'สกอลล์ผ่าน = อ่านแล้ว (ปิดอยู่ — กดเพื่อเปิด)'
                }
                onClick={() =>
                  onUpdateSettings({
                    autoMarkReadOnScroll: !readerSettings.autoMarkReadOnScroll,
                  })
                }
              >
                {readerSettings.autoMarkReadOnScroll ? (
                  <Eye size={17} aria-hidden="true" />
                ) : (
                  <EyeOff size={17} aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                className="icon-btn"
                id="btn-toggle-photo-style"
                aria-label={
                  readerSettings.photoStyle === 'halftone'
                    ? 'เปลี่ยนภาพเป็นสีปกติ'
                    : 'เปลี่ยนภาพเป็นพิมพ์ขาวดำ Halftone'
                }
                aria-pressed={readerSettings.photoStyle === 'halftone'}
                title={
                  readerSettings.photoStyle === 'halftone'
                    ? 'ภาพพิมพ์ Halftone (กดเพื่อดูภาพสี)'
                    : 'ภาพสีปกติ (กดเพื่อดูแบบพิมพ์ Halftone)'
                }
                onClick={() =>
                  onUpdateSettings({
                    photoStyle: readerSettings.photoStyle === 'halftone' ? 'color' : 'halftone',
                  })
                }
              >
                <ImageIcon size={17} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-btn"
                id="btn-refresh-feeds"
                aria-label="พิมพ์ฉบับใหม่ล่าสุด"
                title="อัปเดตฉบับล่าสุด"
                onClick={onRefresh}
                disabled={isLoading}
              >
                <RefreshCw size={16} className={isLoading ? 'spin' : undefined} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-btn"
                id="btn-open-settings"
                aria-label="ตั้งค่าหนังสือพิมพ์และธีม"
                title="ตั้งค่าธีมและการพิมพ์"
                onClick={onOpenSettings}
              >
                <Settings size={17} aria-hidden="true" />
              </button>
              {menuSide === 'right' && (
                <button
                  type="button"
                  className="icon-btn"
                  id="btn-open-drawer"
                  aria-label="เปิดแหล่งข่าวและฟีด"
                  title="แหล่งข่าว & โฟลเดอร์"
                  onClick={onOpenDrawer}
                >
                  <Menu size={19} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}

        <div className="paper-dateline">
          <span>{dateLine}</span>
          <span className="paper-dateline-center">
            {isCompact
              ? 'ฉบับพับจอนอก 5.4"'
              : hasHinge
                ? 'ฉบับกางสองหน้า · หลบรอยพับ iPhone Duo'
                : 'ฉบับรายวัน · สองหน้าคู่'}
            {readerSettings.autoMarkReadOnScroll ? ' · สกอลล์ผ่าน = อ่านแล้ว' : ''}
          </span>
          <span>
            เหลือยังไม่อ่าน {allUnreadIds.length}/{articles.length}
          </span>
        </div>

        <nav className="paper-sections" aria-label="หน้าและหมวดหมู่หนังสือพิมพ์">
          <button
            type="button"
            className="paper-section-tab"
            aria-current={
              selection.kind === 'unread' || selection.kind === 'all' ? 'page' : undefined
            }
            onClick={() => {
              onSelectSection({ kind: smartFilter === 'all' ? 'all' : 'unread' });
              onCloseArticle();
            }}
          >
            หน้าหนึ่ง
          </button>
          {folders.map((folder) => (
            <button
              key={folder}
              type="button"
              className="paper-section-tab"
              aria-current={
                selection.kind === 'folder' && selection.folder === folder ? 'page' : undefined
              }
              onClick={() => {
                onSelectSection({ kind: 'folder', folder });
                onCloseArticle();
              }}
            >
              {folder}
            </button>
          ))}
          <button
            type="button"
            className="paper-section-tab"
            aria-current={selection.kind === 'saved' ? 'page' : undefined}
            onClick={() => {
              onSelectSection({ kind: 'saved' });
              onCloseArticle();
            }}
          >
            คลิปที่เก็บไว้{savedCount > 0 ? ` (${savedCount})` : ''}
          </button>
          {selection.kind !== 'saved' && (
            <button
              type="button"
              className="paper-section-tab"
              id="btn-paper-toggle-unread"
              aria-pressed={smartFilter === 'unread'}
              style={{ marginInlineStart: 'auto' }}
              onClick={() =>
                onChangeFilter(smartFilter === 'unread' ? 'all' : 'unread')
              }
            >
              {smartFilter === 'unread' ? 'เฉพาะยังไม่อ่าน' : 'รวมข่าวที่อ่านแล้ว'}
            </button>
          )}
          <button
            type="button"
            className="paper-section-tab paper-add-tab"
            style={selection.kind !== 'saved' ? { marginInlineStart: 0 } : undefined}
            id="btn-open-add-feed"
            onClick={onOpenAddFeed}
          >
            + เพิ่มแหล่งข่าว
          </button>
        </nav>
      </header>

      {failedFeeds.length > 0 && (
        <div className="failed-feeds-bar failed-feeds-bar-paper" role="region" aria-label="ฟีดที่เชื่อมต่อไม่ได้">
          <div className="failed-feeds-bar-top">
            <span className="failed-feeds-bar-title">
              <AlertTriangle size={14} aria-hidden="true" />
              {failedFeeds.length} ฟีดเชื่อมต่อไม่ได้
            </span>
            {failedFeeds.length > 1 && (
              <button
                type="button"
                className="failed-delete-all-btn"
                id="btn-paper-remove-all-failed"
                onClick={onRemoveFailedFeeds}
              >
                ลบทั้งหมด ({failedFeeds.length})
              </button>
            )}
          </div>
          <div className="failed-feeds-chips">
            {failedFeeds.map((item) => (
              <div className="failed-feed-chip" key={item.id} title={item.message}>
                <span className="failed-feed-chip-name">{item.title}</span>
                <button
                  type="button"
                  className="failed-delete-one-btn"
                  aria-label={`ลบฟีด ${item.title}`}
                  onClick={() => onRemoveFeed(item.id)}
                >
                  <Trash2 size={12} aria-hidden="true" />
                  ลบ
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Broadsheet Body */}
      {isLoading && articles.length === 0 ? (
        <div className="reader-empty">
          <RefreshCw size={26} className="spin" aria-hidden="true" />
          <p style={{ fontFamily: 'var(--font-masthead)' }}>กำลังจัดเรียงหน้าหนังสือพิมพ์เช้านี้...</p>
        </div>
      ) : articles.length === 0 ? (
        <div className="reader-empty">
          <Sparkles size={28} aria-hidden="true" />
          <p style={{ fontFamily: 'var(--font-masthead)', fontSize: '1.1rem', margin: 0 }}>
            {smartFilter === 'unread' && selection.kind !== 'saved'
              ? 'อ่านครบทุกข่าวในฉบับนี้แล้ว ✓'
              : 'ยังไม่มีข่าวในหน้านี้'}
          </p>
          <p style={{ margin: 0, fontSize: '0.88rem' }}>
            {smartFilter === 'unread' && selection.kind !== 'saved'
              ? 'สามารถกดดูข่าวที่อ่านแล้วทั้งหมด หรือกดรีเฟรชเพื่อพิมพ์ฉบับใหม่'
              : 'เลือกหมวดอื่นด้านบน หรือกด "+ เพิ่มแหล่งข่าว" เพื่อเติมฟีด RSS'}
          </p>
          {smartFilter === 'unread' && selection.kind !== 'saved' && (
            <button
              type="button"
              className="paper-stamp-btn"
              onClick={() => onChangeFilter('all')}
            >
              ดูข่าวที่อ่านแล้วทั้งหมด
            </button>
          )}
        </div>
      ) : (
        /* Persistent Spread Container: keeps Front Page & Page 2 mounted underneath pushed story sheets */
        <div className="paper-spread-stage">
          <div className="paper-spread">
            {/* LEFT PAGE (Page 1 — Lead Front Page) */}
            <section
              className="paper-page paper-page-left"
              ref={leftPageRef}
              aria-label="หน้าซ้าย หนังสือพิมพ์หน้าหนึ่ง"
            >
              {leadStory && (
                <article
                  className="paper-lead-card"
                  data-article-id={leadStory.id}
                  data-selected={selectedArticle?.id === leadStory.id}
                  data-read={readIds.has(leadStory.id)}
                >
                  <button
                    type="button"
                    className="paper-card-btn"
                    onClick={() => onSelectArticle(leadStory)}
                  >
                    <div className="paper-kicker">
                      <span>พาดหัวหลัก</span>
                      <span aria-hidden="true">·</span>
                      <span>{leadStory.feedTitle}</span>
                      {readIds.has(leadStory.id) && (
                        <span className="paper-read-tick">✓ อ่านแล้ว</span>
                      )}
                    </div>
                    <h2 className="paper-lead-headline">{leadStory.title}</h2>
                    {leadStory.imageUrl && (
                      <figure className="paper-figure" data-photo={readerSettings.photoStyle}>
                        <img
                          src={leadStory.imageUrl}
                          alt=""
                          className="paper-photo paper-lead-photo"
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      </figure>
                    )}
                    <p className="paper-lead-deck">{leadStory.summary}</p>
                    <div className="paper-meta-line">
                      <span>{leadStory.author}</span>
                      <span aria-hidden="true">·</span>
                      <time dateTime={leadStory.publishedAt}>
                        {formatRelativeTimeThai(leadStory.publishedAt)}
                      </time>
                    </div>
                  </button>
                </article>
              )}

              {subLeadStories.length > 0 && (
                <div className="paper-sub-columns">
                  {subLeadStories.map((story) => (
                    <article
                      key={story.id}
                      className="paper-col-card"
                      data-article-id={story.id}
                      data-selected={selectedArticle?.id === story.id}
                      data-read={readIds.has(story.id)}
                    >
                      <button
                        type="button"
                        className="paper-card-btn"
                        onClick={() => onSelectArticle(story)}
                      >
                        <div className="paper-kicker">
                          <span>{story.feedTitle}</span>
                          {readIds.has(story.id) && <span className="paper-read-tick">✓</span>}
                        </div>
                        <h3 className="paper-sub-headline">{story.title}</h3>
                        <p className="paper-col-summary">{story.summary}</p>
                        <div className="paper-meta-line">
                          <time dateTime={story.publishedAt}>
                            {formatRelativeTimeThai(story.publishedAt)}
                          </time>
                        </div>
                      </button>
                    </article>
                  ))}
                </div>
              )}

              {/* On Compact 5.4" outer display, show the rest of the paper cleanly below */}
              {(isCompact ? articles.slice(3, 24) : leftExtraStories).length > 0 && (
                <div className="paper-dispatch-block">
                  <div className="paper-block-label">
                    {isCompact ? 'ข่าวอื่นในฉบับ' : 'คอลัมน์เพิ่มเติมหน้าหนึ่ง'}
                  </div>
                  {(isCompact ? articles.slice(3, 24) : leftExtraStories).map((story) => (
                    <button
                      key={story.id}
                      type="button"
                      className="paper-brief-row"
                      data-article-id={story.id}
                      data-selected={selectedArticle?.id === story.id}
                      data-read={readIds.has(story.id)}
                      onClick={() => onSelectArticle(story)}
                    >
                      <div className="paper-brief-top">
                        <span className="paper-brief-source">{story.feedTitle}</span>
                        <span className="paper-brief-time">
                          {readIds.has(story.id) ? '✓ ' : ''}
                          {formatRelativeTimeThai(story.publishedAt)}
                        </span>
                      </div>
                      <div className="paper-brief-title">{story.title}</div>
                    </button>
                  ))}
                </div>
              )}

              {/* Editorial Page-End Stamp for Left Page */}
              <div className="paper-page-stamp">
                {leftUnreadIds.length > 0 ? (
                  <button
                    type="button"
                    className="paper-stamp-btn"
                    id="btn-stamp-left-page"
                    onClick={() => onMarkReadBatch(leftUnreadIds)}
                  >
                    <CheckCheck size={15} aria-hidden="true" />
                    {isCompact
                      ? `ประทับตราอ่านจบหน้าหนึ่ง (${leftUnreadIds.length} เรื่อง)`
                      : `ประทับตราอ่านจบหน้าซ้าย (${leftUnreadIds.length} เรื่อง)`}
                  </button>
                ) : (
                  <span className="paper-stamp-done">
                    ✓ อ่านครบทุกเรื่องใน{isCompact ? 'หน้าหนึ่ง' : 'หน้าซ้าย'}แล้ว
                  </span>
                )}
              </div>
            </section>

            {/* CENTER PAPER FOLD CREASE (Hinge-safe gutter on iPhone Duo & Desktop) */}
            {!isCompact && (
              <div className="paper-fold-crease" aria-hidden="true">
                {hasHinge && <span className="duo-hinge-pill">FOLD</span>}
              </div>
            )}

            {/* RIGHT PAGE (Page 2 stays mounted underneath pushed Story Sheet!) */}
            {!isCompact && (
              <section
                className="paper-page-right-shell"
                aria-label="หน้าขวา หนังสือพิมพ์หน้าสอง"
              >
                <div className="paper-page paper-page-right" ref={rightPageRef}>
                  {rightFeatureStory && (
                    <article
                      className="paper-feature-right"
                      data-article-id={rightFeatureStory.id}
                      data-read={readIds.has(rightFeatureStory.id)}
                    >
                      <button
                        type="button"
                        className="paper-card-btn"
                        onClick={() => onSelectArticle(rightFeatureStory)}
                      >
                        <div className="paper-kicker">
                          <span>หน้าสอง · {rightFeatureStory.folder}</span>
                          <span aria-hidden="true">·</span>
                          <span>{rightFeatureStory.feedTitle}</span>
                          {readIds.has(rightFeatureStory.id) && (
                            <span className="paper-read-tick">✓ อ่านแล้ว</span>
                          )}
                        </div>
                        <h2 className="paper-right-headline">{rightFeatureStory.title}</h2>
                        {rightFeatureStory.imageUrl && (
                          <figure className="paper-figure" data-photo={readerSettings.photoStyle}>
                            <img
                              src={rightFeatureStory.imageUrl}
                              alt=""
                              className="paper-photo paper-right-photo"
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                            />
                          </figure>
                        )}
                        <p className="paper-col-summary">{rightFeatureStory.summary}</p>
                      </button>
                    </article>
                  )}

                  {rightColumnStories.length > 0 && (
                    <div className="paper-sub-columns">
                      {rightColumnStories.map((story) => (
                        <article
                          key={story.id}
                          className="paper-col-card"
                          data-article-id={story.id}
                          data-read={readIds.has(story.id)}
                        >
                          <button
                            type="button"
                            className="paper-card-btn"
                            onClick={() => onSelectArticle(story)}
                          >
                            <div className="paper-kicker">
                              <span>{story.feedTitle}</span>
                              {readIds.has(story.id) && <span className="paper-read-tick">✓</span>}
                            </div>
                            <h3 className="paper-sub-headline">{story.title}</h3>
                            <p className="paper-col-summary">{story.summary}</p>
                          </button>
                        </article>
                      ))}
                    </div>
                  )}

                  {briefStories.length > 0 && (
                    <div className="paper-dispatch-block">
                      <div className="paper-block-label">ข่าวสั้นในฉบับ (In Brief)</div>
                      {briefStories.map((story) => (
                        <button
                          key={story.id}
                          type="button"
                          className="paper-brief-row"
                          data-article-id={story.id}
                          data-read={readIds.has(story.id)}
                          onClick={() => onSelectArticle(story)}
                        >
                          <div className="paper-brief-top">
                            <span className="paper-brief-source">{story.feedTitle}</span>
                            <span className="paper-brief-time">
                              {savedIds.has(story.id) ? '★ ' : ''}
                              {readIds.has(story.id) ? '✓ ' : ''}
                              {formatRelativeTimeThai(story.publishedAt)}
                            </span>
                          </div>
                          <div className="paper-brief-title">{story.title}</div>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Editorial Page-End Stamp for Right Page + Full Issue */}
                  <div className="paper-page-stamp">
                    {rightUnreadIds.length > 0 ? (
                      <button
                        type="button"
                        className="paper-stamp-btn"
                        id="btn-stamp-right-page"
                        onClick={() => onMarkReadBatch(rightUnreadIds)}
                      >
                        <CheckCheck size={15} aria-hidden="true" />
                        ประทับตราอ่านจบหน้าขวา ({rightUnreadIds.length} เรื่อง)
                      </button>
                    ) : (
                      <span className="paper-stamp-done">✓ อ่านครบทุกเรื่องในหน้าขวาแล้ว</span>
                    )}

                    {allUnreadIds.length > 0 && (
                      <button
                        type="button"
                        className="paper-action-pill"
                        id="btn-stamp-full-issue"
                        onClick={() => onMarkReadBatch(allUnreadIds)}
                      >
                        อ่านจบทั้งฉบับ ({allUnreadIds.length})
                      </button>
                    )}
                  </div>
                </div>

                {selectedArticle && (
                  <div className="pushed-sheet-backdrop" role="presentation">
                    {renderPrintedStory(selectedArticle, false)}
                  </div>
                )}
              </section>
            )}
          </div>

          {isCompact && selectedArticle && (
            <div className="pushed-sheet-backdrop" role="presentation">
              {renderPrintedStory(selectedArticle, true)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
