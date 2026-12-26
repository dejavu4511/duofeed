import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type ActivePlaybackHandle,
  extractPlainTextFromHtml,
  fetchJarvisBrief,
  fetchJarvisGeminiTts,
  JARVIS_STYLE_PRESETS,
  JARVIS_VOICE_OPTIONS,
  type JarvisUserConfig,
  loadJarvisConfig,
  playHudPowerDown,
  playHudPowerUp,
  playNeuralAudio,
  resolveEffectiveVoice,
  saveJarvisConfig,
  subscribeJarvisConfig,
  unlockJarvisAudio,
} from '../core/jarvisAudio';
import type { Article } from '../core/types';

export type JarvisStatus = 'idle' | 'briefing' | 'synthesizing' | 'playing' | 'paused' | 'error';

export interface JarvisBriefingController {
  isOpen: boolean;
  status: JarvisStatus;
  rate: number;
  hudFilter: boolean;
  voiceLabel: string;
  engineLabel: string | null;
  isCustomVoice: boolean;
  script: string | null;
  needsApiKey: boolean;
  error: string | null;
  startBriefing: () => void;
  togglePlayPause: () => void;
  stopAndClose: () => void;
  cycleVoice: () => void;
  cycleRate: () => void;
  toggleHudFilter: () => void;
  onOpenSettings?: () => void;
}

const RATES = [0.9, 1.0, 1.15, 1.25] as const;

interface JarvisSessionState {
  articleId: string;
  isOpen: boolean;
  status: JarvisStatus;
  script: string | null;
  engineLabel: string | null;
  needsApiKey: boolean;
  error: string | null;
}

const IDLE_SESSION: Omit<JarvisSessionState, 'articleId'> = {
  isOpen: false,
  status: 'idle',
  script: null,
  engineLabel: null,
  needsApiKey: false,
  error: null,
};

/**
 * Orchestrates Thai-only J.A.R.V.I.S. voice briefings powered by:
 * 1. /api/jarvis/brief (Workers AI Gemma 4 -> SEA-LION v4 -> GTX Thai fallback)
 * 2. /api/jarvis/tts (Gemini 3.8 Flash TTS with automatic OpenRouter Free Fish S3 Pro failover)
 * 3. Web Audio API playback with optional Thai-tuned Iron Man Helmet HUD acoustic filter
 */
export function useJarvisBriefing(
  article: Article | null,
  onOpenSettings?: () => void,
): JarvisBriefingController {
  const articleId = article?.id ?? '';

  const [session, setSession] = useState<JarvisSessionState>({
    articleId,
    ...IDLE_SESSION,
  });
  const [config, setConfig] = useState<JarvisUserConfig>(() => loadJarvisConfig());
  const [rate, setRate] = useState<number>(1.0);
  const [hudFilter, setHudFilter] = useState<boolean>(true);

  useEffect(() => {
    return subscribeJarvisConfig(() => {
      setConfig(loadJarvisConfig());
    });
  }, []);

  const activeSession =
    session.articleId === articleId ? session : { articleId, ...IDLE_SESSION };
  const { isOpen, status, script, engineLabel, needsApiKey, error } = activeSession;

  const { displayLabel: voiceLabel } = resolveEffectiveVoice(config);
  const isCustomVoice = Boolean(config.customVoiceId);

  const handleRef = useRef<ActivePlaybackHandle | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scriptCacheRef = useRef<Map<string, string>>(new Map());
  const audioCacheRef = useRef<Map<string, { buf: ArrayBuffer; label: string }>>(new Map());
  const rateRef = useRef(rate);
  const hudFilterRef = useRef(hudFilter);
  const configRef = useRef(config);

  useEffect(() => {
    rateRef.current = rate;
  }, [rate]);

  useEffect(() => {
    hudFilterRef.current = hudFilter;
  }, [hudFilter]);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  const stopPlaybackOnly = useCallback((withChime = false) => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (handleRef.current) {
      handleRef.current.stop();
      handleRef.current = null;
      if (withChime) playHudPowerDown();
    }
  }, []);

  // Automatically stop external audio/fetch whenever user switches articles or unmounts
  useEffect(() => {
    stopPlaybackOnly(false);
    return () => {
      stopPlaybackOnly(false);
    };
  }, [articleId, stopPlaybackOnly]);

  const runSpeak = useCallback(
    async (
      targetArticle: Article,
      currentConfig: JarvisUserConfig,
      useHudFilter: boolean,
      playbackRate: number,
    ) => {
      stopPlaybackOnly(false);
      const controller = new AbortController();
      abortRef.current = controller;
      const targetId = targetArticle.id;

      const patchSession = (patch: Partial<Omit<JarvisSessionState, 'articleId'>>) => {
        setSession((prev) => ({
          ...(prev.articleId === targetId ? prev : { articleId: targetId, ...IDLE_SESSION }),
          ...patch,
          articleId: targetId,
        }));
      };

      patchSession({ isOpen: true, error: null, needsApiKey: false });

      try {
        let spokenScript = scriptCacheRef.current.get(targetId);

        if (!spokenScript) {
          patchSession({ status: 'briefing' });
          const plainContent =
            extractPlainTextFromHtml(targetArticle.contentHtml) || targetArticle.summary;
          const brief = await fetchJarvisBrief(
            {
              title: targetArticle.title,
              content: plainContent,
              source: targetArticle.feedTitle,
            },
            controller.signal,
          );
          if (controller.signal.aborted) return;
          spokenScript = brief.script;
          scriptCacheRef.current.set(targetId, spokenScript);
        }

        patchSession({ script: spokenScript });

        const { voiceId, displayLabel } = resolveEffectiveVoice(currentConfig);
        const stylePrompt =
          JARVIS_STYLE_PRESETS[currentConfig.stylePreset]?.prompt ||
          JARVIS_STYLE_PRESETS.jarvis.prompt;
        const audioKey = `${targetId}:${currentConfig.provider}:${voiceId}:${currentConfig.stylePreset}`;

        let cachedAudio = audioCacheRef.current.get(audioKey) ?? null;

        if (!cachedAudio) {
          patchSession({ status: 'synthesizing' });
          const tts = await fetchJarvisGeminiTts(
            {
              text: spokenScript,
              voice: voiceId,
              style: stylePrompt,
              provider: currentConfig.provider,
              apiKey: currentConfig.apiKey || undefined,
              openRouterApiKey: currentConfig.openRouterApiKey || undefined,
            },
            controller.signal,
          );
          if (controller.signal.aborted) return;

          if (tts.needsApiKey) {
            patchSession({ status: 'idle', needsApiKey: true, error: null });
            return;
          }

          if (!tts.audioBuffer) {
            patchSession({
              status: 'error',
              error: tts.error || 'ไม่สามารถสังเคราะห์เสียง AI ได้ในขณะนี้',
            });
            return;
          }

          cachedAudio = {
            buf: tts.audioBuffer,
            label: tts.engineLabel || displayLabel,
          };
          audioCacheRef.current.set(audioKey, cachedAudio);
        }

        const handle = await playNeuralAudio(cachedAudio.buf, {
          rate: playbackRate,
          hudFilter: useHudFilter,
          onEnded: () => {
            handleRef.current = null;
            patchSession({ status: 'idle' });
            playHudPowerDown();
          },
        });
        if (controller.signal.aborted) {
          handle.stop();
          return;
        }
        handleRef.current = handle;
        patchSession({
          status: 'playing',
          engineLabel: cachedAudio.label,
          needsApiKey: false,
          error: null,
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        patchSession({
          status: 'error',
          error: err instanceof Error ? err.message : 'ไม่สามารถเริ่มเสียง J.A.R.V.I.S. ได้',
        });
      }
    },
    [stopPlaybackOnly],
  );

  const startBriefing = useCallback(() => {
    if (!article) return;
    unlockJarvisAudio();
    playHudPowerUp();
    const latestConfig = loadJarvisConfig();
    setConfig(latestConfig);
    void runSpeak(article, latestConfig, hudFilterRef.current, rateRef.current);
  }, [article, runSpeak]);

  const togglePlayPause = useCallback(() => {
    if (!article) return;
    unlockJarvisAudio();
    if (status === 'playing' && handleRef.current) {
      handleRef.current.pause();
      setSession((prev) => ({ ...prev, articleId, status: 'paused' }));
    } else if (status === 'paused' && handleRef.current) {
      handleRef.current.resume();
      setSession((prev) => ({ ...prev, articleId, status: 'playing' }));
    } else if (status === 'idle' || status === 'error') {
      playHudPowerUp();
      const latestConfig = loadJarvisConfig();
      setConfig(latestConfig);
      void runSpeak(article, latestConfig, hudFilterRef.current, rateRef.current);
    }
  }, [article, articleId, runSpeak, status]);

  const stopAndClose = useCallback(() => {
    stopPlaybackOnly(status === 'playing' || status === 'paused');
    setSession((prev) => ({
      ...prev,
      articleId,
      isOpen: false,
      status: 'idle',
      error: null,
    }));
  }, [articleId, status, stopPlaybackOnly]);

  const cycleVoice = useCallback(() => {
    const current = configRef.current;
    // If user configured a custom voice_... ID, open settings instead of overwriting it silently
    if (current.customVoiceId) {
      onOpenSettings?.();
      return;
    }
    const idx = JARVIS_VOICE_OPTIONS.findIndex((v) => v.id === current.voice);
    const nextVoice = JARVIS_VOICE_OPTIONS[(idx + 1) % JARVIS_VOICE_OPTIONS.length].id;
    const nextConfig = saveJarvisConfig({ voice: nextVoice });
    setConfig(nextConfig);
    if (article && isOpen && !needsApiKey) {
      unlockJarvisAudio();
      playHudPowerUp();
      void runSpeak(article, nextConfig, hudFilterRef.current, rateRef.current);
    }
  }, [article, isOpen, needsApiKey, onOpenSettings, runSpeak]);

  const cycleRate = useCallback(() => {
    const idx = RATES.indexOf(rate as (typeof RATES)[number]);
    const nextRate = RATES[(idx + 1) % RATES.length];
    setRate(nextRate);
    handleRef.current?.setRate(nextRate);
  }, [rate]);

  const toggleHudFilter = useCallback(() => {
    const next = !hudFilter;
    setHudFilter(next);
    if (article && (status === 'playing' || status === 'paused')) {
      unlockJarvisAudio();
      void runSpeak(article, configRef.current, next, rateRef.current);
    }
  }, [article, hudFilter, runSpeak, status]);

  return {
    isOpen,
    status,
    rate,
    hudFilter,
    voiceLabel,
    engineLabel,
    isCustomVoice,
    script,
    needsApiKey,
    error,
    startBriefing,
    togglePlayPause,
    stopAndClose,
    cycleVoice,
    cycleRate,
    toggleHudFilter,
    onOpenSettings,
  };
}
