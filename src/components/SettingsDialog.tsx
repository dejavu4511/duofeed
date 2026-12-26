import { useEffect, useRef } from 'react';
import { Monitor, Moon, Sun, X } from 'lucide-react';
import type { ReaderSettings, ThemePreference } from '../core/types';

interface SettingsDialogProps {
  open: boolean;
  theme: ThemePreference;
  systemDark: boolean;
  readerSettings: ReaderSettings;
  onChangeTheme: (next: ThemePreference) => void;
  onUpdateReaderSettings: (patch: Partial<ReaderSettings>) => void;
  onClose: () => void;
}

export function SettingsDialog({
  open,
  theme,
  systemDark,
  readerSettings,
  onChangeTheme,
  onUpdateReaderSettings,
  onClose,
}: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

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
              เลือกอ่านแบบฟีด Feedly หรือแบบหนังสือพิมพ์ 2 หน้าคู่ (Biblio Times)
            </div>
          </div>
          <div className="segmented" role="group" aria-label="เลือกรูปแบบการจัดหน้า">
            <button
              type="button"
              aria-pressed={readerSettings.layoutMode === 'feedly'}
              onClick={() => onUpdateReaderSettings({ layoutMode: 'feedly' })}
            >
              ฟีด Feedly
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
              Editorial เขียวมรกตทันสมัย หรือ Newsprint กระดาษหนังสือพิมพ์ฟอนต์ Fraunces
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
              เก็บสถานะอ่านแล้วทันทีเมื่อสกอลล์ผ่านข่าว ทั้งในแบบ Feedly และหน้าหนังสือพิมพ์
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
            <div className="field-label">โทนกระดาษหน้าอ่านข่าว (โหมด Feedly)</div>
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

        <div className="alert-box">
          <strong>เคล็ดลับ iPhone Duo:</strong> ในโหมดหนังสือพิมพ์ เมื่อปิดจอนอก 5.4&quot; จะแสดงเป็นหน้าหนึ่งแบบพับครึ่ง
          และเมื่อกางจอ 7.6&quot; จะกางออกเป็นหนังสือพิมพ์ 2 หน้าคู่หลบรอยพับกลางจออัตโนมัติ
        </div>
      </div>
    </dialog>
  );
}
