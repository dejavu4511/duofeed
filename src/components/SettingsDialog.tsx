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
            <div className="field-label">ธีมสี (Color Scheme)</div>
            <div className="discover-desc">
              ค่าเริ่มต้นตามระบบ (ตอนนี้: {systemDark ? 'มืด' : 'สว่าง'})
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
            <div className="field-label">โทนกระดาษหน้าอ่านข่าว</div>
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
          <strong>เคล็ดลับ iPhone Duo:</strong> เปิดใน Safari แล้วกด Share → Add to Home Screen
          เพื่อใช้งานแบบเต็มจอ (PWA) และสามารถเปิด Feature Flag{' '}
          <code>Viewport Segments API</code> กับ <code>Device Posture API</code> ใน
          Safari Settings บน iOS 27.1 เพื่อรับการจัดแนวหลบรอยพับตามองศาพับจริง
        </div>
      </div>
    </dialog>
  );
}
