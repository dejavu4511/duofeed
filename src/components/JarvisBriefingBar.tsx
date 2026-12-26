import { useState } from 'react';
import {
  AudioLines,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Loader2,
  Mic,
  Pause,
  Play,
  Radio,
  Settings,
  X,
} from 'lucide-react';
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
      ? 'กำลังสรุปข่าวเป็นบทพูดไทย...'
      : jarvis.status === 'synthesizing'
        ? 'กำลังสร้างเสียงไทย AI...'
        : isPlaying
          ? `กำลังรายงาน · ${jarvis.engineLabel || jarvis.voiceLabel}`
          : isPaused
            ? 'พักการรายงานชั่วคราว'
            : jarvis.needsApiKey
              ? 'รอตั้งค่า OpenRouter / Gemini Key (ฟรี)'
              : jarvis.status === 'error'
                ? 'สร้างเสียงไม่สำเร็จ'
                : `พร้อมรายงาน · ${jarvis.engineLabel || jarvis.voiceLabel}`;

  const hasLongScript = Boolean(jarvis.script && jarvis.script.length > 140);

  return (
    <section
      className="jarvis-hud-card"
      id="jarvis-briefing-bar"
      data-playing={isPlaying}
      aria-label="J.A.R.V.I.S. รายงานข่าวเสียงภาษาไทย"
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
          {jarvis.onOpenSettings && (
            <button
              type="button"
              id="btn-jarvis-settings"
              className="icon-btn jarvis-close-btn"
              aria-label="ตั้งค่าเสียง J.A.R.V.I.S. และ API Key"
              title="ตั้งค่าเสียง J.A.R.V.I.S."
              onClick={jarvis.onOpenSettings}
            >
              <Settings size={14} aria-hidden="true" />
            </button>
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
          {isBusy ? 'รอสักครู่' : isPlaying ? 'พัก' : isPaused ? 'เล่นต่อ' : 'ฟังรายงาน'}
        </button>

        <button
          type="button"
          id="btn-jarvis-voice"
          className="jarvis-chip-btn"
          disabled={isBusy}
          title={
            jarvis.isCustomVoice
              ? 'กำลังใช้เสียงคัสตอมจาก AI Studio (แตะเพื่อตั้งค่า)'
              : 'แตะเพื่อสลับโทนเสียงผู้ชายไทย'
          }
          onClick={jarvis.cycleVoice}
        >
          <Mic size={12} aria-hidden="true" />
          {jarvis.voiceLabel}
        </button>

        <button
          type="button"
          className="jarvis-chip-btn"
          aria-label={`ความเร็วการพูด ${jarvis.rate} เท่า`}
          onClick={jarvis.cycleRate}
        >
          {jarvis.rate.toFixed(jarvis.rate % 1 === 0 ? 1 : 2)}×
        </button>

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
      </div>

      {jarvis.needsApiKey && (
        <div className="jarvis-setup-callout" role="status">
          <div className="jarvis-setup-text">
            <strong>เปิดเสียงไทย AI ฟรี (OpenRouter Fish S3 / Gemini)</strong>
            <span>
              ใช้ฟรีผ่าน <strong>OpenRouter</strong> (<code>fish-audio/s3-pro:free</code> 50 ครั้ง/วัน) หรือ{' '}
              <strong>Google AI Studio</strong> ใส่ Key ในตั้งค่า หรือ Cloudflare Secret ได้เลย
            </span>
          </div>
          {jarvis.onOpenSettings && (
            <button
              type="button"
              id="btn-jarvis-open-key-setup"
              className="jarvis-setup-btn"
              onClick={jarvis.onOpenSettings}
            >
              <KeyRound size={13} aria-hidden="true" />
              ตั้งค่า API Key ฟรี
            </button>
          )}
        </div>
      )}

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
