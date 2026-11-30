'use client';

import React, { useState, useEffect, useRef } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw, X } from 'lucide-react';
import { mergeAudioToWav } from '../utils/audioMerge';
import { saveSession, getSessions, deleteSession, clearSessions, SavedSession } from '../utils/storage';
import { ScriptItem, GeneratedSet, AudioMap, TimelineSegment, WordAnalysisObj } from '../types';
import { DEFAULT_MODEL, resolveModel } from '../constants/models';
import { postJsonWithRetry, ApiError, API_KEY_MESSAGE, FAIL_REASON_LABEL, RetryInfo, userMessage } from '../utils/apiRetry';
import { readLocal, writeLocal } from '../utils/safeStorage';
import { isOffline, OFFLINE_MESSAGE, registerOfflineShell, requestPersistentStorage } from '../utils/offline';
import { VoiceEngine, normalizeVoiceEngine } from '../constants/voices';
import { ClozeLevel, normalizeClozeLevel } from '../utils/cloze';
import { sessionTitle } from '../utils/sessionTitle';
import { usePlaybackReducer } from '../hooks/usePlaybackReducer';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useMediaSession } from '../hooks/useMediaSession';
import { useTheme } from '../hooks/useTheme';
import { useAppUpdate } from '../hooks/useAppUpdate';
import { useBackLayer } from '../hooks/useBackLayer';

import HeaderBar from '../components/HeaderBar';
import AdvancedSettings from '../components/AdvancedSettings';
import ScriptViewer from '../components/ScriptViewer';
import PlaybackBar from '../components/PlaybackBar';
import HistorySidebar from '../components/HistorySidebar';
import ComposePanel from '../components/ComposePanel';
import StudyToolbar from '../components/StudyToolbar';
import Toast, { ToastState } from '../components/Toast';
import ConfirmModal from '../components/ConfirmModal';

// Word analysis is requested in small batches sent side by side (measured 2026-11-18:
// 3 lines per batch answers in about 7s; one big request took 20-55s).
const ANALYSIS_CONCURRENCY = 4;
// Lines per voice request. The answer carries the audio, and the host refuses answers over 4.5 MB.
const VOICE_BATCH = 8;
const INPUT_MAX = 2000;
const analysisBatchSize = (lineCount: number) => (lineCount <= 12 ? 3 : 4);

// Word notes are open so that a sentence opened by tapping shows its full explanation.
const DRILL_VIEW_START = { showAnalysis: false, showBreakdown: true };

type Gender = 'male' | 'female';
type VoiceLine = Pick<ScriptItem, 'text' | 'speaker' | 'gender'> & { idx: number };

const voiceLines = (script: ScriptItem[]): VoiceLine[] =>
  script.map((l, i) => ({ idx: l.segmentIndex ?? i, text: l.text, speaker: l.speaker, gender: l.gender }));

interface VoiceResponse {
  segments: { idx: number; audioContent: string; mime: string; spare: boolean }[];
}

interface AnalysisResponse {
  items: { index: number; word_analysis: WordAnalysisObj[] }[];
  missing: number[];
}

export default function Home() {
  // --- Configuration State ---
  // `language` belongs to the script on screen; `draftLanguage` is the choice on the compose screen,
  // so changing it there cannot disturb the audio of the script still playing.
  const [language, setLanguage] = useState<'Vietnamese' | 'English'>('Vietnamese');
  const [draftLanguage, setDraftLanguage] = useState<'Vietnamese' | 'English'>('Vietnamese');
  const [modelType, setModelType] = useState<string>(DEFAULT_MODEL);
  const [input, setInput] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [voiceEngine, setVoiceEngine] = useState<VoiceEngine>('free');
  const [turnCount, setTurnCount] = useState(3);
  const [mode, setMode] = useState<'roleplay' | 'analysis'>('roleplay');
  const [vietnameseAccent, setVietnameseAccent] = useState<'north' | 'south'>('south');

  // --- Loading State ---
  const [loading, setLoading] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [analysisNote, setAnalysisNote] = useState('');
  // Lines that got the one-voice spare reader, and whether the voice notice was closed or is being retried.
  const [spareLines, setSpareLines] = useState<number[]>([]);
  const [voiceNoticeClosed, setVoiceNoticeClosed] = useState(false);
  const [voiceRetrying, setVoiceRetrying] = useState(false);

  // --- Data State ---
  const [generatedSets, setGeneratedSets] = useState<GeneratedSet[]>([]);
  const [audioUrls, setAudioUrls] = useState<AudioMap>({});
  const [audioUrlsSouth, setAudioUrlsSouth] = useState<AudioMap>({});

  // --- Merged Audio State ---
  const [isMergedMode, setIsMergedMode] = useState(false);
  const [isMerging, setIsMerging] = useState(false);
  const [mergedAudioUrl, setMergedAudioUrl] = useState<string | null>(null);
  const [audioTimeline, setAudioTimeline] = useState<TimelineSegment[]>([]);
  const mergedAudioRef = useRef<HTMLAudioElement | null>(null);

  // --- Playback State (useReducer) ---
  const [playback, dispatch] = usePlaybackReducer();
  const { isPlaying, currentTime, duration, playbackSpeed, repeatMode, currentSentenceIndex, totalSentences, isGapActive } = playback;

  // --- UI State ---
  const [showSpeedPopup, setShowSpeedPopup] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showAnalysis, setShowAnalysis] = useState(true);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [history, setHistory] = useState<SavedSession[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [confirmState, setConfirmState] = useState<{ message: string; confirmText?: string; onConfirm: () => void } | null>(null);
  const { theme, setTheme } = useTheme();
  const updateAvailable = useAppUpdate();
  const [updateNoticeClosed, setUpdateNoticeClosed] = useState(false);

  // --- Study Mode State ---
  // The level and round are remembered; the modes themselves always start off.
  const [toolbarOpen, setToolbarOpen] = useState(false);
  const [drillMode, setDrillMode] = useState(false);
  // The drill has its own eye state, so it never disturbs the normal view. It starts with the sentence only:
  // starting fully open would give the answers away.
  const [drillView, setDrillView] = useState(DRILL_VIEW_START);
  const [drillLevel, setDrillLevel] = useState<ClozeLevel>(() =>
    typeof window === 'undefined' ? 'easy' : normalizeClozeLevel(readLocal('roleplay_cloze_level'))
  );
  const [drillRound, setDrillRound] = useState(() =>
    typeof window === 'undefined' ? 0 : Number(readLocal('roleplay_cloze_round')) || 0
  );
  const viewAnalysis = drillMode ? drillView.showAnalysis : showAnalysis;
  const viewBreakdown = drillMode ? drillView.showBreakdown : showBreakdown;

  const sessionId = generatedSets[0]?.id;

  // --- Audio Refs ---
  const audioRefA = useRef<HTMLAudioElement | null>(null);
  const audioRefB = useRef<HTMLAudioElement | null>(null);
  const activePlayerRef = useRef<'A' | 'B' | 'Merged'>('A');
  const scrollRefs = useRef<{ [key: string]: HTMLDivElement | null }>({});

  // --- State Sync Refs (for background playback event handlers) ---
  const generatedSetsRef = useRef(generatedSets);
  const audioUrlsRef = useRef(audioUrls);
  const audioUrlsSouthRef = useRef(audioUrlsSouth);
  const currentSentenceIndexRef = useRef(currentSentenceIndex);
  const repeatModeRef = useRef(repeatMode);
  const languageRef = useRef(language);
  const isGeneratingRef = useRef(false);
  // The script exactly as it was opened from the saved list: nothing to save until it changes.
  const openedSetsRef = useRef<GeneratedSet[] | null>(null);
  const deletedIdsRef = useRef<Set<string>>(new Set());
  const mergeJobRef = useRef(0);
  const mergedUrlRef = useRef<string | null>(null);
  // Id of the set currently on screen; late analysis answers for an older set are dropped.
  const activeSetIdRef = useRef<string | null>(null);
  // History saves run one after another so an older snapshot cannot overwrite a newer one.
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    generatedSetsRef.current = generatedSets;
    audioUrlsRef.current = audioUrls;
    audioUrlsSouthRef.current = audioUrlsSouth;
    currentSentenceIndexRef.current = currentSentenceIndex;
    repeatModeRef.current = repeatMode;
    languageRef.current = language;
  }, [generatedSets, audioUrls, audioUrlsSouth, currentSentenceIndex, repeatMode, language]);

  useEffect(() => {
    if (audioRefA.current) audioRefA.current.playbackRate = playbackSpeed;
    if (audioRefB.current) audioRefB.current.playbackRate = playbackSpeed;
  }, [playbackSpeed, isPlaying]);

  // --- Audio Cleanup ---
  const cleanupAudio = React.useCallback(() => {
    dispatch({ type: 'SET_PLAYING', payload: false });
    activePlayerRef.current = 'A';

    // Fully reset each audio element to prevent ghost playback
    [audioRefA, audioRefB, mergedAudioRef].forEach(ref => {
      if (ref.current) {
        ref.current.pause();
        ref.current.removeAttribute('src');
        ref.current.load(); // Reset media element state
      }
    });

    // Revoke all blob URLs to free memory
    Object.values(audioUrlsRef.current).forEach(url => {
      if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
    });
    Object.values(audioUrlsSouthRef.current).forEach(url => {
      if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
    });

    mergeJobRef.current++;
    if (mergedUrlRef.current) URL.revokeObjectURL(mergedUrlRef.current);
    mergedUrlRef.current = null;

    setAudioUrls({});
    setAudioUrlsSouth({});
    setMergedAudioUrl(null);
    setIsMergedMode(false);
    setIsMerging(false);
    setSpareLines([]);
    setVoiceNoticeClosed(false);
  }, [dispatch]);

  useEffect(() => {
    return () => cleanupAudio();
  }, [cleanupAudio]);

  // --- Audio Merge ---
  const mergeAudio = async (urls: AudioMap) => {
    if (Object.keys(urls).length === 0) return;
    // A merge that finishes after another script was opened must not replace that script's sound.
    const job = ++mergeJobRef.current;
    const isStale = () => mergeJobRef.current !== job;
    setIsMerging(true);
    try {
      const sortedIndices = Object.keys(urls).map(Number).sort((a, b) => a - b);
      const blobs: Blob[] = [];
      for (const idx of sortedIndices) {
        const blob = await fetch(urls[idx]).then(r => r.blob());
        blobs.push(blob);
      }

      const { blob, timeline: wavTimeline } = await mergeAudioToWav(blobs);
      if (isStale()) return;
      const mappedTimeline = wavTimeline.map((item, i) => ({
        ...item,
        index: sortedIndices[i]
      }));

      const combinedUrl = URL.createObjectURL(blob);
      if (mergedUrlRef.current) URL.revokeObjectURL(mergedUrlRef.current);
      mergedUrlRef.current = combinedUrl;
      setMergedAudioUrl(combinedUrl);
      setAudioTimeline(mappedTimeline);
      setIsMergedMode(true);
    } catch (e) {
      if (isStale()) return;
      console.error("Merge failed", e);
      setIsMergedMode(false);
    } finally {
      if (!isStale()) setIsMerging(false);
    }
  };

  useEffect(() => {
    const hasAudio = Object.keys(audioUrls).length > 0 || Object.keys(audioUrlsSouth).length > 0;
    if (!loading && !audioLoading && generatedSets.length > 0 && hasAudio) {
      const activeUrls = (language === 'Vietnamese' && vietnameseAccent === 'south') ? audioUrlsSouth : audioUrls;
      if (Object.keys(activeUrls).length === totalSentences && totalSentences > 0) {
        mergeAudio(activeUrls);
      }
    }
  }, [loading, audioLoading, audioUrls, audioUrlsSouth, totalSentences, language, vietnameseAccent]);

  // --- URL Resolution Helper ---
  const getUrlForIndex = React.useCallback((index: number) => {
    if (index < 0) return undefined;
    if (language === 'Vietnamese' && vietnameseAccent === 'south') {
      return audioUrlsSouth[index] || audioUrls[index];
    }
    return audioUrls[index];
  }, [language, vietnameseAccent, audioUrls, audioUrlsSouth]);

  const getNextStep = React.useCallback((currentIdx: number, total: number, _sets: GeneratedSet[], mode: 'sentence' | 'session') => {
    if (mode === 'sentence') {
      return { index: currentIdx, url: getUrlForIndex(currentIdx) };
    }
    // Lines without a voice are skipped.
    for (let step = 1; step <= total; step++) {
      const index = (currentIdx + step) % total;
      const url = getUrlForIndex(index);
      if (url) return { index, url };
    }
    return null;
  }, [getUrlForIndex]);

  const preloadNextTrack = React.useCallback((nextStep: { index: number, url?: string } | null, targetPlayer: 'A' | 'B') => {
    const targetAudio = targetPlayer === 'A' ? audioRefA.current : audioRefB.current;
    if (!targetAudio || !nextStep || !nextStep.url) return;
    targetAudio.src = nextStep.url;
    targetAudio.load();
  }, []);

  // --- Auto-scroll ---
  const scrollToActive = React.useCallback(() => {
    if (currentSentenceIndex !== -1) {
      const activeElement = scrollRefs.current[`${currentSentenceIndex}`];
      if (activeElement) {
        activeElement.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
    }
  }, [currentSentenceIndex]);

  useEffect(() => {
    const t = setTimeout(() => scrollToActive(), 100);
    return () => clearTimeout(t);
  }, [currentSentenceIndex, viewAnalysis, scrollToActive, composeOpen, sessionId]);

  // --- Playback Controls ---
  const activeElement = React.useCallback(() => {
    const key = activePlayerRef.current;
    return key === 'Merged' ? mergedAudioRef.current : key === 'A' ? audioRefA.current : audioRefB.current;
  }, []);

  // The play icon follows what really happens: a refused start must not leave it on "playing".
  const startAudio = React.useCallback((audio: HTMLAudioElement) => {
    audio.playbackRate = playbackSpeed;
    audio.play().catch(e => {
      if (e?.name === 'AbortError') return;
      console.error('Play failed', e);
      if (audio === activeElement()) dispatch({ type: 'SET_PLAYING', payload: false });
    });
  }, [playbackSpeed, activeElement, dispatch]);

  const togglePlay = React.useCallback(() => {
    if (isPlaying) {
      [audioRefA, audioRefB, mergedAudioRef].forEach(ref => ref.current?.pause());
      dispatch({ type: 'SET_PLAYING', payload: false });
      return;
    }

    const audio = activeElement();
    // Continue where it stopped, in whichever player was used.
    if (audio && audio.getAttribute('src') && audio.currentTime > 0 && !audio.ended) {
      startAudio(audio);
      dispatch({ type: 'SET_PLAYING', payload: true });
      return;
    }
    const from = Math.max(0, currentSentenceIndexRef.current);
    if (getUrlForIndex(from)) handlersRef.current.playSentence(from);
    else handlersRef.current.handleNext();
  }, [isPlaying, getUrlForIndex, activeElement, startAudio, dispatch]);

  const playSentence = React.useCallback((index: number) => {
    if (index < 0 || index >= totalSentences) return;

    const url = getUrlForIndex(index);
    if (!url) {
      setToast({ message: '이 문장은 음성이 없어요', type: 'error' });
      return;
    }

    const segment = isMergedMode ? audioTimeline.find(s => s.index === index) : undefined;
    if (segment && mergedAudioRef.current) {
      activePlayerRef.current = 'Merged';
      audioRefA.current?.pause();
      audioRefB.current?.pause();
      mergedAudioRef.current.currentTime = segment.start;
      startAudio(mergedAudioRef.current);
    } else if (audioRefA.current && audioRefB.current) {
      activePlayerRef.current = 'A';
      mergedAudioRef.current?.pause();
      audioRefB.current.pause();
      audioRefA.current.src = url;
      startAudio(audioRefA.current);
      preloadNextTrack(getNextStep(index, totalSentences, generatedSets, repeatMode), 'B');
    }

    dispatch({ type: 'PLAY_SENTENCE', payload: { index } });
    currentSentenceIndexRef.current = index;
  }, [totalSentences, getUrlForIndex, getNextStep, generatedSets, repeatMode, startAudio, preloadNextTrack, isMergedMode, audioTimeline, dispatch]);

  const handleTrackEnded = React.useCallback((playerKey: 'A' | 'B') => {
    if (playerKey !== activePlayerRef.current) return;

    if (repeatModeRef.current === 'sentence') {
      const activeAudio = playerKey === 'A' ? audioRefA.current : audioRefB.current;
      if (activeAudio) {
        activeAudio.currentTime = 0;
        activeAudio.play().catch(e => console.error("Loop re-play failed", e));
        return;
      }
    }

    const currIdx = currentSentenceIndexRef.current;
    const total = generatedSetsRef.current.reduce((acc, set) => acc + set.script.length, 0);
    const nextStep = getNextStep(currIdx, total, generatedSetsRef.current, repeatModeRef.current);

    if (!nextStep?.url) {
      dispatch({ type: 'SET_PLAYING', payload: false });
      return;
    }

    const nextPlayerKey = playerKey === 'A' ? 'B' : 'A';
    activePlayerRef.current = nextPlayerKey;
    const nextAudio = nextPlayerKey === 'A' ? audioRefA.current : audioRefB.current;

    if (nextAudio) {
      // What was preloaded can be out of date (repeat switched off mid-line, a voice added later).
      if (nextAudio.getAttribute('src') !== nextStep.url) nextAudio.src = nextStep.url;
      startAudio(nextAudio);
    }

    currentSentenceIndexRef.current = nextStep.index;
    dispatch({ type: 'SET_CURRENT_INDEX', payload: nextStep.index });

    const nextNextStep = getNextStep(nextStep.index, total, generatedSetsRef.current, repeatModeRef.current);
    preloadNextTrack(nextNextStep, playerKey);
  }, [getNextStep, startAudio, preloadNextTrack, dispatch]);

  // --- Navigation ---
  const handleNext = React.useCallback(() => {
    const next = getNextStep(currentSentenceIndex, totalSentences, generatedSetsRef.current, 'session');
    if (next) playSentence(next.index);
    else setToast({ message: '이 대본에는 음성이 없어요', type: 'error' });
  }, [currentSentenceIndex, totalSentences, getNextStep, playSentence]);

  const handlePrev = React.useCallback(() => {
    const lineStart = activePlayerRef.current === 'Merged'
      ? audioTimeline.find(s => s.index === currentSentenceIndex)?.start ?? 0
      : 0;
    const audio = activeElement();
    if (audio && audio.currentTime - lineStart > 2) {
      audio.currentTime = lineStart;
      return;
    }
    for (let step = 1; step <= totalSentences; step++) {
      const index = (currentSentenceIndex - step + totalSentences * 2) % totalSentences;
      if (getUrlForIndex(index)) {
        playSentence(index);
        return;
      }
    }
  }, [currentSentenceIndex, totalSentences, audioTimeline, getUrlForIndex, playSentence, activeElement]);

  // --- Handlers Ref (for playSentence access in togglePlay) ---
  const handlersRef = useRef({ playSentence, handleNext });
  useEffect(() => { handlersRef.current = { playSentence, handleNext }; }, [playSentence, handleNext]);

  // --- Play/pause from outside the app (a call, another app's sound, an unplugged headset) ---
  useEffect(() => {
    const players: [HTMLAudioElement | null, 'A' | 'B' | 'Merged'][] = [
      [audioRefA.current, 'A'], [audioRefB.current, 'B'], [mergedAudioRef.current, 'Merged'],
    ];
    const cleanups = players.flatMap(([audio, key]) => {
      if (!audio) return [];
      const onPlay = () => {
        if (activePlayerRef.current !== key) return;
        dispatch({ type: 'SET_PLAYING', payload: true });
        // Both players and the merged track share one progress bar.
        if (Number.isFinite(audio.duration)) dispatch({ type: 'SET_DURATION', payload: audio.duration });
      };
      // `ended` also pauses, but then the next line starts on its own.
      const onPause = () => {
        if (activePlayerRef.current === key && !audio.ended) dispatch({ type: 'SET_PLAYING', payload: false });
      };
      audio.addEventListener('play', onPlay);
      audio.addEventListener('pause', onPause);
      return [() => {
        audio.removeEventListener('play', onPlay);
        audio.removeEventListener('pause', onPause);
      }];
    });
    return () => cleanups.forEach(fn => fn());
  }, [dispatch]);

  // --- Study Modes ---
  const toggleRepeat = () => dispatch({ type: 'TOGGLE_REPEAT_MODE' });

  const toggleDrill = () => {
    setDrillMode(on => !on);
    setDrillView(DRILL_VIEW_START);
  };

  const pickDrillLevel = (level: ClozeLevel) => {
    if (level === drillLevel) return;
    setDrillLevel(level);
    setDrillView(DRILL_VIEW_START);
    writeLocal('roleplay_cloze_level', level);
  };

  const startNewRound = () => {
    const next = drillRound + 1;
    setDrillRound(next);
    writeLocal('roleplay_cloze_round', String(next));
    setDrillView(DRILL_VIEW_START);
  };

  // Normal view: translation and meanings, then word notes too, then hidden.
  // Drill: sentence only, then the translation as a hint, then every answer and note.
  const cycleAnalysis = () => {
    const next = !viewAnalysis
      ? { showAnalysis: true, showBreakdown: false }
      : !viewBreakdown
        ? { showAnalysis: true, showBreakdown: true }
        : { showAnalysis: false, showBreakdown: true };
    if (drillMode) {
      setDrillView(next);
    } else {
      setShowAnalysis(next.showAnalysis);
      setShowBreakdown(next.showBreakdown);
    }
  };

  // --- Keyboard Shortcuts ---
  useKeyboardShortcuts({ togglePlay, handlePrev, handleNext, toggleRepeat, cycleAnalysis });

  // --- Media Session ---
  useMediaSession(
    { togglePlay, handlePrev, handleNext },
    { currentSentenceIndex, generatedSets, isPlaying, activePlayerRef, mergedAudioRef }
  );

  // --- Dual Audio Event Handlers ---
  useEffect(() => {
    const audioA = audioRefA.current;
    const audioB = audioRefB.current;
    if (!audioA || !audioB) return;

    const handleTimeUpdateA = () => { if (activePlayerRef.current === 'A' && document.visibilityState === 'visible') dispatch({ type: 'SET_CURRENT_TIME', payload: audioA.currentTime }); };
    const handleTimeUpdateB = () => { if (activePlayerRef.current === 'B' && document.visibilityState === 'visible') dispatch({ type: 'SET_CURRENT_TIME', payload: audioB.currentTime }); };
    const handleDurationA = () => { if (activePlayerRef.current === 'A') dispatch({ type: 'SET_DURATION', payload: audioA.duration }); };
    const handleDurationB = () => { if (activePlayerRef.current === 'B') dispatch({ type: 'SET_DURATION', payload: audioB.duration }); };
    const handleEndedA = () => handleTrackEnded('A');
    const handleEndedB = () => handleTrackEnded('B');

    audioA.addEventListener('timeupdate', handleTimeUpdateA);
    audioB.addEventListener('timeupdate', handleTimeUpdateB);
    audioA.addEventListener('durationchange', handleDurationA);
    audioB.addEventListener('durationchange', handleDurationB);
    audioA.addEventListener('ended', handleEndedA);
    audioB.addEventListener('ended', handleEndedB);

    return () => {
      audioA.removeEventListener('timeupdate', handleTimeUpdateA);
      audioB.removeEventListener('timeupdate', handleTimeUpdateB);
      audioA.removeEventListener('durationchange', handleDurationA);
      audioB.removeEventListener('durationchange', handleDurationB);
      audioA.removeEventListener('ended', handleEndedA);
      audioB.removeEventListener('ended', handleEndedB);
    };
  }, [handleTrackEnded]);

  // --- Merged Audio Listeners ---
  useEffect(() => {
    const mAudio = mergedAudioRef.current;
    if (!mAudio) return;

    // Sentence repeat: back to the start of the line. True when it went back.
    const loopLine = () => {
      if (repeatModeRef.current !== 'sentence' || mAudio.paused) return false;
      const line = audioTimeline.find(s => s.index === currentSentenceIndexRef.current);
      if (!line || mAudio.currentTime < line.end - 0.03) return false;
      mAudio.currentTime = line.start;
      return true;
    };
    // timeupdate comes about 4 times a second, which let the next line be heard.
    // While the screen is on, every frame is checked.
    let frame = 0;
    const watch = () => {
      loopLine();
      frame = mAudio.paused ? 0 : requestAnimationFrame(watch);
    };
    const handlePlay = () => { if (!frame) frame = requestAnimationFrame(watch); };

    const handleTimeUpdate = () => {
      if (!isMergedMode || activePlayerRef.current !== 'Merged') return;
      const t = mAudio.currentTime;
      dispatch({ type: 'SET_CURRENT_TIME', payload: t });
      if (loopLine()) return;

      const segment = audioTimeline.find(s => t >= s.start && t < s.end);
      if (segment && segment.index !== currentSentenceIndexRef.current) {
        if (repeatModeRef.current !== 'sentence') {
          dispatch({ type: 'SET_CURRENT_INDEX', payload: segment.index });
          currentSentenceIndexRef.current = segment.index;
        }
      }
    };

    const handleDuration = () => {
      if (activePlayerRef.current === 'Merged' && Number.isFinite(mAudio.duration)) {
        dispatch({ type: 'SET_DURATION', payload: mAudio.duration });
      }
    };

    const handleEnded = () => {
      if (repeatModeRef.current === 'session') {
        mAudio.currentTime = 0;
        mAudio.play().catch(console.error);
      } else if (repeatModeRef.current === 'sentence') {
        const currentIdx = currentSentenceIndexRef.current;
        const currentSegment = audioTimeline.find(s => s.index === currentIdx);
        if (currentSegment) {
          mAudio.currentTime = currentSegment.start;
        } else {
          mAudio.currentTime = 0;
        }
        mAudio.play().catch(console.error);
      }
    };

    mAudio.addEventListener('timeupdate', handleTimeUpdate);
    mAudio.addEventListener('ended', handleEnded);
    mAudio.addEventListener('durationchange', handleDuration);
    mAudio.addEventListener('play', handlePlay);
    if (!mAudio.paused) handlePlay();
    return () => {
      cancelAnimationFrame(frame);
      mAudio.removeEventListener('durationchange', handleDuration);
      mAudio.removeEventListener('play', handlePlay);
      mAudio.removeEventListener('timeupdate', handleTimeUpdate);
      mAudio.removeEventListener('ended', handleEnded);
    };
  }, [audioTimeline, isMergedMode]);

  useEffect(() => {
    if (mergedAudioRef.current) mergedAudioRef.current.playbackRate = playbackSpeed;
  }, [playbackSpeed]);

  // --- LocalStorage Init ---
  useEffect(() => {
    const storedKey = readLocal('gemini_api_key');
    if (storedKey) setApiKey(storedKey);
    // A stored model that is no longer offered (e.g. the retired gemini-2.0-flash) falls back to the default.
    const storedModel = readLocal('gemini_model_type');
    if (storedModel) {
      const valid = resolveModel(storedModel);
      setModelType(valid);
      if (valid !== storedModel) writeLocal('gemini_model_type', valid);
    }
    setVoiceEngine(normalizeVoiceEngine(readLocal('roleplay_voice_engine')));
    loadHistory();
    registerOfflineShell();
    requestPersistentStorage();
  }, []);

  const handleApiKeyChange = (key: string) => {
    setApiKey(key);
    writeLocal('gemini_api_key', key);
  };

  const loadHistory = async () => {
    const sessions = await getSessions();
    setHistory(sessions.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()));
  };

  // --- Generation ---
  /** Voices for `lines`, several requests side by side. Lines that got no voice at all stay without one. */
  const generateVoices = async (lines: VoiceLine[], lang: 'Vietnamese' | 'English', isStale: () => boolean) => {
    // Every speaker of the script, so a later request for a few lines picks the same voices.
    const speakers: Record<string, { gender?: Gender }> = {};
    for (const l of [...voiceLines(generatedSetsRef.current[0]?.script ?? []), ...lines]) speakers[l.speaker] = { gender: l.gender };
    const updateMap = lang === 'Vietnamese' && vietnameseAccent === 'south' ? setAudioUrlsSouth : setAudioUrls;

    const request = async (batch: VoiceLine[]) => {
      try {
        const data = await postJsonWithRetry<VoiceResponse>(
          '/api/generate-audio',
          { segments: batch.map(({ idx, text, speaker }) => ({ idx, text, speaker })), speakers, language: lang, engine: voiceEngine, apiKey },
          { retries: 1, isCancelled: isStale },
        );
        if (isStale()) return;
        const made = data.segments.filter(s => s.audioContent);
        const urls: AudioMap = {};
        for (const s of made) {
          const bytes = Uint8Array.from(atob(s.audioContent), c => c.charCodeAt(0));
          urls[s.idx] = URL.createObjectURL(new Blob([bytes], { type: s.mime }));
        }
        const settled = new Set(made.map(s => s.idx));
        updateMap(prev => ({ ...prev, ...urls }));
        setSpareLines(prev => [...prev.filter(i => !settled.has(i)), ...made.filter(s => s.spare).map(s => s.idx)]);
      } catch (e) {
        console.error('[Voice] request failed:', e);
      }
    };

    const batches: VoiceLine[][] = [];
    for (let i = 0; i < lines.length; i += VOICE_BATCH) batches.push(lines.slice(i, i + VOICE_BATCH));
    const worker = async () => {
      while (batches.length > 0 && !isStale()) await request(batches.shift()!);
    };
    // The free service refuses when asked for too much at once.
    await Promise.all(Array.from({ length: voiceEngine === 'free' ? 1 : 3 }, worker));
  };

  // Lines of the script on screen that have no voice.
  const voicelessLines = voiceLines(generatedSets[0]?.script ?? []).filter(l => !getUrlForIndex(l.idx));

  const retryVoices = async () => {
    if (isOffline()) {
      setToast({ message: OFFLINE_MESSAGE, type: 'error' });
      return;
    }
    const set = generatedSets[0];
    if (!set || voiceRetrying) return;
    const wanted = new Set([...spareLines, ...voicelessLines.map(l => l.idx)]);
    setVoiceRetrying(true);
    openedSetsRef.current = null; // the new voices are worth saving
    await generateVoices(
      voiceLines(set.script).filter(l => wanted.has(l.idx)),
      language,
      () => generatedSetsRef.current[0]?.id !== set.id,
    );
    setVoiceRetrying(false);
  };

  // --- Word Analysis (stage 2) ---
  const patchScriptLines = (setId: string, patch: (line: ScriptItem) => ScriptItem) => {
    setGeneratedSets(prev => prev.map(set =>
      set.id === setId ? { ...set, script: set.script.map(patch) } : set
    ));
  };

  /**
   * Fetches word analysis for `targets` (segment indices) of one set, a few lines per request,
   * several requests at a time. Each batch is written into the script as soon as it arrives.
   * Lines the model skipped are asked for once more; whatever is still missing is marked failed.
   */
  const runAnalysis = async (setId: string, script: ScriptItem[], targets: number[], lang: string) => {
    if (targets.length === 0) return;
    const isStale = () => activeSetIdRef.current !== setId;
    const lines = script.map((l, i) => ({
      index: l.segmentIndex ?? i,
      speaker: l.speaker,
      text: l.text,
      translation: l.translation,
      role: l.role?.slice(0, 40),
    }));

    const requestBatch = async (batch: number[]): Promise<number[]> => {
      try {
        const data = await postJsonWithRetry<AnalysisResponse>(
          '/api/generate-analysis',
          { language: lang, apiKey, model: modelType, lines, targets: batch },
          {
            isCancelled: isStale,
            onRetry: (info: RetryInfo) => {
              if (!isStale()) setAnalysisNote(`풀이 다시 요청 중 (${FAIL_REASON_LABEL[info.reason]})…`);
            },
          }
        );
        if (isStale()) return [];
        const byIndex = new Map((data.items || []).map(item => [item.index, item.word_analysis]));
        patchScriptLines(setId, line => {
          const analysis = line.segmentIndex != null ? byIndex.get(line.segmentIndex) : undefined;
          return analysis ? { ...line, word_analysis: analysis, analysisStatus: undefined } : line;
        });
        return batch.filter(idx => !byIndex.has(idx));
      } catch (e) {
        console.error('[Analysis] batch failed:', batch, e);
        // Errors that a retry cannot fix (bad key, bad request) are worth showing right away.
        if (!isStale() && e instanceof ApiError && !e.retryable) setError(userMessage(e));
        return batch;
      }
    };

    const runRound = async (indices: number[]): Promise<number[]> => {
      const size = analysisBatchSize(script.length);
      const queue: number[][] = [];
      for (let i = 0; i < indices.length; i += size) queue.push(indices.slice(i, i + size));
      const missing: number[] = [];
      const worker = async () => {
        while (queue.length > 0 && !isStale()) {
          const batch = queue.shift()!;
          missing.push(...await requestBatch(batch));
        }
      };
      await Promise.all(Array.from({ length: Math.min(ANALYSIS_CONCURRENCY, queue.length) }, worker));
      return missing;
    };

    let missing = await runRound(targets);
    if (missing.length > 0 && !isStale()) {
      setAnalysisNote('빠진 문장 풀이 다시 요청 중…');
      missing = await runRound(missing);
    }
    if (isStale()) return;

    setAnalysisNote('');
    if (missing.length > 0) {
      const failed = new Set(missing);
      patchScriptLines(setId, line =>
        line.segmentIndex != null && failed.has(line.segmentIndex) && !line.word_analysis
          ? { ...line, analysisStatus: 'failed' }
          : line
      );
    }
  };

  const retryFailedAnalysis = () => {
    if (isOffline()) {
      setToast({ message: OFFLINE_MESSAGE, type: 'error' });
      return;
    }
    const set = generatedSetsRef.current.find(s => s.script.some(l => l.analysisStatus === 'failed'));
    if (!set) return;
    const targets = set.script
      .filter(l => l.analysisStatus === 'failed' && l.segmentIndex != null)
      .map(l => l.segmentIndex as number);
    activeSetIdRef.current = set.id;
    setError(null);
    patchScriptLines(set.id, l => (l.analysisStatus === 'failed' ? { ...l, analysisStatus: 'pending' } : l));
    runAnalysis(set.id, set.script, targets, languageRef.current);
  };

  // ScriptViewer is memoized and this page re-renders several times a second during playback,
  // so the retry handler is handed down with a stable identity.
  const retryFailedAnalysisRef = useRef(retryFailedAnalysis);
  useEffect(() => { retryFailedAnalysisRef.current = retryFailedAnalysis; });
  const handleRetryAnalysis = React.useCallback(() => retryFailedAnalysisRef.current(), []);

  const handleGenerate = async () => {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    // Checked before anything is cleared, so the current script survives a tap without internet.
    if (isOffline()) {
      setToast({ message: OFFLINE_MESSAGE, type: 'error' });
      return;
    }
    if (mode === 'analysis' && !input.trim()) {
      setToast({ message: '분석할 문장을 적어 주세요', type: 'error' });
      return;
    }
    if (input.length > INPUT_MAX) {
      setToast({ message: `${INPUT_MAX.toLocaleString()}자까지 넣을 수 있어요 (지금 ${input.length.toLocaleString()}자)`, type: 'error' });
      return;
    }
    const lang = draftLanguage;
    setLanguage(lang);
    languageRef.current = lang;
    setComposeOpen(false);
    setLoading(true);
    setAudioLoading(true);
    setProgress('준비 중…');
    cleanupAudio();
    setGeneratedSets([]);
    dispatch({ type: 'SET_CURRENT_INDEX', payload: -1 });
    dispatch({ type: 'SET_TOTAL_SENTENCES', payload: 0 });
    setError(null);
    setAnalysisNote('');
    activeSetIdRef.current = null;
    isGeneratingRef.current = true;

    try {
      const newSets: GeneratedSet[] = [];
      let globalSegIdx = 0;

      setProgress('대본 쓰는 중…');

      // Stage 1: lines + translation only, so the script can be shown and voiced right away.
      const data = await postJsonWithRetry<{ script: ScriptItem[]; speakers?: Record<string, { gender?: Gender; role?: string } | null> }>(
        '/api/generate-script',
        {
          input, language: lang,
          count: mode === 'analysis' ? 0 : turnCount,
          mode, apiKey,
          model: modelType,
        },
        {
          onRetry: (info: RetryInfo) => setProgress(`다시 시도 중 (${FAIL_REASON_LABEL[info.reason]})…`),
        }
      );
      const { script, speakers } = data;

      const scriptWithIndices: ScriptItem[] = script.map((item: ScriptItem) => {
        const who = speakers?.[item.speaker];
        return { ...item, role: who?.role, gender: who?.gender, segmentIndex: globalSegIdx++, analysisStatus: 'pending' as const };
      });

      const setId = crypto.randomUUID();
      newSets.push({
        id: setId,
        script: scriptWithIndices,
        timestamp: new Date(),
        input: input || "Random Topic",
      });

      activeSetIdRef.current = setId;
      setGeneratedSets(newSets);
      dispatch({ type: 'SET_TOTAL_SENTENCES', payload: globalSegIdx });

      // Stage 2: word analysis runs alongside audio generation and fills in as it arrives (not awaited).
      runAnalysis(setId, scriptWithIndices, scriptWithIndices.map(l => l.segmentIndex as number), lang);

      setProgress('음성 만드는 중…');

      await generateVoices(voiceLines(scriptWithIndices), lang, () => activeSetIdRef.current !== setId);

      setAudioLoading(false);
      setProgress('');

      if (globalSegIdx > 0) dispatch({ type: 'SET_CURRENT_INDEX', payload: 0 });
    } catch (error: any) {
      console.error(error);
      isGeneratingRef.current = false;
      setError(userMessage(error));
    } finally {
      setLoading(false);
      setAudioLoading(false);
    }
  };

  // --- Auto-save & Auto-play ---
  useEffect(() => {
    // Saved as soon as the lines exist, with or without voices, so nothing is lost if a later step fails.
    if (generatedSets.length > 0 && generatedSets !== openedSetsRef.current) {
      const savingId = generatedSets[0].id;
      const readBlobs = () => {
        const saveMap = async (map: AudioMap) => {
          const blobMap: { [key: number]: Blob } = {};
          for (const [k, url] of Object.entries(map)) {
            const b = await fetch(url).then(r => r.blob());
            blobMap[Number(k)] = b;
          }
          return blobMap;
        };

        return Promise.all([saveMap(audioUrls), saveMap(audioUrlsSouth)]);
      };
      // Read right away: the links are gone once another script is opened.
      const blobs = readBlobs();
      blobs.catch(() => {});
      const autoSave = async () => {
        const [northMap, southMap] = await blobs;
        const session: SavedSession = {
          id: savingId,
          timestamp: generatedSets[0].timestamp ?? new Date(),
          // From the script itself: the compose box may already hold the next topic.
          input: generatedSets[0].input || "Random",
          language,
          sets: generatedSets,
          audioBlob: null,
          audioMap: northMap,
          audioMapSouth: southMap,
          lastAccent: vietnameseAccent
        };
        if (deletedIdsRef.current.has(savingId)) return;
        await saveSession(session);
        loadHistory();
      };
      // Analysis batches update the script several times in a row; save the snapshots in order.
      saveChainRef.current = saveChainRef.current.then(autoSave).catch(e => {
        console.error('Auto-save failed:', e);
        // After switching scripts the old audio links are gone on purpose; that is not a failure to report.
        if (generatedSetsRef.current[0]?.id === savingId) {
          setToast({ message: '대본을 저장하지 못했어요. 저장 공간을 확인해 주세요.', type: 'error' });
        }
      });

      if (isGeneratingRef.current && !loading && !audioLoading) {
        isGeneratingRef.current = false;
        if (getUrlForIndex(0)) playSentence(0);
      }
    }
  }, [loading, audioLoading, generatedSets, audioUrls, audioUrlsSouth]);

  // --- Session Management ---
  const loadSession = (session: SavedSession) => {
    // The script being made would end up with this one's voices, and this one with its.
    if (loading || voiceRetrying) {
      setToast({ message: `${loading ? '대본' : '음성'}을 만드는 중이에요. 끝난 뒤에 열어 주세요.`, type: 'error' });
      return;
    }
    // A session saved while analysis was still arriving: nothing is fetching those lines any more,
    // so show them as "not received" with the retry button instead of a spinner.
    const sets = session.sets.map(set => ({
      ...set,
      script: set.script.map(l => (l.analysisStatus === 'pending' ? { ...l, analysisStatus: 'failed' as const } : l)),
    }));
    activeSetIdRef.current = sets[0]?.id ?? null;
    openedSetsRef.current = sets;
    isGeneratingRef.current = false;
    setAnalysisNote('');
    setError(null);
    setComposeOpen(false);
    setGeneratedSets(sets);
    setLanguage(session.language as any);
    setDraftLanguage(session.language as any);
    setInput(session.input === 'Random' || session.input === 'Random Topic' ? '' : session.input || '');
    setVietnameseAccent(session.lastAccent || 'north');
    cleanupAudio();

    if (session.audioMap) {
      const restoreMap = (blobMap: { [key: number]: Blob }) => {
        const urlMap: AudioMap = {};
        for (const [k, blob] of Object.entries(blobMap)) {
          urlMap[Number(k)] = URL.createObjectURL(blob);
        }
        return urlMap;
      };
      setAudioUrls(restoreMap(session.audioMap));
      if (session.audioMapSouth) setAudioUrlsSouth(restoreMap(session.audioMapSouth));
    }
    const totalCount = session.sets.reduce((sum, s) => sum + s.script.length, 0);
    dispatch({ type: 'SET_TOTAL_SENTENCES', payload: totalCount });
    dispatch({ type: 'SET_CURRENT_INDEX', payload: 0 });
    setShowHistory(false);
  };

  const deleteHistoryItem = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setConfirmState({
      message: '이 대본을 삭제할까요?',
      onConfirm: async () => {
        deletedIdsRef.current.add(id);
        await saveChainRef.current;
        await deleteSession(id);
        loadHistory();
      },
    });
  };

  const clearHistoryAll = () => {
    setConfirmState({
      message: '저장된 대본을 모두 삭제할까요? 되돌릴 수 없어요.',
      confirmText: '전체 삭제',
      onConfirm: async () => {
        history.forEach(s => deletedIdsRef.current.add(s.id));
        if (sessionId) deletedIdsRef.current.add(sessionId);
        await saveChainRef.current;
        await clearSessions();
        setHistory([]);
      },
    });
  };

  const handleModelChange = (model: string) => {
    setModelType(model);
    writeLocal('gemini_model_type', model);
  };

  const handleVoiceEngineChange = (engine: VoiceEngine) => {
    setVoiceEngine(engine);
    writeLocal('roleplay_voice_engine', engine);
  };

  const hasScript = generatedSets.length > 0;
  const showCompose = composeOpen || (!hasScript && !loading);
  // Back on the script goes to the home screen first; Back there leaves the app.
  useBackLayer(!showCompose, () => setComposeOpen(true));
  useBackLayer(showSpeedPopup, () => setShowSpeedPopup(false));
  const headerTitle = loading
    ? progress || '만드는 중…'
    : hasScript ? sessionTitle(generatedSets[0].input) : 'RealTalk';

  return (
    // Pinned to the window, not sized with dvh: in the installed Android app 100dvh resolved about
    // 50px too tall after a reload, which pushed the player off the screen.
    <main className="fixed inset-0 flex flex-col bg-[#F8FAFC] dark:bg-slate-900 text-slate-800 dark:text-slate-200 overflow-hidden font-sans">
      <HeaderBar
        title={headerTitle}
        busy={loading}
        isMerging={isMerging}
        backgroundReady={isMergedMode && !!mergedAudioUrl}
        toolbarAvailable={hasScript && !showCompose}
        toolbarOpen={toolbarOpen}
        toolbarModesOn={drillMode}
        onHome={() => setComposeOpen(true)}
        onShowHistory={() => setShowHistory(true)}
        onOpenSettings={() => setShowAdvanced(true)}
        onToggleToolbar={() => setToolbarOpen(open => !open)}
      />

      {updateAvailable && !updateNoticeClosed && (
        <div className="flex-none flex items-center gap-2 px-3 py-1.5 bg-indigo-600 text-white text-xs sm:text-sm">
          <RotateCcw size={14} className="shrink-0" />
          <span className="flex-1 min-w-0 font-medium leading-tight">새 버전이 나왔어요. 새로고침하면 최신 기능이 적용됩니다.</span>
          <button onClick={() => window.location.reload()} className="shrink-0 px-2.5 py-1 rounded-lg bg-white text-indigo-700 font-bold hover:bg-indigo-50 transition-colors">
            새로고침
          </button>
          <button onClick={() => setUpdateNoticeClosed(true)} aria-label="새 버전 알림 닫기" className="shrink-0 p-1 rounded-lg hover:bg-indigo-500 transition-colors">
            <X size={14} />
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="flex-none flex items-center gap-2 px-3 py-1.5 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs sm:text-sm">
          <AlertTriangle size={14} className="shrink-0" />
          <span className="flex-1 min-w-0 font-medium leading-tight">{error}</span>
          {error === API_KEY_MESSAGE && (
            <button onClick={() => setShowAdvanced(true)} className="shrink-0 px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold transition-colors">
              설정 열기
            </button>
          )}
          <button onClick={() => setError(null)} aria-label="오류 알림 닫기" className="shrink-0 p-1 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors">
            <X size={14} />
          </button>
        </div>
      )}

      {hasScript && !loading && !showCompose && !voiceNoticeClosed && (voicelessLines.length > 0 || spareLines.length > 0) && (
        <div role="status" className="flex-none flex items-center gap-2 px-3 py-1.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs sm:text-sm">
          <AlertTriangle size={14} className="shrink-0" />
          <span className="flex-1 min-w-0 font-medium leading-tight">
            {voicelessLines.length > 0
              ? `음성이 없는 문장이 ${voicelessLines.length}개 있어요.`
              : '남녀 목소리를 만들지 못해 예비 목소리 하나로 읽어요.'}
          </span>
          <button onClick={retryVoices} disabled={voiceRetrying} className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 dark:bg-amber-500/25 dark:hover:bg-amber-500/40 text-white dark:text-amber-100 font-bold transition-colors">
            <RefreshCw size={12} className={voiceRetrying ? 'animate-spin' : ''} /> {voiceRetrying ? '만드는 중' : '다시 만들기'}
          </button>
          <button onClick={() => setVoiceNoticeClosed(true)} aria-label="음성 알림 닫기" className="shrink-0 p-1 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors">
            <X size={14} />
          </button>
        </div>
      )}

      {toolbarOpen && hasScript && !showCompose && (
        <StudyToolbar
          drillMode={drillMode}
          drillLevel={drillLevel}
          onToggleDrill={toggleDrill}
          onPickLevel={pickDrillLevel}
          onNewRound={startNewRound}
        />
      )}

      <div key={showCompose ? 'compose' : 'script'} className="flex-1 min-h-0 overflow-y-auto">
        {showCompose ? (
          <ComposePanel
            input={input}
            mode={mode}
            language={draftLanguage}
            turnCount={turnCount}
            loading={loading}
            hasScript={hasScript}
            onInputChange={setInput}
            onModeChange={setMode}
            onLanguageChange={setDraftLanguage}
            onTurnCountChange={setTurnCount}
            onGenerate={handleGenerate}
            onShowHistory={() => setShowHistory(true)}
            onBackToScript={() => setComposeOpen(false)}
          />
        ) : hasScript ? (
          <ScriptViewer
            generatedSets={generatedSets}
            currentSentenceIndex={currentSentenceIndex}
            showAnalysis={viewAnalysis}
            showBreakdown={viewBreakdown}
            scrollRefs={scrollRefs}
            onPlaySentence={playSentence}
            analysisNote={analysisNote}
            onRetryAnalysis={handleRetryAnalysis}
            drillMode={drillMode}
            drillLevel={drillLevel}
            drillRound={drillRound}
          />
        ) : (
          <div className="h-full flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
            <RefreshCw size={24} className="animate-spin text-indigo-600 dark:text-indigo-400" />
            <p className="text-sm font-bold">{progress || '만드는 중…'}</p>
          </div>
        )}
      </div>

      {/* Dual Audio Engine */}
      <audio ref={audioRefA} className="hidden" preload="auto" playsInline />
      <audio ref={audioRefB} className="hidden" preload="auto" playsInline />
      <audio
        ref={mergedAudioRef}
        src={mergedAudioUrl || undefined}
        className="hidden"
        preload="auto"
        playsInline
        loop={isMergedMode && repeatMode === 'session'}
      />

      {totalSentences > 0 && (
        <PlaybackBar
          isPlaying={isPlaying}
          currentTime={currentTime}
          duration={duration}
          playbackSpeed={playbackSpeed}
          repeatMode={repeatMode}
          showAnalysis={viewAnalysis}
          showBreakdown={viewBreakdown}
          drillMode={drillMode}
          showSpeedPopup={showSpeedPopup}
          onTogglePlay={togglePlay}
          onPrev={handlePrev}
          onNext={handleNext}
          onSpeedChange={(speed) => { dispatch({ type: 'SET_SPEED', payload: speed }); setShowSpeedPopup(false); }}
          onRepeatModeToggle={toggleRepeat}
          onCycleAnalysis={cycleAnalysis}
          onToggleSpeedPopup={() => setShowSpeedPopup(!showSpeedPopup)}
        />
      )}

      {showAdvanced && (
        <AdvancedSettings
          apiKey={apiKey}
          modelType={modelType}
          voiceEngine={voiceEngine}
          theme={theme}
          onApiKeyChange={handleApiKeyChange}
          onModelChange={handleModelChange}
          onVoiceEngineChange={handleVoiceEngineChange}
          onThemeChange={setTheme}
          onClose={() => setShowAdvanced(false)}
        />
      )}

      {showHistory && (
        <HistorySidebar
          history={history}
          activeId={sessionId}
          onLoadSession={loadSession}
          onDeleteItem={deleteHistoryItem}
          onClearAll={clearHistoryAll}
          onClose={() => setShowHistory(false)}
        />
      )}

      {confirmState && (
        <ConfirmModal
          message={confirmState.message}
          confirmText={confirmState.confirmText}
          onConfirm={() => { confirmState.onConfirm(); setConfirmState(null); }}
          onCancel={() => setConfirmState(null)}
        />
      )}

      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </main>
  );
}
