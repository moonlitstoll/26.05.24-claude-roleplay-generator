'use client';

import { useEffect, useState } from 'react';

/** Seconds, or 0 when the file cannot be read. Only the file's header is loaded. */
const measure = (url: string) => new Promise<number>(resolve => {
  const audio = new Audio();
  const done = (seconds: number) => {
    audio.onloadedmetadata = audio.onerror = null;
    audio.removeAttribute('src');
    resolve(Number.isFinite(seconds) ? seconds : 0);
  };
  audio.preload = 'metadata';
  audio.onloadedmetadata = () => done(audio.duration);
  audio.onerror = () => done(0);
  audio.src = url;
});

/** How long each voice file is, by its link. A link is missing until it has been measured. */
export function useVoiceLengths(urls: string[], enabled: boolean): Record<string, number> {
  const [lengths, setLengths] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!enabled) return;
    const todo = urls.filter(url => !(url in lengths));
    if (todo.length === 0) return;
    let stale = false;
    Promise.all(todo.map(measure)).then(found => {
      if (stale) return;
      const next: Record<string, number> = {};
      // Links of a script that is no longer open are dropped.
      for (const url of urls) if (url in lengths) next[url] = lengths[url];
      todo.forEach((url, i) => { next[url] = found[i]; });
      setLengths(next);
    });
    return () => { stale = true; };
  }, [urls, enabled, lengths]);

  return lengths;
}
