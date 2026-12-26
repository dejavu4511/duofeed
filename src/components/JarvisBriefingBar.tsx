import { useState } from 'react';
import { AudioLines, ChevronDown, ChevronUp, Loader2, Pause, Play, Radio, X } from 'lucide-react';
import type { JarvisBriefingController } from '../hooks/useJarvisBriefing';

interface JarvisBriefingBarProps {
  jarvis: JarvisBriefingController;
}

export function JarvisBriefingBar({ jarvis }: JarvisBriefingBarProps) {
  const [expandedScript, setExpandedScript] = useState(false);

  if (!jarvis.isOpen) return null;

  const isBusy = jarvis.status === 'briefing' || jarvis.status === 'synthesizing';
  const isPlaying = jarvis.status === 'playing';
  const isPaused = jarvis.status === 'paused';

  const statusText =
    jarvis.status === 'briefing'
      ? 'กำลังวิเคราะห์และเขียนบทสรุป...'
      : jarvis.status === 'synthesizing'
        ? 'กำลังสังเคราะห์เสียง British AI...'
        : isPlaying
          ? jarvis.voiceEngine === 'aura-british'
            ? 'กำลังรายงาน · Aura British AI'
            : 'กำลังรายงาน · iOS Speech'
          : isPaused
            ? 'พักการรายงานชั่วคราว'
            : jarvis.status === 'error'
              ? 'เกิดข้อผิดพลาด'
              : 'พร้อมรายงานครับท่าน';

  const hasLongScript = Boolean(jarvis.script && jarvis.script.length > 140);

  return (
    <section
      className="jarvis-hud-card"
      id="jarvis-briefing-bar"
      data-playing={isPlaying}
      aria-label="J.A.R.V.I.S. Voice Briefing"
    >
      <div className="jarvis-hud-header">
        <div className="jarvis-hud-brand">
          <span className="jarvis-arc-dot" data-active={isPlaying || isBusy} aria-hidden="true" />
          <span className="jarvis-hud-title">J.A.R.V.I.S.</span>
          <span className="jarvis-hud-status">{statusText}</span>
        </div>

        <div className="jarvis-hud-header-right">
          {isPlaying && (
            <span className="jarvis-wave" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
          )}
          <button
            type="button"
            className="icon-btn jarvis-close-btn"
            aria-label="ปิด J.A.R.V.I.S. Briefing"
            onClick={jarvis.stopAndClose}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="jarvis-hud-controls">
        <button
          type="button"
          id="btn-jarvis-play-pause"
          className="jarvis-primary-btn"
          disabled={isBusy}
          onClick={jarvis.togglePlayPause}
        >
          {isBusy ? (
            <Loader2 size={14} className="spin" aria-hidden="true" />
          ) : isPlaying ? (
            <Pause size={14} aria-hidden="true" />
          ) : (
            <Play size={14} aria-hidden="true" />
          )}
          {isBusy ? 'รอสักครู่' : isPlaying ? 'พัก' : isPaused ? 'เล่นต่อ' : 'ฟังอีกครั้ง'}
        </button>

        <div className="jarvis-lang-switch" role="group" aria-label="เลือกภาษาเสียง J.A.R.V.I.S.">
          <button
            type="button"
            id="btn-jarvis-lang-th"
            aria-pressed={jarvis.lang === 'th'}
            disabled={isBusy}
            onClick={() => jarvis.changeLang('th')}
          >
            ไทย
          </button>
          <button
            type="button"
            id="btn-jarvis-lang-en"
            aria-pressed={jarvis.lang === 'en'}
            disabled={isBusy}
            onClick={() => jarvis.changeLang('en')}
          >
            EN British
          </button>
        </div>

        <button
          type="button"
          className="jarvis-chip-btn"
          aria-label={`ความเร็วการพูด ${jarvis.rate} เท่า`}
          onClick={jarvis.cycleRate}
        >
          {jarvis.rate.toFixed(jarvis.rate % 1 === 0 ? 1 : 2)}×
        </button>

        {jarvis.lang === 'en' && (
          <button
            type="button"
            id="btn-jarvis-hud-filter"
            className="jarvis-chip-btn"
            aria-pressed={jarvis.hudFilter}
            title="เอฟเฟกต์เสียงก้องคล้ายหมวก Iron Man (Web Audio)"
            onClick={jarvis.toggleHudFilter}
          >
            <Radio size={12} aria-hidden="true" />
            HUD
          </button>
        )}
      </div>

      {jarvis.error && (
        <div className="jarvis-hud-error" role="alert">
          {jarvis.error}
        </div>
      )}

      {jarvis.script && (
        <div className="jarvis-hud-script-wrap">
          <p className="jarvis-hud-script" data-expanded={expandedScript}>
            <AudioLines size={13} className="jarvis-script-icon" aria-hidden="true" />
            {jarvis.script}
          </p>
          {hasLongScript && (
            <button
              type="button"
              className="jarvis-script-toggle"
              aria-expanded={expandedScript}
              onClick={() => setExpandedScript((prev) => !prev)}
            >
              {expandedScript ? (
                <>
                  <ChevronUp size={13} aria-hidden="true" />
                  ย่อบทพูด
                </>
              ) : (
                <>
                  <ChevronDown size={13} aria-hidden="true" />
                  ดูบทพูดทั้งหมด
                </>
              )}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
