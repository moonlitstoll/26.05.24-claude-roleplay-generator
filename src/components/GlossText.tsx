'use client';

import React from 'react';
import { GlossPair } from '../utils/analysis';

const WORD = 'text-sky-700 dark:text-sky-300';
const MARK = 'text-slate-400 dark:text-slate-500';

/** "(word: meaning + word: meaning)", the foreign word in sky blue, marks dimmed. Size and base colour come from the parent. */
export default function GlossText({ pairs }: { pairs: GlossPair[] }) {
  return (
    <>
      <span className={MARK}>(</span>
      {pairs.map((pair, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span className={MARK}> + </span>}
          {pair.word && (
            <>
              <span className={WORD}>{pair.word}</span>
              <span className={MARK}>: </span>
            </>
          )}
          {pair.meaning}
        </React.Fragment>
      ))}
      <span className={MARK}>)</span>
    </>
  );
}
