'use client';

import { useEffect, useRef } from 'react';

interface MediaSessionInfo {
  /** Roleplay title. */
  title: string;
  /** e.g. "3/12번째 대본 · 7/24문장". */
  detail: string;
  /** Lock screen and headset ⏮⏭: one line back or on, as a short press in the app (no long press there). */
  onPrev: () => void;
  onNext: () => void;
}

/**
 * Lock screen and headset buttons. Play and pause are left to the browser, which pauses and resumes the
 * element that is really playing: the script app took them over once and, with the screen off, ended up
 * with the clock running and no sound. ⏮⏭ are set once and always call the newest handlers.
 */
export function useMediaSession({ title, detail, onPrev, onNext }: MediaSessionInfo) {
  const handlersRef = useRef({ onPrev, onNext });
  useEffect(() => { handlersRef.current = { onPrev, onNext }; });

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const session = navigator.mediaSession;
    const set = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try { session.setActionHandler(action, handler); } catch { /* not supported here */ }
    };
    set('previoustrack', () => handlersRef.current.onPrev());
    set('nexttrack', () => handlersRef.current.onNext());
    return () => { set('previoustrack', null); set('nexttrack', null); };
  }, []);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !title) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title, artist: detail, album: 'RealTalk' });
  }, [title, detail]);
}
