import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FolderSync,
  Plus,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  DISCOVER_CATALOG,
  type DiscoverFeedItem,
  RECOMMENDED_FOLDERS,
  reorganizeFeeds,
} from '../core/defaultFeeds';
import { fetchSingleFeed } from '../core/feedClient';
import { exportToOpml, parseOpml, slugifyFeedId } from '../core/opml';
import type { FeedSource } from '../core/types';

interface FeedManagerDialogProps {
  open: boolean;
  feeds: FeedSource[];
  orderedFolders: string[];
  onClose: () => void;
  onAddFeeds: (newFeeds: FeedSource[]) => void;
  onReplaceFeeds: (updatedFeeds: FeedSource[]) => void;
  onMoveFolder: (folder: string, direction: 'up' | 'down') => void;
}

type ManagerTab = 'discover' | 'add' | 'organize' | 'opml';

export function FeedManagerDialog({
  open,
  feeds,
  orderedFolders,
  onClose,
  onAddFeeds,
  onReplaceFeeds,
  onMoveFolder,
}: FeedManagerDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<ManagerTab>('discover');
  const [discoverCategory, setDiscoverCategory] = useState<string>('ทั้งหมด');
  const [urlInput, setUrlInput] = useState('');
  const [folderInput, setFolderInput] = useState<string>(RECOMMENDED_FOLDERS[0]);
  const [opmlPaste, setOpmlPaste] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [status, setStatus] = useState<{ tone: 'info' | 'error'; message: string } | null>(
    null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const existingUrls = useMemo(
    () => new Set(feeds.map((f) => f.feedUrl.toLowerCase().replace(/\/+$/, ''))),
    [feeds],
  );

  const allFolderOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...orderedFolders,
          ...RECOMMENDED_FOLDERS,
          ...feeds.map((f) => f.folder).filter(Boolean),
        ]),
      ),
    [feeds, orderedFolders],
  );

  const filteredDiscover = useMemo(
    () =>
      discoverCategory === 'ทั้งหมด'
        ? DISCOVER_CATALOG
        : DISCOVER_CATALOG.filter((item) => item.folder === discoverCategory),
    [discoverCategory],
  );

  const unsubscribedInCategory = useMemo(
    () =>
      filteredDiscover.filter(
        (item) => !existingUrls.has(item.feedUrl.toLowerCase().replace(/\/+$/, '')),
      ),
    [existingUrls, filteredDiscover],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Safari fallback for closedby="any" light dismiss
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    if ('closedBy' in HTMLDialogElement.prototype) {
      return () => dialog.removeEventListener('close', handleClose);
    }

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, [onClose]);

  const handleAddByUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = urlInput.trim();
    if (!cleaned) return;
    setIsSubmitting(true);
    setStatus(null);

    try {
      const normalized = await fetchSingleFeed(cleaned, true);
      if (existingUrls.has(normalized.feedUrl.toLowerCase().replace(/\/+$/, ''))) {
        setStatus({ tone: 'info', message: `มีฟีด "${normalized.title}" อยู่ในรายการแล้ว` });
        return;
      }
      const nextFeed: FeedSource = {
        id: slugifyFeedId(normalized.feedUrl),
        title: normalized.title,
        feedUrl: normalized.feedUrl,
        siteUrl: normalized.siteUrl,
        folder: folderInput.trim() || RECOMMENDED_FOLDERS[0],
        favicon: normalized.favicon,
        description: normalized.description,
        addedAt: new Date().toISOString(),
      };
      onAddFeeds([nextFeed]);
      setUrlInput('');
      setStatus({
        tone: 'info',
        message: `เพิ่ม "${nextFeed.title}" สำเร็จ (พบ ${normalized.items.length} บทความ)`,
      });
    } catch (err) {
      setStatus({
        tone: 'error',
        message: err instanceof Error ? err.message : 'ไม่สามารถเพิ่มฟีดนี้ได้',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubscribeCatalog = (item: DiscoverFeedItem) => {
    if (existingUrls.has(item.feedUrl.toLowerCase().replace(/\/+$/, ''))) return;
    onAddFeeds([
      {
        id: slugifyFeedId(item.feedUrl),
        title: item.title,
        feedUrl: item.feedUrl,
        siteUrl: item.siteUrl,
        folder: item.folder,
        favicon: item.favicon,
        description: item.description,
        addedAt: new Date().toISOString(),
      },
    ]);
    setStatus({ tone: 'info', message: `เพิ่ม "${item.title}" เข้าหมวด ${item.folder} แล้ว` });
  };

  const handleSubscribeCategoryAll = () => {
    if (unsubscribedInCategory.length === 0) return;
    const additions: FeedSource[] = unsubscribedInCategory.map((item) => ({
      id: slugifyFeedId(item.feedUrl),
      title: item.title,
      feedUrl: item.feedUrl,
      siteUrl: item.siteUrl,
      folder: item.folder,
      favicon: item.favicon,
      description: item.description,
      addedAt: new Date().toISOString(),
    }));
    onAddFeeds(additions);
    setStatus({
      tone: 'info',
      message: `ติดตามฟีดแนะนำเพิ่มอีก ${additions.length} แหล่งในหมวด "${discoverCategory}" แล้ว`,
    });
  };

  const handleAutoReorganize = () => {
    const { feeds: updated, movedCount } = reorganizeFeeds(feeds);
    onReplaceFeeds(updated);
    setStatus({
      tone: 'info',
      message:
        movedCount > 0
          ? `จัดกลุ่มใหม่เรียบร้อย ย้ายฟีดเข้าหมวดที่เหมาะสมแล้ว ${movedCount} แหล่ง`
          : 'ฟีดทั้งหมดของคุณอยู่ในหมวดที่เหมาะสมเรียบร้อยแล้ว',
    });
  };

  const handleChangeFeedFolder = (feedId: string, nextFolder: string) => {
    const updated = feeds.map((f) => (f.id === feedId ? { ...f, folder: nextFolder } : f));
    onReplaceFeeds(updated);
  };

  const importOpmlContent = (text: string, sourceLabel: string) => {
    setStatus(null);
    try {
      const parsed = parseOpml(text);
      const fresh = parsed.filter(
        (f) => !existingUrls.has(f.feedUrl.toLowerCase().replace(/\/+$/, '')),
      );
      if (fresh.length === 0) {
        setStatus({
          tone: 'info',
          message: `อ่านพบ ${parsed.length} ฟีดจาก ${sourceLabel} (มีอยู่ในรายการทั้งหมดแล้ว)`,
        });
        return;
      }
      onAddFeeds(fresh);
      setStatus({
        tone: 'info',
        message: `นำเข้าฟีดสำเร็จ ${fresh.length} รายการจาก ${sourceLabel}`,
      });
    } catch (err) {
      setStatus({
        tone: 'error',
        message: err instanceof Error ? err.message : 'อ่านไฟล์ OPML ไม่สำเร็จ',
      });
    }
  };

  const handleImportOpmlFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importOpmlContent(text, `ไฟล์ ${file.name}`);
    } catch {
      setStatus({ tone: 'error', message: 'ไม่สามารถอ่านเนื้อหาไฟล์ได้' });
    } finally {
      e.target.value = '';
    }
  };

  const handleDropOpml = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importOpmlContent(text, `ไฟล์ ${file.name}`);
    } catch {
      setStatus({ tone: 'error', message: 'ไม่สามารถอ่านไฟล์ที่วางลงมาได้' });
    }
  };

  const handlePasteImport = () => {
    if (!opmlPaste.trim()) return;
    importOpmlContent(opmlPaste, 'ข้อความ OPML');
    setOpmlPaste('');
  };

  const handleExportOpml = () => {
    const xml = exportToOpml(feeds);
    const blob = new Blob([xml], { type: 'text/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'duofeed-subscriptions.opml';
    a.click();
    URL.revokeObjectURL(url);
    setStatus({ tone: 'info', message: `ส่งออกไฟล์ OPML (${feeds.length} ฟีด) เรียบร้อยแล้ว` });
  };

  return (
    <dialog
      ref={dialogRef}
      id="dialog-feed-manager"
      className="modal-dialog"
      aria-labelledby="feed-manager-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="modal-header">
        <h1 id="feed-manager-title" className="modal-title">
          จัดการแหล่งข่าว RSS & OPML
        </h1>
        <button
          type="button"
          className="icon-btn"
          aria-label="ปิดหน้าต่าง"
          onClick={() => dialogRef.current?.close()}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="modal-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          className="modal-tab"
          aria-selected={tab === 'discover'}
          onClick={() => {
            setTab('discover');
            setStatus(null);
          }}
        >
          ฟีดแนะนำ
        </button>
        <button
          type="button"
          role="tab"
          className="modal-tab"
          aria-selected={tab === 'organize'}
          onClick={() => {
            setTab('organize');
            setStatus(null);
          }}
        >
          จัดกลุ่ม ({feeds.length})
        </button>
        <button
          type="button"
          role="tab"
          className="modal-tab"
          aria-selected={tab === 'add'}
          onClick={() => {
            setTab('add');
            setStatus(null);
          }}
        >
          เพิ่ม URL
        </button>
        <button
          type="button"
          role="tab"
          className="modal-tab"
          aria-selected={tab === 'opml'}
          onClick={() => {
            setTab('opml');
            setStatus(null);
          }}
        >
          OPML
        </button>
      </div>

      <div className="modal-body">
        {status && (
          <div className="alert-box" data-tone={status.tone} role="status">
            {status.message}
          </div>
        )}

        {tab === 'discover' && (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {['ทั้งหมด', ...RECOMMENDED_FOLDERS].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className="duo-pill"
                  aria-pressed={discoverCategory === cat}
                  onClick={() => setDiscoverCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            {unsubscribedInCategory.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  flexWrap: 'wrap',
                  fontSize: '0.82rem',
                  color: 'var(--text-secondary)',
                }}
              >
                <span>
                  ฟีดยอดนิยมที่ตรวจสอบแล้ว ({filteredDiscover.length} แหล่ง)
                </span>
                <button
                  type="button"
                  className="secondary-btn"
                  style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                  onClick={handleSubscribeCategoryAll}
                >
                  <Sparkles size={13} aria-hidden="true" />
                  ติดตามทั้งหมดในหมวดนี้ (+{unsubscribedInCategory.length})
                </button>
              </div>
            )}

            <div className="discover-grid">
              {filteredDiscover.map((item) => {
                const added = existingUrls.has(item.feedUrl.toLowerCase().replace(/\/+$/, ''));
                return (
                  <div className="discover-item" key={item.feedUrl}>
                    <div className="discover-info">
                      {item.favicon && (
                        <img
                          src={item.favicon}
                          alt=""
                          className="nav-favicon"
                          style={{ width: 24, height: 24 }}
                        />
                      )}
                      <div>
                        <div
                          className="discover-title"
                          style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
                        >
                          <span>{item.title}</span>
                          <span className="nav-count" style={{ fontSize: '0.68rem' }}>
                            {item.lang === 'TH' ? 'ไทย' : 'EN'} · {item.folder}
                          </span>
                        </div>
                        <div className="discover-desc">{item.description}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={added ? 'secondary-btn' : 'primary-btn'}
                      style={{ padding: '6px 12px', fontSize: '0.82rem', flexShrink: 0 }}
                      disabled={added}
                      onClick={() => handleSubscribeCatalog(item)}
                    >
                      {added ? (
                        <>
                          <Check size={14} aria-hidden="true" /> ติดตามแล้ว
                        </>
                      ) : (
                        <>
                          <Plus size={14} aria-hidden="true" /> ติดตาม
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {tab === 'organize' && (
          <>
            {orderedFolders.length > 1 && (
              <div className="folder-order-panel">
                <div className="discover-title">จัดลำดับกลุ่มข่าว (แถบข้าง & แท็บหนังสือพิมพ์)</div>
                <div className="folder-order-list">
                  {orderedFolders.map((folder, index) => {
                    const count = feeds.filter((f) => (f.folder || 'ทั่วไป') === folder).length;
                    return (
                      <div className="folder-order-row" key={folder}>
                        <span className="folder-order-info">
                          <span className="sidebar-reorder-index">{index + 1}</span>
                          <span className="folder-order-name">{folder}</span>
                          <span className="folder-order-count">({count})</span>
                        </span>
                        <span className="folder-order-actions">
                          <button
                            type="button"
                            className="folder-move-btn"
                            aria-label={`เลื่อนกลุ่ม ${folder} ขึ้น`}
                            disabled={index === 0}
                            onClick={() => onMoveFolder(folder, 'up')}
                          >
                            <ChevronUp size={15} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="folder-move-btn"
                            aria-label={`เลื่อนกลุ่ม ${folder} ลง`}
                            disabled={index === orderedFolders.length - 1}
                            onClick={() => onMoveFolder(folder, 'down')}
                          >
                            <ChevronDown size={15} aria-hidden="true" />
                          </button>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="discover-item" style={{ background: 'var(--bg-surface-muted)' }}>
              <div>
                <div className="discover-title">จัดกลุ่มฟีดปัจจุบันใหม่อัตโนมัติ</div>
                <div className="discover-desc">
                  แยกฟีดทั้งหมดของคุณเข้าสู่ 5 หมวดหลักที่อ่านง่าย (ข่าวไทย & โลก, ธุรกิจ & การตลาด,
                  ไอที & แกดเจ็ต, Apple & iPhone Duo, Dev, AI & วิทย์)
                </div>
              </div>
              <button
                type="button"
                id="btn-auto-reorganize"
                className="primary-btn"
                style={{ flexShrink: 0 }}
                onClick={handleAutoReorganize}
              >
                <FolderSync size={16} aria-hidden="true" />
                จัดกลุ่มอัตโนมัติ
              </button>
            </div>

            <div className="discover-grid">
              {feeds.map((feed) => (
                <div className="discover-item" key={feed.id}>
                  <div className="discover-info">
                    {feed.favicon && (
                      <img
                        src={feed.favicon}
                        alt=""
                        className="nav-favicon"
                        style={{ width: 20, height: 20 }}
                      />
                    )}
                    <div style={{ minInlineSize: 0 }}>
                      <div className="discover-title">{feed.title}</div>
                      <div className="discover-desc" style={{ fontSize: '0.74rem' }}>
                        {feed.feedUrl}
                      </div>
                    </div>
                  </div>
                  <select
                    aria-label={`เลือกหมวดหมู่สำหรับ ${feed.title}`}
                    className="text-input"
                    style={{ width: 'auto', maxWidth: 185, padding: '6px 8px', fontSize: '0.8rem' }}
                    value={feed.folder}
                    onChange={(e) => handleChangeFeedFolder(feed.id, e.target.value)}
                  >
                    {allFolderOptions.map((folder) => (
                      <option key={folder} value={folder}>
                        {folder}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'add' && (
          <form
            onSubmit={handleAddByUrl}
            style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            <div className="field-group">
              <label htmlFor="rss-url-input" className="field-label">
                ลิงก์เว็บไซต์หรือลิงก์ RSS / Atom Feed
              </label>
              <input
                id="rss-url-input"
                type="url"
                required
                autoFocus
                className="text-input"
                placeholder="เช่น https://www.blognone.com หรือ https://example.com/feed.xml"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
              />
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                วางลิงก์หน้าเว็บได้เลย ระบบจะค้นหา RSS/Atom ให้อัตโนมัติ
              </span>
            </div>

            <div className="field-group">
              <label htmlFor="rss-folder-input" className="field-label">
                หมวดหมู่ (Folder)
              </label>
              <input
                id="rss-folder-input"
                type="text"
                className="text-input"
                list="folder-suggestions"
                value={folderInput}
                onChange={(e) => setFolderInput(e.target.value)}
              />
              <datalist id="folder-suggestions">
                {RECOMMENDED_FOLDERS.map((folder) => (
                  <option key={folder} value={folder} />
                ))}
              </datalist>
            </div>

            <button type="submit" className="primary-btn" disabled={isSubmitting}>
              <Plus size={17} aria-hidden="true" />
              {isSubmitting ? 'กำลังตรวจสอบและเพิ่มฟีด...' : 'เพิ่มฟีดข่าว'}
            </button>
          </form>
        )}

        {tab === 'opml' && (
          <>
            <div
              className="opml-dropzone"
              style={
                isDragging
                  ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' }
                  : undefined
              }
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDropOpml}
            >
              <Upload size={26} style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <div style={{ fontWeight: 600 }}>นำเข้าฟีดจาก Feedly / แอป RSS อื่น</div>
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                กดเลือกไฟล์ .opml หรือ .xml (หรือลากไฟล์มาวาง) รองรับ iOS Files / iPhone Duo
              </p>
              {/* Omit `accept` intentionally so iOS Safari / Files app never grays out .opml files */}
              <input
                ref={fileInputRef}
                id="input-opml-file"
                type="file"
                style={{ display: 'none' }}
                onChange={handleImportOpmlFile}
              />
              <button
                type="button"
                id="btn-pick-opml-file"
                className="primary-btn"
                style={{ marginTop: 4 }}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={16} aria-hidden="true" />
                เลือกไฟล์ OPML / XML
              </button>
            </div>

            <details style={{ fontSize: '0.84rem' }}>
              <summary
                style={{
                  cursor: 'pointer',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  padding: '4px 0',
                }}
              >
                หรือวางโค้ด OPML XML โดยตรง
              </summary>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                <textarea
                  className="text-input"
                  rows={4}
                  placeholder="วางเนื้อหา <opml>...</opml> ที่นี่..."
                  value={opmlPaste}
                  onChange={(e) => setOpmlPaste(e.target.value)}
                />
                <button
                  type="button"
                  className="secondary-btn"
                  disabled={!opmlPaste.trim()}
                  onClick={handlePasteImport}
                >
                  นำเข้าจากข้อความที่วาง
                </button>
              </div>
            </details>

            <div className="discover-item">
              <div>
                <div className="discover-title">สำรองข้อมูล / ย้ายออกเป็น OPML</div>
                <div className="discover-desc">
                  ส่งออกรายการฟีดทั้งหมด ({feeds.length} แหล่ง) เป็นไฟล์ OPML 2.0 มาตรฐาน
                </div>
              </div>
              <button type="button" className="secondary-btn" onClick={handleExportOpml}>
                <Download size={15} aria-hidden="true" />
                ส่งออก .opml
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
