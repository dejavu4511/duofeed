import {
  Bookmark,
  FolderOpen,
  Inbox,
  Newspaper,
  Plus,
  Rss,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type { FeedSource } from '../core/types';

export type ActiveSelection =
  | { kind: 'all' }
  | { kind: 'unread' }
  | { kind: 'saved' }
  | { kind: 'folder'; folder: string }
  | { kind: 'feed'; feedId: string };

interface SidebarContentProps {
  feeds: FeedSource[];
  selection: ActiveSelection;
  onSelect: (sel: ActiveSelection) => void;
  totalUnread: number;
  savedCount: number;
  unreadByFeed: Record<string, number>;
  unreadByFolder: Record<string, number>;
  onOpenAddFeed: () => void;
  onOpenSettings: () => void;
  onRemoveFeed: (feedId: string) => void;
  onCloseDrawer?: () => void;
  idPrefix?: string;
}

export function SidebarContent({
  feeds,
  selection,
  onSelect,
  totalUnread,
  savedCount,
  unreadByFeed,
  unreadByFolder,
  onOpenAddFeed,
  onOpenSettings,
  onRemoveFeed,
  onCloseDrawer,
  idPrefix = '',
}: SidebarContentProps) {
  const folders = Array.from(new Set(feeds.map((f) => f.folder || 'ทั่วไป')));

  const handleSelect = (next: ActiveSelection) => {
    onSelect(next);
    onCloseDrawer?.();
  };

  return (
    <>
      <div className="sidebar-header">
        <div className="brand-lockup">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 512 512"
            fill="none"
            className="brand-mark"
            aria-hidden="true"
          >
            <rect width="512" height="512" rx="116" fill="#15803D" />
            <rect x="86" y="106" width="154" height="300" rx="28" fill="#FAF9F6" fillOpacity="0.96" />
            <rect x="272" y="106" width="154" height="300" rx="28" fill="#FAF9F6" fillOpacity="0.88" />
            <rect x="252" y="122" width="8" height="268" rx="4" fill="#DCFCE7" fillOpacity="0.55" />
            <rect x="114" y="148" width="98" height="18" rx="9" fill="#15803D" />
            <rect x="114" y="186" width="76" height="12" rx="6" fill="#166534" fillOpacity="0.45" />
            <rect x="114" y="214" width="92" height="12" rx="6" fill="#166534" fillOpacity="0.32" />
            <rect x="114" y="256" width="98" height="18" rx="9" fill="#15803D" fillOpacity="0.82" />
            <rect x="114" y="294" width="82" height="12" rx="6" fill="#166534" fillOpacity="0.35" />
            <circle cx="322" cy="176" r="24" fill="#15803D" />
            <path
              d="M298 242h100M298 274h86M298 306h94M298 338h68"
              stroke="#14532D"
              strokeWidth="14"
              strokeLinecap="round"
            />
          </svg>
          <div>
            <div className="brand-title">DuoFeed</div>
            <span className="brand-sub">RSS สำหรับ iPhone Duo</span>
          </div>
        </div>
        {onCloseDrawer && (
          <button
            type="button"
            className="icon-btn"
            onClick={onCloseDrawer}
            aria-label="ปิดเมนูด้านข้าง"
            autoFocus
          >
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </div>

      <nav className="sidebar-scroll" aria-label="หมวดหมู่และฟีดข่าว">
        <div className="nav-section">
          <div className="nav-section-title">มุมมองหลัก</div>
          <button
            type="button"
            className="nav-item"
            aria-current={selection.kind === 'all' ? 'page' : undefined}
            onClick={() => handleSelect({ kind: 'all' })}
          >
            <span className="nav-item-main">
              <Newspaper size={17} aria-hidden="true" />
              <span className="nav-item-label">ข่าวทั้งหมด</span>
            </span>
            {totalUnread > 0 && <span className="nav-count">{totalUnread}</span>}
          </button>

          <button
            type="button"
            className="nav-item"
            aria-current={selection.kind === 'unread' ? 'page' : undefined}
            onClick={() => handleSelect({ kind: 'unread' })}
          >
            <span className="nav-item-main">
              <Inbox size={17} aria-hidden="true" />
              <span className="nav-item-label">ยังไม่ได้อ่าน</span>
            </span>
            {totalUnread > 0 && <span className="nav-count">{totalUnread}</span>}
          </button>

          <button
            type="button"
            className="nav-item"
            aria-current={selection.kind === 'saved' ? 'page' : undefined}
            onClick={() => handleSelect({ kind: 'saved' })}
          >
            <span className="nav-item-main">
              <Bookmark size={17} aria-hidden="true" />
              <span className="nav-item-label">บันทึกไว้อ่านทีหลัง</span>
            </span>
            {savedCount > 0 && <span className="nav-count">{savedCount}</span>}
          </button>
        </div>

        {folders.map((folder) => {
          const folderFeeds = feeds.filter((f) => (f.folder || 'ทั่วไป') === folder);
          const folderUnread = unreadByFolder[folder] || 0;
          const isFolderSelected =
            selection.kind === 'folder' && selection.folder === folder;

          return (
            <div className="nav-section" key={folder}>
              <button
                type="button"
                className="nav-item"
                aria-current={isFolderSelected ? 'page' : undefined}
                onClick={() => handleSelect({ kind: 'folder', folder })}
              >
                <span className="nav-item-main">
                  <FolderOpen size={16} aria-hidden="true" />
                  <span className="nav-item-label">{folder}</span>
                </span>
                {folderUnread > 0 && <span className="nav-count">{folderUnread}</span>}
              </button>

              <div style={{ paddingLeft: 10, marginTop: 2 }}>
                {folderFeeds.map((feed) => {
                  const isSelected =
                    selection.kind === 'feed' && selection.feedId === feed.id;
                  const count = unreadByFeed[feed.id] || 0;
                  return (
                    <div className="feed-row-wrap" key={feed.id}>
                      <button
                        type="button"
                        className="nav-item"
                        aria-current={isSelected ? 'page' : undefined}
                        onClick={() => handleSelect({ kind: 'feed', feedId: feed.id })}
                      >
                        <span className="nav-item-main">
                          {feed.favicon ? (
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
                        {count > 0 && <span className="nav-count">{count}</span>}
                      </button>

                      <button
                        type="button"
                        className="feed-remove-btn"
                        aria-label={`ลบฟีด ${feed.title}`}
                        title={`ลบฟีด ${feed.title}`}
                        onClick={() => onRemoveFeed(feed.id)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="sidebar-footer">
        <button
          type="button"
          className="primary-btn"
          id={`${idPrefix}btn-open-add-feed`}
          onClick={() => {
            onCloseDrawer?.();
            onOpenAddFeed();
          }}
        >
          <Plus size={17} aria-hidden="true" />
          เพิ่มฟีด / นำเข้า OPML
        </button>
        <button
          type="button"
          className="secondary-btn"
          id={`${idPrefix}btn-open-settings`}
          onClick={() => {
            onCloseDrawer?.();
            onOpenSettings();
          }}
        >
          <Settings size={16} aria-hidden="true" />
          ตั้งค่าการอ่าน & ธีม
        </button>
      </div>
    </>
  );
}
