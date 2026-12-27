import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  Bookmark,
  CheckCheck,
  Eye,
  EyeOff,
  Languages,
  LayoutList,
  Menu,
  Newspaper,
  RefreshCw,
  Rows3,
  Search,
  X,
} from 'lucide-react';
import { formatRelativeTimeThai } from '../core/feedClient';
import type { Article, DuoEnvironment, FeedDensity, SmartFilter } from '../core/types';
import type { TranslatedHeadline } from '../hooks/useAutoTranslateHeadlines';
import { usePullToRefresh } from '../hooks/usePullToRefresh';
import { useScrollMarkRead } from '../hooks/useScrollMarkRead';

interface FeedListPaneProps {
  heading: string;
  articles: Article[];
  selectedArticleId: string | null;
  readIds: Set<string>;
  savedIds: Set<string>;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  smartFilter: SmartFilter;
  onSmartFilterChange: (next: SmartFilter) => void;
  density: FeedDensity;
  onToggleDensity: () => void;
  autoMarkReadOnScroll: boolean;
  onToggleAutoMarkReadOnScroll: () => void;
  autoTranslateHeadlines: boolean;
  onToggleAutoTranslateHeadlines: () => void;
  translatedHeadlines: Record<string, TranslatedHeadline>;
  isTranslatingHeadlines: boolean;
  onMarkReadBatch: (ids: string[]) => void;
  scrollResetKey: string;
  isLoading: boolean;
  lastUpdatedAt: string | null;
  duoEnv: DuoEnvironment;
  showMenuButton: boolean;
  menuSide: 'left' | 'right';
  hasSideRail: boolean;
  onOpenDrawer: () => void;
  onSwitchToNewspaper: () => void;
  onRefresh: () => void;
  onMarkAllRead: () => void;
  onSelectArticle: (article: Article) => void;
}

export function FeedListPane({
  heading,
  articles,
  selectedArticleId,
  readIds,
  savedIds,
  searchQuery,
  onSearchChange,
  smartFilter,
  onSmartFilterChange,
  density,
  onToggleDensity,
  autoMarkReadOnScroll,
  onToggleAutoMarkReadOnScroll,
  autoTranslateHeadlines,
  onToggleAutoTranslateHeadlines,
  translatedHeadlines,
  isTranslatingHeadlines,
  onMarkReadBatch,
  scrollResetKey,
  isLoading,
  lastUpdatedAt,
  duoEnv,
  showMenuButton,
  menuSide,
  hasSideRail,
  onOpenDrawer,
  onSwitchToNewspaper,
  onRefresh,
  onMarkAllRead,
  onSelectArticle,
}: FeedListPaneProps) {
  const paneRef = useRef<HTMLElement>(null);
  const listScrollRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [brokenThumbs, setBrokenThumbs] = useState<Set<string>>(() => new Set());

  const isCompact = duoEnv.mode === 'compact';
  const showSearchBox = !isCompact || searchOpen || searchQuery.trim().length > 0;

  useEffect(() => {
    if (isCompact || !selectedArticleId || !listScrollRef.current) return;
    const cards = listScrollRef.current.querySelectorAll<HTMLElement>('.article-card[data-selected="true"]');
    const activeCard = cards[0];
    if (activeCard) {
      activeCard.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [isCompact, selectedArticleId]);

  useScrollMarkRead({
    containerRef: listScrollRef,
    enabled: autoMarkReadOnScroll,
    readIds,
    onMarkRead: onMarkReadBatch,
    resetKey: scrollResetKey,
  });

  const pullRefresh = usePullToRefresh({
    containerRef: paneRef,
    scrollRef: listScrollRef,
    enabled: true,
    isRefreshing: isLoading,
    onRefresh,
  });

  const unreadInList = articles.reduce(
    (count, art) => (readIds.has(art.id) ? count : count + 1),
    0,
  );

  const inlineMetaText = isLoading
    ? 'กำลังอัปเดต...'
    : isTranslatingHeadlines
      ? 'กำลังแปล...'
      : lastUpdatedAt
        ? formatRelativeTimeThai(lastUpdatedAt)
        : null;

  const menuButton = showMenuButton ? (
    <button
      type="button"
      className="icon-btn"
      id="btn-open-drawer"
      aria-label="เปิดเมนูฟีดข่าว"
      title="เมนูฟีดและหมวดหมู่"
      onClick={onOpenDrawer}
    >
      <Menu size={20} aria-hidden="true" />
    </button>
  ) : null;

  const handleToggleCompactSearch = () => {
    if (showSearchBox) {
      onSearchChange('');
      setSearchOpen(false);
    } else {
      setSearchOpen(true);
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  };

  return (
    <section
      className="feed-pane"
      ref={paneRef}
      data-compact={isCompact}
      aria-label="รายการข่าว"
    >
      {pullRefresh.isPulling && (
        <div
          className="pull-refresh-pill"
          data-ready={pullRefresh.ready}
          role="status"
          style={{
            transform: `translate3d(-50%, ${Math.max(0, pullRefresh.pullPx - 36)}px, 0)`,
          }}
        >
          {pullRefresh.ready ? (
            <>
              <RefreshCw size={14} aria-hidden="true" />
              {smartFilter === 'unread'
                ? 'ปล่อยเพื่อรีเฟรชและเอาข่าวที่อ่านแล้วออก'
                : 'ปล่อยเพื่อรีเฟรชข่าวล่าสุด'}
            </>
          ) : (
            <>
              <ArrowDown size={14} aria-hidden="true" />
              {smartFilter === 'unread'
                ? 'ดึงลงเพื่อรีเฟรชและเอาข่าวที่อ่านแล้วออก'
                : 'ดึงลงเพื่อรีเฟรชข่าวล่าสุด'}
            </>
          )}
        </div>
      )}
      <header className="feed-topbar">
        <div className="feed-topbar-row">
          <div className="feed-heading-group">
            {!hasSideRail && menuSide === 'left' && menuButton}
            <h1 className="feed-heading">{heading}</h1>
            {isCompact && inlineMetaText && (
              <span className="feed-inline-meta">· {inlineMetaText}</span>
            )}
          </div>

          {hasSideRail ? (
            <div className="feed-compact-actions">
              <button
                type="button"
                className="icon-btn feed-mini-icon-btn"
                id="btn-toggle-translate-headlines"
                aria-label={
                  autoTranslateHeadlines
                    ? 'ปิดการแปลพาดหัวข่าวต่างประเทศอัตโนมัติ'
                    : 'เปิดการแปลพาดหัวข่าวต่างประเทศอัตโนมัติ'
                }
                aria-pressed={autoTranslateHeadlines}
                title={autoTranslateHeadlines ? 'แปลพาดหัวไทย (เปิด)' : 'แปลพาดหัวไทย (ปิด)'}
                onClick={onToggleAutoTranslateHeadlines}
              >
                <Languages size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-btn feed-mini-icon-btn"
                id="btn-toggle-compact-search"
                aria-label={showSearchBox ? 'ปิดช่องค้นหา' : 'ค้นหาข่าว'}
                aria-pressed={showSearchBox}
                onClick={handleToggleCompactSearch}
              >
                {showSearchBox ? (
                  <X size={15} aria-hidden="true" />
                ) : (
                  <Search size={15} aria-hidden="true" />
                )}
              </button>
              {unreadInList > 0 && <span className="nav-count">{unreadInList}</span>}
            </div>
          ) : (
            <div className="toolbar-actions">
            {isCompact && (
              <button
                type="button"
                className="icon-btn"
                id="btn-toggle-compact-search"
                aria-label={showSearchBox ? 'ปิดช่องค้นหา' : 'ค้นหาข่าว'}
                aria-pressed={showSearchBox}
                onClick={handleToggleCompactSearch}
              >
                {showSearchBox ? (
                  <X size={17} aria-hidden="true" />
                ) : (
                  <Search size={17} aria-hidden="true" />
                )}
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              id="btn-toggle-translate-headlines"
              aria-label={
                autoTranslateHeadlines
                  ? 'ปิดการแปลพาดหัวข่าวต่างประเทศอัตโนมัติ'
                  : 'เปิดการแปลพาดหัวข่าวต่างประเทศอัตโนมัติ'
              }
              aria-pressed={autoTranslateHeadlines}
              title={
                autoTranslateHeadlines
                  ? 'แปลพาดหัวข่าวต่างประเทศอัตโนมัติ (เปิดอยู่ — กดเพื่อปิด)'
                  : 'แปลพาดหัวข่าวต่างประเทศอัตโนมัติ (ปิดอยู่ — กดเพื่อเปิด)'
              }
              onClick={onToggleAutoTranslateHeadlines}
            >
              <Languages size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn"
              id="btn-toggle-scroll-read"
              aria-label={
                autoMarkReadOnScroll
                  ? 'ปิดการทำเครื่องหมายอ่านแล้วเมื่อเลื่อนผ่าน'
                  : 'เปิดการทำเครื่องหมายอ่านแล้วเมื่อเลื่อนผ่าน'
              }
              aria-pressed={autoMarkReadOnScroll}
              title={
                autoMarkReadOnScroll
                  ? 'สกอลล์ผ่าน = อ่านแล้ว (เปิดอยู่ — กดเพื่อปิด)'
                  : 'สกอลล์ผ่าน = อ่านแล้ว (ปิดอยู่ — กดเพื่อเปิด)'
              }
              onClick={onToggleAutoMarkReadOnScroll}
            >
              {autoMarkReadOnScroll ? (
                <Eye size={18} aria-hidden="true" />
              ) : (
                <EyeOff size={18} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              className="icon-btn"
              id="btn-switch-to-newspaper"
              aria-label="สลับเป็นมุมมองหนังสือพิมพ์ (PaperDuo)"
              title="อ่านแบบหนังสือพิมพ์ (PaperDuo)"
              onClick={onSwitchToNewspaper}
            >
              <Newspaper size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={density === 'magazine' ? 'สลับเป็นมุมมองกะทัดรัด' : 'สลับเป็นมุมมองนิตยสาร'}
              title={density === 'magazine' ? 'มุมมองกะทัดรัด' : 'มุมมองนิตยสาร'}
              onClick={onToggleDensity}
            >
              {density === 'magazine' ? (
                <Rows3 size={18} aria-hidden="true" />
              ) : (
                <LayoutList size={18} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="ทำเครื่องหมายว่าอ่านแล้วทั้งหมด"
              title="อ่านแล้วทั้งหมด"
              onClick={onMarkAllRead}
            >
              <CheckCheck size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn"
              id="btn-refresh-feeds"
              aria-label="รีเฟรชข่าวล่าสุด"
              title="รีเฟรชข่าวล่าสุด"
              onClick={onRefresh}
              disabled={isLoading}
            >
              <RefreshCw
                size={17}
                className={isLoading ? 'spin' : undefined}
                aria-hidden="true"
              />
            </button>
            {menuSide === 'right' && menuButton}
            </div>
          )}
        </div>

        {showSearchBox && (
          <div className="search-filter-row">
            <div className="search-box">
              <Search size={15} className="search-box-icon" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="search"
                className="search-input"
                id="input-search-articles"
                placeholder="ค้นหาหัวข้อข่าวหรือแหล่งข่าว..."
                aria-label="ค้นหาข่าว"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
              />
            </div>
          </div>
        )}

        <div className="filter-tabs" role="group" aria-label="ตัวกรองข่าว">
          <button
            type="button"
            className="filter-tab"
            aria-pressed={smartFilter === 'unread'}
            onClick={() => onSmartFilterChange('unread')}
          >
            ยังไม่อ่าน
          </button>
          <button
            type="button"
            className="filter-tab"
            aria-pressed={smartFilter === 'all'}
            onClick={() => onSmartFilterChange('all')}
          >
            ทั้งหมด
          </button>
          <button
            type="button"
            className="filter-tab"
            aria-pressed={smartFilter === 'saved'}
            onClick={() => onSmartFilterChange('saved')}
          >
            บันทึกไว้
          </button>
        </div>
      </header>

      {!isCompact && (lastUpdatedAt || isLoading || isTranslatingHeadlines) && (
        <div className="feed-status-banner">
          <span>
            {isLoading
              ? 'กำลังอัปเดตข่าวล่าสุด...'
              : `${articles.length} บทความ${lastUpdatedAt ? ` · ${formatRelativeTimeThai(lastUpdatedAt)}` : ''}`}
          </span>
          {autoTranslateHeadlines && isTranslatingHeadlines && (
            <span className="scroll-read-pill">
              <Languages size={11} aria-hidden="true" />
              กำลังแปลพาดหัว...
            </span>
          )}
        </div>
      )}

      <div
        className="feed-list-scroll"
        role="list"
        ref={listScrollRef}
        style={
          pullRefresh.isPulling
            ? {
                transform: `translate3d(0, ${pullRefresh.pullPx}px, 0)`,
                transition: 'none',
              }
            : undefined
        }
      >
        {isLoading && articles.length === 0 ? (
          <div className="reader-empty">
            <RefreshCw size={24} className="spin" aria-hidden="true" />
            <p>กำลังดึงข่าวสดจากฟีด RSS...</p>
          </div>
        ) : articles.length === 0 ? (
          <div className="reader-empty">
            <p style={{ margin: 0, fontWeight: 600 }}>
              {smartFilter === 'unread'
                ? 'อ่านครบทุกข่าวในหมวดนี้แล้ว ✓'
                : 'ไม่มีข่าวที่ตรงกับเงื่อนไข'}
            </p>
            <p style={{ margin: 0, fontSize: '0.86rem' }}>
              {smartFilter === 'unread'
                ? 'กดดูข่าวทั้งหมดหากต้องการย้อนกลับไปอ่านข่าวก่อนหน้า หรือกดรีเฟรชเพื่อเช็กข่าวใหม่'
                : 'ลองเปลี่ยนตัวกรอง ล้างคำค้นหา หรือกดรีเฟรชเพื่อดึงข่าวใหม่'}
            </p>
            {smartFilter === 'unread' && (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => onSmartFilterChange('all')}
              >
                ดูข่าวทั้งหมดที่อ่านแล้ว
              </button>
            )}
          </div>
        ) : (
          <>
            {articles.map((article) => {
              const isRead = readIds.has(article.id);
              const isSaved = savedIds.has(article.id);
              const isSelected = selectedArticleId === article.id;
              const thumbUrl = article.imageUrl?.trim() || '';
              const showThumb =
                density === 'magazine' && Boolean(thumbUrl) && !brokenThumbs.has(thumbUrl);
              const translated = autoTranslateHeadlines
                ? translatedHeadlines[article.id]
                : undefined;
              const displayTitle = translated?.title || article.title;
              const displaySummary = translated?.summary || article.summary;
              const showOriginTitle =
                Boolean(translated?.title) && translated?.title !== article.title;

              return (
                <button
                  type="button"
                  key={article.id}
                  role="listitem"
                  className="article-card"
                  data-article-id={article.id}
                  data-selected={isSelected}
                  data-read={isRead}
                  data-has-thumb={showThumb}
                  data-density={density}
                  onClick={() => onSelectArticle(article)}
                >
                  <div className="article-card-meta">
                    {!isRead && <span className="unread-dot" aria-label="ยังไม่อ่าน" />}
                    {article.feedFavicon && (
                      <img
                        src={article.feedFavicon}
                        alt=""
                        className="nav-favicon"
                        style={{ width: 14, height: 14 }}
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    )}
                    <span className="article-card-source">{article.feedTitle}</span>
                    <span aria-hidden="true">·</span>
                    <time dateTime={article.publishedAt}>
                      {formatRelativeTimeThai(article.publishedAt)}
                    </time>
                    {isSaved && (
                      <Bookmark
                        size={13}
                        className="article-card-bookmark"
                        aria-label="บันทึกไว้แล้ว"
                      />
                    )}
                  </div>

                  <div className="article-card-main" data-has-thumb={showThumb}>
                    <div className="article-card-heading-col">
                      <div className="article-card-title">{displayTitle}</div>
                      {showOriginTitle && (
                        <div className="article-card-origin-title">{article.title}</div>
                      )}
                    </div>

                    {showThumb && (
                      <div className="article-thumb-wrap">
                        <img
                          src={thumbUrl}
                          alt=""
                          className="article-thumb"
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={() => {
                            setBrokenThumbs((prev) => {
                              if (prev.has(thumbUrl)) return prev;
                              const next = new Set(prev);
                              next.add(thumbUrl);
                              return next;
                            });
                          }}
                        />
                      </div>
                    )}
                  </div>

                  {density === 'magazine' && displaySummary && (
                    <p className="article-card-summary">{displaySummary}</p>
                  )}
                </button>
              );
            })}

            <div className="feed-end-action">
              {unreadInList > 0 ? (
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={onMarkAllRead}
                >
                  <CheckCheck size={15} aria-hidden="true" />
                  สิ้นสุดรายการ · ทำเครื่องหมายว่าอ่านแล้วทั้งหมด ({unreadInList})
                </button>
              ) : (
                <span className="feed-end-done">✓ อ่านครบทุกข่าวในรายการนี้แล้ว</span>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
