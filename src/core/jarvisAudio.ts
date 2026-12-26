const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';

export type JarvisLang = 'th' | 'en';
export type JarvisVoiceEngine = 'aura-british' | 'ios-speech';

export interface JarvisBriefResponse {
  script: string;
  lang: JarvisLang;
  provider: 'workers-ai' | 'workers-ai-sealion' | 'fallback';
}

export interface JarvisTtsResult {
  audioBuffer: ArrayBuffer | null;
  voiceLabel: string;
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
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.getVoices();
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
  master.gain.exponentialRampToValueAtTime(0.075, now + 0.03);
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

/** Creates a tiny 60ms synthetic metallic-room impulse response for subtle Iron Man HUD acoustics. */
function getHudImpulseResponse(ctx: AudioContext): AudioBuffer {
  if (cachedImpulse && cachedImpulse.sampleRate === ctx.sampleRate) {
    return cachedImpulse;
  }
  const durationSec = 0.065;
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const decay = Math.pow(1 - i / length, 3.2);
      // Light filtered noise + crisp early reflection tap at ~14ms
      const earlyTap = i === Math.floor(ctx.sampleRate * 0.014) ? 0.55 : 0;
      data[i] = (Math.random() * 2 - 1) * 0.28 * decay + earlyTap;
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
  params: { title: string; content: string; source: string; lang: JarvisLang },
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
    lang: payload.lang === 'en' ? 'en' : 'th',
    provider: payload.provider ?? 'fallback',
  };
}

export async function fetchJarvisNeuralTts(
  text: string,
  speaker: 'helios' | 'orion' | 'angus' = 'helios',
  signal?: AbortSignal,
): Promise<JarvisTtsResult> {
  const res = await fetch(`${API_BASE}/api/jarvis/tts`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, speaker }),
  });
  const contentType = res.headers.get('content-type') || '';
  if (res.ok && contentType.includes('audio/')) {
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 256) {
      return {
        audioBuffer: buf,
        voiceLabel: 'Aura British AI',
      };
    }
  }
  return { audioBuffer: null, voiceLabel: 'iOS Speech' };
}

export interface ActivePlaybackHandle {
  engine: JarvisVoiceEngine;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  setRate: (rate: number) => void;
}

/**
 * Plays decoded MP3 neural audio through the optional Iron Man Helmet HUD acoustic filter chain.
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
  compressor.ratio.value = 3.2;
  compressor.connect(ctx.destination);

  if (options.hudFilter) {
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 210;

    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 2650;
    presence.Q.value = 1.4;
    presence.gain.value = 4.5;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 7400;

    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.84;

    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.18;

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
    engine: 'aura-british',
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

function pickBestVoice(lang: JarvisLang): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  if (lang === 'en') {
    const enGb = voices.filter((v) => v.lang.toLowerCase().startsWith('en-gb'));
    const preferredNames = ['daniel', 'arthur', 'oliver', 'malcolm', 'ryan', 'male'];
    for (const needle of preferredNames) {
      const hit = enGb.find((v) => v.name.toLowerCase().includes(needle));
      if (hit) return hit;
    }
    if (enGb[0]) return enGb[0];
    return voices.find((v) => v.lang.toLowerCase().startsWith('en')) ?? null;
  }

  const thVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('th'));
  const preferredThai = ['niwat', 'siri', 'enhanced', 'premium', 'narisa', 'kanya'];
  for (const needle of preferredThai) {
    const hit = thVoices.find((v) => v.name.toLowerCase().includes(needle));
    if (hit) return hit;
  }
  return thVoices[0] ?? null;
}

/** Splits long scripts into ~150-char chunks so iOS Safari never drops speech mid-sentence. */
function splitSpeechChunks(text: string): string[] {
  const sentences = text
    .split(/(?<=[.!?。])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const sentence of sentences) {
    if (sentence.length <= 160) {
      chunks.push(sentence);
      continue;
    }
    // Further split long Thai sentences on spaces so each utterance stays crisp
    const words = sentence.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (current && current.length + word.length + 1 > 155) {
        chunks.push(current.trim());
        current = word;
      } else {
        current = current ? `${current} ${word}` : word;
      }
    }
    if (current.trim()) chunks.push(current.trim());
  }
  return chunks.length > 0 ? chunks : [text];
}

export function playBrowserSpeech(
  text: string,
  options: {
    lang: JarvisLang;
    rate: number;
    onEnded: () => void;
    onError?: (msg: string) => void;
  },
): ActivePlaybackHandle {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับการอ่านออกเสียง');
  }

  const synth = window.speechSynthesis;
  synth.cancel();

  const chunks = splitSpeechChunks(text);
  const voice = pickBestVoice(options.lang);
  let index = 0;
  let currentRate = options.rate;
  let stopped = false;

  const speakNext = () => {
    if (stopped) return;
    if (index >= chunks.length) {
      stopped = true;
      options.onEnded();
      return;
    }
    const utter = new SpeechSynthesisUtterance(chunks[index]);
    utter.lang = options.lang === 'en' ? 'en-GB' : 'th-TH';
    if (voice) utter.voice = voice;
    utter.rate = currentRate;
    utter.pitch = 0.94; // Calm, composed lower register

    utter.onend = () => {
      if (stopped) return;
      index += 1;
      speakNext();
    };
    utter.onerror = (ev) => {
      if (stopped || ev.error === 'canceled' || ev.error === 'interrupted') return;
      stopped = true;
      options.onError?.('ไม่สามารถเล่นเสียงอ่านบนอุปกรณ์นี้ได้');
    };

    synth.speak(utter);
  };

  speakNext();

  return {
    engine: 'ios-speech',
    pause: () => {
      try {
        synth.pause();
      } catch {
        // Ignore
      }
    },
    resume: () => {
      try {
        synth.resume();
      } catch {
        // Ignore
      }
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      try {
        synth.cancel();
      } catch {
        // Ignore
      }
    },
    setRate: (rate: number) => {
      currentRate = rate;
    },
  };
}
