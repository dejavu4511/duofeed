import { Columns2, Monitor, Smartphone, Tablet, X } from 'lucide-react';
import type { DuoSimulationMode } from '../core/types';

interface DuoPreviewBarProps {
  mode: DuoSimulationMode;
  onChangeMode: (next: DuoSimulationMode) => void;
  onClose: () => void;
}

const MODES: Array<{
  id: DuoSimulationMode;
  label: string;
  spec: string;
  icon: typeof Smartphone;
}> = [
  { id: 'auto', label: 'เต็มจอปกติ', spec: 'Auto', icon: Monitor },
  { id: 'duo-outer', label: 'Duo จอนอก 5.4"', spec: '382px', icon: Smartphone },
  {
    id: 'duo-inner-landscape',
    label: 'Duo กางจอ 7.6" + รอยพับ',
    spec: '951px',
    icon: Columns2,
  },
  { id: 'duo-inner-portrait', label: 'Duo แนวตั้ง', spec: '669px', icon: Tablet },
  { id: 'duo-split-view', label: 'Duo Split View', spec: '385px', icon: Smartphone },
];

export function DuoPreviewBar({ mode, onChangeMode, onClose }: DuoPreviewBarProps) {
  return (
    <div className="duo-preview-bar" role="region" aria-label="แถบจำลองหน้าจอ iPhone Duo">
      <span className="duo-preview-label">
        <Columns2 size={16} style={{ color: 'var(--accent)' }} aria-hidden="true" />
        พรีวิวเลย์เอาต์ iPhone Duo
      </span>

      <div className="duo-preview-pills">
        {MODES.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className="duo-pill"
              aria-pressed={mode === item.id}
              onClick={() => onChangeMode(item.id)}
            >
              <Icon size={14} aria-hidden="true" />
              <span>{item.label}</span>
              <span style={{ opacity: 0.7 }}>{item.spec}</span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        className="icon-btn"
        aria-label="ปิดแถบพรีวิว iPhone Duo"
        onClick={() => {
          onChangeMode('auto');
          onClose();
        }}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
