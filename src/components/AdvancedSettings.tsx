'use client';

import React, { useEffect, useState } from 'react';
import { Check, ExternalLink, Settings, X } from 'lucide-react';
import { useBackLayer } from '../hooks/useBackLayer';
import { MODELS, MODEL_HINT, ModelChoice, VOICE_MODELS, VOICE_MODEL_HINT } from '../constants/models';
import {
  VOICE_ENGINES, VOICE_ENGINE_HINT, VOICE_ENGINE_LABEL, VOICE_REGIONS, VOICE_REGION_LABEL, VoiceEngine, VoiceRegion,
} from '../constants/voices';
import { ThemePref, THEME_OPTIONS } from '../utils/theme';
import { isOfflineReady, offlineSupported } from '../utils/offline';
import { LINE_GAPS, LINE_GAP_LABEL, LineGap } from '../utils/playlist';
import {
  FLOAT_ALPHA_MAX, FLOAT_ALPHA_MIN, FLOAT_ALPHA_STEP, FLOAT_ORDER, FLOAT_TOP_MAX, FLOAT_TOP_MIN, FLOAT_TOP_STEP,
  FLOAT_X_MAX, FLOAT_X_MIN, FLOAT_X_STEP, clampFloatAlpha, clampFloatX, placeFloat,
} from '../utils/floatTransport';

interface AdvancedSettingsProps {
  apiKey: string;
  accessPassword: string;
  modelType: string;
  voiceEngine: VoiceEngine;
  voiceRegion: VoiceRegion;
  voiceModel: string;
  lineGap: LineGap;
  floatOn: boolean;
  floatX: number;
  floatTop: number;
  floatAlpha: number;
  theme: ThemePref;
  onApiKeyChange: (key: string) => void;
  onAccessPasswordChange: (password: string) => void;
  onModelChange: (model: string) => void;
  onVoiceEngineChange: (engine: VoiceEngine) => void;
  onVoiceRegionChange: (region: VoiceRegion) => void;
  onVoiceModelChange: (model: string) => void;
  onLineGapChange: (gap: LineGap) => void;
  onFloatOnChange: (on: boolean) => void;
  onFloatXChange: (pct: number) => void;
  onFloatTopChange: (pct: number) => void;
  onFloatAlphaChange: (pct: number) => void;
  onThemeChange: (theme: ThemePref) => void;
  onClose: () => void;
}

const THEME_LABEL: Record<ThemePref, string> = { system: '시스템', light: '라이트', dark: '다크' };
const LABEL = 'text-sm font-bold text-slate-700 dark:text-slate-300';
const HINT = 'text-[11px] text-slate-500 dark:text-slate-400';

// Preview of the one-hand buttons: the settings cover the screen, so the real buttons cannot be seen.
// A small phone drawing uses the same placement (placeFloat); its script area is a usual phone height (520px).
const PREVIEW_AREA_H = 520;
const PREVIEW_SCALE = 0.22;
function FloatPreview({ xPct, topPct, alphaPct }: { xPct: number; topPct: number; alphaPct: number }) {
  const { top, size, gap } = placeFloat({ areaH: PREVIEW_AREA_H, topPct });
  const k = PREVIEW_SCALE;
  const dot = Math.round(size * k);
  return (
    <div aria-hidden="true" className="shrink-0 w-[74px] rounded-xl border-2 border-slate-300 dark:border-slate-600 overflow-hidden bg-slate-50 dark:bg-slate-900">
      <div className="h-[10px] bg-slate-200 dark:bg-slate-700" />
      <div className="relative px-1.5 py-1.5 space-y-[5px]" style={{ height: `${Math.round(PREVIEW_AREA_H * k)}px` }}>
        {Array.from({ length: 13 }, (_, i) => (
          <div key={i} className="relative h-[3px]">
            <div className="h-full rounded bg-slate-200 dark:bg-slate-700" style={{ width: `${[92, 70, 84, 55][i % 4]}%` }} />
            {/* Where the copy icon of a line sits (17px from the right, 16px big, at the same scale), to show an overlap. */}
            {i % 2 === 1 && <span data-copy-mark className="absolute right-[-2px] -top-px w-[4px] h-[4px] border border-slate-400 dark:border-slate-400" />}
          </div>
        ))}
        <div
          data-float-preview
          className="absolute flex flex-col"
          style={{ top: `${Math.round(top * k)}px`, left: `calc(2px + (100% - ${dot + 4}px) * ${clampFloatX(xPct) / 100})`, gap: `${Math.max(1, Math.round(gap * k))}px`, opacity: clampFloatAlpha(alphaPct) / 100 }}
        >
          {/* Same colours as the real buttons (FLOAT_LOOK), so the chosen strength looks about right. */}
          {FLOAT_ORDER.map(kind => (
            <span key={kind} className={`rounded-full ${kind === 'play' ? 'bg-indigo-600' : 'bg-slate-900 dark:bg-white'}`} style={{ width: `${dot}px`, height: `${dot}px` }} />
          ))}
        </div>
      </div>
      <div className="h-[16px] bg-slate-200 dark:bg-slate-700" />
    </div>
  );
}

/** One model of a list, each row with its price now and from January. */
function ModelPicker({ name, hint, list, value, onChange }: {
  name: string; hint: string; list: readonly ModelChoice[]; value: string; onChange: (id: string) => void;
}) {
  return (
    <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-700">
      <span className={LABEL}>{name}</span>
      <div role="radiogroup" aria-label={name} className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        {list.map((m, i) => {
          const on = m.id === value;
          return (
            <button
              key={m.id}
              role="radio"
              aria-checked={on}
              onClick={() => onChange(m.id)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left transition-colors ${i ? 'border-t border-slate-200 dark:border-slate-700' : ''} ${on
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700'}`}
            >
              <span className="flex items-center gap-1.5 min-w-0 text-sm font-bold">
                <Check size={16} className={`shrink-0 ${on ? '' : 'opacity-0'}`} />
                {m.label}
              </span>
              <span className="shrink-0 text-right leading-tight">
                <span className="block text-[13px] font-bold">한 편 {m.now}</span>
                <span className={`block text-[11px] ${on ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'}`}>{m.jan}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className={HINT}>{hint}</p>
    </div>
  );
}

export default function AdvancedSettings({
  apiKey, accessPassword, modelType, voiceEngine, voiceRegion, voiceModel, lineGap, floatOn, floatX, floatTop, floatAlpha, theme,
  onApiKeyChange, onAccessPasswordChange, onModelChange, onVoiceEngineChange, onVoiceRegionChange, onVoiceModelChange, onLineGapChange, onFloatOnChange, onFloatXChange, onFloatTopChange, onFloatAlphaChange, onThemeChange, onClose,
}: AdvancedSettingsProps) {
  useBackLayer(true, onClose, { modal: true });
  const [offlineReady, setOfflineReady] = useState(false);
  useEffect(() => {
    let active = true;
    isOfflineReady().then(ready => { if (active) setOfflineReady(ready); });
    return () => { active = false; };
  }, []);

  return (
    <div className="fixed inset-0 z-[100] bg-slate-900/40 dark:bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="설정" className="bg-white dark:bg-slate-800 rounded-3xl shadow-2xl w-full max-w-md overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-slate-100 dark:bg-slate-700 p-2 rounded-xl">
              <Settings size={20} className="text-slate-600 dark:text-slate-300" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">설정</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">키 · 음성 · 재생 · 화면 · 모델</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="설정 닫기" className="p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl transition-colors">
            <X size={20} className="text-slate-500 dark:text-slate-400" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5 max-h-[70dvh] overflow-y-auto">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="settings-key" className={LABEL}>Gemini API Key</label>
              <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener" className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1">
                키 발급 <ExternalLink size={10} />
              </a>
            </div>
            <div className="relative">
              <input
                id="settings-key"
                type="password"
                autoComplete="off"
                value={apiKey}
                onChange={(e) => onApiKeyChange(e.target.value)}
                placeholder="API 키 붙여넣기"
                className="w-full pl-4 pr-11 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 outline-none transition-all font-mono text-sm text-slate-900 dark:text-slate-100"
              />
              <Check size={18} className={`absolute right-4 top-1/2 -translate-y-1/2 text-emerald-500 dark:text-emerald-400 transition-all ${apiKey.length > 20 ? 'opacity-100' : 'opacity-0'}`} />
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="settings-password" className={`block ${LABEL}`}>접속 비밀번호</label>
            <input
              id="settings-password"
              type="password"
              autoComplete="off"
              value={accessPassword}
              onChange={(e) => onAccessPasswordChange(e.target.value)}
              placeholder="비밀번호 입력"
              className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 outline-none transition-all font-mono text-sm text-slate-900 dark:text-slate-100"
            />
            <p className={HINT}>서버에 넣어 둔 키로 만들 때만 필요해요. 위에 내 키를 넣었으면 비워 두세요. 한 번 넣으면 기억해요.</p>
          </div>

          <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-700">
            <span className={LABEL}>음성</span>
            <div className="flex w-full rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
              {VOICE_ENGINES.map(engine => (
                <button
                  key={engine}
                  onClick={() => onVoiceEngineChange(engine)}
                  aria-pressed={voiceEngine === engine}
                  className={`flex-1 py-2 text-sm font-bold transition-colors ${voiceEngine === engine
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'}`}
                >
                  {VOICE_ENGINE_LABEL[engine]}
                </button>
              ))}
            </div>
            <p className={HINT}>{VOICE_ENGINE_HINT[voiceEngine]} 다음에 만드는 대본부터 바뀌어요.</p>
          </div>

          {voiceEngine === 'gemini' && (
            <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-700">
              <span className={LABEL}>발음 지역</span>
              <div className="flex w-full rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                {VOICE_REGIONS.map(region => (
                  <button
                    key={region}
                    onClick={() => onVoiceRegionChange(region)}
                    aria-pressed={voiceRegion === region}
                    className={`flex-1 py-2 text-sm font-bold transition-colors ${voiceRegion === region
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'}`}
                  >
                    {VOICE_REGION_LABEL[region]}
                  </button>
                ))}
              </div>
              <p className={HINT}>베트남어 대본에만 적용돼요. 다음에 만드는 대본부터 이 말투로 읽고, 이미 만든 대본은 만들 때 말투 그대로예요.</p>
            </div>
          )}

          <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-700">
            <span className={LABEL}>문장 사이 쉼</span>
            <div className="flex w-full rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
              {LINE_GAPS.map(gap => (
                <button
                  key={gap}
                  onClick={() => onLineGapChange(gap)}
                  aria-pressed={lineGap === gap}
                  className={`flex-1 py-2 text-sm font-bold transition-colors ${lineGap === gap
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'}`}
                >
                  {LINE_GAP_LABEL[gap]}
                </button>
              ))}
            </div>
            <p className={HINT}>한 문장을 듣고 따라 말할 틈이에요. 대본이 바뀔 때는 2초 쉬어요.</p>
          </div>

          <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-700">
            <span className={LABEL}>한 손 버튼</span>
            <div className="flex w-full rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
              {[false, true].map(on => (
                <button
                  key={String(on)}
                  onClick={() => onFloatOnChange(on)}
                  aria-pressed={floatOn === on}
                  className={`flex-1 py-2 text-sm font-bold transition-colors ${floatOn === on
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'}`}
                >
                  {on ? '켬' : '끔'}
                </button>
              ))}
            </div>
            <p className={`${HINT} leading-relaxed`}>이전·재생·다음·반복·번역 보기 버튼을 대본 위에 흐리게 한 벌 더 띄웁니다. 아래 줄 버튼과 똑같이 움직입니다.</p>
            {floatOn && (
              <div className="flex items-center gap-4 pt-1">
                <FloatPreview xPct={floatX} topPct={floatTop} alphaPct={floatAlpha} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <label htmlFor="float-top" className={LABEL}>높이</label>
                    <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-3 py-1 rounded-lg">{floatTop}%</span>
                  </div>
                  <input
                    id="float-top"
                    type="range"
                    min={FLOAT_TOP_MIN}
                    max={FLOAT_TOP_MAX}
                    step={FLOAT_TOP_STEP}
                    value={floatTop}
                    onChange={e => onFloatTopChange(parseInt(e.target.value, 10))}
                    className="w-full h-2 mt-3 bg-slate-100 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                  />
                  <div className={`flex justify-between ${HINT} mt-2 font-bold px-1`}>
                    <span>위</span>
                    <span>아래</span>
                  </div>
                  <div className="flex items-center justify-between mt-3">
                    <label htmlFor="float-x" className={LABEL}>좌우</label>
                    <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-3 py-1 rounded-lg">{floatX}%</span>
                  </div>
                  <input
                    id="float-x"
                    type="range"
                    min={FLOAT_X_MIN}
                    max={FLOAT_X_MAX}
                    step={FLOAT_X_STEP}
                    value={floatX}
                    onChange={e => onFloatXChange(parseInt(e.target.value, 10))}
                    className="w-full h-2 mt-3 bg-slate-100 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                  />
                  <div className={`flex justify-between ${HINT} mt-2 font-bold px-1`}>
                    <span>왼쪽</span>
                    <span>오른쪽</span>
                  </div>
                  <div className="flex items-center justify-between mt-3">
                    <label htmlFor="float-alpha" className={LABEL}>진하기</label>
                    <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-3 py-1 rounded-lg">{floatAlpha}%</span>
                  </div>
                  <input
                    id="float-alpha"
                    type="range"
                    min={FLOAT_ALPHA_MIN}
                    max={FLOAT_ALPHA_MAX}
                    step={FLOAT_ALPHA_STEP}
                    value={floatAlpha}
                    onChange={e => onFloatAlphaChange(parseInt(e.target.value, 10))}
                    className="w-full h-2 mt-3 bg-slate-100 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                  />
                  <div className={`flex justify-between ${HINT} mt-2 font-bold px-1`}>
                    <span>흐리게</span>
                    <span>진하게</span>
                  </div>
                  <p className={`${HINT} mt-1`}>왼쪽 그림의 작은 네모가 복사 버튼입니다. 겹치지 않게 좌우를 맞춰 보세요.</p>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-700">
            <span className={LABEL}>화면 테마</span>
            <div className="flex w-full rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
              {THEME_OPTIONS.map(option => (
                <button
                  key={option}
                  onClick={() => onThemeChange(option)}
                  aria-pressed={theme === option}
                  className={`flex-1 py-2 text-sm font-bold transition-colors ${theme === option
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'}`}
                >
                  {THEME_LABEL[option]}
                </button>
              ))}
            </div>
            <p className={HINT}>시스템은 휴대폰·PC의 다크 모드 설정을 따라갑니다.</p>
          </div>

          <ModelPicker name="대화 글" hint={MODEL_HINT} list={MODELS} value={modelType} onChange={onModelChange} />

          {voiceEngine === 'gemini' && (
            <ModelPicker name="목소리" hint={VOICE_MODEL_HINT} list={VOICE_MODELS} value={voiceModel} onChange={onVoiceModelChange} />
          )}

          {offlineSupported() && (
            <p className={`pt-4 border-t border-slate-100 dark:border-slate-700 ${HINT}`}>
              {offlineReady ? '인터넷 없이도 열림 ✓ 저장된 대본과 음성을 볼 수 있어요.' : '인터넷 없이 열 준비 중이에요.'}
            </p>
          )}
        </div>

        <div className="p-4 bg-slate-50 dark:bg-slate-900">
          <button onClick={onClose} className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-all">
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
