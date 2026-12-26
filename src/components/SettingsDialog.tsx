import { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Monitor,
  Moon,
  RotateCw,
  Sun,
  X,
} from 'lucide-react';
import {
  fetchJarvisServerConfig,
  JARVIS_STYLE_PRESETS,
  JARVIS_VOICE_OPTIONS,
  type JarvisProviderMode,
  type JarvisStylePresetId,
  type JarvisUserConfig,
  loadJarvisConfig,
  saveJarvisConfig,
} from '../core/jarvisAudio';
import { NEWSPAPER_EDITION_THEMES } from '../core/newspaperThemes';
import type { ReaderSettings, ThemePreference } from '../core/types';
import { APP_ICON_OPTIONS } from '../utils/appIcon';

interface SettingsDialogProps {
  open: boolean;
  focusSection?: 'jarvis' | null;
  theme: ThemePreference;
  systemDark: boolean;
  readerSettings: ReaderSettings;
  onChangeTheme: (next: ThemePreference) => void;
  onUpdateReaderSettings: (patch: Partial<ReaderSettings>) => void;
  onClose: () => void;
}

export function SettingsDialog({
  open,
  focusSection = null,
  theme,
  systemDark,
  readerSettings,
  onChangeTheme,
  onUpdateReaderSettings,
  onClose,
}: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const jarvisSectionRef = useRef<HTMLDivElement>(null);
  const [iconChanged, setIconChanged] = useState(false);
  const [jarvisConfig, setJarvisConfig] = useState<JarvisUserConfig>(() => loadJarvisConfig());
  const [hasServerGeminiKey, setHasServerGeminiKey] = useState<boolean | null>(null);
  const [hasServerOpenRouterKey, setHasServerOpenRouterKey] = useState<boolean | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showOpenRouterKey, setShowOpenRouterKey] = useState(false);
  const [jarvisSavedNotice, setJarvisSavedNotice] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void fetchJarvisServerConfig().then((cfg) => {
      if (!cancelled) {
        setHasServerGeminiKey(cfg.hasGeminiServerKey);
        setHasServerOpenRouterKey(cfg.hasOpenRouterServerKey);
      }
    });
    if (focusSection === 'jarvis') {
      requestAnimationFrame(() => {
        jarvisSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    return () => {
      cancelled = true;
    };
  }, [focusSection, open]);

  const updateJarvis = (patch: Partial<JarvisUserConfig>) => {
    const next = saveJarvisConfig(patch);
    setJarvisConfig(next);
    setJarvisSavedNotice(true);
  };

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

  return (
    <dialog
      ref={dialogRef}
      id="dialog-settings"
      className="modal-dialog"
      aria-labelledby="settings-dialog-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="modal-header">
        <h1 id="settings-dialog-title" className="modal-title">
          ตั้งค่าการอ่าน & การแสดงผล
        </h1>
        <button
          type="button"
          className="icon-btn"
          aria-label="ปิดหน้าต่างตั้งค่า"
          autoFocus
          onClick={() => dialogRef.current?.close()}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="modal-body">
        <div className="settings-row">
          <div>
            <div className="field-label">รูปแบบการจัดหน้า (Layout)</div>
            <div className="discover-desc">
              เลือกอ่านแบบฟีดข่าว หรือแบบหนังสือพิมพ์ 2 หน้าคู่ (PaperDuo)
            </div>
          </div>
          <div className="segmented" role="group" aria-label="เลือกรูปแบบการจัดหน้า">
            <button
              type="button"
              aria-pressed={readerSettings.layoutMode === 'feedly'}
              onClick={() => onUpdateReaderSettings({ layoutMode: 'feedly' })}
            >
              ฟีดข่าว
            </button>
            <button
              type="button"
              aria-pressed={readerSettings.layoutMode === 'newspaper'}
              onClick={() =>
                onUpdateReaderSettings({
                  layoutMode: 'newspaper',
                  themeStyle: 'newspaper',
                })
              }
            >
              หนังสือพิมพ์
            </button>
          </div>
        </div>

        <div className="settings-row">
          <div>
            <div className="field-label">สไตล์ธีม (Theme Style)</div>
            <div className="discover-desc">
              Editorial เขียวมรกตทันสมัย หรือ Newsprint กระดาษหนังสือพิมพ์ PaperDuo
            </div>
          </div>
          <div className="segmented" role="group" aria-label="เลือกสไตล์ธีม">
            <button
              type="button"
              aria-pressed={readerSettings.themeStyle === 'editorial'}
              onClick={() => onUpdateReaderSettings({ themeStyle: 'editorial' })}
            >
              Editorial
            </button>
            <button
              type="button"
              aria-pressed={readerSettings.themeStyle === 'newspaper'}
              onClick={() => onUpdateReaderSettings({ themeStyle: 'newspaper' })}
            >
              Newsprint
            </button>
          </div>
        </div>

        <div className="paper-theme-picker-section">
          <div>
            <div className="field-label">โทนสีหัวหนังสือพิมพ์ (PaperDuo Thai Press)</div>
            <div className="discover-desc">
              เลือกโทนสีหัวหนังสือพิมพ์สไตล์ไทย (เขียวมรกต, แดงชาด-ทอง, น้ำเงิน-ทอง, ชมพูบานเย็น, ส้มประชามติ) หรือแบบคลาสสิก
            </div>
          </div>
          <div
            className="paper-theme-grid"
            role="radiogroup"
            aria-label="เลือกโทนสีหัวหนังสือพิมพ์"
          >
            {NEWSPAPER_EDITION_THEMES.map((edition) => {
              const selected = readerSettings.newspaperTheme === edition.id;
              return (
                <button
                  key={edition.id}
                  id={`btn-settings-paper-theme-${edition.id}`}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className="paper-theme-card"
                  data-selected={selected ? 'true' : 'false'}
                  onClick={() =>
                    onUpdateReaderSettings({
                      newspaperTheme: edition.id,
                      layoutMode: 'newspaper',
                      themeStyle: 'newspaper',
                    })
                  }
                >
                  <span
                    className="paper-theme-swatch-bar"
                    style={{
                      background: edition.swatchPrimary,
                      borderBottomColor: edition.swatchAccent,
                    }}
                    aria-hidden="true"
                  >
                    <span className="paper-theme-swatch-title">PAPERDUO</span>
                  </span>
                  <span className="paper-theme-card-name">{edition.name}</span>
                  <span className="paper-theme-card-desc">{edition.tagline}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="app-icon-section">
          <div className="app-icon-section-head">
            <div>
              <div className="field-label">ไอคอนหน้าจอโฮม (Add to Home Screen)</div>
              <div className="discover-desc">
                เลือกแบบที่ชอบจากทั้ง 3 สไตล์ แล้วกด แชร์ → เพิ่มไปยังหน้าจอโฮม ใน Safari เพื่อใช้ไอคอนนั้น
              </div>
            </div>
          </div>

          <div className="app-icon-grid" role="radiogroup" aria-label="เลือกไอคอนหน้าจอโฮม">
            {APP_ICON_OPTIONS.map((opt) => {
              const selected = readerSettings.appIcon === opt.id;
              return (
                <button
                  key={opt.id}
                  id={`btn-app-icon-${opt.id}`}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className="app-icon-card"
                  data-selected={selected ? 'true' : 'false'}
                  onClick={() => {
                    if (readerSettings.appIcon !== opt.id) {
                      onUpdateReaderSettings({ appIcon: opt.id });
                      setIconChanged(true);
                    }
                  }}
                >
                  <span className="app-icon-squircle-wrap">
                    <img
                      src={opt.previewSrc}
                      alt={opt.name}
                      width={64}
                      height={64}
                      className="app-icon-squircle"
                    />
                    {selected && (
                      <span className="app-icon-check" aria-hidden="true">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                    {opt.badgeText && !selected && (
                      <span className="app-icon-badge">{opt.badgeText}</span>
                    )}
                  </span>
                  <span className="app-icon-home-label">DuoFeed</span>
                  <span className="app-icon-name">{opt.name}</span>
                  <span className="app-icon-tagline">{opt.tagline}</span>
                </button>
              );
            })}
          </div>

          {iconChanged && (
            <div className="app-icon-hint">
              <span>
                เปลี่ยนไอคอนเรียบร้อยแล้ว — หากพรีวิวใน Safari ยังแสดงรูปเดิม ให้กดรีเฟรช 1 ครั้งก่อน Add to Home Screen
              </span>
              <button
                type="button"
                className="ghost-btn"
                onClick={() => {
                  const nextUrl = new URL(window.location.href);
                  nextUrl.searchParams.set('icon', readerSettings.appIcon);
                  window.location.href = nextUrl.toString();
                }}
              >
                <RotateCw size={13} aria-hidden="true" />
                รีเฟรชตอนนี้
              </button>
            </div>
          )}
        </div>

        <div className="settings-row">
          <div>
            <div className="field-label">แถบปุ่มด้านข้าง iPhone Duo (Side Rail)</div>
            <div className="discover-desc">
              ย้ายปุ่มควบคุมหลักมาเรียงแนวตั้งในแถบด้านขวาใต้ไอคอน Wi-Fi อัตโนมัติเมื่อพับจอหรือเปิดแบบเต็มจอ
            </div>
          </div>
          <div className="segmented" role="group" aria-label="เปิดปิดแถบปุ่มด้านข้าง iPhone Duo">
            <button
              type="button"
              aria-pressed={readerSettings.sideRail}
              onClick={() => onUpdateReaderSettings({ sideRail: true })}
            >
              อัตโนมัติ
            </button>
            <button
              type="button"
              aria-pressed={!readerSettings.sideRail}
              onClick={() => onUpdateReaderSettings({ sideRail: false })}
            >
              ปิด
            </button>
          </div>
        </div>

        <div className="settings-row">
          <div>
            <div className="field-label">ตำแหน่งปุ่มเมนูและแถบฟีด (Menu Side)</div>
            <div className="discover-desc">
              ค่าเริ่มต้นอัตโนมัติจะย้ายปุ่มเมนูและลิ้นชักไปฝั่งขวาเมื่อพับจอ (จอนอก 5.4&quot;) เพื่อให้กดมือเดียวถนัด และอยู่ฝั่งซ้ายเมื่อกางจอ
            </div>
          </div>
          <div className="segmented" role="group" aria-label="เลือกตำแหน่งปุ่มเมนู">
            <button
              type="button"
              aria-pressed={readerSettings.menuSide === 'auto'}
              onClick={() => onUpdateReaderSettings({ menuSide: 'auto' })}
            >
              อัตโนมัติ
            </button>
            <button
              type="button"
              aria-pressed={readerSettings.menuSide === 'right'}
              onClick={() => onUpdateReaderSettings({ menuSide: 'right' })}
            >
              ฝั่งขวา
            </button>
            <button
              type="button"
              aria-pressed={readerSettings.menuSide === 'left'}
              onClick={() => onUpdateReaderSettings({ menuSide: 'left' })}
            >
              ฝั่งซ้าย
            </button>
          </div>
        </div>

        <div className="settings-row">
          <div>
            <div className="field-label">แปลพาดหัวข่าวต่างประเทศอัตโนมัติ (Thai Auto-Translate)</div>
            <div className="discover-desc">
              แปลหัวข้อและคำโปรยข่าวภาษาต่างประเทศเป็นภาษาไทยอัตโนมัติทั้งในรายการฟีดและหน้าหนังสือพิมพ์ (ข้ามข่าวภาษาไทย)
            </div>
          </div>
          <div className="segmented" role="group" aria-label="เปิดปิดการแปลพาดหัวอัตโนมัติ">
            <button
              type="button"
              aria-pressed={readerSettings.autoTranslateHeadlines}
              onClick={() => onUpdateReaderSettings({ autoTranslateHeadlines: true })}
            >
              เปิด
            </button>
            <button
              type="button"
              aria-pressed={!readerSettings.autoTranslateHeadlines}
              onClick={() => onUpdateReaderSettings({ autoTranslateHeadlines: false })}
            >
              ปิด
            </button>
          </div>
        </div>

        <div className="settings-row">
          <div>
            <div className="field-label">รูปแบบการแปลในหน้าอ่านข่าว</div>
            <div className="discover-desc">
              เลือกเมื่อกดปุ่มแปลไทย: แสดงภาษาไทยล้วน หรือแสดงสองภาษาเทียบทีละย่อหน้า
            </div>
          </div>
          <div className="segmented" role="group" aria-label="เลือกรูปแบบการแปลบทความ">
            <button
              type="button"
              aria-pressed={readerSettings.translationStyle === 'thai'}
              onClick={() => onUpdateReaderSettings({ translationStyle: 'thai' })}
            >
              แปลไทยล้วน
            </button>
            <button
              type="button"
              aria-pressed={readerSettings.translationStyle === 'bilingual'}
              onClick={() => onUpdateReaderSettings({ translationStyle: 'bilingual' })}
            >
              สองภาษา
            </button>
          </div>
        </div>

        <div className="settings-row">
          <div>
            <div className="field-label">อ่านอัตโนมัติเมื่อเลื่อนผ่าน (Mark as Read on Scroll)</div>
            <div className="discover-desc">
              เก็บสถานะอ่านแล้วทันทีเมื่อสกอลล์ผ่านข่าว ทั้งในโหมดฟีดข่าวและหน้าหนังสือพิมพ์
            </div>
          </div>
          <div className="segmented" role="group" aria-label="เปิดปิดการอ่านอัตโนมัติเมื่อเลื่อนผ่าน">
            <button
              type="button"
              aria-pressed={readerSettings.autoMarkReadOnScroll}
              onClick={() => onUpdateReaderSettings({ autoMarkReadOnScroll: true })}
            >
              เปิด
            </button>
            <button
              type="button"
              aria-pressed={!readerSettings.autoMarkReadOnScroll}
              onClick={() => onUpdateReaderSettings({ autoMarkReadOnScroll: false })}
            >
              ปิด
            </button>
          </div>
        </div>

        <div className="settings-row">
          <div>
            <div className="field-label">สไตล์ภาพข่าวในฉบับหนังสือพิมพ์</div>
            <div className="discover-desc">
              ภาพพิมพ์ขาวดำ Halftone คลาสสิก หรือภาพสีต้นฉบับ
            </div>
          </div>
          <div className="segmented" role="group" aria-label="เลือกสไตล์ภาพข่าว">
            <button
              type="button"
              aria-pressed={readerSettings.photoStyle === 'halftone'}
              onClick={() => onUpdateReaderSettings({ photoStyle: 'halftone' })}
            >
              Halftone พิมพ์
            </button>
            <button
              type="button"
              aria-pressed={readerSettings.photoStyle === 'color'}
              onClick={() => onUpdateReaderSettings({ photoStyle: 'color' })}
            >
              ภาพสีปกติ
            </button>
          </div>
        </div>

        <div className="settings-row">
          <div>
            <div className="field-label">โหมดแสง (Color Scheme)</div>
            <div className="discover-desc">
              ค่าเริ่มต้นตามระบบ (ตอนนี้: {systemDark ? 'มืด / Night Paper' : 'สว่าง'})
            </div>
          </div>
          <div className="segmented" role="group" aria-label="เลือกธีมสี">
            <button
              type="button"
              aria-pressed={theme === 'system'}
              onClick={() => onChangeTheme('system')}
            >
              <Monitor size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} aria-hidden="true" />
              ตามระบบ
            </button>
            <button
              type="button"
              aria-pressed={theme === 'light'}
              onClick={() => onChangeTheme('light')}
            >
              <Sun size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} aria-hidden="true" />
              สว่าง
            </button>
            <button
              type="button"
              aria-pressed={theme === 'dark'}
              onClick={() => onChangeTheme('dark')}
            >
              <Moon size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} aria-hidden="true" />
              มืด
            </button>
          </div>
        </div>

        <div className="settings-row">
          <div>
            <div className="field-label">โทนกระดาษหน้าอ่านข่าว (โหมดฟีดข่าว)</div>
            <div className="discover-desc">โทนซีเปียช่วยลดแสงจ้าเมื่ออ่านบทความยาว</div>
          </div>
          <div className="segmented" role="group" aria-label="เลือกโทนกระดาษ">
            <button
              type="button"
              aria-pressed={readerSettings.paper === 'default'}
              onClick={() => onUpdateReaderSettings({ paper: 'default' })}
            >
              ปกติ
            </button>
            <button
              type="button"
              aria-pressed={readerSettings.paper === 'sepia'}
              onClick={() => onUpdateReaderSettings({ paper: 'sepia' })}
            >
              ซีเปีย
            </button>
          </div>
        </div>

        <div className="settings-row">
          <div>
            <div className="field-label">รูปแบบตัวอักษรบทความ</div>
            <div className="discover-desc">IBM Plex Sans Thai หรือ Noto Serif Thai</div>
          </div>
          <div className="segmented" role="group" aria-label="เลือกรูปแบบตัวอักษร">
            <button
              type="button"
              aria-pressed={readerSettings.fontFamily === 'sans'}
              onClick={() => onUpdateReaderSettings({ fontFamily: 'sans' })}
            >
              Sans (สมัยใหม่)
            </button>
            <button
              type="button"
              aria-pressed={readerSettings.fontFamily === 'serif'}
              onClick={() => onUpdateReaderSettings({ fontFamily: 'serif' })}
            >
              Serif (หนังสือ)
            </button>
          </div>
        </div>

        <div
          ref={jarvisSectionRef}
          id="settings-jarvis-section"
          className="jarvis-settings-section"
        >
          <div className="jarvis-settings-head">
            <div className="field-label jarvis-settings-title">
              <AudioLines size={15} aria-hidden="true" />
              J.A.R.V.I.S. เสียงอ่านข่าวไทย (OpenRouter ฟรี &amp; Gemini)
            </div>
            <div className="discover-desc">
              รองรับทั้ง <strong>OpenRouter Free Tier</strong> (<code>fish-audio/s3-pro:free</code> 50 ครั้ง/วัน) และ{' '}
              <strong>Gemini 3.8 Flash TTS</strong> — ในโหมดอัตโนมัติจะสลับมา OpenRouter ทันทีเมื่อ Gemini โควตาเต็ม
            </div>
          </div>

          <div className="jarvis-settings-block">
            <div className="jarvis-settings-row-label">
              <span>แหล่งเสียง AI</span>
              {jarvisSavedNotice && <span className="jarvis-saved-pill">บันทึกแล้ว</span>}
            </div>
            <div className="segmented" role="group" aria-label="เลือกแหล่งเสียง AI">
              {(
                [
                  { id: 'auto', label: 'อัตโนมัติ' },
                  { id: 'openrouter', label: 'OpenRouter ฟรี' },
                  { id: 'gemini', label: 'Gemini' },
                ] as Array<{ id: JarvisProviderMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={jarvisConfig.provider === opt.id}
                  onClick={() => updateJarvis({ provider: opt.id })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="jarvis-settings-block">
            <div className="jarvis-settings-row-label">
              <label htmlFor="input-jarvis-openrouter-key">OpenRouter API Key (ฟรี · Fish S3 Pro)</label>
              {hasServerOpenRouterKey ? (
                <span className="jarvis-key-badge" data-ready="true">
                  <Check size={11} aria-hidden="true" />
                  ตั้งค่าบน Cloudflare แล้ว
                </span>
              ) : jarvisConfig.openRouterApiKey ? (
                <span className="jarvis-key-badge" data-ready="true">
                  <Check size={11} aria-hidden="true" />
                  บันทึกบนเครื่องนี้แล้ว
                </span>
              ) : (
                <a
                  href="https://openrouter.ai/keys"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="jarvis-ext-link"
                >
                  สร้าง Key ฟรี
                  <ExternalLink size={11} aria-hidden="true" />
                </a>
              )}
            </div>
            <div className="jarvis-input-row">
              <input
                id="input-jarvis-openrouter-key"
                type={showOpenRouterKey ? 'text' : 'password'}
                className="text-input jarvis-input"
                autoComplete="off"
                spellCheck={false}
                placeholder={
                  hasServerOpenRouterKey
                    ? 'ใช้ OPENROUTER_API_KEY จากเซิร์ฟเวอร์แล้ว (ไม่ต้องกรอก)'
                    : 'วาง sk-or-v1-... จาก OpenRouter'
                }
                value={jarvisConfig.openRouterApiKey}
                onChange={(e) => updateJarvis({ openRouterApiKey: e.target.value })}
              />
              <button
                type="button"
                className="icon-btn jarvis-eye-btn"
                aria-label={showOpenRouterKey ? 'ซ่อน OpenRouter Key' : 'แสดง OpenRouter Key'}
                onClick={() => setShowOpenRouterKey((prev) => !prev)}
              >
                {showOpenRouterKey ? (
                  <EyeOff size={15} aria-hidden="true" />
                ) : (
                  <Eye size={15} aria-hidden="true" />
                )}
              </button>
            </div>
            <div className="discover-desc">
              ฟรี 50 ครั้ง/วัน ไม่ต้องผูกบัตร (หรือใส่ใน Cloudflare Secret ชื่อ <code>OPENROUTER_API_KEY</code>)
            </div>
          </div>

          <div className="jarvis-settings-block">
            <div className="jarvis-settings-row-label">
              <label htmlFor="input-jarvis-api-key">Google AI Studio API Key (Gemini TTS)</label>
              {hasServerGeminiKey ? (
                <span className="jarvis-key-badge" data-ready="true">
                  <Check size={11} aria-hidden="true" />
                  ตั้งค่าบน Cloudflare แล้ว
                </span>
              ) : jarvisConfig.apiKey ? (
                <span className="jarvis-key-badge" data-ready="true">
                  <Check size={11} aria-hidden="true" />
                  บันทึกบนเครื่องนี้แล้ว
                </span>
              ) : (
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="jarvis-ext-link"
                >
                  สร้าง Key ฟรี
                  <ExternalLink size={11} aria-hidden="true" />
                </a>
              )}
            </div>
            <div className="jarvis-input-row">
              <input
                id="input-jarvis-api-key"
                type={showApiKey ? 'text' : 'password'}
                className="text-input jarvis-input"
                autoComplete="off"
                spellCheck={false}
                placeholder={
                  hasServerGeminiKey
                    ? 'ใช้ GEMINI_API_KEY จากเซิร์ฟเวอร์แล้ว (ไม่ต้องกรอก)'
                    : 'วาง AIza... จาก Google AI Studio'
                }
                value={jarvisConfig.apiKey}
                onChange={(e) => updateJarvis({ apiKey: e.target.value })}
              />
              <button
                type="button"
                className="icon-btn jarvis-eye-btn"
                aria-label={showApiKey ? 'ซ่อน API Key' : 'แสดง API Key'}
                onClick={() => setShowApiKey((prev) => !prev)}
              >
                {showApiKey ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
              </button>
            </div>
            <div className="discover-desc">
              Tip: ใส่ใน Cloudflare Workers → Settings → Variables and Secrets ชื่อ <code>GEMINI_API_KEY</code>
            </div>
          </div>

          <div className="jarvis-settings-block">
            <div className="jarvis-settings-row-label">
              <span>เลือกโทนเสียงผู้ชายไทย</span>
              {jarvisSavedNotice && <span className="jarvis-saved-pill">บันทึกแล้ว</span>}
            </div>
            <div className="jarvis-voice-grid" role="radiogroup" aria-label="เลือกเสียง J.A.R.V.I.S.">
              {JARVIS_VOICE_OPTIONS.map((v) => {
                const selected = !jarvisConfig.customVoiceId && jarvisConfig.voice === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className="jarvis-voice-card"
                    data-selected={selected ? 'true' : 'false'}
                    onClick={() => updateJarvis({ voice: v.id, customVoiceId: '' })}
                  >
                    <span className="jarvis-voice-name">{v.label}</span>
                    <span className="jarvis-voice-desc">{v.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="jarvis-settings-block">
            <div className="jarvis-settings-row-label">
              <span>สไตล์การรายงานข่าว</span>
            </div>
            <div className="segmented" role="group" aria-label="เลือกสไตล์การรายงานข่าว">
              {(Object.keys(JARVIS_STYLE_PRESETS) as JarvisStylePresetId[]).map((presetKey) => (
                <button
                  key={presetKey}
                  type="button"
                  aria-pressed={jarvisConfig.stylePreset === presetKey}
                  onClick={() => updateJarvis({ stylePreset: presetKey })}
                >
                  {JARVIS_STYLE_PRESETS[presetKey].label}
                </button>
              ))}
            </div>
          </div>

          <div className="jarvis-settings-block">
            <div className="jarvis-settings-row-label">
              <label htmlFor="input-jarvis-custom-voice">เสียงโคลนส่วนตัว / Custom Voice ID (ไม่บังคับ)</label>
              <a
                href="https://aistudio.google.com/generate-speech"
                target="_blank"
                rel="noopener noreferrer"
                className="jarvis-ext-link"
              >
                สร้างเสียงใน AI Studio
                <ExternalLink size={11} aria-hidden="true" />
              </a>
            </div>
            <input
              id="input-jarvis-custom-voice"
              type="text"
              className="text-input jarvis-input"
              autoComplete="off"
              spellCheck={false}
              placeholder="วาง voice_... (ถ้าโคลนเสียงตัวเองหรือออกแบบเสียงไว้)"
              value={jarvisConfig.customVoiceId}
              onChange={(e) => updateJarvis({ customVoiceId: e.target.value })}
            />
          </div>
        </div>

        <div className="alert-box">
          <strong>เคล็ดลับ iPhone Duo:</strong> ในโหมดหนังสือพิมพ์ เมื่อปิดจอนอก 5.4&quot; จะแสดงเป็นหน้าหนึ่งแบบพับครึ่ง
          และเมื่อกางจอ 7.6&quot; จะกางออกเป็นหนังสือพิมพ์ 2 หน้าคู่หลบรอยพับกลางจออัตโนมัติ
        </div>
      </div>
    </dialog>
  );
}
