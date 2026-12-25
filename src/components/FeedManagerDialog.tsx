import { useEffect, useRef, useState } from 'react';
import { Check, Download, Plus, Upload, X } from 'lucide-react';
import { DISCOVER_CATALOG } from '../core/defaultFeeds';
import { fetchSingleFeed } from '../core/feedClient';
import { exportToOpml, parseOpml, slugifyFeedId } from '../core/opml';
import type { FeedSource } from '../core/types';

interface FeedManagerDialogProps {
  open: boolean;
  feeds: FeedSource[];
  onClose: () => void;
  onAddFeeds: (newFeeds: FeedSource[]) => void;
}

type ManagerTab = 'add' | 'discover' | 'opml';

export function FeedManagerDialog({
  open,
  feeds,
  onClose,
  onAddFeeds,
}: FeedManagerDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<ManagerTab>('add');
  const [urlInput, setUrlInput] = useState('');
  const [folderInput, setFolderInput] = useState('ข่าวไทย & ไอที');
  const [status, setStatus] = useState<{ tone: 'info' | 'error'; message: string } | null>(
    null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const existingUrls = new Set(feeds.map((f) => f.feedUrl.toLowerCase()));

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
      if (existingUrls.has(normalized.feedUrl.toLowerCase())) {
        setStatus({ tone: 'info', message: `มีฟีด "${normalized.title}" อยู่ในรายการแล้ว` });
        return;
      }
      const nextFeed: FeedSource = {
        id: slugifyFeedId(normalized.feedUrl),
        title: normalized.title,
        feedUrl: normalized.feedUrl,
        siteUrl: normalized.siteUrl,
        folder: folderInput.trim() || 'ทั่วไป',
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

  const handleSubscribeCatalog = (item: (typeof DISCOVER_CATALOG)[number]) => {
    if (existingUrls.has(item.feedUrl.toLowerCase())) return;
    onAddFeeds([
      {
        ...item,
        id: slugifyFeedId(item.feedUrl),
        addedAt: new Date().toISOString(),
      },
    ]);
    setStatus({ tone: 'info', message: `เพิ่ม "${item.title}" เข้าสู่รายการของคุณแล้ว` });
  };

  const handleImportOpmlFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatus(null);
    try {
      const text = await file.text();
      const parsed = parseOpml(text);
      const fresh = parsed.filter((f) => !existingUrls.has(f.feedUrl.toLowerCase()));
      if (fresh.length === 0) {
        setStatus({
          tone: 'info',
          message: 'ไม่พบฟีดใหม่ในไฟล์ OPML (อาจมีอยู่ในรายการทั้งหมดแล้ว)',
        });
        return;
      }
      onAddFeeds(fresh);
      setStatus({
        tone: 'info',
        message: `นำเข้าฟีดสำเร็จ ${fresh.length} รายการจากไฟล์ ${file.name}`,
      });
    } catch (err) {
      setStatus({
        tone: 'error',
        message: err instanceof Error ? err.message : 'อ่านไฟล์ OPML ไม่สำเร็จ',
      });
    } finally {
      e.target.value = '';
    }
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
          aria-selected={tab === 'add'}
          onClick={() => {
            setTab('add');
            setStatus(null);
          }}
        >
          เพิ่มด้วย URL
        </button>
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
          aria-selected={tab === 'opml'}
          onClick={() => {
            setTab('opml');
            setStatus(null);
          }}
        >
          นำเข้า / ส่งออก OPML
        </button>
      </div>

      <div className="modal-body">
        {status && (
          <div className="alert-box" data-tone={status.tone} role="status">
            {status.message}
          </div>
        )}

        {tab === 'add' && (
          <form onSubmit={handleAddByUrl} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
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
                <option value="ข่าวไทย & ไอที" />
                <option value="Apple & เทคโนโลยี" />
                <option value="Dev & Web" />
                <option value="ธุรกิจ & เศรษฐกิจ" />
              </datalist>
            </div>

            <button type="submit" className="primary-btn" disabled={isSubmitting}>
              <Plus size={17} aria-hidden="true" />
              {isSubmitting ? 'กำลังตรวจสอบและเพิ่มฟีด...' : 'เพิ่มฟีดข่าว'}
            </button>
          </form>
        )}

        {tab === 'discover' && (
          <div className="discover-grid">
            {DISCOVER_CATALOG.map((item) => {
              const added = existingUrls.has(item.feedUrl.toLowerCase());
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
                      <div className="discover-title">{item.title}</div>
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
        )}

        {tab === 'opml' && (
          <>
            <div className="opml-dropzone">
              <Upload size={26} style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <div style={{ fontWeight: 600 }}>นำเข้าฟีดจาก Feedly / แอป RSS อื่น</div>
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                เลือกไฟล์ .opml หรือ .xml ที่ส่งออกจาก Feedly ระบบจะแยกโฟลเดอร์ให้ครบอัตโนมัติ
              </p>
              <label className="primary-btn" style={{ cursor: 'pointer', marginTop: 4 }}>
                เลือกไฟล์ OPML
                <input
                  type="file"
                  accept=".opml,.xml,text/xml,application/xml"
                  className="sr-only"
                  onChange={handleImportOpmlFile}
                />
              </label>
            </div>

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
