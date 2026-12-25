import { useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  FolderOpen,
  Inbox,
  Newspaper,
  Plus,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type { FeedSource } from '../core/types';
import { SwipeableFeedRow } from './SwipeableFeedRow';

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
  failedFeeds: Record<string, string>;
  onOpenAddFeed: () => void;
  onOpenSettings: () => void;
  onRemoveFeed: (feedId: string) => void;
  onRemoveFailedFeeds: () => void;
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
  failedFeeds,
  onOpenAddFeed,
  onOpenSettings,
  onRemoveFeed,
  onRemoveFailedFeeds,
  onCloseDrawer,
  idPrefix = '',
}: SidebarContentProps) {
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);
  const folders = Array.from(new Set(feeds.map((f) => f.folder || 'ทั่วไป')));
  const failedList = feeds.filter((f) => Boolean(failedFeeds[f.id]));

  const handleSelect = (next: ActiveSelection) => {
    setOpenSwipeId(null);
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

      <nav
        className="sidebar-scroll"
        aria-label="หมวดหมู่และฟีดข่าว"
        onScroll={() => {
          if (openSwipeId) setOpenSwipeId(null);
        }}
      >
        <div className="nav-section">
          <div className="nav-section-title">มุมมองหลัก</div>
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
            aria-current={selection.kind === 'all' ? 'page' : undefined}
            onClick={() => handleSelect({ kind: 'all' })}
          >
            <span className="nav-item-main">
              <Newspaper size={17} aria-hidden="true" />
              <span className="nav-item-label">ข่าวทั้งหมด</span>
            </span>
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

        {failedList.length > 0 && (
          <div className="sidebar-failed-card" role="region" aria-label="ฟีดที่เชื่อมต่อไม่ได้">
            <div className="sidebar-failed-header">
              <span className="sidebar-failed-title">
                <AlertTriangle size={14} aria-hidden="true" />
                เชื่อมต่อไม่ได้ ({failedList.length})
              </span>
              {failedList.length > 1 && (
                <button
                  type="button"
                  className="failed-delete-all-btn"
                  id={`${idPrefix}btn-remove-all-failed`}
                  onClick={onRemoveFailedFeeds}
                >
                  ลบทั้งหมด
                </button>
              )}
            </div>
            <div className="sidebar-failed-list">
              {failedList.map((feed) => (
                <div className="sidebar-failed-item" key={feed.id}>
                  <span className="sidebar-failed-name" title={failedFeeds[feed.id]}>
                    {feed.title}
                  </span>
                  <button
                    type="button"
                    className="failed-delete-one-btn"
                    aria-label={`ลบฟีด ${feed.title}`}
                    onClick={() => onRemoveFeed(feed.id)}
                  >
                    <Trash2 size={12} aria-hidden="true" />
                    ลบ
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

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

              <div className="folder-feeds-list">
                {folderFeeds.map((feed) => {
                  const isSelected =
                    selection.kind === 'feed' && selection.feedId === feed.id;
                  const count = unreadByFeed[feed.id] || 0;
                  return (
                    <SwipeableFeedRow
                      key={feed.id}
                      feed={feed}
                      isSelected={isSelected}
                      unreadCount={count}
                      errorMessage={failedFeeds[feed.id]}
                      isOpen={openSwipeId === feed.id}
                      onOpenChange={setOpenSwipeId}
                      onSelect={() => handleSelect({ kind: 'feed', feedId: feed.id })}
                      onRemove={onRemoveFeed}
                    />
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
