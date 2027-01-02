'use client';

import React, { useState, useEffect, useRef } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw, X } from 'lucide-react';
import { buildTimeline, mergeAudioToWav } from '../utils/audioMerge';
import { saveSession, getSession, getSessions, deleteSession, clearSessions, SavedSession } from '../utils/storage';
import { ScriptItem, GeneratedSet, AudioMap, TimelineSegment, WordAnalysisObj } from '../types';
import { DEFAULT_MODEL, DEFAULT_VOICE_MODEL, resolveModel, resolveVoiceModel } from '../constants/models';
import { postJsonWithRetry, ApiError, API_KEY_MESSAGE, FAIL_REASON_LABEL, NO_MODEL_MESSAGE, RetryInfo, canTryAgain, userMessage } from '../utils/apiRetry';
import { readLocal, writeLocal } from '../utils/safeStorage';
import {
  COMPOSE_LANGUAGE_KEY, COMPOSE_MODE_KEY, ComposeLanguage, ComposeMode, TURN_COUNT_KEY,
  normalizeComposeLanguage, normalizeComposeMode, normalizeTurnCount,
} from '../utils/composeChoices';
import { DRILL_MODE_KEY, TOOLBAR_OPEN_KEY, VIEW_ANALYSIS_KEY, VIEW_BREAKDOWN_KEY, decodeFlag, encodeFlag } from '../utils/viewChoices';
import { isOffline, OFFLINE_MESSAGE, registerOfflineShell, requestPersistentStorage } from '../utils/offline';
import { VoiceEngine, VoiceRegion, normalizeVoiceEngine, normalizeVoiceRegion } from '../constants/voices';
import { ClozeLevel, normalizeClozeLevel } from '../utils/cloze';
import { addPasted, readClipboard } from '../utils/pasteText';
import { UsedExpression, expressionProblem, parseExpressions } from '../utils/expressions';
import { FAVORITES_KEY, RECENT_KEY, decodeIds, orderSaved, toggleFavorite, touchRecent } from '../utils/savedList';
import { recentSituations } from '../utils/recentSituations';
import { sessionTitle } from '../utils/sessionTitle';
import {
  LAST_POS_KEY, LINE_POS_KEY, decodeLastPosition, decodeLinePositions, encodeLastPosition, rememberLine, resumeIndex, startLine,
} from '../utils/lastPosition';
import {
  DEFAULT_LINE_GAP, LineGap, NO_FAVORITES_NOTICE, REPEAT_MODE_NOTICE, ROLEPLAY_GAP, RepeatMode, hasVoice, lineCount, mergeKey, neighborRoleplay,
  nextRepeatMode, normalizeLineGap, normalizeRepeatMode, normalizeSpeed, playlistFor, playlistPosition, playsOn, sessionAudio, sessionMergeKey,
  stepLine,
} from '../utils/playlist';
import { lineStart, spotAt, trackLength } from '../utils/seek';
import { usePlaybackReducer } from '../hooks/usePlaybackReducer';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useVoiceLengths } from '../hooks/useVoiceLengths';
import { useMediaSession } from '../hooks/useMediaSession';
import { useTheme } from '../hooks/useTheme';
import { useAppUpdate } from '../hooks/useAppUpdate';
import { useBackLayer } from '../hooks/useBackLayer';

import HeaderBar from '../components/HeaderBar';
import AdvancedSettings from '../components/AdvancedSettings';
import ScriptViewer from '../components/ScriptViewer';
import PlaybackBar from '../components/PlaybackBar';
import FloatingTransport from '../components/FloatingTransport';
import type { Transport } from '../components/TransportButtons';
import {
  DEFAULT_FLOAT_ALPHA, DEFAULT_FLOAT_TOP, DEFAULT_FLOAT_X, clampFloatAlpha, clampFloatTop, clampFloatX, readFloatOn, readFloatX,
} from '../utils/floatTransport';
import HistorySidebar from '../components/HistorySidebar';
import HomePanel from '../components/HomePanel';
import ComposePanel from '../components/ComposePanel';
import StudyToolbar from '../components/StudyToolbar';
import Toast, { ToastState } from '../components/Toast';
import ConfirmModal from '../components/ConfirmModal';
import { unsavedWarning } from '../utils/unsaved';
import { addNotes, contextLines, reopenLines } from '../utils/analysisNotes';
import { MadeVoice, markVoices } from '../utils/voiceMarks';

// Word analysis is requested in small batches sent side by side (measured 2026-11-18:
// 3 lines per batch answers in about 7s; one big request took 20-55s).
const ANALYSIS_CONCURRENCY = 4;
// Lines per voice request. The answer carries the audio, and the host refuses answers over 4.5 MB.
const VOICE_BATCH = 8;
const INPUT_MAX = 2000;
const STILL_MAKING_VOICES = '아직 음성을 만드는 중이에요. 조금 뒤에 눌러 주세요.';
const analysisBatchSize = (lineCount: number) => (lineCount <= 12 ? 3 : 4);

// Word notes are open so that a sentence opened by tapping shows its full explanation.
const DRILL_VIEW_START = { showAnalysis: false, showBreakdown: true };

/** What the form for a new script holds. */
interface Draft {
  input: string;
  expressionInput: string;
  mode: ComposeMode;
  language: ComposeLanguage;
  turnCount: number;
}

type Gender = 'male' | 'female';
type VoiceLine = Pick<ScriptItem, 'text' | 'speaker' | 'gender'> & { idx: number };

const voiceLines = (script: ScriptItem[]): VoiceLine[] =>
  script.map((l, i) => ({ idx: l.segmentIndex ?? i, text: l.text, speaker: l.speaker, gender: l.gender }));

interface VoiceResponse {
  segments: (MadeVoice & { audioContent: string; mime: string; regional?: boolean })[];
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
  const [expressionInput, setExpressionInput] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [voiceEngine, setVoiceEngine] = useState<VoiceEngine>('free');
  const [voiceModel, setVoiceModel] = useState<string>(DEFAULT_VOICE_MODEL);
  const [turnCount, setTurnCount] = useState(3);
  const [mode, setMode] = useState<'roleplay' | 'analysis'>('roleplay');
  // The accent the script on screen was voiced in (saved with it); new scripts take voiceRegion.
  const [vietnameseAccent, setVietnameseAccent] = useState<'north' | 'south'>('south');
  // Settings: accent of the paid Vietnamese voices.
  const [voiceRegion, setVoiceRegion] = useState<VoiceRegion>('north');

  // --- Loading State ---
  const [loading, setLoading] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState<string | null>(null);
  // The error line offers [다시 시도] when making the script failed for a reason another try can fix. It asks for the
  // script that failed: the form may already hold the next topic.
  const [errorRetry, setErrorRetry] = useState<Draft | null>(null);
  const showError = (text: string | null, retry: Draft | null = null) => {
    setError(text);
    setErrorRetry(retry);
  };
  // A new script that could not be saved: a line with [다시 저장] stays until it is saved or closed.
  const [unsavedId, setUnsavedId] = useState<string | null>(null);
  const [saveAttempt, setSaveAttempt] = useState(0);
  // X hides the red line only; the script is still kept from moving on by itself until it is saved.
  // Holds the id whose line was closed, so a different unsaved script shows its line again.
  const [unsavedLineClosedId, setUnsavedLineClosedId] = useState<string | null>(null);
  const unsavedIdRef = useRef(unsavedId);
  // [다시 저장] was pressed: its result is reported (a save that runs on its own fails quietly behind the line).
  const manualSaveRef = useRef(false);
  useEffect(() => { unsavedIdRef.current = unsavedId; }, [unsavedId]);
  const [analysisNote, setAnalysisNote] = useState('');
  // Expressions the new script still lacks after the second try; shown until closed or another script is on screen.
  const [missedExpressions, setMissedExpressions] = useState<{ setId: string; words: string[] } | null>(null);
  // Sentence analysis: typed sentences that came back changed or not at all; shown like the missed expressions.
  const [alteredNotice, setAlteredNotice] = useState<{ setId: string; sentences: string[] } | null>(null);
  const [voiceNoticeClosed, setVoiceNoticeClosed] = useState(false);
  const [voiceRetrying, setVoiceRetrying] = useState(false);
  const [lineGap, setLineGap] = useState<LineGap>(DEFAULT_LINE_GAP);
  // One-hand buttons: on/off, left-right place (0-100%), height (% of the script area) and strength (%).
  const [floatOn, setFloatOn] = useState(false);
  const [floatX, setFloatX] = useState(DEFAULT_FLOAT_X);
  const [floatTop, setFloatTop] = useState(DEFAULT_FLOAT_TOP);
  const [floatAlpha, setFloatAlpha] = useState(DEFAULT_FLOAT_ALPHA);
  const scriptAreaRef = useRef<HTMLDivElement>(null);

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
  const { isPlaying, currentTime, playbackSpeed, repeatMode, currentSentenceIndex, totalSentences, isGapActive } = playback;

  // --- UI State ---
  const [showSpeedPopup, setShowSpeedPopup] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showAnalysis, setShowAnalysis] = useState(true);
  const [showBreakdown, setShowBreakdown] = useState(false);
  // The first screen (saved list) over the script, and on it the form for a new script.
  const [homeOpen, setHomeOpen] = useState(false);
  const [composing, setComposing] = useState(false);
  const [history, setHistory] = useState<SavedSession[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  // The list could not be read: said so, because an empty list would look as if everything was deleted.
  const [historyFailed, setHistoryFailed] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  // The list on screen and what plays next are this one order.
  const ordered = React.useMemo(() => orderSaved(history, favorites, recent), [history, favorites, recent]);
  const [showHistory, setShowHistory] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  // Copying a line failed (a check on the card says when it worked).
  const handleCopyFail = React.useCallback(() => {
    setToast({ message: '복사하지 못했어요. 문장을 길게 눌러 골라 복사해 주세요.', type: 'error' });
  }, []);
  const pasteInto = async (setText: typeof setInput) => {
    const copied = await readClipboard();
    if ('text' in copied) {
      setText(prev => addPasted(prev, copied.text));
      return true;
    }
    setToast({
      message: copied.problem === 'empty' ? '복사한 글이 없어요.' : '붙여넣지 못했어요. 글 칸을 길게 눌러 붙여넣어 주세요.',
      type: 'error',
    });
    return false;
  };
  const [confirmState, setConfirmState] = useState<{ message: string; confirmText?: string; onConfirm: () => void } | null>(null);
  const { theme, setTheme } = useTheme();
  const updateAvailable = useAppUpdate();
  const [updateNoticeClosed, setUpdateNoticeClosed] = useState(false);

  // --- Study Mode State ---
  // All kept on the phone (utils/viewChoices): the drill on or off, its level and round, the tool bar open.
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
  const startedEarlyRef = useRef(false);
  // Listening to a new script reached the end of the voices made so far: the line to go on after once the rest are in.
  const resumeAfterRef = useRef<number | null>(null);
  const audioLoadingRef = useRef(false);
  // The script exactly as it was opened from the saved list: nothing to save until it changes.
  const openedSetsRef = useRef<GeneratedSet[] | null>(null);
  const deletedIdsRef = useRef<Set<string>>(new Set());
  const mergeJobRef = useRef(0);
  const mergedUrlRef = useRef<string | null>(null);
  // A new merged file that waits for listening to go on.
  const heldFileRef = useRef<(() => void) | null>(null);
  // Id of the set currently on screen; word notes for another one go straight to its saved copy.
  const activeSetIdRef = useRef<string | null>(null);
  // Word notes received since the app was opened, by script, and the scripts still waiting for some.
  const notesRef = useRef<Map<string, Map<number, WordAnalysisObj[]>>>(new Map());
  const notesComingRef = useRef<Set<string>>(new Set());
  // The copy written last: the list on screen is read again only a moment later.
  const newestSavedRef = useRef<SavedSession | null>(null);
  // History saves run one after another so an older snapshot cannot overwrite a newer one.
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  // Listening on: the name of the merged file that is loaded, the next roleplay's file made ahead (and the one
  // being made), the next line waiting out the silence before it, and a roleplay to start once its voices are in.
  const mergedKeyRef = useRef<string | null>(null);
  const preparedRef = useRef<{ id: string; key: string; url: string; timeline: TimelineSegment[] } | null>(null);
  const preparingRef = useRef<string | null>(null);
  const pendingStartRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoplayIdRef = useRef<string | null>(null);
  const autoplayFromRef = useRef(0);
  const lineGapRef = useRef(lineGap);
  const historyRef = useRef<SavedSession[]>([]);
  // Set further down, once the roleplay can be opened; the buttons and the end of a roleplay call it from here.
  const roleplayNavRef = useRef<{ go: (step: 1 | -1, onItsOwn?: boolean) => void }>({ go: () => {} });

  useEffect(() => {
    generatedSetsRef.current = generatedSets;
    audioUrlsRef.current = audioUrls;
    audioUrlsSouthRef.current = audioUrlsSouth;
    currentSentenceIndexRef.current = currentSentenceIndex;
    repeatModeRef.current = repeatMode;
    languageRef.current = language;
  }, [generatedSets, audioUrls, audioUrlsSouth, currentSentenceIndex, repeatMode, language]);
  useEffect(() => {
    lineGapRef.current = lineGap;
    historyRef.current = history;
  }, [lineGap, history]);

  useEffect(() => {
    if (audioRefA.current) audioRefA.current.playbackRate = playbackSpeed;
    if (audioRefB.current) audioRefB.current.playbackRate = playbackSpeed;
    if (mergedAudioRef.current) mergedAudioRef.current.playbackRate = playbackSpeed;
  }, [playbackSpeed, isPlaying]);

  const clearPendingStart = React.useCallback(() => {
    if (pendingStartRef.current) clearTimeout(pendingStartRef.current);
    pendingStartRef.current = null;
  }, []);
  /** Runs `start` after `seconds` of silence, unless something else is played or paused first. */
  const afterSilence = React.useCallback((seconds: number, start: () => void) => {
    clearPendingStart();
    if (seconds <= 0) { start(); return; }
    pendingStartRef.current = setTimeout(() => { pendingStartRef.current = null; start(); }, seconds * 1000);
  }, [clearPendingStart]);

  // --- Audio Cleanup ---
  const cleanupAudio = React.useCallback(() => {
    clearPendingStart();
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
    mergedKeyRef.current = null;

    setAudioUrls({});
    setAudioUrlsSouth({});
    setMergedAudioUrl(null);
    setIsMergedMode(false);
    setIsMerging(false);
    setVoiceNoticeClosed(false);
  }, [dispatch, clearPendingStart]);

  useEffect(() => {
    return () => cleanupAudio();
  }, [cleanupAudio]);

  // --- Audio Merge ---
  const mergeAudio = async (urls: AudioMap, key: string, gap: number) => {
    if (Object.keys(urls).length === 0) return;
    // A merge that finishes after another script was opened must not replace that script's sound.
    const job = ++mergeJobRef.current;
    const isStale = () => mergeJobRef.current !== job;
    mergedKeyRef.current = key;
    setIsMerging(true);
    try {
      const sortedIndices = Object.keys(urls).map(Number).sort((a, b) => a - b);
      const blobs: Blob[] = [];
      for (const idx of sortedIndices) {
        const blob = await fetch(urls[idx]).then(r => r.blob());
        blobs.push(blob);
      }

      const { blob, timeline: wavTimeline } = await mergeAudioToWav(blobs, { gap, tail: ROLEPLAY_GAP });
      // Paused: the old file stays until listening goes on. Changing it now takes the play button off the lock screen.
      const el = mergedAudioRef.current;
      if (activePlayerRef.current === 'Merged' && el?.paused && !el.ended && el.getAttribute('src')) {
        await new Promise<void>(resolve => { heldFileRef.current = resolve; });
      }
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
      mergedKeyRef.current = null;
      setIsMergedMode(false);
    } finally {
      if (!isStale()) setIsMerging(false);
    }
  };

  // The first lines are listened to while the rest are made: one file of what is there, for the same reason as below.
  const listeningEarly = loading && isPlaying;
  useEffect(() => {
    const hasAudio = Object.keys(audioUrls).length > 0 || Object.keys(audioUrlsSouth).length > 0;
    if ((listeningEarly || (!loading && !audioLoading)) && !voiceRetrying && generatedSets.length > 0 && hasAudio) {
      const south = language === 'Vietnamese' && vietnameseAccent === 'south';
      const activeUrls = south ? { ...audioUrls, ...audioUrlsSouth } : { ...audioUrlsSouth, ...audioUrls };
      const count = Object.keys(activeUrls).length;
      // Also with some voices missing: Chrome takes the playing notice away for a sound of 5 s or less, and without it
      // the phone refuses the next sound while another app is in front. One long file is one sound.
      if (totalSentences > 0) {
        // Not again for the same file, e.g. one made ahead for listening on, or after each analysis update.
        const key = mergeKey(generatedSets[0].id, south, count, lineGap);
        if (mergedKeyRef.current !== key) mergeAudio(activeUrls, key, lineGap);
      }
    }
  }, [listeningEarly, loading, audioLoading, voiceRetrying, audioUrls, audioUrlsSouth, totalSentences, language, vietnameseAccent, lineGap, generatedSets]);

  // --- URL Resolution Helper ---
  const getUrlForIndex = React.useCallback((index: number) => {
    if (index < 0) return undefined;
    if (language === 'Vietnamese' && vietnameseAccent === 'south') {
      return audioUrlsSouth[index] || audioUrls[index];
    }
    return audioUrls[index] || audioUrlsSouth[index];
  }, [language, vietnameseAccent, audioUrls, audioUrlsSouth]);

  // --- Progress Bar ---
  // The lines with their places in the whole roleplay: from the merged file, or, while there is none (a line
  // has no voice, or the file is still being made), worked out from the length of each line's own file.
  const voicedLines = React.useMemo(
    () => Array.from({ length: totalSentences }, (_, index) => ({ index, url: getUrlForIndex(index) }))
      .filter((l): l is { index: number; url: string } => !!l.url),
    [totalSentences, getUrlForIndex],
  );
  const voiceUrls = React.useMemo(() => voicedLines.map(l => l.url), [voicedLines]);
  const voiceLengths = useVoiceLengths(voiceUrls, !isMergedMode);
  const timeline = React.useMemo(() => {
    if (isMergedMode) return audioTimeline;
    if (voicedLines.some(l => !(l.url in voiceLengths))) return [];
    const lines = voicedLines.filter(l => voiceLengths[l.url] > 0);
    return buildTimeline(lines.map(l => voiceLengths[l.url]), lineGap).map((s, i) => ({ ...s, index: lines[i].index }));
  }, [isMergedMode, audioTimeline, voicedLines, voiceLengths, lineGap]);
  const timelineRef = useRef(timeline);
  useEffect(() => { timelineRef.current = timeline; }, [timeline]);

  const getNextStep = React.useCallback((currentIdx: number, total: number, _sets: GeneratedSet[], mode: RepeatMode) => {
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
  }, [currentSentenceIndex, viewAnalysis, scrollToActive, homeOpen, sessionId]);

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

  const fileTimelineRef = useRef<TimelineSegment[]>([]);
  // The merged player's file. Set by hand, not as a React prop: when the next roleplay's file was made ahead it
  // is put in at once and playing, and setting the same file again would restart it.
  useEffect(() => {
    const el = mergedAudioRef.current;
    if (!el || !mergedAudioUrl) return;
    const was = fileTimelineRef.current.find(s => s.index === currentSentenceIndexRef.current);
    fileTimelineRef.current = audioTimeline;
    if (el.getAttribute('src') === mergedAudioUrl) return;
    // A new merge of the script that is playing (another gap chosen, a voice added): carry on at the same line.
    // Paused too: a new file starts at 0, which would take the place to the first line.
    const same = activePlayerRef.current === 'Merged';
    const resume = same && !el.paused;
    // At the same place in the line, or at its start when its voice is another one now.
    const now = audioTimeline.find(s => s.index === currentSentenceIndexRef.current);
    const length = now ? now.end - now.start : 0;
    const into = was && Math.abs(was.end - was.start - length) < 0.001 ? Math.min(Math.max(el.currentTime - was.start, 0), length) : 0;
    el.src = mergedAudioUrl;
    // 1 ms in: the browser rounds the time down, and with no gap that is still the line before.
    if (same) el.currentTime = (now?.start ?? 0) + into + 0.001;
    if (resume) startAudio(el);
  }, [mergedAudioUrl, audioTimeline, startAudio]);

  const togglePlay = React.useCallback(() => {
    if (isPlaying) {
      clearPendingStart();
      [audioRefA, audioRefB, mergedAudioRef].forEach(ref => ref.current?.pause());
      dispatch({ type: 'SET_PLAYING', payload: false });
      return;
    }

    const audio = activeElement();
    // Continue where it stopped, in whichever player was used.
    if (audio && audio.getAttribute('src') && audio.currentTime > 0 && !audio.ended) {
      autoplayIdRef.current = null;
      startAudio(audio);
      dispatch({ type: 'SET_PLAYING', payload: true });
      return;
    }
    const from = Math.max(0, currentSentenceIndexRef.current);
    if (getUrlForIndex(from)) handlersRef.current.playSentence(from);
    else handlersRef.current.handleNext();
  }, [isPlaying, getUrlForIndex, activeElement, startAudio, dispatch, clearPendingStart]);

  const makingVoices = audioLoading || voiceRetrying;
  useEffect(() => { audioLoadingRef.current = audioLoading; }, [audioLoading]);
  const playSentence = React.useCallback((index: number) => {
    if (index < 0 || index >= totalSentences) return;
    clearPendingStart();
    resumeAfterRef.current = null;
    autoplayIdRef.current = null;

    const url = getUrlForIndex(index);
    if (!url) {
      setToast({ message: makingVoices ? STILL_MAKING_VOICES : '이 문장은 음성이 없어요', type: 'error' });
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
  }, [totalSentences, getUrlForIndex, getNextStep, generatedSets, repeatMode, startAudio, preloadNextTrack, isMergedMode, audioTimeline, dispatch, clearPendingStart, makingVoices]);

  const handleTrackEnded = React.useCallback((playerKey: 'A' | 'B') => {
    if (playerKey !== activePlayerRef.current) return;
    const gap = lineGapRef.current;

    if (repeatModeRef.current === 'sentence') {
      const activeAudio = playerKey === 'A' ? audioRefA.current : audioRefB.current;
      if (activeAudio) {
        afterSilence(gap, () => {
          if (isMergedMode) { handlersRef.current.playSentence(currentSentenceIndexRef.current); return; }
          activeAudio.currentTime = 0;
          startAudio(activeAudio);
        });
        return;
      }
    }

    const currIdx = currentSentenceIndexRef.current;
    // The one file was made while this line played: on with it from the end of this line, with no stop in between.
    const line = isMergedMode ? audioTimeline.find(s => s.index === currIdx) : undefined;
    if (line && mergedAudioRef.current) {
      activePlayerRef.current = 'Merged';
      mergedAudioRef.current.currentTime = line.end;
      startAudio(mergedAudioRef.current);
      return;
    }
    const total = generatedSetsRef.current.reduce((acc, set) => acc + set.script.length, 0);
    const nextStep = getNextStep(currIdx, total, generatedSetsRef.current, repeatModeRef.current);
    // After the last line: a longer silence, then the next roleplay, or this one again.
    const wrapped = !nextStep || nextStep.index <= currIdx;
    if (wrapped && audioLoadingRef.current) {
      resumeAfterRef.current = currIdx;
      dispatch({ type: 'SET_PLAYING', payload: false });
      return;
    }
    if (wrapped && playsOn(repeatModeRef.current)) {
      afterSilence(ROLEPLAY_GAP, () => roleplayNavRef.current.go(1, true));
      return;
    }

    const nextUrl = nextStep?.url;
    if (!nextStep || !nextUrl) {
      dispatch({ type: 'SET_PLAYING', payload: false });
      return;
    }

    afterSilence(wrapped ? ROLEPLAY_GAP : gap, () => {
      if (isMergedMode) { handlersRef.current.playSentence(nextStep.index); return; }
      const nextPlayerKey = playerKey === 'A' ? 'B' : 'A';
      activePlayerRef.current = nextPlayerKey;
      const nextAudio = nextPlayerKey === 'A' ? audioRefA.current : audioRefB.current;

      if (nextAudio) {
        // What was preloaded can be out of date (repeat switched off mid-line, a voice added later).
        if (nextAudio.getAttribute('src') !== nextUrl) nextAudio.src = nextUrl;
        startAudio(nextAudio);
      }

      currentSentenceIndexRef.current = nextStep.index;
      dispatch({ type: 'SET_CURRENT_INDEX', payload: nextStep.index });

      const nextNextStep = getNextStep(nextStep.index, total, generatedSetsRef.current, repeatModeRef.current);
      preloadNextTrack(nextNextStep, playerKey);
    });
  }, [getNextStep, startAudio, preloadNextTrack, dispatch, afterSilence, isMergedMode, audioTimeline]);

  // --- Navigation ---
  const handleNext = React.useCallback(() => {
    const move = stepLine(currentSentenceIndex, totalSentences, i => !!getUrlForIndex(i), repeatModeRef.current, 1);
    // Past the last line when everything plays: the next roleplay.
    // (Treated like the end of the roleplay: a short press means "next line", so an unsaved script is not left.)
    if (move && 'roleplay' in move && audioLoadingRef.current) setToast({ message: STILL_MAKING_VOICES, type: 'error' });
    else if (move && 'roleplay' in move) roleplayNavRef.current.go(1, true);
    else if (move) playSentence(move.line);
    else setToast({ message: makingVoices ? STILL_MAKING_VOICES : '이 대본에는 음성이 없어요', type: 'error' });
  }, [currentSentenceIndex, totalSentences, getUrlForIndex, playSentence, makingVoices]);

  const handlePrev = React.useCallback(() => {
    const lineStart = activePlayerRef.current === 'Merged'
      ? audioTimeline.find(s => s.index === currentSentenceIndex)?.start ?? 0
      : 0;
    clearPendingStart();
    const audio = activeElement();
    // In the silence after a line: that line again.
    if (audio && audio.ended) {
      playSentence(currentSentenceIndex);
      return;
    }
    if (audio && audio.currentTime - lineStart > 2) {
      audio.currentTime = lineStart;
      return;
    }
    const move = stepLine(currentSentenceIndex, totalSentences, i => !!getUrlForIndex(i), repeatModeRef.current, -1);
    // Before the first line when everything plays: the previous roleplay.
    if (move && 'roleplay' in move) roleplayNavRef.current.go(-1, true);
    else if (move) playSentence(move.line);
  }, [currentSentenceIndex, totalSentences, audioTimeline, getUrlForIndex, playSentence, activeElement, clearPendingStart]);

  // --- Progress Bar: moving ---
  // Paused stays paused, playing goes on from the new place.
  const seekTo = (time: number) => {
    const spot = spotAt(timeline, time);
    const url = spot && getUrlForIndex(spot.index);
    const merged = mergedAudioRef.current;
    const a = audioRefA.current;
    const b = audioRefB.current;
    if (!spot || !url || !merged || !a || !b) return;
    clearPendingStart();
    resumeAfterRef.current = null;
    currentSentenceIndexRef.current = spot.index;
    autoplayFromRef.current = spot.index; // a script still waiting for its file starts here

    let target = merged;
    if (isMergedMode) {
      activePlayerRef.current = 'Merged';
      a.pause();
      b.pause();
      merged.currentTime = spot.time;
    } else {
      // The player that already holds this line is kept; any other line goes into A.
      const key = activePlayerRef.current === 'B' && b.getAttribute('src') === url ? 'B' : 'A';
      const spare = key === 'A' ? b : a;
      target = key === 'A' ? a : b;
      activePlayerRef.current = key;
      merged.pause();
      spare.pause();
      if (target.getAttribute('src') !== url) target.src = url;
      target.currentTime = spot.offset;
      preloadNextTrack(getNextStep(spot.index, totalSentences, generatedSets, repeatMode), key === 'A' ? 'B' : 'A');
    }
    dispatch({ type: 'SET_CURRENT_INDEX', payload: spot.index });
    dispatch({ type: 'SET_CURRENT_TIME', payload: spot.time });
    if (isPlaying) startAudio(target);
  };

  // The bar follows a change of line, and shows the right place before anything has been played
  // (a roleplay opened at the line the user was on).
  useEffect(() => {
    const start = lineStart(timeline, currentSentenceIndex);
    const audio = activeElement();
    const played = audio?.getAttribute('src') ? audio.currentTime : 0;
    const time = activePlayerRef.current === 'Merged' ? played || start : start + played;
    dispatch({ type: 'SET_CURRENT_TIME', payload: time });
  }, [timeline, currentSentenceIndex, activeElement, dispatch]);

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
        // In the background the phone first has to take this start in: a second later it let another file follow.
        if (heldFileRef.current) setTimeout(heldFileRef.current, document.visibilityState === 'visible' ? 0 : 1000);
        heldFileRef.current = null;
        if (activePlayerRef.current !== key) return;
        dispatch({ type: 'SET_PLAYING', payload: true });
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
  const canPlay = (id: string) => history.some(s => s.id === id && hasVoice(s));
  const toggleRepeat = () => {
    const next = nextRepeatMode(repeatModeRef.current);
    repeatModeRef.current = next;
    dispatch({ type: 'SET_REPEAT_MODE', payload: next });
    writeLocal('roleplay_repeat_mode', next);
    setToast({ message: next === 'favorites' && !favorites.some(canPlay) ? NO_FAVORITES_NOTICE : REPEAT_MODE_NOTICE[next], type: 'success' });
  };

  const toggleDrill = () => {
    const next = !drillMode;
    setDrillMode(next);
    writeLocal(DRILL_MODE_KEY, encodeFlag(next));
    setDrillView(DRILL_VIEW_START);
  };

  const toggleToolbar = () => {
    const next = !toolbarOpen;
    setToolbarOpen(next);
    writeLocal(TOOLBAR_OPEN_KEY, encodeFlag(next));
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
      writeLocal(VIEW_ANALYSIS_KEY, encodeFlag(next.showAnalysis));
      writeLocal(VIEW_BREAKDOWN_KEY, encodeFlag(next.showBreakdown));
    }
  };

  // --- Keyboard Shortcuts ---
  useKeyboardShortcuts({ togglePlay, handlePrev, handleNext, toggleRepeat, cycleAnalysis });

  // --- Media Session ---
  // Lock screen and headset: ⏮⏭ move one line in every repeat mode, as a short press in the app does.
  // Past the last line: this script's first line again ('session', 'sentence'), or the next script ('all',
  // 'favorites'); ⏮ before the first line likewise. There is no long press there, so no jump by whole scripts.
  const playlistPos = playlistPosition(playlistFor(repeatMode, ordered, favorites), sessionId, hasVoice);
  useMediaSession({
    title: generatedSets.length > 0 ? sessionTitle(generatedSets[0].input, generatedSets[0].situation) : '',
    detail: [
      playlistPos && `${playlistPos.position}/${playlistPos.count}번째 대본`,
      totalSentences > 0 && currentSentenceIndex >= 0 && `${currentSentenceIndex + 1}/${totalSentences}문장`,
    ].filter(Boolean).join(' · '),
    onPrev: handlePrev,
    onNext: handleNext,
  });

  // --- Dual Audio Event Handlers ---
  useEffect(() => {
    const audioA = audioRefA.current;
    const audioB = audioRefB.current;
    if (!audioA || !audioB) return;

    const showTime = (audio: HTMLAudioElement) => dispatch({
      type: 'SET_CURRENT_TIME', payload: lineStart(timelineRef.current, currentSentenceIndexRef.current) + audio.currentTime,
    });
    const handleTimeUpdateA = () => { if (activePlayerRef.current === 'A' && document.visibilityState === 'visible') showTime(audioA); };
    const handleTimeUpdateB = () => { if (activePlayerRef.current === 'B' && document.visibilityState === 'visible') showTime(audioB); };
    const handleEndedA = () => handleTrackEnded('A');
    const handleEndedB = () => handleTrackEnded('B');

    audioA.addEventListener('timeupdate', handleTimeUpdateA);
    audioB.addEventListener('timeupdate', handleTimeUpdateB);
    audioA.addEventListener('ended', handleEndedA);
    audioB.addEventListener('ended', handleEndedB);

    return () => {
      audioA.removeEventListener('timeupdate', handleTimeUpdateA);
      audioB.removeEventListener('timeupdate', handleTimeUpdateB);
      audioA.removeEventListener('ended', handleEndedA);
      audioB.removeEventListener('ended', handleEndedB);
    };
  }, [handleTrackEnded]);

  // --- Merged Audio Listeners ---
  useEffect(() => {
    const mAudio = mergedAudioRef.current;
    if (!mAudio) return;

    // Sentence repeat: back to the start of the line, after most of the silence that follows it (room to say
    // it aloud). With the screen off this is checked only about 4 times a second, so it goes back 0.3s before
    // the next line could start. True when it went back.
    const loopLine = () => {
      if (repeatModeRef.current !== 'sentence' || mAudio.paused) return false;
      const line = audioTimeline.find(s => s.index === currentSentenceIndexRef.current);
      const repeatAt = line ? line.end + Math.max(0, lineGapRef.current - 0.3) - 0.03 : 0;
      if (!line || mAudio.currentTime < repeatAt) return false;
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

    const handleEnded = () => {
      // The end of the lines made so far, not of the roleplay: the silence after them again, until the file with the
      // rest takes over at this place. Never stopped: the phone refuses a later start while another app is in front.
      const last = audioTimeline[audioTimeline.length - 1];
      const more = isMerging && voicedLines.some(l => l.index > (last?.index ?? 0));
      if (last && (audioLoadingRef.current || more) && repeatModeRef.current !== 'sentence') {
        mAudio.currentTime = last.end;
        mAudio.play().catch(console.error);
        return;
      }
      // The file ends with the silence after the last line, so the next roleplay can start straight away.
      if (playsOn(repeatModeRef.current)) {
        roleplayNavRef.current.go(1, true);
      } else if (repeatModeRef.current === 'session') {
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
    mAudio.addEventListener('play', handlePlay);
    if (!mAudio.paused) handlePlay();
    return () => {
      cancelAnimationFrame(frame);
      mAudio.removeEventListener('play', handlePlay);
      mAudio.removeEventListener('timeupdate', handleTimeUpdate);
      mAudio.removeEventListener('ended', handleEnded);
    };
  }, [audioTimeline, isMergedMode, isMerging, voicedLines]);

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
    setVoiceRegion(normalizeVoiceRegion(readLocal('roleplay_voice_region')));
    setVoiceModel(resolveVoiceModel(readLocal('roleplay_voice_model')));
    dispatch({ type: 'SET_REPEAT_MODE', payload: normalizeRepeatMode(readLocal('roleplay_repeat_mode')) });
    dispatch({ type: 'SET_SPEED', payload: normalizeSpeed(readLocal('roleplay_playback_rate')) });
    setLineGap(normalizeLineGap(readLocal('roleplay_line_gap')));
    setFavorites(decodeIds(readLocal(FAVORITES_KEY)));
    setRecent(decodeIds(readLocal(RECENT_KEY)));
    // The old off/left/right key is only read, so the buttons stay where they were until a new value is saved.
    const oldFloatSide = readLocal('roleplay_float_side');
    setFloatOn(readFloatOn(readLocal('roleplay_float_on'), oldFloatSide));
    setFloatX(readFloatX(readLocal('roleplay_float_x'), oldFloatSide));
    setFloatTop(clampFloatTop(readLocal('roleplay_float_top')));
    setFloatAlpha(clampFloatAlpha(readLocal('roleplay_float_alpha')));
    setMode(normalizeComposeMode(readLocal(COMPOSE_MODE_KEY)));
    setDraftLanguage(normalizeComposeLanguage(readLocal(COMPOSE_LANGUAGE_KEY)));
    setTurnCount(normalizeTurnCount(readLocal(TURN_COUNT_KEY)));
    setShowAnalysis(decodeFlag(readLocal(VIEW_ANALYSIS_KEY), true));
    setShowBreakdown(decodeFlag(readLocal(VIEW_BREAKDOWN_KEY), false));
    setDrillMode(decodeFlag(readLocal(DRILL_MODE_KEY), false));
    setToolbarOpen(decodeFlag(readLocal(TOOLBAR_OPEN_KEY), false));
    // Open where the user was listening when the app was closed (paused: a page may not start sound by itself).
    // Not if the user already started something while the list was loading (typing a topic, settings).
    // Tracked here: the browser's own flag (userActivation.hasBeenActive) can be on from the start.
    let touched = false;
    const markTouched = () => { touched = true; };
    window.addEventListener('pointerdown', markTouched, { capture: true, once: true });
    window.addEventListener('keydown', markTouched, { capture: true, once: true });
    loadHistory().then(sessions => {
      window.removeEventListener('pointerdown', markTouched, { capture: true });
      window.removeEventListener('keydown', markTouched, { capture: true });
      const pos = decodeLastPosition(readLocal(LAST_POS_KEY));
      const session = pos && sessions.find(s => s.id === pos.id);
      if (!pos || !session || generatedSetsRef.current.length > 0 || isGeneratingRef.current) return;
      if (touched) return;
      loadSessionRef.current(session, { startAt: resumeIndex(pos, lineCount(session)) });
    });
    registerOfflineShell();
    requestPersistentStorage();
  }, []);

  const handleApiKeyChange = (key: string) => {
    setApiKey(key);
    writeLocal('gemini_api_key', key);
  };

  const loadHistory = async () => {
    let sessions: SavedSession[];
    try {
      sessions = (await getSessions()).sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    } catch (e) {
      console.error('The saved list could not be read:', e);
      setHistoryFailed(true);
      return historyRef.current;
    }
    setHistory(sessions);
    setHistoryLoaded(true);
    setHistoryFailed(false);
    return sessions;
  };

  // From the newest value, not the one on screen: a script takes a while to make, and others can be starred meanwhile.
  const recentRef = useRef<string[]>([]);
  useEffect(() => { recentRef.current = recent; }, [recent]);
  const changeRecent = (change: (ids: string[]) => string[]) => {
    const next = change(recentRef.current);
    recentRef.current = next;
    setRecent(next);
    writeLocal(RECENT_KEY, JSON.stringify(next));
  };

  // --- Generation ---
  /**
   * Voices for `lines` of one set, several requests side by side. Lines that got no voice at all stay without one.
   * True when the paid voice read some line without the accent that was picked (its made voices were refused).
   */
  const generateVoices = async (
    setId: string, lines: VoiceLine[], lang: 'Vietnamese' | 'English', isStale: () => boolean, region: 'north' | 'south',
    engine: VoiceEngine,
  ): Promise<boolean> => {
    let accentMissed = false;
    // Every speaker of the script, so a later request for a few lines picks the same voices.
    const speakers: Record<string, { gender?: Gender }> = {};
    for (const l of [...voiceLines(generatedSetsRef.current[0]?.script ?? []), ...lines]) speakers[l.speaker] = { gender: l.gender };
    const updateMap = lang === 'Vietnamese' && region === 'south' ? setAudioUrlsSouth : setAudioUrls;

    const request = async (batch: VoiceLine[]) => {
      try {
        const data = await postJsonWithRetry<VoiceResponse>(
          '/api/generate-audio',
          { segments: batch.map(({ idx, text, speaker }) => ({ idx, text, speaker })), speakers, language: lang, engine, voiceModel, region, apiKey },
          { retries: 1, free: engine === 'free', isCancelled: isStale },
        );
        if (isStale()) return;
        const made = data.segments.filter(s => s.audioContent);
        const urls: AudioMap = {};
        for (const s of made) {
          const bytes = Uint8Array.from(atob(s.audioContent), c => c.charCodeAt(0));
          urls[s.idx] = URL.createObjectURL(new Blob([bytes], { type: s.mime }));
        }
        if (engine === 'gemini' && lang === 'Vietnamese' && made.some(s => !s.regional && !s.instead)) accentMissed = true;
        // A file joined from the old voices is out of date, though it is for as many lines as before.
        if (made.length > 0) mergedKeyRef.current = null;
        if (preparedRef.current?.id === setId) {
          URL.revokeObjectURL(preparedRef.current.url);
          preparedRef.current = null;
        }
        if (preparingRef.current?.startsWith(`${setId}|`)) preparingRef.current = null;
        updateMap(prev => ({ ...prev, ...urls }));
        setGeneratedSets(prev => prev.map(set => (set.id === setId ? markVoices(set, made) : set)));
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
    await Promise.all(Array.from({ length: engine === 'free' ? 1 : 3 }, worker));
    return accentMissed;
  };

  // Lines of the script on screen that have no voice.
  const voicelessLines = voiceLines(generatedSets[0]?.script ?? []).filter(l => !getUrlForIndex(l.idx));
  const spareLines = generatedSets[0]?.spareLines ?? [];
  const insteadLines = generatedSets[0]?.insteadLines ?? [];
  const insteadReason = generatedSets[0]?.insteadReason;
  // Missing lines are made with the voices the script has, whatever the settings say now.
  const scriptEngine = generatedSets[0]?.voiceEngine ?? voiceEngine;
  const redoCost = scriptEngine === 'gemini' ? ' 다시 만들면 요금이 나갈 수 있어요.' : '';

  const retryVoices = async () => {
    if (isOffline()) {
      setToast({ message: OFFLINE_MESSAGE, type: 'error' });
      return;
    }
    const set = generatedSets[0];
    if (!set || voiceRetrying) return;
    const wanted = new Set([...spareLines, ...insteadLines, ...voicelessLines.map(l => l.idx)]);
    setVoiceRetrying(true);
    openedSetsRef.current = null; // the new voices are worth saving
    await generateVoices(
      set.id,
      voiceLines(set.script).filter(l => wanted.has(l.idx)),
      language,
      () => generatedSetsRef.current[0]?.id !== set.id,
      // The script keeps the accent it was made in.
      vietnameseAccent,
      scriptEngine,
    );
    setVoiceRetrying(false);
  };

  // --- Word Analysis (stage 2) ---
  const patchScriptLines = (setId: string, patch: (line: ScriptItem) => ScriptItem) => {
    setGeneratedSets(prev => prev.map(set =>
      set.id === setId ? { ...set, script: set.script.map(patch) } : set
    ));
  };

  /** Writes the notes received for a script into its saved copy, after the saves before it, so neither overwrites the other. */
  const storeNotes = (setId: string) => {
    saveChainRef.current = saveChainRef.current.then(async () => {
      const notes = notesRef.current.get(setId);
      const saved = notes && !deletedIdsRef.current.has(setId) ? await getSession(setId) : undefined;
      if (!notes || !saved) return;
      const next = { ...saved, sets: saved.sets.map(set => ({ ...set, script: addNotes(set.script, notes) })) };
      await saveSession(next);
      newestSavedRef.current = next;
      loadHistory();
    }).catch(e => console.error('[Analysis] could not be saved:', e));
  };

  /**
   * Fetches word analysis for `targets` (segment indices) of one set, a few lines per request,
   * several requests at a time. Each batch is written into the script as soon as it arrives.
   * Lines the model skipped are asked for once more; whatever is still missing is marked failed.
   * A request that failed is not sent again by itself: it may be paid for already ([다시 받기] asks again).
   * Goes on while another script is on screen: the notes are then written into the saved copy.
   */
  const runAnalysis = async (setId: string, script: ScriptItem[], targets: number[], lang: string) => {
    if (targets.length === 0) return;
    const onScreen = () => activeSetIdRef.current === setId;
    // Deleting a script leaves it on screen, where its notes still belong.
    const isStale = () => deletedIdsRef.current.has(setId) && !onScreen();
    const notes = notesRef.current.get(setId) ?? new Map<number, WordAnalysisObj[]>();
    notesRef.current.set(setId, notes);
    notesComingRef.current.add(setId);
    const lines = script.map((l, i) => ({
      index: l.segmentIndex ?? i,
      speaker: l.speaker,
      text: l.text,
      translation: l.translation,
      role: l.role?.slice(0, 40),
    }));

    const failed = new Set<number>();
    /** The lines the model skipped. */
    const requestBatch = async (batch: number[]): Promise<number[]> => {
      try {
        const data = await postJsonWithRetry<AnalysisResponse>(
          '/api/generate-analysis',
          { language: lang, apiKey, model: modelType, lines: contextLines(lines, batch), targets: batch },
          {
            isCancelled: isStale,
            onRetry: (info: RetryInfo) => {
              if (onScreen()) setAnalysisNote(`풀이 다시 요청 중 (${FAIL_REASON_LABEL[info.reason]})…`);
            },
            onSlow: () => { if (onScreen()) setAnalysisNote('풀이를 아직 만드는 중이에요…'); },
          }
        );
        if (isStale()) return [];
        const byIndex = new Map((data.items || []).map(item => [item.index, item.word_analysis]));
        byIndex.forEach((analysis, index) => notes.set(index, analysis));
        if (onScreen()) setGeneratedSets(prev => prev.map(set => (set.id === setId ? { ...set, script: addNotes(set.script, byIndex) } : set)));
        else storeNotes(setId);
        return batch.filter(idx => !byIndex.has(idx));
      } catch (e) {
        console.error('[Analysis] batch failed:', batch, e);
        // Errors that a retry cannot fix (bad key, bad request) are worth showing right away.
        if (onScreen() && e instanceof ApiError && !e.retryable) showError(userMessage(e));
        batch.forEach(idx => failed.add(idx));
        return [];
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
      if (onScreen()) setAnalysisNote('빠진 문장 풀이 다시 요청 중…');
      missing = await runRound(missing);
    }
    notesComingRef.current.delete(setId);
    if (isStale()) return;

    if (onScreen()) setAnalysisNote('');
    missing.forEach(idx => failed.add(idx));
    if (failed.size > 0) {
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
    showError(null);
    patchScriptLines(set.id, l => (l.analysisStatus === 'failed' ? { ...l, analysisStatus: 'pending' } : l));
    runAnalysis(set.id, set.script, targets, languageRef.current);
  };

  // ScriptViewer is memoized and this page re-renders several times a second during playback,
  // so the retry handler is handed down with a stable identity.
  const retryFailedAnalysisRef = useRef(retryFailedAnalysis);
  useEffect(() => { retryFailedAnalysisRef.current = retryFailedAnalysis; });
  const handleRetryAnalysis = React.useCallback(() => retryFailedAnalysisRef.current(), []);

  const typed: Draft = { input, expressionInput, mode, language: draftLanguage, turnCount };
  /** `again`: a request that failed, sent once more instead of what is in the form now. */
  const handleGenerate = async ({ discardUnsaved = false, again }: { discardUnsaved?: boolean; again?: Draft } = {}) => {
    const asked = again ?? typed;
    const { input, expressionInput, mode, language: lang, turnCount } = asked;
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    // Checked before anything is cleared, so the current script survives a tap without internet.
    if (isOffline()) {
      setToast({ message: OFFLINE_MESSAGE, type: 'error' });
      return;
    }
    // The voices being made belong to the script on screen, and would be dropped with it.
    if (voiceRetrying) {
      setToast({ message: '음성을 만드는 중이에요. 끝난 뒤에 만들어 주세요.', type: 'error' });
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
    const expressions = mode === 'roleplay' ? parseExpressions(expressionInput) : [];
    const problem = expressionProblem(expressions, turnCount);
    if (problem) {
      setToast({ message: problem, type: 'error' });
      return;
    }
    // Asked last, right before the script on screen is cleared.
    const warning = unsavedWarning(unsavedId, generatedSets[0]?.id, history.map(s => s.id));
    if (warning && !discardUnsaved) {
      setConfirmState({ message: warning, confirmText: '새로 만들기', onConfirm: () => handleGenerate({ discardUnsaved: true, again }) });
      return;
    }
    setLanguage(lang);
    languageRef.current = lang;
    setHomeOpen(false);
    setComposing(true); // if it fails, the form is there again with what was typed
    setLoading(true);
    setAudioLoading(true);
    setProgress('준비 중…');
    cleanupAudio();
    setGeneratedSets([]);
    setUnsavedId(null);
    dispatch({ type: 'SET_CURRENT_INDEX', payload: -1 });
    dispatch({ type: 'SET_TOTAL_SENTENCES', payload: 0 });
    showError(null);
    setAnalysisNote('');
    setMissedExpressions(null);
    setAlteredNotice(null);
    activeSetIdRef.current = null;
    isGeneratingRef.current = true;
    resumeAfterRef.current = null;

    try {
      const newSets: GeneratedSet[] = [];
      let globalSegIdx = 0;

      // Paid Vietnamese voices read in the chosen accent; the free ones have a fixed accent and stay under north.
      const region = voiceEngine === 'gemini' && lang === 'Vietnamese' ? voiceRegion : 'north';

      setProgress('대본 쓰는 중…');

      // Stage 1: lines + translation only, so the script can be shown and voiced right away.
      const data = await postJsonWithRetry<{ script: ScriptItem[]; situation?: string; expressions?: UsedExpression[]; altered?: string[]; speakers?: Record<string, { gender?: Gender; role?: string } | null> }>(
        '/api/generate-script',
        {
          input, language: lang,
          count: mode === 'analysis' ? 0 : turnCount,
          mode, apiKey,
          model: modelType,
          region,
          recentSituations: recentSituations(historyRef.current, input),
          ...(expressions.length > 0 && { expressions }),
        },
        {
          onRetry: (info: RetryInfo) => setProgress(`다시 시도 중 (${FAIL_REASON_LABEL[info.reason]})…`),
          onSlow: () => setProgress('아직 만드는 중이에요…'),
        }
      );
      const { script, speakers, situation, expressions: usedExpressions, altered } = data;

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
        situation,
        expressions: usedExpressions,
        voiceEngine,
      });
      const missed = (usedExpressions ?? []).filter(e => !e.used).map(e => e.given);
      if (missed.length > 0) setMissedExpressions({ setId, words: missed });
      if (altered?.length) setAlteredNotice({ setId, sentences: altered });

      activeSetIdRef.current = setId;
      setGeneratedSets(newSets);
      changeRecent(ids => touchRecent(ids, setId));
      // Made: the boxes empty for the next one, unless the next one is already in them. A failed try keeps them.
      setInput(prev => (prev === input ? '' : prev));
      setExpressionInput(prev => (prev === expressionInput ? '' : prev));
      dispatch({ type: 'SET_TOTAL_SENTENCES', payload: globalSegIdx });

      // Stage 2: word analysis runs alongside audio generation and fills in as it arrives (not awaited).
      runAnalysis(setId, scriptWithIndices, scriptWithIndices.map(l => l.segmentIndex as number), lang);

      setProgress('음성 만드는 중…');

      setVietnameseAccent(region);
      const accentMissed = await generateVoices(setId, voiceLines(scriptWithIndices), lang, () => activeSetIdRef.current !== setId, region, voiceEngine);
      if (accentMissed) setToast({ message: '고른 지역 발음을 쓰지 못해 제미나이 기본 목소리로 읽었어요.', type: 'error' });

      setAudioLoading(false);
      setProgress('');

      // The first voices can be played while the rest are made: then the place stays where the user is.
      startedEarlyRef.current = currentSentenceIndexRef.current >= 0;
      if (globalSegIdx > 0 && !startedEarlyRef.current) dispatch({ type: 'SET_CURRENT_INDEX', payload: 0 });
    } catch (error: any) {
      console.error(error);
      isGeneratingRef.current = false;
      showError(userMessage(error), canTryAgain(error) ? asked : null);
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
          // All at once: one after another, those still waiting would find their link gone.
          const entries = await Promise.all(Object.entries(map).map(async ([k, url]) => [k, await fetch(url).then(r => r.blob())] as const));
          return Object.fromEntries(entries) as { [key: number]: Blob };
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
        if (deletedIdsRef.current.has(savingId)) {
          manualSaveRef.current = false;
          setUnsavedId(prev => (prev === savingId ? null : prev));
          return;
        }
        await saveSession(session);
        newestSavedRef.current = session;
        manualSaveRef.current = false;
        setUnsavedId(prev => (prev === savingId ? null : prev));
        loadHistory();
      };
      // Analysis batches update the script several times in a row; save the snapshots in order.
      saveChainRef.current = saveChainRef.current.then(autoSave).catch(e => {
        console.error('Auto-save failed:', e);
        // After switching scripts the old audio links are gone on purpose; that is not a failure to report.
        if (generatedSetsRef.current[0]?.id === savingId) {
          // [다시 저장] failed again (often a full storage): say so, or the button seems dead.
          if (manualSaveRef.current && unsavedIdRef.current === savingId) {
            setToast({ message: '아직 저장하지 못했어요. 저장된 대본을 몇 개 지운 뒤 다시 눌러 주세요.', type: 'error' });
          }
          setUnsavedId(savingId);
          // A save the user asked for shows the line again; a quiet one keeps it hidden if it was closed.
          if (manualSaveRef.current) setUnsavedLineClosedId(null);
        }
        manualSaveRef.current = false;
      });

      if (isGeneratingRef.current && !loading && !audioLoading) {
        isGeneratingRef.current = false;
        const after = resumeAfterRef.current;
        if (!startedEarlyRef.current) {
          // Started further down, once the one file is there.
          if (getUrlForIndex(0)) { autoplayIdRef.current = generatedSets[0].id; autoplayFromRef.current = 0; }
        } else if (after !== null) {
          // The rest could not be made: the roleplay ends here, and listening goes on as after any last line.
          const move = stepLine(after, generatedSets[0].script.length, i => !!getUrlForIndex(i), repeatModeRef.current, 1);
          if (move && 'roleplay' in move) afterSilence(ROLEPLAY_GAP, () => roleplayNavRef.current.go(1, true));
          else if (move && move.line > after) playSentence(move.line);
          else if (move) afterSilence(ROLEPLAY_GAP, () => handlersRef.current.playSentence(move.line));
        }
      }
    }
  }, [loading, audioLoading, generatedSets, audioUrls, audioUrlsSouth, saveAttempt]);

  // --- Session Management ---
  /**
   * `auto`: opened by listening on, not from the list. It plays at once and leaves the screen as it is.
   * `startAt`: the line to open at. By default the last line highlighted in this roleplay, or its first line when
   * it was never opened or was heard to the end.
   * False when it could not be opened now.
   */
  const loadSession = (listed: SavedSession, { auto = false, startAt }: { auto?: boolean; startAt?: number } = {}) => {
    const session = newestSavedRef.current?.id === listed.id ? newestSavedRef.current : listed;
    const voices = sessionAudio(session);
    const from = startAt ?? startLine(decodeLinePositions(readLocal(LINE_POS_KEY))[session.id], lineCount(session), i => i in voices);
    autoplayIdRef.current = null;
    // The script being made would end up with this one's voices, and this one with its.
    if (loading || voiceRetrying) {
      setToast({ message: `${loading ? '대본' : '음성'}을 만드는 중이에요. 끝난 뒤에 열어 주세요.`, type: 'error' });
      return false;
    }
    const sets = session.sets.map(set => ({
      ...set,
      script: reopenLines(set.script, notesRef.current.get(set.id), notesComingRef.current.has(set.id)),
    }));
    // Notes the saved copy still lacks (its last save did not go through): written now.
    session.sets.forEach(set => {
      const notes = notesRef.current.get(set.id);
      if (notes && set.script.some(l => !l.word_analysis && l.segmentIndex != null && notes.has(l.segmentIndex))) storeNotes(set.id);
    });
    activeSetIdRef.current = sets[0]?.id ?? null;
    openedSetsRef.current = sets;
    setUnsavedId(null);
    isGeneratingRef.current = false;
    setAnalysisNote('');
    showError(null);
    // Listening on must not pull the user out of the compose box or the list, nor change what they typed.
    if (!auto) {
      setHomeOpen(false);
      // The language picked on the form stays as it was (kept on the phone), whatever script is opened. The topic
      // and the expressions start empty: the next script is for something new (the user, 2026-12-17).
      setInput('');
      setExpressionInput('');
      setShowHistory(false);
    }
    setGeneratedSets(sets);
    setLanguage(session.language as any);
    setVietnameseAccent(session.lastAccent || 'north');
    cleanupAudio();

    const restoreMap = (blobMap: { [key: number]: Blob }) => {
      const urlMap: AudioMap = {};
      for (const [k, blob] of Object.entries(blobMap)) {
        urlMap[Number(k)] = URL.createObjectURL(blob);
      }
      return urlMap;
    };
    if (session.audioMap) setAudioUrls(restoreMap(session.audioMap));
    if (session.audioMapSouth) setAudioUrlsSouth(restoreMap(session.audioMapSouth));
    const totalCount = session.sets.reduce((sum, s) => sum + s.script.length, 0);
    dispatch({ type: 'SET_TOTAL_SENTENCES', payload: totalCount });
    dispatch({ type: 'SET_CURRENT_INDEX', payload: from });
    if (!auto) return true;

    // Made ahead while the last one played: the same player goes on with the new file, so the sound does not
    // stop even with the screen off.
    const prepared = preparedRef.current;
    const merged = mergedAudioRef.current;
    if (prepared && merged && prepared.id === session.id && prepared.key === sessionMergeKey(session, lineGapRef.current)) {
      preparedRef.current = null;
      audioRefA.current?.pause();
      audioRefB.current?.pause();
      mergedUrlRef.current = prepared.url;
      mergedKeyRef.current = prepared.key;
      merged.src = prepared.url;
      const segment = prepared.timeline.find(s => s.index === from) ?? prepared.timeline[0];
      if (segment) merged.currentTime = segment.start;
      activePlayerRef.current = 'Merged';
      startAudio(merged);
      setMergedAudioUrl(prepared.url);
      setAudioTimeline(prepared.timeline);
      setIsMergedMode(true);
      const line = segment?.index ?? 0;
      currentSentenceIndexRef.current = line;
      dispatch({ type: 'PLAY_SENTENCE', payload: { index: line } });
    } else {
      // Not ready: it starts as soon as its file is made (next effect below).
      autoplayIdRef.current = session.id;
      autoplayFromRef.current = from;
    }
    return true;
  };

  // The start-up code runs once, so it reaches loadSession through a ref that always holds the latest one.
  const loadSessionRef = useRef(loadSession);
  useEffect(() => { loadSessionRef.current = loadSession; });

  // Remember where the user is listening (also while listening on through other roleplays), and the last line
  // of each roleplay, which is where it opens when the user moves back to it.
  useEffect(() => {
    const value = encodeLastPosition(sessionId, currentSentenceIndex);
    if (value) writeLocal(LAST_POS_KEY, value);
    const positions = decodeLinePositions(readLocal(LINE_POS_KEY));
    const next = rememberLine(positions, sessionId, currentSentenceIndex);
    if (next !== positions) writeLocal(LINE_POS_KEY, JSON.stringify(next));
  }, [sessionId, currentSentenceIndex]);

  useEffect(() => {
    if (!autoplayIdRef.current || autoplayIdRef.current !== sessionId) return;
    // Its file is being made. If that fails the name is gone, and it starts line by line.
    if (mergedKeyRef.current && !isMergedMode) return;
    // From the line it opened at, else the next one with a voice (wrapping round to the first).
    for (let k = 0; k < totalSentences; k++) {
      const i = (autoplayFromRef.current + k) % totalSentences;
      if (getUrlForIndex(i)) {
        autoplayIdRef.current = null;
        playSentence(i);
        return;
      }
    }
  }, [sessionId, totalSentences, getUrlForIndex, playSentence, isMergedMode, isMerging]);

  /**
   * Opens the previous or next roleplay and plays it from its last highlighted line (the top when it was heard to
   * the end). With no other one, this one starts again.
   */
  /** `onItsOwn`: the end of a roleplay while listening on (not a button the user pressed). */
  const goToRoleplay = (step: 1 | -1, onItsOwn = false) => {
    // The next line waiting out its silence is left alone here: when nothing can be opened now, it still has to start.
    // A new script that is not saved would be lost by moving on by itself: it starts again instead.
    // A button the user pressed still moves on (the red line has told them).
    const unsaved = onItsOwn && unsavedIdRef.current !== null && unsavedIdRef.current === generatedSetsRef.current[0]?.id;
    // While voices are made again nothing else can be opened: listening goes on with this script until they are in.
    const stays = unsaved || (onItsOwn && voiceRetrying);
    const target = stays ? null : neighborRoleplay(playlistFor(repeatModeRef.current, ordered, favorites), generatedSetsRef.current[0]?.id, step, hasVoice);
    if (target) {
      loadSession(target, { auto: true });
      return;
    }
    for (let i = 0; i < totalSentences; i++) {
      if (getUrlForIndex(i)) {
        playSentence(i);
        return;
      }
    }
  };
  useEffect(() => { roleplayNavRef.current.go = goToRoleplay; });

  // While one roleplay plays, the next one's file is made, so the switch needs no work with the screen off.
  useEffect(() => {
    if (!playsOn(repeatMode) || !isPlaying || loading) return;
    const target = neighborRoleplay(playlistFor(repeatMode, ordered, favorites), sessionId, 1, hasVoice);
    if (!target) return;
    const voices = sessionAudio(target);
    const indices = Object.keys(voices).map(Number).sort((a, b) => a - b);
    const key = sessionMergeKey(target, lineGap);
    if (preparedRef.current?.key === key || preparingRef.current === key) return;
    preparingRef.current = key;
    mergeAudioToWav(indices.map(i => voices[i]), { gap: lineGap, tail: ROLEPLAY_GAP })
      .then(({ blob, timeline }) => {
        if (preparingRef.current !== key) return;
        preparingRef.current = null;
        if (preparedRef.current) URL.revokeObjectURL(preparedRef.current.url);
        preparedRef.current = {
          id: target.id, key, url: URL.createObjectURL(blob),
          timeline: timeline.map((s, i) => ({ ...s, index: indices[i] })),
        };
      })
      .catch(e => {
        console.warn('Could not prepare the next roleplay', e);
        if (preparingRef.current === key) preparingRef.current = null;
      });
  }, [repeatMode, isPlaying, loading, ordered, favorites, sessionId, lineGap]);

  const saveFavorites = (next: string[]) => {
    setFavorites(next);
    writeLocal(FAVORITES_KEY, JSON.stringify(next));
    // The last star went while only the starred ones play: this script goes on alone.
    if (repeatModeRef.current === 'favorites' && favorites.some(canPlay) && !next.some(canPlay)) {
      setToast({ message: NO_FAVORITES_NOTICE, type: 'success' });
    }
  };

  const deleteHistoryItem = (id: string) => {
    setConfirmState({
      message: '이 대본을 삭제할까요?',
      onConfirm: async () => {
        deletedIdsRef.current.add(id);
        await saveChainRef.current;
        try {
          await deleteSession(id);
        } catch (e) {
          console.error('Could not delete:', e);
          deletedIdsRef.current.delete(id); // still there, so it can still be saved
          setToast({ message: '지우지 못했어요. 다시 해 주세요.', type: 'error' });
          return;
        }
        if (favorites.includes(id)) saveFavorites(favorites.filter(f => f !== id));
        changeRecent(ids => ids.filter(r => r !== id));
        loadHistory();
      },
    });
  };

  const clearHistoryAll = () => {
    setConfirmState({
      message: '저장된 대본을 모두 삭제할까요? 되돌릴 수 없어요.',
      confirmText: '전체 삭제',
      onConfirm: async () => {
        const ids = [...history.map(s => s.id), ...(sessionId ? [sessionId] : [])].filter(id => !deletedIdsRef.current.has(id));
        ids.forEach(id => deletedIdsRef.current.add(id));
        await saveChainRef.current;
        try {
          await clearSessions();
        } catch (e) {
          console.error('Could not delete all:', e);
          ids.forEach(id => deletedIdsRef.current.delete(id));
          setToast({ message: '지우지 못했어요. 대본은 그대로 있어요. 다시 해 주세요.', type: 'error' });
          return;
        }
        setHistory([]);
        saveFavorites([]);
        changeRecent(() => []);
        setUnsavedId(null);
      },
    });
  };

  // The saved list is memoized, so its handlers keep one identity and call the newest code.
  const listActions = {
    // The one already open: back to it as it is, without stopping the sound or losing the place.
    openFromHome: (session: SavedSession) => {
      if (session.id === sessionId) setHomeOpen(false);
      else if (!loadSession(session)) return;
      changeRecent(ids => touchRecent(ids, session.id));
    },
    openFromWindow: (session: SavedSession) => {
      if (session.id === sessionId) {
        setShowHistory(false);
        setHomeOpen(false);
      } else if (!loadSession(session)) return;
      changeRecent(ids => touchRecent(ids, session.id));
    },
    toggleStar: (id: string) => {
      if (!favorites.includes(id)) changeRecent(ids => touchRecent(ids, id));
      saveFavorites(toggleFavorite(favorites, id));
    },
    remove: deleteHistoryItem,
  };
  const listActionsRef = useRef(listActions);
  useEffect(() => { listActionsRef.current = listActions; });
  const openFromHome = React.useCallback((session: SavedSession) => listActionsRef.current.openFromHome(session), []);
  const openFromWindow = React.useCallback((session: SavedSession) => listActionsRef.current.openFromWindow(session), []);
  const handleToggleStar = React.useCallback((id: string) => listActionsRef.current.toggleStar(id), []);
  const handleDeleteItem = React.useCallback((id: string) => listActionsRef.current.remove(id), []);

  const handleModelChange = (model: string) => {
    setModelType(model);
    writeLocal('gemini_model_type', model);
  };

  const handleVoiceModelChange = (model: string) => {
    setVoiceModel(model);
    writeLocal('roleplay_voice_model', model);
  };

  const handleLineGapChange = (gap: LineGap) => {
    setLineGap(gap);
    writeLocal('roleplay_line_gap', String(gap));
  };

  const handleFloatOnChange = (on: boolean) => {
    setFloatOn(on);
    writeLocal('roleplay_float_on', String(on));
  };
  const handleFloatXChange = (pct: number) => {
    const v = clampFloatX(pct);
    setFloatX(v);
    writeLocal('roleplay_float_x', String(v));
  };
  const handleFloatTopChange = (pct: number) => {
    const v = clampFloatTop(pct);
    setFloatTop(v);
    writeLocal('roleplay_float_top', String(v));
  };
  const handleFloatAlphaChange = (pct: number) => {
    const v = clampFloatAlpha(pct);
    setFloatAlpha(v);
    writeLocal('roleplay_float_alpha', String(v));
  };

  // The values and actions of the transport buttons, built once and handed to both the bottom row and the
  // one-hand buttons, so the two places can never act differently.
  const transport: Transport = {
    isPlaying,
    repeatMode,
    showAnalysis: viewAnalysis,
    showBreakdown: viewBreakdown,
    drillMode,
    onTogglePlay: togglePlay,
    onPrev: handlePrev,
    onNext: handleNext,
    onPrevRoleplay: () => roleplayNavRef.current.go(-1),
    onNextRoleplay: () => roleplayNavRef.current.go(1),
    onRepeatModeToggle: toggleRepeat,
    onCycleAnalysis: cycleAnalysis,
  };

  const handleVoiceRegionChange = (region: VoiceRegion) => {
    setVoiceRegion(region);
    writeLocal('roleplay_voice_region', region);
  };

  const handleVoiceEngineChange = (engine: VoiceEngine) => {
    setVoiceEngine(engine);
    writeLocal('roleplay_voice_engine', engine);
  };

  const hasScript = generatedSets.length > 0;
  const showHome = homeOpen || (!hasScript && !loading);
  // With nothing saved the first screen is the form itself.
  const showForm = showHome && (composing || (historyLoaded && history.length === 0));
  // The form's choices are kept on the phone: it opens with what was picked last.
  const handleComposeModeChange = (next: ComposeMode) => {
    setMode(next);
    writeLocal(COMPOSE_MODE_KEY, next);
  };
  const handleComposeLanguageChange = (next: ComposeLanguage) => {
    setDraftLanguage(next);
    writeLocal(COMPOSE_LANGUAGE_KEY, next);
  };
  const handleTurnCountChange = (next: number) => {
    setTurnCount(next);
    writeLocal(TURN_COUNT_KEY, String(next));
  };
  /** From the list window: straight to the form for a new script. */
  const composeFromWindow = () => {
    setShowHistory(false);
    setHomeOpen(true);
    setComposing(true);
  };

  const openHome = () => {
    setHomeOpen(true);
    if (!loading) setComposing(false);
  };
  // Back on the script, or on the form, goes to the first screen; Back there leaves the app.
  useBackLayer(!showHome, openHome, { escape: false });
  useBackLayer(showForm && history.length > 0, () => setComposing(false), { escape: false });
  useBackLayer(showSpeedPopup, () => setShowSpeedPopup(false));
  const headerTitle = loading
    ? progress || '만드는 중…'
    : hasScript ? sessionTitle(generatedSets[0].input, generatedSets[0].situation) : 'RealTalk';

  return (
    // Pinned to the window, not sized with dvh: in the installed Android app 100dvh resolved about
    // 50px too tall after a reload, which pushed the player off the screen.
    <main className="fixed inset-0 flex flex-col bg-[#F8FAFC] dark:bg-slate-900 text-slate-800 dark:text-slate-200 overflow-hidden font-sans">
      <HeaderBar
        title={headerTitle}
        busy={loading}
        isMerging={isMerging}
        backgroundReady={isMergedMode && !!mergedAudioUrl}
        toolbarAvailable={hasScript && !showHome}
        toolbarOpen={toolbarOpen}
        toolbarModesOn={drillMode}
        onHome={openHome}
        onShowHistory={() => setShowHistory(true)}
        onOpenSettings={() => setShowAdvanced(true)}
        onToggleToolbar={toggleToolbar}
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
          {(error === API_KEY_MESSAGE || error === NO_MODEL_MESSAGE) && (
            <button onClick={() => setShowAdvanced(true)} className="shrink-0 px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold transition-colors">
              설정 열기
            </button>
          )}
          {errorRetry && !loading && (
            <button onClick={() => handleGenerate({ again: errorRetry })} className="shrink-0 px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold transition-colors">
              다시 시도
            </button>
          )}
          <button onClick={() => showError(null)} aria-label="오류 알림 닫기" className="shrink-0 p-1 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors">
            <X size={14} />
          </button>
        </div>
      )}

      {historyFailed && (
        <div role="alert" data-banner="history-failed" className="flex-none flex items-center gap-2 px-3 py-1.5 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs sm:text-sm">
          <AlertTriangle size={14} className="shrink-0" />
          <span className="flex-1 min-w-0 font-medium leading-tight">저장된 대본을 불러오지 못했어요. 지워진 것은 아니에요. 계속 안 되면 앱을 껐다 켜 주세요.</span>
          <button onClick={() => loadHistory()} className="shrink-0 px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold transition-colors">
            다시 불러오기
          </button>
        </div>
      )}

      {unsavedId && unsavedId === sessionId && unsavedLineClosedId !== unsavedId && (
        <div role="alert" data-banner="unsaved" className="flex-none flex items-center gap-2 px-3 py-1.5 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs sm:text-sm">
          <AlertTriangle size={14} className="shrink-0" />
          <span className="flex-1 min-w-0 font-medium leading-tight">
            {history.some(s => s.id === unsavedId)
              ? '음성·풀이까지는 저장하지 못했어요. 다른 대본을 열거나 새로 만들면 저장 안 된 부분이 사라져요.'
              : '이 대본을 저장하지 못했어요. 다른 대본을 열거나 새로 만들면 사라져요.'}
            {playsOn(repeatMode) && ' 저장될 때까지 이 대본만 반복해요.'}
          </span>
          <button onClick={() => { manualSaveRef.current = true; setSaveAttempt(n => n + 1); }} className="shrink-0 px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold transition-colors">
            다시 저장
          </button>
          <button onClick={() => setUnsavedLineClosedId(unsavedId)} aria-label="저장 실패 알림 닫기" className="shrink-0 p-1 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors">
            <X size={14} />
          </button>
        </div>
      )}

      {hasScript && !loading && !showHome && !voiceNoticeClosed && (voicelessLines.length > 0 || spareLines.length > 0 || insteadLines.length > 0) && (
        <div role="status" className="flex-none flex items-center gap-2 px-3 py-1.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs sm:text-sm">
          <AlertTriangle size={14} className="shrink-0" />
          <span className="flex-1 min-w-0 font-medium leading-tight">
            {voicelessLines.length > 0
              ? `음성이 없는 문장이 ${voicelessLines.length}개 있어요.${redoCost}`
              : spareLines.length > 0
                ? `남녀 목소리를 만들지 못해 예비 목소리 하나로 읽어요.${redoCost}`
                : `제미나이 목소리를 만들지 못해${insteadReason ? `(${FAIL_REASON_LABEL[insteadReason]})` : ''} 무료 목소리로 읽어요.${redoCost}`}
          </span>
          <button onClick={retryVoices} disabled={voiceRetrying} className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 dark:bg-amber-500/25 dark:hover:bg-amber-500/40 text-white dark:text-amber-100 font-bold transition-colors">
            <RefreshCw size={12} className={voiceRetrying ? 'animate-spin' : ''} /> {voiceRetrying ? '만드는 중' : '다시 만들기'}
          </button>
          <button onClick={() => setVoiceNoticeClosed(true)} aria-label="음성 알림 닫기" className="shrink-0 p-1 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors">
            <X size={14} />
          </button>
        </div>
      )}

      {missedExpressions && missedExpressions.setId === sessionId && !showHome && (
        <div role="status" data-banner="missed-expressions" className="flex-none flex items-center gap-2 px-3 py-1.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs sm:text-sm">
          <AlertTriangle size={14} className="shrink-0" />
          <span className="flex-1 min-w-0 font-medium leading-tight">대본에 못 넣은 표현: {missedExpressions.words.join(', ')}</span>
          <button onClick={() => setMissedExpressions(null)} aria-label="못 넣은 표현 알림 닫기" className="shrink-0 p-1 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors">
            <X size={14} />
          </button>
        </div>
      )}

      {alteredNotice && alteredNotice.setId === sessionId && !showHome && (
        <div role="status" data-banner="altered" className="flex-none flex items-center gap-2 px-3 py-1.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs sm:text-sm">
          <AlertTriangle size={14} className="shrink-0" />
          <span className="flex-1 min-w-0 font-medium leading-tight line-clamp-3">
            적은 글과 다르게 나왔거나 빠진 문장이 {alteredNotice.sentences.length}개 있어요: {alteredNotice.sentences.join(' / ')}
          </span>
          <button onClick={() => setAlteredNotice(null)} aria-label="달라진 문장 알림 닫기" className="shrink-0 p-1 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors">
            <X size={14} />
          </button>
        </div>
      )}

      {toolbarOpen && hasScript && !showHome && (
        <StudyToolbar
          drillMode={drillMode}
          drillLevel={drillLevel}
          onToggleDrill={toggleDrill}
          onPickLevel={pickDrillLevel}
          onNewRound={startNewRound}
        />
      )}

      <div key={showForm ? 'compose' : showHome ? 'home' : 'script'} ref={scriptAreaRef} className="flex-1 min-h-0 overflow-y-auto">
        {floatOn && hasScript && !showHome && totalSentences > 0 && (
          <FloatingTransport transport={transport} xPct={floatX} topPct={floatTop} alphaPct={floatAlpha} areaRef={scriptAreaRef} />
        )}
        {showForm ? (
          <ComposePanel
            input={input}
            mode={mode}
            language={draftLanguage}
            turnCount={turnCount}
            loading={loading}
            hasScript={hasScript}
            hasSaved={history.length > 0}
            onInputChange={setInput}
            onPaste={() => pasteInto(setInput)}
            expressions={expressionInput}
            onExpressionsChange={setExpressionInput}
            onPasteExpressions={() => pasteInto(setExpressionInput)}
            onModeChange={handleComposeModeChange}
            onLanguageChange={handleComposeLanguageChange}
            onTurnCountChange={handleTurnCountChange}
            onGenerate={handleGenerate}
            onShowHistory={() => setComposing(false)}
            onBackToScript={() => setHomeOpen(false)}
          />
        ) : showHome ? (
          <HomePanel
            history={ordered}
            activeId={sessionId}
            favorites={favorites}
            onOpen={openFromHome}
            onToggleFavorite={handleToggleStar}
            onDelete={handleDeleteItem}
            hasScript={hasScript}
            onNew={() => setComposing(true)}
            onBackToScript={() => setHomeOpen(false)}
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
            onCopyFail={handleCopyFail}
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
        className="hidden"
        preload="auto"
        playsInline
        loop={isMergedMode && repeatMode === 'session' && !loading && !isMerging}
      />

      {totalSentences > 0 && (
        <PlaybackBar
          transport={transport}
          currentTime={currentTime}
          duration={trackLength(timeline)}
          onSeek={seekTo}
          sessionId={sessionId}
          playbackSpeed={playbackSpeed}
          showSpeedPopup={showSpeedPopup}
          onSpeedChange={(speed, close = true) => {
            dispatch({ type: 'SET_SPEED', payload: speed });
            writeLocal('roleplay_playback_rate', String(speed));
            if (close) setShowSpeedPopup(false);
          }}
          onToggleSpeedPopup={() => setShowSpeedPopup(!showSpeedPopup)}
        />
      )}

      {showAdvanced && (
        <AdvancedSettings
          apiKey={apiKey}
          modelType={modelType}
          voiceEngine={voiceEngine}
          voiceRegion={voiceRegion}
          voiceModel={voiceModel}
          lineGap={lineGap}
          floatOn={floatOn}
          floatX={floatX}
          floatTop={floatTop}
          floatAlpha={floatAlpha}
          theme={theme}
          onApiKeyChange={handleApiKeyChange}
          onModelChange={handleModelChange}
          onVoiceEngineChange={handleVoiceEngineChange}
          onVoiceRegionChange={handleVoiceRegionChange}
          onVoiceModelChange={handleVoiceModelChange}
          onLineGapChange={handleLineGapChange}
          onFloatOnChange={handleFloatOnChange}
          onFloatXChange={handleFloatXChange}
          onFloatTopChange={handleFloatTopChange}
          onFloatAlphaChange={handleFloatAlphaChange}
          onThemeChange={setTheme}
          onClose={() => setShowAdvanced(false)}
        />
      )}

      {showHistory && (
        <HistorySidebar
          history={ordered}
          activeId={sessionId}
          favorites={favorites}
          onOpen={openFromWindow}
          onToggleFavorite={handleToggleStar}
          onDelete={handleDeleteItem}
          onClearAll={clearHistoryAll}
          unreadable={historyFailed}
          onNew={composeFromWindow}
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
