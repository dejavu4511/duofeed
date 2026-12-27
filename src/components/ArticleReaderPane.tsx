import { useEffect, useRef } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  AudioLines,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  CircleCheck,
  ExternalLink,
  Languages,
  Loader2,
  Minus,
  Plus,
  Type,
} from 'lucide-react';
import { estimateReadingMinutes, formatRelativeTimeThai } from '../core/feedClient';
import type { Article, ReaderSettings } from '../core/types';
import type { ArticleTranslationController } from '../hooks/useArticleTranslation';
import type { JarvisBriefingController } from '../hooks/useJarvisBriefing';
import { useEdgeArticleNav } from '../hooks/useEdgeArticleNav';
import { usePushBackGesture } from '../hooks/usePushBackGesture';
import { safeRenderArticleHtml } from '../utils/sanitize';
import { JarvisBriefingBar } from './JarvisBriefingBar';

interface ArticleReaderPaneProps {
  article: Article | null;
  isRead: boolean;
  isSaved: boolean;
  isCompact: boolean;
  hasSideRail?: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  prevArticleTitle?: string | null;
  nextArticleTitle?: string | null;
  settings: ReaderSettings;
  translation: ArticleTranslationController;
  jarvis: JarvisBriefingController;
  onBack: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleRead: () => void;
  onToggleSave: () => void;
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void;
}

export function ArticleReaderPane({
  article,
  isRead,
  isSaved,
  isCompact,
  hasSideRail = false,
  hasPrev,
  hasNext,
  prevArticleTitle = null,
  nextArticleTitle = null,
  settings,
  translation,
  jarvis,
  onBack,
  onPrev,
  onNext,
  onToggleRead,
  onToggleSave,
  onUpdateSettings,
}: ArticleReaderPaneProps) {
  const sheetRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastArticleIdRef = useRef<string | null>(null);

  const gesture = usePushBackGesture({
    sheetRef,
    scrollRef,
    enabled: isCompact && Boolean(article),
    onBack,
    reattachKey: `${article?.id ?? ''}:${isCompact}`,
  });

  const edgeNav = useEdgeArticleNav({
    scrollRef,
    // In compact outer-screen mode, pull-down at top is reserved for pull-to-return;
    // in dual-pane/desktop right pane, both top (prev) and bottom (next) overscroll navigate articles!
    enableTopPrev: !isCompact && hasPrev && Boolean(article),
    enableBottomNext: hasNext && Boolean(article),
    onPrev,
    onNext,
    articleKey: article?.id ?? null,
  });

  const activeHtml = translation.activeHtml;

  useEffect(() => {
    const container = contentRef.current;
    if (!container || !article) return;

    const isNewArticle = lastArticleIdRef.current !== article.id;
    lastArticleIdRef.current = article.id;

    let cancelled = false;
    void safeRenderArticleHtml(container, activeHtml, article.link).then(() => {
      if (!cancelled && isNewArticle) {
        scrollRef.current?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [activeHtml, article]);

  if (!article) {
    return (
      <main className="reader-pane" data-paper={settings.paper} aria-label="หน้าอ่านข่าว">
        <div className="reader-empty">
          <BookOpen size={36} strokeWidth={1.6} aria-hidden="true" />
          <h2 style={{ fontSize: '1.1rem', color: 'var(--text-primary)' }}>
            เลือกข่าวจากฝั่งซ้ายเพื่อเริ่มอ่าน
          </h2>
          <p style={{ maxWidth: 340, margin: 0, fontSize: '0.88rem' }}>
            บน iPhone Duo เมื่อกางจอ 7.6 นิ้ว แอปจะแบ่งฝั่งรายการข่าวและหน้าอ่านข่าวออกจากกันโดยเว้นแนวรอยพับอัตโนมัติ
          </p>
        </div>
      </main>
    );
  }

  const readMins = estimateReadingMinutes(article.contentHtml);
  // Avoid duplicating hero image if the article HTML already renders the exact same image URL
  const showHero =
    Boolean(article.imageUrl) && !article.contentHtml.includes(article.imageUrl || '');
  const displayedTitle = translation.displayTitle || article.title;

  const dragStyle = gesture.isDragging
    ? {
        transform: `translate3d(${gesture.offsetX}px, ${gesture.offsetY}px, 0)`,
        transition: 'none',
      }
    : undefined;

  const articleElasticStyle =
    edgeNav.edge !== 'idle'
      ? {
          ['--reader-font-size' as string]: `${settings.fontSize}px`,
          transform: `translate3d(0, ${edgeNav.offsetY}px, 0)`,
          transition: edgeNav.isDragging ? 'none' : 'transform 160ms ease-out',
        }
      : {
          ['--reader-font-size' as string]: `${settings.fontSize}px`,
          transition: 'transform 200ms ease-out',
        };

  const showLeftToolbarGroup = isCompact || !hasSideRail || translation.isForeign;

  return (
    <main
      ref={sheetRef}
      className={isCompact ? 'reader-pane pushed-sheet-pane' : 'reader-pane'}
      data-paper={settings.paper}
      data-dragging={gesture.isDragging}
      style={dragStyle}
      aria-label="หน้าอ่านข่าว"
    >
      {gesture.mode === 'pull-down' && (
        <div className="pull-back-pill" data-ready={gesture.ready} role="status">
          {gesture.ready ? (
            <>
              <Check size={14} aria-hidden="true" />
              ปล่อยเพื่อกลับรายการข่าว
            </>
          ) : (
            <>
              <ArrowDown size={14} aria-hidden="true" />
              ดึงลงเพื่อกลับรายการข่าว
            </>
          )}
        </div>
      )}

      {gesture.mode === 'swipe-right' && (
        <div className="swipe-edge-pill" data-ready={gesture.ready} aria-hidden="true">
          <ArrowLeft size={15} />
          {gesture.ready ? 'ปล่อยเพื่อย้อนกลับ' : 'ปัดขวาเพื่อย้อนกลับ'}
        </div>
      )}

      {edgeNav.edge === 'top' && (
        <div
          className="edge-nav-pill"
          data-edge="top"
          data-ready={edgeNav.ready}
          role="status"
          aria-live="polite"
        >
          {edgeNav.ready ? (
            <Check size={14} aria-hidden="true" />
          ) : (
            <ChevronUp size={15} aria-hidden="true" />
          )}
          <span className="edge-nav-pill-label">
            {edgeNav.ready ? 'ปล่อยเพื่อไปข่าวก่อนหน้า' : 'ข่าวก่อนหน้า'}
            {prevArticleTitle ? ` · ${prevArticleTitle}` : ''}
          </span>
        </div>
      )}

      {edgeNav.edge === 'bottom' && (
        <div
          className="edge-nav-pill"
          data-edge="bottom"
          data-ready={edgeNav.ready}
          role="status"
          aria-live="polite"
        >
          {edgeNav.ready ? (
            <Check size={14} aria-hidden="true" />
          ) : (
            <ChevronDown size={15} aria-hidden="true" />
          )}
          <span className="edge-nav-pill-label">
            {edgeNav.ready ? 'ปล่อยเพื่อไปข่าวถัดไป' : 'ข่าวถัดไป'}
            {nextArticleTitle ? ` · ${nextArticleTitle}` : ''}
          </span>
        </div>
      )}

      {isCompact && hasSideRail ? (
        <header className="reader-toolbar" data-rail-compact="true">
          {translation.isForeign ? (
            <div
              className="translate-switcher"
              role="group"
              aria-label="แปลภาษาบทความนี้"
            >
              <button
                type="button"
                id="btn-translate-original"
                aria-pressed={translation.viewMode === 'original'}
                onClick={() => translation.selectViewMode('original')}
              >
                ต้นฉบับ
              </button>
              <button
                type="button"
                id="btn-translate-thai"
                aria-pressed={translation.viewMode === 'thai'}
                disabled={translation.isTranslating}
                onClick={() => translation.selectViewMode('thai')}
              >
                {translation.isTranslating && translation.viewMode === 'thai' ? (
                  <Loader2 size={12} className="spin" aria-hidden="true" />
                ) : (
                  <Languages size={12} aria-hidden="true" />
                )}
                ไทย
              </button>
              <button
                type="button"
                id="btn-translate-bilingual"
                aria-pressed={translation.viewMode === 'bilingual'}
                disabled={translation.isTranslating}
                onClick={() => translation.selectViewMode('bilingual')}
              >
                2 ภาษา
              </button>
            </div>
          ) : (
            <span className="story-bar-caption">การอ่าน</span>
          )}

          <div className="reader-toolbar-group" style={{ flexWrap: 'nowrap' }}>
            <div className="font-size-stepper" role="group" aria-label="ปรับขนาดตัวอักษร">
              <button
                type="button"
                aria-label="ลดขนาดตัวอักษร"
                onClick={() =>
                  onUpdateSettings({ fontSize: Math.max(14, settings.fontSize - 1) })
                }
              >
                <Minus size={13} aria-hidden="true" />
              </button>
              <span className="font-size-value" aria-live="polite">
                {settings.fontSize}
              </span>
              <button
                type="button"
                aria-label="เพิ่มขนาดตัวอักษร"
                onClick={() =>
                  onUpdateSettings({ fontSize: Math.min(23, settings.fontSize + 1) })
                }
              >
                <Plus size={13} aria-hidden="true" />
              </button>
            </div>
            <button
              type="button"
              className="icon-btn reader-compact-icon-btn"
              aria-label={
                settings.fontFamily === 'sans'
                  ? 'เปลี่ยนเป็นฟอนต์มีหัว (Serif)'
                  : 'เปลี่ยนเป็นฟอนต์ไม่มีหัว (Sans)'
              }
              aria-pressed={settings.fontFamily === 'serif'}
              title="สลับฟอนต์ Sans / Serif"
              onClick={() =>
                onUpdateSettings({
                  fontFamily: settings.fontFamily === 'sans' ? 'serif' : 'sans',
                })
              }
            >
              <Type size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn reader-compact-icon-btn"
              aria-label={settings.paper === 'sepia' ? 'เปลี่ยนเป็นกระดาษปกติ' : 'เปลี่ยนเป็นกระดาษซีเปีย'}
              aria-pressed={settings.paper === 'sepia'}
              title={settings.paper === 'sepia' ? 'กระดาษซีเปีย' : 'กระดาษปกติ'}
              onClick={() =>
                onUpdateSettings({
                  paper: settings.paper === 'sepia' ? 'default' : 'sepia',
                })
              }
            >
              <span className="paper-swatch" data-sepia={settings.paper === 'sepia'} aria-hidden="true" />
            </button>
          </div>
        </header>
      ) : (
        <header
          className="reader-toolbar"
          data-single-group={!showLeftToolbarGroup ? 'true' : undefined}
        >
          {showLeftToolbarGroup && (
            <div className="reader-toolbar-group">
              {isCompact && (
                <button
                  type="button"
                  className="back-btn"
                  id="btn-reader-back"
                  onClick={onBack}
                >
                  <ArrowLeft size={17} aria-hidden="true" />
                  รายการข่าว
                </button>
              )}
              {!hasSideRail && (
                <>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="บทความก่อนหน้า (ปุ่ม K)"
                    title="บทความก่อนหน้า (K)"
                    disabled={!hasPrev}
                    onClick={onPrev}
                    style={{ opacity: hasPrev ? 1 : 0.35 }}
                  >
                    <ChevronUp size={18} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="บทความถัดไป (ปุ่ม J)"
                    title="บทความถัดไป (J)"
                    disabled={!hasNext}
                    onClick={onNext}
                    style={{ opacity: hasNext ? 1 : 0.35 }}
                  >
                    <ChevronDown size={18} aria-hidden="true" />
                  </button>
                </>
              )}

              {translation.isForeign && (
                <div
                  className="translate-switcher"
                  role="group"
                  aria-label="แปลภาษาบทความนี้"
                >
                  <button
                    type="button"
                    id="btn-translate-original"
                    aria-pressed={translation.viewMode === 'original'}
                    onClick={() => translation.selectViewMode('original')}
                  >
                    ต้นฉบับ
                  </button>
                  <button
                    type="button"
                    id="btn-translate-thai"
                    aria-pressed={translation.viewMode === 'thai'}
                    disabled={translation.isTranslating}
                    onClick={() => translation.selectViewMode('thai')}
                  >
                    {translation.isTranslating && translation.viewMode === 'thai' ? (
                      <Loader2 size={12} className="spin" aria-hidden="true" />
                    ) : (
                      <Languages size={12} aria-hidden="true" />
                    )}
                    ไทย
                  </button>
                  <button
                    type="button"
                    id="btn-translate-bilingual"
                    aria-pressed={translation.viewMode === 'bilingual'}
                    disabled={translation.isTranslating}
                    onClick={() => translation.selectViewMode('bilingual')}
                  >
                    2 ภาษา
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="reader-toolbar-group">
            <button
              type="button"
              id="btn-reader-jarvis"
              className="jarvis-trigger-btn"
              aria-pressed={jarvis.isOpen}
              title="ให้ J.A.R.V.I.S. สรุปและอ่านข่าวให้ฟัง"
              onClick={() => (jarvis.isOpen ? jarvis.togglePlayPause() : jarvis.startBriefing())}
            >
              <AudioLines size={14} aria-hidden="true" />
              JARVIS
            </button>
            <div className="font-size-stepper" role="group" aria-label="ปรับขนาดตัวอักษร">
              <button
                type="button"
                aria-label="ลดขนาดตัวอักษร"
                title="ลดขนาดตัวอักษร"
                onClick={() =>
                  onUpdateSettings({ fontSize: Math.max(14, settings.fontSize - 1) })
                }
              >
                <Minus size={13} aria-hidden="true" />
              </button>
              <span className="font-size-value" aria-live="polite">
                {settings.fontSize}
              </span>
              <button
                type="button"
                aria-label="เพิ่มขนาดตัวอักษร"
                title="เพิ่มขนาดตัวอักษร"
                onClick={() =>
                  onUpdateSettings({ fontSize: Math.min(23, settings.fontSize + 1) })
                }
              >
                <Plus size={13} aria-hidden="true" />
              </button>
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label={
                settings.fontFamily === 'sans'
                  ? 'เปลี่ยนเป็นฟอนต์มีหัว (Serif)'
                  : 'เปลี่ยนเป็นฟอนต์ไม่มีหัว (Sans)'
              }
              aria-pressed={settings.fontFamily === 'serif'}
              title="สลับฟอนต์ Sans / Serif"
              onClick={() =>
                onUpdateSettings({
                  fontFamily: settings.fontFamily === 'sans' ? 'serif' : 'sans',
                })
              }
            >
              <Type size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="secondary-btn"
              style={{ padding: '4px 10px', fontSize: '0.78rem' }}
              aria-pressed={settings.paper === 'sepia'}
              onClick={() =>
                onUpdateSettings({
                  paper: settings.paper === 'sepia' ? 'default' : 'sepia',
                })
              }
            >
              {settings.paper === 'sepia' ? 'กระดาษซีเปีย' : 'กระดาษปกติ'}
            </button>

            <button
              type="button"
              className="icon-btn"
              aria-label={isRead ? 'ทำเครื่องหมายว่ายังไม่อ่าน' : 'ทำเครื่องหมายว่าอ่านแล้ว'}
              aria-pressed={isRead}
              title={isRead ? 'ทำเครื่องหมายว่ายังไม่อ่าน' : 'อ่านแล้ว'}
              onClick={onToggleRead}
            >
              {isRead ? (
                <CircleCheck size={18} aria-hidden="true" />
              ) : (
                <Circle size={18} aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              className="icon-btn"
              aria-label={isSaved ? 'นำออกจากรายการบันทึกไว้' : 'บันทึกไว้อ่านทีหลัง'}
              aria-pressed={isSaved}
              title={isSaved ? 'บันทึกไว้แล้ว' : 'บันทึกไว้อ่านทีหลัง (S)'}
              onClick={onToggleSave}
            >
              <Bookmark
                size={18}
                style={
                  isSaved
                    ? { color: 'var(--bookmark-gold)', fill: 'currentColor' }
                    : undefined
                }
                aria-hidden="true"
              />
            </button>

            <a
              href={article.link}
              target="_blank"
              rel="noopener noreferrer"
              className="icon-btn"
              aria-label="เปิดบทความต้นฉบับในแท็บใหม่"
              title="เปิดบทความต้นฉบับ (V)"
            >
              <ExternalLink size={17} aria-hidden="true" />
            </a>
          </div>
        </header>
      )}

      <div className="reader-scroll" ref={scrollRef}>
        <article
          className="reader-article"
          data-font={settings.fontFamily}
          style={articleElasticStyle}
        >
          <div className="reader-source-row">
            <span className="reader-source-pill">
              {article.feedFavicon && (
                <img
                  src={article.feedFavicon}
                  alt=""
                  className="nav-favicon"
                  style={{ width: 16, height: 16 }}
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              )}
              {article.feedTitle}
            </span>
            <span aria-hidden="true">·</span>
            <span>{article.author}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={article.publishedAt}>
              {formatRelativeTimeThai(article.publishedAt)}
            </time>
            <span aria-hidden="true">·</span>
            <span>ใช้เวลาอ่าน ~{readMins} นาที</span>
          </div>

          <h2 className="reader-title">{displayedTitle}</h2>
          {displayedTitle !== article.title && (
            <p className="reader-origin-title">{article.title}</p>
          )}

          <JarvisBriefingBar jarvis={jarvis} />

          {translation.hasPartialCachedView && translation.remainingBlocks > 0 && (
            <div className="cached-translation-card" role="region" aria-label="ส่วนที่แปลภาษาไทยไว้แล้ว">
              {translation.cachedSummaryPreview && (
                <p className="cached-translation-summary">{translation.cachedSummaryPreview}</p>
              )}
              <div className="cached-translation-footer">
                <span className="cached-translation-meta">
                  {translation.cachedSummaryPreview
                    ? `ดึงพาดหัวและคำโปรยที่แปลแล้วมาแสดง · เหลือเนื้อหา ${translation.remainingBlocks} ย่อหน้า`
                    : `แสดงส่วนที่แปลแล้ว · เหลือเนื้อหา ${translation.remainingBlocks} ย่อหน้า`}
                </span>
                <button
                  type="button"
                  id="btn-translate-remaining"
                  className="cached-translation-btn"
                  onClick={translation.translateRemaining}
                >
                  <Languages size={13} aria-hidden="true" />
                  แปลส่วนที่เหลือ
                </button>
              </div>
            </div>
          )}

          {translation.isTranslating && (
            <div className="translate-status-bar translate-status-loading" role="status">
              <Loader2 size={14} className="spin" aria-hidden="true" />
              <span>กำลังแปลเนื้อหาส่วนที่เหลือเป็นภาษาไทย...</span>
            </div>
          )}

          {translation.error && (
            <div className="translate-status-bar translate-status-error" role="alert">
              <span>แปลไม่สำเร็จ: {translation.error}</span>
              <button
                type="button"
                className="sidebar-note-btn"
                onClick={() => translation.selectViewMode(settings.translationStyle)}
              >
                ลองใหม่
              </button>
            </div>
          )}

          {showHero && article.imageUrl && (
            <img
              src={article.imageUrl}
              alt=""
              className="reader-hero"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          )}

          <div ref={contentRef} className="reader-content" />

          <footer className="reader-footer-cta">
            <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              แหล่งข่าว: {article.feedTitle} ({article.folder})
            </span>
            <a
              href={article.link}
              target="_blank"
              rel="noopener noreferrer"
              className="secondary-btn"
              style={{ textDecoration: 'none' }}
            >
              อ่านต้นฉบับเต็มบนเว็บไซต์
              <ExternalLink size={15} aria-hidden="true" />
            </a>
          </footer>

          {hasNext && (
            <button
              type="button"
              className="reader-edge-next-hint"
              onClick={onNext}
              aria-label={nextArticleTitle ? `ไปข่าวถัดไป: ${nextArticleTitle}` : 'ไปข่าวถัดไป'}
            >
              <ChevronDown size={15} aria-hidden="true" />
              <span className="reader-edge-next-hint-text">
                เลื่อนต่อเพื่อไปข่าวถัดไป{nextArticleTitle ? ` · ${nextArticleTitle}` : ''}
              </span>
            </button>
          )}
        </article>
      </div>
    </main>
  );
}
