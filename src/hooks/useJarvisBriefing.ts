import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type ActivePlaybackHandle,
  extractPlainTextFromHtml,
  fetchJarvisBrief,
  fetchJarvisNeuralTts,
  type JarvisLang,
  type JarvisVoiceEngine,
  playBrowserSpeech,
  playHudPowerDown,
  playHudPowerUp,
  playNeuralAudio,
  unlockJarvisAudio,
} from '../core/jarvisAudio';
import type { Article } from '../core/types';

export type JarvisStatus = 'idle' | 'briefing' | 'synthesizing' | 'playing' | 'paused' | 'error';

export interface JarvisBriefingController {
  isOpen: boolean;
  status: JarvisStatus;
  lang: JarvisLang;
  rate: number;
  hudFilter: boolean;
  script: string | null;
  voiceEngine: JarvisVoiceEngine | null;
  error: string | null;
  startBriefing: (overrideLang?: JarvisLang) => void;
  togglePlayPause: () => void;
  stopAndClose: () => void;
  changeLang: (next: JarvisLang) => void;
  cycleRate: () => void;
  toggleHudFilter: () => void;
}

const RATES = [0.9, 1.0, 1.15, 1.25] as const;

interface JarvisSessionState {
  articleId: string;
  isOpen: boolean;
  status: JarvisStatus;
  script: string | null;
  voiceEngine: JarvisVoiceEngine | null;
  error: string | null;
}

const IDLE_SESSION: Omit<JarvisSessionState, 'articleId'> = {
  isOpen: false,
  status: 'idle',
  script: null,
  voiceEngine: null,
  error: null,
};

/**
 * Orchestrates J.A.R.V.I.S. news briefings:
 * 1. Unlocks iOS Safari Web Audio & plays subtle HUD power-up chime on user gesture
 * 2. Generates a concise spoken J.A.R.V.I.S. briefing via /api/jarvis/brief (cached per article/lang)
 * 3. Plays English via Cloudflare Workers AI Deepgram Aura (British male 'helios') + Web Audio Helmet HUD Filter,
 *    or Thai / fallback via iOS-safe chunked Web Speech API
 */
export function useJarvisBriefing(article: Article | null): JarvisBriefingController {
  const articleId = article?.id ?? '';

  const [session, setSession] = useState<JarvisSessionState>({
    articleId,
    ...IDLE_SESSION,
  });
  const [lang, setLang] = useState<JarvisLang>('th');
  const [rate, setRate] = useState<number>(1.0);
  const [hudFilter, setHudFilter] = useState<boolean>(true);

  const activeSession =
    session.articleId === articleId ? session : { articleId, ...IDLE_SESSION };
  const { isOpen, status, script, voiceEngine, error } = activeSession;

  const handleRef = useRef<ActivePlaybackHandle | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scriptCacheRef = useRef<Map<string, string>>(new Map());
  const audioCacheRef = useRef<Map<string, ArrayBuffer>>(new Map());
  const rateRef = useRef(rate);
  const hudFilterRef = useRef(hudFilter);

  useEffect(() => {
    rateRef.current = rate;
  }, [rate]);

  useEffect(() => {
    hudFilterRef.current = hudFilter;
  }, [hudFilter]);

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
      targetLang: JarvisLang,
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

      patchSession({ isOpen: true, error: null });

      try {
        const scriptKey = `${targetId}:${targetLang}`;
        let spokenScript = scriptCacheRef.current.get(scriptKey);

        if (!spokenScript) {
          patchSession({ status: 'briefing' });
          const plainContent = extractPlainTextFromHtml(targetArticle.contentHtml) || targetArticle.summary;
          const brief = await fetchJarvisBrief(
            {
              title: targetArticle.title,
              content: plainContent,
              source: targetArticle.feedTitle,
              lang: targetLang,
            },
            controller.signal,
          );
          if (controller.signal.aborted) return;
          spokenScript = brief.script;
          scriptCacheRef.current.set(scriptKey, spokenScript);
        }

        patchSession({ script: spokenScript });

        // English mode tries Cloudflare Workers AI Deepgram Aura British male ('helios') first!
        if (targetLang === 'en') {
          const audioKey = `${scriptKey}:helios`;
          let audioBuf = audioCacheRef.current.get(audioKey) ?? null;

          if (!audioBuf) {
            patchSession({ status: 'synthesizing' });
            const tts = await fetchJarvisNeuralTts(spokenScript, 'helios', controller.signal);
            if (controller.signal.aborted) return;
            if (tts.audioBuffer) {
              audioBuf = tts.audioBuffer;
              audioCacheRef.current.set(audioKey, audioBuf);
            }
          }

          if (audioBuf) {
            const handle = await playNeuralAudio(audioBuf, {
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
            patchSession({ voiceEngine: 'aura-british', status: 'playing' });
            return;
          }
        }

        // Thai mode (and fallback when Neural TTS unavailable): iOS-safe chunked Web Speech API
        const handle = playBrowserSpeech(spokenScript, {
          lang: targetLang,
          rate: playbackRate,
          onEnded: () => {
            handleRef.current = null;
            patchSession({ status: 'idle' });
            playHudPowerDown();
          },
          onError: (msg) => {
            handleRef.current = null;
            patchSession({ status: 'error', error: msg });
          },
        });
        handleRef.current = handle;
        patchSession({ voiceEngine: 'ios-speech', status: 'playing' });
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

  const startBriefing = useCallback(
    (overrideLang?: JarvisLang) => {
      if (!article) return;
      unlockJarvisAudio();
      playHudPowerUp();
      const targetLang = overrideLang ?? lang;
      if (overrideLang && overrideLang !== lang) {
        setLang(overrideLang);
      }
      void runSpeak(article, targetLang, hudFilterRef.current, rateRef.current);
    },
    [article, lang, runSpeak],
  );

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
      void runSpeak(article, lang, hudFilterRef.current, rateRef.current);
    }
  }, [article, articleId, lang, runSpeak, status]);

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

  const changeLang = useCallback(
    (next: JarvisLang) => {
      if (next === lang) return;
      setLang(next);
      if (article && isOpen) {
        unlockJarvisAudio();
        playHudPowerUp();
        void runSpeak(article, next, hudFilterRef.current, rateRef.current);
      }
    },
    [article, isOpen, lang, runSpeak],
  );

  const cycleRate = useCallback(() => {
    const idx = RATES.indexOf(rate as (typeof RATES)[number]);
    const nextRate = RATES[(idx + 1) % RATES.length];
    setRate(nextRate);
    handleRef.current?.setRate(nextRate);
  }, [rate]);

  const toggleHudFilter = useCallback(() => {
    const next = !hudFilter;
    setHudFilter(next);
    // If currently playing Neural audio, restart seamlessly with toggled HUD acoustic filter
    if (article && voiceEngine === 'aura-british' && (status === 'playing' || status === 'paused')) {
      unlockJarvisAudio();
      void runSpeak(article, lang, next, rateRef.current);
    }
  }, [article, hudFilter, lang, runSpeak, status, voiceEngine]);

  return {
    isOpen,
    status,
    lang,
    rate,
    hudFilter,
    script,
    voiceEngine,
    error,
    startBriefing,
    togglePlayPause,
    stopAndClose,
    changeLang,
    cycleRate,
    toggleHudFilter,
  };
}
