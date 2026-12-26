const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';

export type JarvisStylePresetId = 'jarvis' | 'anchor' | 'warm';

export interface JarvisVoiceOption {
  id: string;
  label: string;
  desc: string;
}

export const JARVIS_VOICE_OPTIONS: readonly JarvisVoiceOption[] = [
  { id: 'Charon', label: 'Charon', desc: 'สุขุม นุ่มลึก (แนะนำสำหรับ J.A.R.V.I.S.)' },
  { id: 'Orus', label: 'Orus', desc: 'ทุ้ม มั่นคง หนักแน่น' },
  { id: 'Sadaltager', label: 'Sadaltager', desc: 'รอบรู้ ทางการ น่าเชื่อถือ' },
  { id: 'Alnilam', label: 'Alnilam', desc: 'ชัดเจน กระชับ จริงจัง' },
  { id: 'Algieba', label: 'Algieba', desc: 'นุ่มนวล ลื่นหู สบายใจ' },
  { id: 'Schedar', label: 'Schedar', desc: 'เรียบนิ่ง สุภาพ สม่ำเสมอ' },
] as const;

export const JARVIS_STYLE_PRESETS: Record<
  JarvisStylePresetId,
  { label: string; prompt: string }
> = {
  jarvis: {
    label: 'J.A.R.V.I.S. สุขุม',
    prompt:
      'calm, polished, composed male AI butler delivering a crisp natural Thai news briefing',
  },
  anchor: {
    label: 'ผู้ประกาศข่าว',
    prompt: 'clear, authoritative Thai news anchor reading a concise evening news update',
  },
  warm: {
    label: 'เล่าข่าวสบายๆ',
    prompt: 'warm, natural, conversational Thai narrator explaining news clearly',
  },
};

export type JarvisProviderMode = 'auto' | 'openrouter' | 'gemini';

export interface JarvisUserConfig {
  provider: JarvisProviderMode;
  apiKey: string;
  openRouterApiKey: string;
  voice: string;
  customVoiceId: string;
  stylePreset: JarvisStylePresetId;
}

const JARVIS_CONFIG_KEY = 'duofeed:jarvis:v1';
const DEFAULT_JARVIS_CONFIG: JarvisUserConfig = {
  provider: 'auto',
  apiKey: '',
  openRouterApiKey: '',
  voice: 'Charon',
  customVoiceId: '',
  stylePreset: 'jarvis',
};

const configListeners = new Set<() => void>();

export function loadJarvisConfig(): JarvisUserConfig {
  if (typeof window === 'undefined') return DEFAULT_JARVIS_CONFIG;
  try {
    const raw = window.localStorage.getItem(JARVIS_CONFIG_KEY);
    if (!raw) return DEFAULT_JARVIS_CONFIG;
    const parsed = JSON.parse(raw) as Partial<JarvisUserConfig>;
    return {
      provider:
        parsed.provider === 'openrouter' || parsed.provider === 'gemini'
          ? parsed.provider
          : 'auto',
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
      openRouterApiKey:
        typeof parsed.openRouterApiKey === 'string' ? parsed.openRouterApiKey.trim() : '',
      voice:
        typeof parsed.voice === 'string' && parsed.voice.trim()
          ? parsed.voice.trim()
          : DEFAULT_JARVIS_CONFIG.voice,
      customVoiceId: typeof parsed.customVoiceId === 'string' ? parsed.customVoiceId.trim() : '',
      stylePreset:
        parsed.stylePreset === 'anchor' || parsed.stylePreset === 'warm'
          ? parsed.stylePreset
          : 'jarvis',
    };
  } catch {
    return DEFAULT_JARVIS_CONFIG;
  }
}

export function saveJarvisConfig(patch: Partial<JarvisUserConfig>): JarvisUserConfig {
  const next: JarvisUserConfig = {
    ...loadJarvisConfig(),
    ...patch,
  };
  next.apiKey = next.apiKey.trim();
  next.openRouterApiKey = next.openRouterApiKey.trim();
  next.customVoiceId = next.customVoiceId.trim();
  try {
    window.localStorage.setItem(JARVIS_CONFIG_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  for (const listener of configListeners) {
    listener();
  }
  return next;
}

export function subscribeJarvisConfig(listener: () => void): () => void {
  configListeners.add(listener);
  return () => {
    configListeners.delete(listener);
  };
}

export function resolveEffectiveVoice(config: JarvisUserConfig): {
  voiceId: string;
  displayLabel: string;
} {
  if (config.customVoiceId) {
    return {
      voiceId: config.customVoiceId,
      displayLabel: config.customVoiceId.startsWith('voice')
        ? 'เสียงคัสตอม (AI Studio)'
        : config.customVoiceId,
    };
  }
  const preset = JARVIS_VOICE_OPTIONS.find((v) => v.id === config.voice);
  return {
    voiceId: preset ? preset.id : 'Charon',
    displayLabel: preset ? preset.label : config.voice || 'Charon',
  };
}

export interface JarvisServerConfig {
  hasServerKey: boolean;
  hasGeminiServerKey: boolean;
  hasOpenRouterServerKey: boolean;
  model: string;
}

export async function fetchJarvisServerConfig(): Promise<JarvisServerConfig> {
  try {
    const res = await fetch(`${API_BASE}/api/jarvis/config`);
    if (!res.ok) {
      return {
        hasServerKey: false,
        hasGeminiServerKey: false,
        hasOpenRouterServerKey: false,
        model: 'gemini-3.8-flash-tts',
      };
    }
    const data = (await res.json()) as Partial<JarvisServerConfig>;
    return {
      hasServerKey: Boolean(data.hasServerKey),
      hasGeminiServerKey: Boolean(data.hasGeminiServerKey),
      hasOpenRouterServerKey: Boolean(data.hasOpenRouterServerKey),
      model: typeof data.model === 'string' ? data.model : 'gemini-3.8-flash-tts',
    };
  } catch {
    return {
      hasServerKey: false,
      hasGeminiServerKey: false,
      hasOpenRouterServerKey: false,
      model: 'gemini-3.8-flash-tts',
    };
  }
}

export interface JarvisBriefResponse {
  script: string;
  provider: 'workers-ai' | 'workers-ai-sealion' | 'fallback';
}

export interface JarvisTtsResult {
  audioBuffer: ArrayBuffer | null;
  engineLabel?: string;
  needsApiKey?: boolean;
  error?: string;
}

let sharedAudioCtx: AudioContext | null = null;
let cachedImpulse: AudioBuffer | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

/**
 * Must be called synchronously inside a user tap/click handler so iOS Safari
 * unlocks Web Audio playback before async network fetches resolve.
 */
export function unlockJarvisAudio(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
}

/** Subtle sci-fi Arc-Reactor / HUD power-up harmonic chime (~260ms, 0 external files). */
export function playHudPowerUp(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(0.07, now + 0.03);
  master.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
  master.connect(ctx.destination);

  const osc1 = ctx.createOscillator();
  osc1.type = 'sine';
  osc1.frequency.setValueAtTime(520, now);
  osc1.frequency.exponentialRampToValueAtTime(1040, now + 0.14);
  osc1.frequency.exponentialRampToValueAtTime(1318, now + 0.24);
  osc1.connect(master);

  const osc2 = ctx.createOscillator();
  osc2.type = 'triangle';
  osc2.frequency.setValueAtTime(260, now);
  osc2.frequency.exponentialRampToValueAtTime(659, now + 0.22);
  const subGain = ctx.createGain();
  subGain.gain.value = 0.35;
  osc2.connect(subGain);
  subGain.connect(master);

  osc1.start(now);
  osc2.start(now);
  osc1.stop(now + 0.3);
  osc2.stop(now + 0.3);
}

/** Soft descending HUD chime when briefing concludes or stops. */
export function playHudPowerDown(): void {
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== 'running') return;

  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(0.055, now + 0.02);
  master.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
  master.connect(ctx.destination);

  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(980, now);
  osc.frequency.exponentialRampToValueAtTime(420, now + 0.2);
  osc.connect(master);
  osc.start(now);
  osc.stop(now + 0.24);
}

/** Creates a tiny 55ms synthetic metallic-visor impulse response for subtle Iron Man HUD acoustics. */
function getHudImpulseResponse(ctx: AudioContext): AudioBuffer {
  if (cachedImpulse && cachedImpulse.sampleRate === ctx.sampleRate) {
    return cachedImpulse;
  }
  const durationSec = 0.055;
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const decay = Math.pow(1 - i / length, 3.4);
      const earlyTap = i === Math.floor(ctx.sampleRate * 0.012) ? 0.48 : 0;
      data[i] = (Math.random() * 2 - 1) * 0.22 * decay + earlyTap;
    }
  }
  cachedImpulse = impulse;
  return impulse;
}

export function extractPlainTextFromHtml(html: string): string {
  if (!html) return '';
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
    for (const bad of doc.body.querySelectorAll('script, style, noscript, iframe')) {
      bad.remove();
    }
    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
  }
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function fetchJarvisBrief(
  params: { title: string; content: string; source: string },
  signal?: AbortSignal,
): Promise<JarvisBriefResponse> {
  const res = await fetch(`${API_BASE}/api/jarvis/brief`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const text = await res.text();
  let payload: Partial<JarvisBriefResponse> & { error?: string } = {};
  try {
    payload = text ? (JSON.parse(text) as typeof payload) : {};
  } catch {
    payload = {};
  }
  if (!res.ok || typeof payload.script !== 'string' || !payload.script.trim()) {
    throw new Error(payload.error || `ไม่สามารถสร้างบทสรุป J.A.R.V.I.S. ได้ (HTTP ${res.status})`);
  }
  return {
    script: payload.script.trim(),
    provider: payload.provider ?? 'fallback',
  };
}

function formatEngineLabel(voiceHeader: string | null, fallbackVoice: string): string {
  if (!voiceHeader) return fallbackVoice;
  if (voiceHeader.startsWith('openrouter:fish-audio/s3-pro')) {
    return 'OpenRouter · Fish S3 ฟรี';
  }
  if (voiceHeader.startsWith('openrouter:fish-audio/s2.1-pro')) {
    return 'OpenRouter · Fish S2.1 ฟรี';
  }
  if (voiceHeader.startsWith('openrouter:')) {
    return 'OpenRouter AI';
  }
  if (voiceHeader.startsWith('gemini-3.8-flash-tts:')) {
    return `Gemini · ${fallbackVoice}`;
  }
  return fallbackVoice;
}

export async function fetchJarvisGeminiTts(
  params: {
    text: string;
    voice: string;
    style: string;
    provider?: JarvisProviderMode;
    apiKey?: string;
    openRouterApiKey?: string;
  },
  signal?: AbortSignal,
): Promise<JarvisTtsResult> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.apiKey && params.apiKey.trim()) {
    headers['X-Gemini-Api-Key'] = params.apiKey.trim();
  }
  if (params.openRouterApiKey && params.openRouterApiKey.trim()) {
    headers['X-OpenRouter-Api-Key'] = params.openRouterApiKey.trim();
  }

  const res = await fetch(`${API_BASE}/api/jarvis/tts`, {
    method: 'POST',
    signal,
    headers,
    body: JSON.stringify({
      text: params.text,
      voice: params.voice,
      style: params.style,
      provider: params.provider ?? 'auto',
    }),
  });

  const contentType = res.headers.get('content-type') || '';
  if (res.ok && contentType.includes('audio/')) {
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 256) {
      return {
        audioBuffer: buf,
        engineLabel: formatEngineLabel(res.headers.get('x-jarvis-voice'), params.voice),
      };
    }
  }

  const raw = await res.text().catch(() => '');
  let parsed: { needsApiKey?: boolean; error?: string } = {};
  try {
    parsed = raw ? (JSON.parse(raw) as typeof parsed) : {};
  } catch {
    parsed = {};
  }

  if (parsed.needsApiKey) {
    return { audioBuffer: null, needsApiKey: true };
  }

  return {
    audioBuffer: null,
    error: parsed.error || `ไม่สามารถสังเคราะห์เสียง AI ได้ (HTTP ${res.status})`,
  };
}

export interface ActivePlaybackHandle {
  pause: () => void;
  resume: () => void;
  stop: () => void;
  setRate: (rate: number) => void;
}

/**
 * Plays decoded Gemini 3.8 Flash TTS WAV audio through the optional
 * Thai-tuned Iron Man Helmet HUD acoustic filter chain.
 */
export async function playNeuralAudio(
  rawAudio: ArrayBuffer,
  options: {
    rate: number;
    hudFilter: boolean;
    onEnded: () => void;
  },
): Promise<ActivePlaybackHandle> {
  const ctx = getAudioContext();
  if (!ctx) throw new Error('เบราว์เซอร์ไม่รองรับ Web Audio');
  if (ctx.state === 'suspended') {
    await ctx.resume();
  }

  const decoded = await ctx.decodeAudioData(rawAudio.slice(0));
  const source = ctx.createBufferSource();
  source.buffer = decoded;
  source.playbackRate.value = options.rate;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -16;
  compressor.ratio.value = 3.0;
  compressor.connect(ctx.destination);

  if (options.hudFilter) {
    // Tuned for Thai male studio voices: preserves chest warmth & tonal clarity
    // while imparting a subtle Stark-helmet comms resonance.
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 175;

    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 2800;
    presence.Q.value = 1.3;
    presence.gain.value = 3.5;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 8200;

    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.88;

    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.14;

    const convolver = ctx.createConvolver();
    convolver.buffer = getHudImpulseResponse(ctx);

    source.connect(hp);
    hp.connect(presence);
    presence.connect(lp);

    lp.connect(dryGain);
    dryGain.connect(compressor);

    lp.connect(convolver);
    convolver.connect(wetGain);
    wetGain.connect(compressor);
  } else {
    source.connect(compressor);
  }

  let stopped = false;
  source.onended = () => {
    if (!stopped) {
      stopped = true;
      options.onEnded();
    }
  };
  source.start(0);

  return {
    pause: () => {
      if (ctx.state === 'running') void ctx.suspend();
    },
    resume: () => {
      if (ctx.state === 'suspended') void ctx.resume();
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      try {
        source.onended = null;
        source.stop();
        source.disconnect();
      } catch {
        // Ignore already-stopped source
      }
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
    },
    setRate: (rate: number) => {
      try {
        source.playbackRate.value = rate;
      } catch {
        // Ignore
      }
    },
  };
}
