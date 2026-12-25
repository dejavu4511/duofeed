import {
  Bookmark,
  CheckCheck,
  Columns2,
  LayoutList,
  Menu,
  Newspaper,
  RefreshCw,
  Rows3,
  Search,
  Smartphone,
} from 'lucide-react';
import { formatRelativeTimeThai } from '../core/feedClient';
import type { Article, DuoEnvironment, FeedDensity, SmartFilter } from '../core/types';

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
  isLoading: boolean;
  errorCount: number;
  lastUpdatedAt: string | null;
  duoEnv: DuoEnvironment;
  showMenuButton: boolean;
  showPreviewToggle: boolean;
  isPreviewBarOpen: boolean;
  onOpenDrawer: () => void;
  onTogglePreviewBar: () => void;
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
  isLoading,
  errorCount,
  lastUpdatedAt,
  duoEnv,
  showMenuButton,
  showPreviewToggle,
  isPreviewBarOpen,
  onOpenDrawer,
  onTogglePreviewBar,
  onSwitchToNewspaper,
  onRefresh,
  onMarkAllRead,
  onSelectArticle,
}: FeedListPaneProps) {
  const duoBadgeLabel =
    duoEnv.mode === 'compact'
      ? 'จอนอก / คอลัมน์เดียว'
      : duoEnv.horizontalSegments >= 2
        ? 'Duo กางจอ · หลบรอยพับ'
        : duoEnv.mode === 'dual-pane'
          ? 'Duo 2 คอลัมน์'
          : null;

  return (
    <section className="feed-pane" aria-label="รายการข่าว">
      <header className="feed-topbar">
        <div className="feed-topbar-row">
          <div className="feed-heading-group">
            {showMenuButton && (
              <button
                type="button"
                className="icon-btn"
                id="btn-open-drawer"
                aria-label="เปิดเมนูฟีดข่าว"
                onClick={onOpenDrawer}
              >
                <Menu size={20} aria-hidden="true" />
              </button>
            )}
            <h1 className="feed-heading">{heading}</h1>
          </div>

          <div className="toolbar-actions">
            <button
              type="button"
              className="icon-btn"
              id="btn-switch-to-newspaper"
              aria-label="สลับเป็นมุมมองหนังสือพิมพ์ (Biblio Times)"
              title="อ่านแบบหนังสือพิมพ์ (Biblio Times)"
              onClick={onSwitchToNewspaper}
            >
              <Newspaper size={18} aria-hidden="true" />
            </button>
            {showPreviewToggle && (
              <button
                type="button"
                className="icon-btn"
                id="btn-toggle-duo-preview"
                aria-label="จำลองหน้าจอ iPhone Duo"
                aria-pressed={isPreviewBarOpen}
                title="จำลองหน้าจอ iPhone Duo (จอนอก / กางจอ / Split View)"
                onClick={onTogglePreviewBar}
              >
                <Columns2 size={18} aria-hidden="true" />
              </button>
            )}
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
          </div>
        </div>

        <div className="search-filter-row">
          <div className="search-box">
            <Search size={15} className="search-box-icon" aria-hidden="true" />
            <input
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

        <div className="filter-tabs" role="group" aria-label="ตัวกรองข่าว">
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
            aria-pressed={smartFilter === 'unread'}
            onClick={() => onSmartFilterChange('unread')}
          >
            ยังไม่อ่าน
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

      {(errorCount > 0 || lastUpdatedAt || duoBadgeLabel) && (
        <div className="feed-status-banner">
          <span>
            {isLoading
              ? 'กำลังอัปเดตข่าวล่าสุด...'
              : `${articles.length} บทความ${lastUpdatedAt ? ` · ${formatRelativeTimeThai(lastUpdatedAt)}` : ''}`}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {duoBadgeLabel && (
              <span className="duo-status-tag" title="โหมดเลย์เอาต์ปัจจุบัน">
                {duoEnv.mode === 'compact' ? (
                  <Smartphone size={12} aria-hidden="true" />
                ) : (
                  <Columns2 size={12} aria-hidden="true" />
                )}
                {duoBadgeLabel}
              </span>
            )}
            {errorCount > 0 && (
              <span style={{ color: 'var(--danger)' }}>
                {errorCount} ฟีดเชื่อมต่อไม่ได้
              </span>
            )}
          </div>
        </div>
      )}

      <div className="feed-list-scroll" role="list">
        {isLoading && articles.length === 0 ? (
          <div className="reader-empty">
            <RefreshCw size={24} className="spin" aria-hidden="true" />
            <p>กำลังดึงข่าวสดจากฟีด RSS...</p>
          </div>
        ) : articles.length === 0 ? (
          <div className="reader-empty">
            <p style={{ margin: 0, fontWeight: 600 }}>ไม่มีข่าวที่ตรงกับเงื่อนไข</p>
            <p style={{ margin: 0, fontSize: '0.86rem' }}>
              ลองเปลี่ยนตัวกรอง ล้างคำค้นหา หรือกดรีเฟรชเพื่อดึงข่าวใหม่
            </p>
          </div>
        ) : (
          articles.map((article) => {
            const isRead = readIds.has(article.id);
            const isSaved = savedIds.has(article.id);
            const isSelected = selectedArticleId === article.id;
            const showThumb = density === 'magazine' && Boolean(article.imageUrl);

            return (
              <button
                type="button"
                key={article.id}
                role="listitem"
                className="article-card"
                data-selected={isSelected}
                data-read={isRead}
                data-has-thumb={showThumb}
                data-density={density}
                onClick={() => onSelectArticle(article)}
              >
                <div style={{ minInlineSize: 0 }}>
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
                    <span style={{ fontWeight: 600 }}>{article.feedTitle}</span>
                    <span aria-hidden="true">·</span>
                    <time dateTime={article.publishedAt}>
                      {formatRelativeTimeThai(article.publishedAt)}
                    </time>
                    {isSaved && (
                      <Bookmark
                        size={13}
                        style={{ color: 'var(--bookmark-gold)', fill: 'currentColor' }}
                        aria-label="บันทึกไว้แล้ว"
                      />
                    )}
                  </div>

                  <div className="article-card-title">{article.title}</div>

                  {density === 'magazine' && article.summary && (
                    <p className="article-card-summary">{article.summary}</p>
                  )}
                </div>

                {showThumb && article.imageUrl && (
                  <img
                    src={article.imageUrl}
                    alt=""
                    className="article-thumb"
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                )}
              </button>
            );
          })
        )}
      </div>
    </section>
  );
}
