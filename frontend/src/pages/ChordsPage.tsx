import { usePracticeRun } from '../components/chords/usePracticeRun';
// frontend/src/pages/ChordsPage.tsx
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { t, type I18nKey } from '../lib/i18n.mts';
import { AppShell } from '../components/layout/AppShell';
import { PageHeader, pageBackClass } from '../components/layout/PageHeader';
import { IconButton } from '../components/common/IconButton';
import { AppSelect, type AppSelectOption } from '../components/common/AppSelect';
import { Sheet } from '../components/common/Sheet';
import controls from '../components/common/controls.module.css';
import { useMedia } from '../components/practice/PlayerConsole';
import {
  audioEngine,
  CT,
  DoubleStopIntervalId,
  GE,
  TuningId,
} from '../lib/musicEngine';
import {
  buildCtxNotes,
  ChordBoxSvg,
  ChordNeckSvg,
  CircleWheelSvg,
  DiagramNote,
  fretText,
  geNotesToDiagram,
  geTones,
  getDoubleStopPairs,
  getSafeDoubleStopPair,
  NeckSvg,
  KeyboardDiagramSvg,
  pitchesOf,
  q4Tones,
  ScaleWheelSvg,
} from '../components/chords/ChordDiagrams';
import { ProgressionPlayTab, PROG_SETTINGS, ProgressionSettings } from '../components/chords/ProgressionPlayTab';
import { isProgHash } from '../components/progressions/model.mts';
import { REINT_PRESETS, DEFAULT_REINT_PRESET_ID } from '../lib/chords/reintPresets.mts';
import { AllPane, AllTabs, CheckRow, ChipsRow, Chips, ChordBar, DiagramCard, SelectRow, StepRow, WheelRow } from '../components/chords/AllParts';
import { INVERSIONS, lowestFret, matrixForms, nextFifth, toneClass } from '../components/chords/allMusic';
import { BPM_RANGE, noteClass, stepBpm, validBpm } from '../components/chords/guidedMusic';
import { BoardLegend, BoardScroller, BpmCounter, Counter, Counters, PracticeTransport, type LegendKind } from '../components/chords/PracticeConsole';
import { useBpms, usePracticeLoop } from '../components/chords/usePracticeLoop';
import styles from './ChordsPage.module.css';
import guided from '../components/chords/GuidedPractice.module.css';
import { GuidedPractice } from '../components/chords/GuidedPractice';
import { roundTrip, scaleSequence, toneSequence } from '../components/chords/practiceNotes';

export type ChordTabId = 'scale' | 'tone' | 'matrix' | 'circle' | 'reint' | 'tf' | 'ds' | 'prog';

export const CHORD_TABS: ReadonlyArray<{ id: ChordTabId; labelKey: I18nKey }> = [
  { id: 'scale', labelKey: 'chords.tabScale' },
  { id: 'tone', labelKey: 'chords.tabTone' },
  { id: 'matrix', labelKey: 'chords.tabMatrix' },
  { id: 'circle', labelKey: 'chords.tabCircle' },
  { id: 'reint', labelKey: 'chords.tabReint' },
  { id: 'tf', labelKey: 'chords.tabTf' },
  { id: 'ds', labelKey: 'chords.tabDs' },
  { id: 'prog', labelKey: 'chords.tabProg' },
];

const TUNING_NAME_KEY: Record<TuningId, I18nKey> = {
  g6: 'chords.tuningGuitarSix',
  g7: 'chords.tuningGuitarSeven',
  b4: 'chords.tuningBassFour',
  b5: 'chords.tuningBassFive',
  b6: 'chords.tuningBassSix',
};
const INSTRUMENT_NAME_KEY = {
  guitar: 'chords.instrumentGuitar', bass: 'chords.instrumentBass', keyboard: 'chords.instrumentKeyboard',
} as const;

const INV_NAME_KEYS: readonly I18nKey[] = [
  'chords.invRoot',
  'chords.invFirst',
  'chords.invSecond',
  'chords.invThird',
];
const INV_SHORT_KEYS: readonly I18nKey[] = [
  'chords.invShortRoot',
  'chords.invShortFirst',
  'chords.invShortSecond',
  'chords.invShortThird',
];
/** 근음을 뺀 가이드톤 도수(sus4의 4도 포함) */
const GUIDE_DEGREES = ['3', 'b3', '7', 'b7', 'bb7', '4'];

const FAM_LABEL_KEY: Record<string, I18nKey> = {
  maj: 'chords.famMaj',
  min: 'chords.famMin',
  dom: 'chords.famDom',
  sus: 'chords.famSus',
  hd: 'chords.famHd',
  dim: 'chords.famDim',
};

const ROLE_KEY: Record<string, I18nKey> = {
  '경과': 'chords.rolePassing', // i18n-keep: 엔진 role 매핑 키(D8)
  'IV (리디안)': 'chords.roleLydianFourth', // i18n-keep: 엔진 role 매핑 키(D8)
};

// "#matrix" → 'matrix', "#prog?c=…" → 'prog' (CH-5b), 그 밖은 null
function tabFromHash(hash: string): ChordTabId | null {
  if (isProgHash(hash)) return 'prog';
  const h = hash.replace(/^#/, '');
  return CHORD_TABS.some((t) => t.id === h) ? (h as ChordTabId) : null;
}

export const CAGED_BLOCK_CHIPS: ReadonlyArray<{ v: number; labelKey: I18nKey }> = [
  { v: 1, labelKey: 'chords.cagedShapeOne' },
  { v: 2, labelKey: 'chords.cagedShapeTwo' },
  { v: 3, labelKey: 'chords.cagedShapeThree' },
  { v: 4, labelKey: 'chords.cagedShapeFour' },
  { v: 5, labelKey: 'chords.cagedShapeFive' },
  { v: 0, labelKey: 'chords.cagedShapeFull' },
];

// E2-1/R2-2: 3NPS 7포지션 칩 (P1~P7 + 전체). 순서는 CAGED 칩과 같이 '전체'를 끝에 둔다.
export const NPS_CHIPS: ReadonlyArray<number> = [1, 2, 3, 4, 5, 6, 7, 0];

export const DOUBLE_STOP_SCALES: ReadonlyArray<{ id: string; name: string }> = [
  { id: 'major', name: 'Major (Ionian)' },
  { id: 'minor', name: 'Natural Minor (Aeolian)' },
  { id: 'dorian', name: 'Dorian' },
  { id: 'mixolydian', name: 'Mixolydian' },
  { id: 'pentMaj', name: 'Pentatonic Major' },
  { id: 'pentMin', name: 'Pentatonic Minor' },
];

const octaveName = (pitch: number) => `${CT.NAMES[CT.pc(pitch)]}${Math.floor(pitch / 12) - 1}`;
const NOTE_OPTIONS: AppSelectOption[] = CT.NAMES.map((name, i) => ({ value: String(i), label: name }));
const SCALE_OPTIONS: AppSelectOption[] = CT.SCALES.map((s) => ({ value: s.id, label: s.name }));
const CC_TOP_OPTIONS: AppSelectOption[] = [2, 9, 4, 6, 1, 8, 3, 10, 5, 0, 7].map((iv) => ({
  value: String(iv),
  label: CT.TOP_DEG[iv],
}));
const RI_KEYBOARD_NOTE_OPTIONS: AppSelectOption[] = Array.from({ length: 48 }, (_, index) => 36 + index).map((pitch) => ({
  value: String(pitch),
  label: octaveName(pitch),
}));
const DS_SCALE_OPTIONS: AppSelectOption[] = DOUBLE_STOP_SCALES.map((s) => ({ value: s.id, label: s.name }));

export function isCagedUnsupportedScale(scaleId: string): boolean {
  return scaleId === 'harmMinor' || scaleId === 'melMinor';
}

const DS_NAME_KEY: Record<DoubleStopIntervalId, I18nKey> = {
  '3rd': 'guided.third',
  '6th': 'guided.sixth',
  '4th': 'guided.fourth',
};

const START_PAT: ReadonlyArray<{ v: number; labelKey: I18nKey }> = [
  { v: 0, labelKey: 'chords.scaleStartRoot' },
  { v: 1, labelKey: 'chords.scaleStartThird' },
  { v: 2, labelKey: 'chords.scaleStartFifth' },
  { v: 3, labelKey: 'chords.scaleStartSeventh' },
];

const DIRECTIONS = [
  { value: 'up', labelKey: 'chords.dsAscending' },
  { value: 'down', labelKey: 'chords.dsDescending' },
  { value: 'round', labelKey: 'chords.dsRoundtrip' },
] as const;
type Direction = (typeof DIRECTIONS)[number]['value'];

/** 오름차순 목록을 고른 방향으로 */
function ordered<T>(ascending: T[], direction: Direction): T[] {
  return direction === 'up' ? ascending : direction === 'down' ? [...ascending].reverse() : roundTrip(ascending);
}

type BpmId = 'scale' | 'tone' | 'matrix' | 'circle' | 'reint' | 'ds' | 'prog';
const INITIAL_BPM: Record<BpmId, string> = { scale: '90', tone: '80', matrix: '70', circle: '60', reint: '90', ds: '75', prog: '80' };
/** 2-5-1 탐색은 빠르기 칸이 없다. 코드 하나의 길이(초) */
const TF_CHORD_SECONDS = 1.6;

const bassMidi = (root: number) => 36 + CT.pc(root) + (CT.pc(root) < 4 ? 12 : 0);
/** 재생 중인 그림의 음을 지금 칠 음으로 그린다 */
const lit = <N extends object>(notes: readonly N[], now: boolean) => now ? notes.map((note) => ({ ...note, now })) : [...notes];

/** 해석한 도수를 음에 붙인다. 해석이 없으면 음이름만 */
const withDegrees = <N extends { pitch: number }>(notes: readonly N[], degrees?: readonly string[]) => notes.map((note, i) => {
  const deg = degrees ? degrees[i] : CT.NAMES[CT.pc(note.pitch)];
  return { ...note, deg, cls: deg === 'R' ? 'root' : degrees && GUIDE_DEGREES.includes(deg) ? 'guide' : 'other' };
});

const ROMAN: Record<'major' | 'minor', string[]> = {
  major: ['ii', 'V', 'I'],
  minor: ['iiø', 'V', 'i'],
};

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function ChordsPage(): React.ReactElement {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return tabFromHash(hash) ? <LegacyChords /> : <GuidedPractice key={hash} />;
}
function LegacyChords(): React.ReactElement {
  useEffect(() => {
    document.title = '악기 연습실'; // i18n-keep: RZ3-4 소스 문자열 단언
  }, []);

  const wide = useMedia('(min-width: 1000px)');
  const loop = usePracticeLoop();
  const bpms = useBpms(INITIAL_BPM);

  // 초기 탭 결정
  const [instrumentKind, setInstrumentKind] = useState<'guitar' | 'bass' | 'keyboard'>('guitar');
  const [storedTab, setActiveTab] = useState<ChordTabId>(() => {
    if (typeof window !== 'undefined') {
      const fromHash = tabFromHash(window.location.hash);
      if (fromHash) return fromHash;
      try {
        const s = localStorage.getItem('ulp:tab');
        if (s && CHORD_TABS.some((t) => t.id === s)) return s as ChordTabId;
      } catch {
        /* ignore */
      }
    }
    return 'scale';
  });
  const supportedTabs: readonly ChordTabId[] = instrumentKind === 'bass' ? ['scale', 'tone']
    : instrumentKind === 'keyboard' ? ['scale', 'tone', 'reint', 'tf', 'prog'] : CHORD_TABS.map((tab) => tab.id);
  const tabs = useMemo(() => CHORD_TABS.filter((tab) => supportedTabs.includes(tab.id)), [instrumentKind]);
  const activeTab = supportedTabs.includes(storedTab) ? storedTab : 'scale';
  const isKeyboard = instrumentKind === 'keyboard';
  const [guitarTuning, setGuitarTuning] = useState<TuningId>('g6');
  const [bassTuning, setBassTuning] = useState<TuningId>('b4');
  const selectedTuning = instrumentKind === 'bass' ? bassTuning : guitarTuning;
  const availableTunings = CT.TUNINGS.filter((tuning) => tuning.kind === instrumentKind);

  function changeInstrument(next: typeof instrumentKind) {
    loop.reset();
    const tabs: readonly ChordTabId[] = next === 'bass' ? ['scale', 'tone']
      : next === 'keyboard' ? ['scale', 'tone', 'reint', 'tf', 'prog'] : CHORD_TABS.map((tab) => tab.id);
    const tab = tabs.includes(activeTab) ? activeTab : 'scale';
    setInstrumentKind(next);
    setActiveTab(tab);
    setScPos(0);
    setScCi(0);
    setScMode('simple');
    setScZoom(CT.TUNING_BY[next === 'bass' ? bassTuning : guitarTuning].frets - 12);
    window.location.hash = tab === 'prog' && progHash ? progHash : `#${tab}`;
  }

  function changeTuning(id: TuningId) {
    const tuning = CT.TUNING_BY[id];
    if (!tuning) return;
    loop.reset();
    if (tuning.kind === 'bass') setBassTuning(id); else setGuitarTuning(id);
    setDsPair(getSafeDoubleStopPair(tuning.open.length, dsInterval, dsPair));
    setScZoom(tuning.frets - 12);
    setScPos(0);
  }

  function playInstrumentNote(midi: number, when: number, dur = 0.55) {
    if (isKeyboard) audioEngine.keyboard(midi, when, dur);
    else if (instrumentKind === 'bass') audioEngine.bassPluck(midi, when, dur);
    else audioEngine.pluck(midi, when, dur);
  }

  function playInstrumentChord(midis: number[], when: number, dur = 1.4) {
    if (isKeyboard) midis.forEach((midi) => audioEngine.keyboard(midi, when, dur));
    else audioEngine.chord(midis, when, dur);
  }

  function playInstrumentBass(root: number, when: number, dur = 1.2) {
    if (isKeyboard) audioEngine.keyboard(36 + CT.pc(root), when, dur);
    else audioEngine.bass(bassMidi(root), when, dur);
  }

  /** 고른 값이 바뀌면 멈추고 바퀴를 0으로 돌린다 */
  function pick(change: () => void) {
    loop.reset();
    change();
  }

  // 진행 연주 탭이 받은 해시("#prog?c=…") — 다른 탭에 갔다 돌아와도 같은 진행을 연다
  const [progHash, setProgHash] = useState<string>(() =>
    typeof window !== 'undefined' && isProgHash(window.location.hash) ? window.location.hash : ''
  );

  function handleTabChange(tabId: ChordTabId) {
    if (!supportedTabs.includes(tabId)) tabId = 'scale';
    loop.reset();
    setActiveTab(tabId);
    try {
      localStorage.setItem('ulp:tab', tabId);
    } catch {
      /* ignore */
    }
    if (typeof window !== 'undefined') {
      window.location.hash = tabId === 'prog' && progHash ? progHash : `#${tabId}`;
    }
  }

  useEffect(() => {
    function handleHashChange() {
      const requested = tabFromHash(window.location.hash);
      const h = requested && supportedTabs.includes(requested) ? requested : requested ? 'scale' : null;
      if (requested && requested !== h) window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${h}`);
      if (h === 'prog') setProgHash(window.location.hash === '#prog' ? '' : window.location.hash);
      if (h && h !== activeTab) {
        loop.reset();
        setActiveTab(h);
        try {
          localStorage.setItem('ulp:tab', h);
        } catch {
          /* ignore */
        }
      }
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, [activeTab, instrumentKind]);

  // ================= 1. 스케일 연습 상태 =================
  const [scMode, setScMode] = useState<'simple' | 'circle'>('simple');
  const [scRoot, setScRoot] = useState<number>(0);
  const [scType, setScType] = useState<string>('pentMaj');
  const [scBlock, setScBlock] = useState<number>(1);
  const [scNps, setScNps] = useState<number>(1);
  const [scLabel, setScLabel] = useState<'deg' | 'name' | 'none'>('deg');
  const [scHand, setScHand] = useState<'right' | 'left'>('right');
  const [scDir, setScDir] = useState<1 | -1>(1);
  const [scBars, setScBars] = useState<number>(0);
  const [scRange, setScRange] = useState<'oct' | 'pos'>('oct');
  const [scRootOnly, setScRootOnly] = useState<boolean>(false);
  const [scCi, setScCi] = useState<number>(0);
  const [scZoom, setScZoom] = useState<number>(10);
  const [scPos, setScPos] = useState<number>(0);

  const scTuning = CT.TUNING_BY[selectedTuning];
  const scIsCagedUnsupported = isCagedUnsupportedScale(scType);
  const scEffBlock = isKeyboard || scIsCagedUnsupported ? 0 : scBlock;
  // 렌더 타임 정규화: 3NPS는 기타 6현 + 화성·가락단음계에서만. 그 밖에는 0(폼 없음).
  const scNpsOn = !isKeyboard && CT.nps3Supported(scType, selectedTuning);
  const scEffNps = scNpsOn ? scNps : 0;
  const scCircleList = useMemo(() => CT.scaleCircle(scRoot, scType, scDir), [scRoot, scType, scDir]);

  const scWindowCount = scTuning.frets + 1 - scZoom;
  const scWinLo = Math.max(0, Math.min(scPos, scTuning.frets + 1 - scWindowCount));
  const scWinHi = scWinLo + scWindowCount - 1;

  /** 순환 자리 ci의 키와 폼. 지판 범위(줌·위치)와 무관하다 */
  function scaleFormAt(ci: number) {
    const key = scMode === 'circle' ? scCircleList[ci] : CT.scaleInfo(scRoot, scType);
    const blocks = scEffBlock > 0 ? CT.scaleBlocks(key.root, scType, scTuning.open, scTuning.frets) : [];
    const nps = scEffNps > 0 ? CT.scaleNps3(key.root, scType, selectedTuning, scEffNps) : null;
    // 활성 폼 일반화(명세 §7.3): CAGED 블럭과 3NPS 포지션이 같은 경로로 지판·재생에 들어간다.
    const form = blocks.find((b) => b.blockId === scEffBlock) || blocks[0] || nps;
    return { key, nps, form };
  }
  /** 키·폼에 칠 순서를 더한다. 재생 중 다음 키의 첫 음도 여기서 바로 구한다 */
  function withSequence(shape: ReturnType<typeof scaleFormAt>) {
    return { ...shape, seq: scaleSequence(isKeyboard, shape.key, scType, scRange, scTuning, scWinLo, scWinHi, shape.form) };
  }
  const scaleAt = (ci: number) => withSequence(scaleFormAt(ci));
  // 폼을 범위와 따로 기억한다. 범위에 묶으면 위치를 옮길 때마다 폼이 새로 생겨 아래 자동 맞춤이 되돌린다
  const scShape = useMemo(() => scaleFormAt(scCi),
    [scCi, scMode, scCircleList, scRoot, scType, scEffBlock, scEffNps, selectedTuning]);
  const scale = useMemo(() => withSequence(scShape), [scShape, isKeyboard, scRange, scWinLo, scWinHi]);
  const { key: scCurrentKey, nps: scNpsForm, form: scActiveForm, seq: scSeqNotes } = scale;
  const scNow = activeTab === 'scale' && loop.step != null ? scSeqNotes[loop.step] : undefined;

  useEffect(() => {
    if (scActiveForm) {
      const maxF = scTuning.frets;
      const targetLo = Math.max(0, scActiveForm.lo - 1);
      const targetHi = Math.min(maxF, scActiveForm.hi + 1);
      if (targetLo < scPos || targetHi > scPos + scWindowCount - 1) {
        setScPos(Math.max(0, Math.min(maxF + 1 - scWindowCount, targetLo)));
      }
    }
  }, [scActiveForm, scTuning.frets, scZoom]);

  const scBoardNotes = useMemo<DiagramNote[]>(() => {
    const inForm = scActiveForm && new Set(scActiveForm.notes.map((n) => `${n.s}:${n.f}`));
    const lowest = scActiveForm?.notes.find((n) => n.isLowestRoot);
    return CT.scaleOnBoard(scCurrentKey.root, scType, scTuning.open, scWinLo, scWinHi).map((n) => ({
      ...n,
      cls: noteClass(n.pitch, scCurrentKey.root),
      now: !!scNow && scNow.s === n.s && scNow.f === n.f,
      ctx: !!inForm && !inForm.has(`${n.s}:${n.f}`),
      press: !!inForm && inForm.has(`${n.s}:${n.f}`),
      lowestRoot: !!lowest && lowest.s === n.s && lowest.f === n.f,
      moved: scMode === 'circle' && !!scCurrentKey.added?.includes(n.name),
    })).filter((n) => !scRootOnly || n.isRoot || n.now);
  }, [scCurrentKey, scType, scTuning.open, scWinLo, scWinHi, scActiveForm, scNow, scMode, scRootOnly]);

  function playScale() {
    let ci = scCi;
    let index = 0;
    let beats = 0;
    let changeKey = false;
    loop.start(bpms.seconds('scale', 0.5), (when, seconds) => {
      if (changeKey) {
        ci = (ci + 1) % 12;
        index = beats = 0;
        changeKey = false;
        setScCi(ci);
        playInstrumentBass(scCircleList[ci].root, when, 1);
      }
      const { seq } = latest.current.scaleAt(ci);
      const step = index % seq.length;
      playInstrumentNote(seq[step].pitch, when, seconds * 0.9);
      if (beats % 2 === 0) audioEngine.click(when, beats % 8 === 0);
      index = step + 1;
      beats++;
      const last = index === seq.length;
      changeKey = scMode === 'circle' && (scBars ? beats === scBars * 8 : last);
      return { step, last };
    });
  }

  function moveScaleKey(ci: number) {
    pick(() => setScCi(CT.pc(ci)));
    loop.audition((when) => playInstrumentBass(scCircleList[CT.pc(ci)].root, when));
  }

  // ================= 2. 코드톤 지도 상태 =================
  const [toneRoot, setToneRoot] = useState<number>(0);
  const [toneStart, setToneStart] = useState<number>(0);
  const [toneNear, setToneNear] = useState<number>(3);
  const [toneQ, setToneQ] = useState<string>('maj7');
  const [toneDir, setToneDir] = useState<Direction>('up');
  const [toneAuto, setToneAuto] = useState<boolean>(false);

  function toneAt(quality: string) {
    const notes = toneClass(toneSequence(isKeyboard, selectedTuning, toneRoot, toneStart, toneNear, quality), toneRoot);
    return { notes, order: ordered(notes, toneDir) };
  }
  const tone = useMemo(() => toneAt(toneQ), [isKeyboard, selectedTuning, toneRoot, toneStart, toneNear, toneQ, toneDir]);
  const toneNow = activeTab === 'tone' && loop.step != null ? tone.order[loop.step] : undefined;
  const toneName = `${CT.NAMES[toneRoot]}${CT.QBY[toneQ].name}`;

  function playTone() {
    let quality = toneQ;
    let { order } = tone;
    let step = 0;
    loop.start(bpms.seconds('tone', 0.5), (when, seconds) => {
      if (step === order.length) {
        step = 0;
        if (toneAuto) {
          // 이 악기·근음에서 칠 수 없는 성질은 건너뛴다. 지금 성질은 칠 수 있으므로 반드시 끝난다
          do {
            quality = CT.ARP_Q[(CT.ARP_Q.indexOf(quality) + 1) % CT.ARP_Q.length];
            order = toneAt(quality).order;
          } while (!order.length);
          setToneQ(quality);
        }
      }
      playInstrumentNote(order[step].pitch, when, seconds * 0.9);
      if (step % 2 === 0) audioEngine.click(when, step === 0);
      return { step, last: ++step === order.length };
    });
  }

  // ================= 3. 보이싱 매트릭스 상태 =================
  const [mxRoot, setMxRoot] = useState<number>(0);
  const [mxDrop, setMxDrop] = useState<string>('d2');
  const [mxInv, setMxInv] = useState<number>(0);
  const [mxSetKey, setMxSetKey] = useState<string | null>(null);
  const [mxNear, setMxNear] = useState<number>(0);
  const [mxQ, setMxQ] = useState<string>('maj7');
  const [mxAuto, setMxAuto] = useState<boolean>(false);
  const [mxSpan, setMxSpan] = useState<number>(4);
  const [mxBeats, setMxBeats] = useState<number>(4);

  const formsAt = (quality: string) =>
    matrixForms({ drop: mxDrop, root: mxRoot, quality, span: mxSpan, setKey: mxSetKey, near: mxNear });
  const mxForms = useMemo(() => formsAt(mxQ), [mxDrop, mxRoot, mxQ, mxSpan, mxSetKey, mxNear]);
  const mxForm = mxForms[mxInv];
  const mxName = `${CT.NAMES[mxRoot]}${CT.QBY[mxQ].name}`;
  const mxPlayable = mxForms.some((form) => form.notes.length);

  function playMatrix() {
    let quality = mxQ;
    let forms = mxForms;
    let beat = 0;
    loop.start(bpms.seconds('matrix', 1), (when, seconds) => {
      const round = beat % (mxBeats * 4);
      const step = Math.floor(round / mxBeats);
      const inversion = (mxInv + step) % 4;
      if (beat && round === 0 && mxAuto) {
        quality = CT.Q4[(CT.Q4.findIndex((q) => q.id === quality) + 1) % CT.Q4.length].id;
        forms = formsAt(quality);
        setMxQ(quality);
      }
      audioEngine.click(when, round % mxBeats === 0);
      if (round % mxBeats === 0) {
        setMxInv(inversion);
        const { notes } = forms[inversion];
        if (notes.length) playInstrumentChord(pitchesOf(notes), when, seconds * mxBeats * 0.9);
      }
      beat++;
      return { step, last: round === mxBeats * 4 - 1 };
    });
  }

  // ================= 4. 탑노트 5도권 상태 =================
  const [ccRoot, setCcRoot] = useState<number>(5);
  const [ccIv, setCcIv] = useState<number>(2);
  const [ccStr, setCcStr] = useState<number>(5);
  const [ccNear, setCcNear] = useState<number>(8);
  const [ccIdx, setCcIdx] = useState<number>(0);
  const [ccHsel, setCcHsel] = useState<number>(0);
  const [ccHint, setCcHint] = useState<boolean>(true);
  const [ccTopSnd, setCcTopSnd] = useState<boolean>(true);
  const [ccSkip, setCcSkip] = useState<boolean>(true);
  const [ccBeats, setCcBeats] = useState<number>(4);

  const ccStepsList = useMemo(() => CT.circleSteps(ccRoot, ccIv), [ccRoot, ccIv]);
  const ccTopFret = useMemo(
    () => CT.topFret(ccStr, ccStepsList[0].topPc, ccNear),
    [ccStr, ccStepsList, ccNear]
  );
  const ccCurrentStep = ccStepsList[ccIdx];

  const ccHintsList = useMemo(() => {
    if (!ccHint || !ccCurrentStep.q) return [];
    const vs = GE.genVoicings(ccCurrentStep.root, ccCurrentStep.q, {
      lo: Math.max(1, ccTopFret - 4),
      hi: ccTopFret + 3,
      maxSpan: 4,
      minNotes: 3,
      maxNotes: 4,
      needGuide: 2,
      top: { s: ccStr, f: ccTopFret },
    });
    vs.sort((a: any, b: any) => b.score - a.score);
    const picked: any[] = [];
    const seen = new Set<string>();
    for (const v of vs) {
      const kind =
        v.notes.length === 3
          ? t('chords.toneThreeNotes')
          : v.notes.some((n: any) => n.cls === 'root')
          ? t('chords.toneIncludeRoot')
          : t('chords.toneOmitRoot');
      const key = kind + v.notes[0].s;
      if (seen.has(key)) continue;
      seen.add(key);
      picked.push({ v, kind });
      if (picked.length >= 3) break;
    }
    return picked;
  }, [ccHint, ccCurrentStep, ccTopFret, ccStr]);
  const ccHintShown = ccHintsList[ccHsel] ?? ccHintsList[0];

  function soundStep(index: number, when: number, dur = 1.2) {
    playInstrumentBass(ccStepsList[index].root, when, dur);
    if (ccTopSnd) audioEngine.pluck(CT.OPEN[ccStr] + ccTopFret, when + 0.01, dur);
  }

  function chooseStep(index: number) {
    pick(() => {
      setCcIdx(CT.pc(index));
      setCcHsel(0);
    });
    loop.audition((when) => soundStep(CT.pc(index), when));
  }

  function playCircle() {
    const skip = ccSkip && ccStepsList.some((step: any) => step.q);
    const playableFrom = (index: number) => {
      while (skip && !ccStepsList[index % 12].q) index++;
      return index % 12;
    };
    const first = playableFrom(ccIdx);
    let index = first;
    let beat = 0;
    loop.start(bpms.seconds('circle', 1), (when, seconds) => {
      if (beat === ccBeats) {
        beat = 0;
        index = playableFrom(index + 1);
      }
      audioEngine.click(when, beat === 0);
      if (beat === 0) {
        setCcIdx(index);
        setCcHsel(0);
        soundStep(index, when, seconds * ccBeats * 0.95);
      }
      beat++;
      return { step: index, last: beat === ccBeats && playableFrom(index + 1) === first };
    });
  }

  // ================= 5. 코드 재해석 상태 =================
  const [riFrets, setRiFrets] = useState<number[]>(() => [...REINT_PRESETS[0].frets]);
  const [riKeyboardPitches, setRiKeyboardPitches] = useState<number[]>([48, 52, 55, 59]);
  const [riInputPitch, setRiInputPitch] = useState(60);
  const [riPreset, setRiPreset] = useState<string>(DEFAULT_REINT_PRESET_ID);
  const [riPick, setRiPick] = useState<number | null>(0);
  const [riKey, setRiKey] = useState<number>(0);
  const [riShowQuiz, setRiShowQuiz] = useState(false);

  // 퀴즈 상태
  const [quizScore, setQuizScore] = useState<{ score: number; n: number }>({ score: 0, n: 0 });
  const [quizQuestion, setQuizQuestion] = useState<{
    notes: Array<{ s: number; f: number; pitch: number }>;
    text: string;
    opts: Array<{ label: string; ok: boolean }>;
    explain: string;
  } | null>(null);
  const [quizDone, setQuizDone] = useState<boolean>(false);
  const [quizFeedback, setQuizFeedback] = useState<{ text: string; good: boolean } | null>(null);

  const riNotes = useMemo(
    () => isKeyboard ? riKeyboardPitches.map((pitch, index) => ({ s: index, f: pitch, pitch })) :
      riFrets
        .map((f, s) => (f < 0 ? null : { s, f, pitch: CT.OPEN[s] + f }))
        .filter(Boolean) as Array<{ s: number; f: number; pitch: number }>,
    [riFrets, isKeyboard, riKeyboardPitches]
  );

  const riInterpretList = useMemo(() => CT.interpret(riNotes), [riNotes]);
  const riSelectedInterp = riPick != null ? riInterpretList[riPick] : null;

  const riDegNotes = useMemo(() => withDegrees(riNotes, riSelectedInterp?.degs), [riNotes, riSelectedInterp]);

  const riSwapPlan = useMemo(() => {
    if (riNotes.length < 3) return [];
    const roles = [
      { r: t('chords.reintMinorTwo'), root: CT.pc(riKey + 2), fams: ['min'] },
      { r: 'V', root: CT.pc(riKey + 7), fams: ['dom', 'sus'] },
      { r: 'I', root: riKey, fams: ['maj'] },
    ];
    return roles.map((ro) => {
      const it = riInterpretList.find((x: any) => ro.fams.includes(x.fam));
      if (!it) return { ro, none: true };
      const shift = CT.pc(ro.root - it.root);
      const delta = shift > 6 ? shift - 12 : shift;
      const tn = isKeyboard ? riNotes.map((note) => ({ ...note, f: note.f + delta, pitch: note.pitch + delta })) : CT.transposeShape(riNotes, it.root, ro.root);
      if (!tn) return { ro, none: true };
      const d = tn[0].f - riNotes[0].f;
      const name = CT.NAMES[ro.root] + it.name.slice(CT.NAMES[it.root].length);
      return { ro, it, notes: tn, name, d };
    });
  }, [riNotes, riKey, riInterpretList, isKeyboard]);
  const riNow = activeTab === 'reint' && loop.step != null ? Math.min(loop.step, 2) : -1;
  const riBlocked = riNotes.length < 3 ? t('chords.reintNeedNotes') : riInterpretList.length ? '' : t('chords.errNoReadableChord');

  function startNewQuiz() {
    const p = REINT_PRESETS[Math.floor(Math.random() * REINT_PRESETS.length)];
    const shift = Math.floor(Math.random() * 7) - 3;
    let notes = p.frets
      .map((f, s) => (f < 0 ? null : { s, f, pitch: CT.OPEN[s] + f }))
      .filter(Boolean) as Array<{ s: number; f: number; pitch: number }>;
    if (notes.every((n) => n.f + shift >= 1)) {
      notes = notes.map((n) => ({ s: n.s, f: n.f + shift, pitch: n.pitch + shift }));
    }
    const list = CT.interpret(notes);
    if (!list.length) return;
    const it = list[Math.floor(Math.random() * list.length)];
    let qObj: any;
    if (Math.random() < 0.5) {
      const valid = new Set(list.filter((x: any) => x.fam === it.fam).map((x: any) => x.root));
      const wrong = shuffle([...Array(12).keys()].filter((r) => !valid.has(r))).slice(0, 3);
      qObj = {
        notes,
        text: t('chords.quizQuestionOne', { family: FAM_LABEL_KEY[it.fam] ? t(FAM_LABEL_KEY[it.fam]) : it.famLabel }),
        opts: shuffle([it.root, ...wrong]).map((r) => ({
          label: CT.NAMES[r],
          ok: r === it.root,
        })),
        explain: `${it.name} · ${notes
          .map((n, k) => isKeyboard ? `${CT.NAMES[CT.pc(n.pitch)]}${Math.floor(n.pitch / 12) - 1}: ${it.degs[k]}` : t('chords.quizStringDegree', { str: 6 - n.s, deg: it.degs[k] }))
          .reverse()
          .join(', ')}`,
      };
    } else {
      const k = Math.floor(Math.random() * notes.length);
      qObj = {
        notes,
        text: t('chords.quizQuestionTwo', { name: it.name, deg: it.degs[k] }),
        opts: shuffle(
          notes.map((n, j) => ({
            label: isKeyboard ? `${CT.NAMES[CT.pc(n.pitch)]}${Math.floor(n.pitch / 12) - 1}` : t('chords.quizStringOnly', { str: 6 - n.s }),
            ok: j === k || it.degs[j] === it.degs[k],
          }))
        ),
        explain: notes
          .map((n, j) => isKeyboard ? `${CT.NAMES[CT.pc(n.pitch)]}${Math.floor(n.pitch / 12) - 1}: ${it.degs[j]}` : t('chords.quizStringDegree', { str: 6 - n.s, deg: it.degs[j] }))
          .reverse()
          .join(', '),
      };
    }
    setQuizQuestion(qObj);
    setQuizDone(false);
    setQuizFeedback(null);
  }

  useEffect(() => {
    startNewQuiz();
  }, [isKeyboard]);

  /** 찍은 음이 바뀌면 직접 찍기로 두고 첫 해석을 고른다 */
  function changeShape(change: () => void) {
    pick(() => {
      change();
      setRiPreset('custom');
      setRiPick(0);
    });
  }

  function playReint() {
    let beat = 0;
    loop.start(bpms.seconds('reint', 1), (when, seconds) => {
      const bar = Math.floor(beat / 4);
      const k = beat % 4;
      const p = riSwapPlan[Math.min(bar, 2)];
      audioEngine.click(when, k === 0);
      if (k === 0) playInstrumentBass(p.ro.root, when, seconds * 3.8);
      if (k % 2 === 0 && p.notes) playInstrumentChord(pitchesOf(p.notes), when + 0.01, seconds * 1.8);
      beat = (beat + 1) % 16;
      return { step: bar, last: beat === 0 };
    });
  }

  // ================= 6. 2-5-1 탐색 상태 =================
  type TfKind = 'major' | 'minor';
  const [tfKind, setTfKind] = useState<TfKind>('major');
  const [tfLo, setTfLo] = useState<number>(5);
  const [tfHi, setTfHi] = useState<number>(8);
  const [tfProot, setTfProot] = useState<number>(9);
  const [tfPtype, setTfPtype] = useState<'min' | 'maj'>('min');
  const [tfOutsideMax, setTfOutsideMax] = useState<number>(2);
  const [tfNeedGuide, setTfNeedGuide] = useState<number>(2);
  const [tfUsePent, setTfUsePent] = useState<boolean>(true);
  const [tfVariants, setTfVariants] = useState<boolean>(false);
  const [tfStatus, setTfStatus] = useState<string>('');
  /** 찾을 때 쓴 조건을 결과와 함께 둔다. 설정만 바꾼 동안 그림과 라벨이 어긋나지 않게 */
  const [tfFound, setTfFound] = useState<{ keyboard: boolean; kind: TfKind; lo: number; hi: number; keys: any[] }>(
    { keyboard: false, kind: 'major', lo: 5, hi: 8, keys: [] });
  const tfKeys = tfFound.keyboard === isKeyboard ? tfFound.keys : [];
  const [tfKey, setTfKey] = useState<number | null>(null);
  const [tfP, setTfP] = useState<number>(0);
  const [tfC, setTfC] = useState<number>(0);
  const tfTimer = useRef<number>();

  function runTfSearch(kind: TfKind = tfKind) {
    loop.reset();
    setTfStatus(t('chords.tfSearching'));
    window.clearTimeout(tfTimer.current);
    tfTimer.current = window.setTimeout(() => {
      const lo = tfLo;
      const hi = Math.max(lo, tfHi);
      let res: any[];
      if (isKeyboard) {
        const pent = GE.pentPcs(tfProot, tfPtype);
        const qualities = kind === 'major' ? [['m7', 'm9', 'm11'], ['7', '9', '13'], ['maj7', 'maj9', '6']]
          : [['m7b5'], ['7', '9', '13'], ['m7', 'm6', 'm9']];
        res = Array.from({ length: 12 }, (_, key) => {
          const paths = Array.from({ length: tfVariants ? 3 : 1 }, (_, variant) => {
            const chords = [2, 7, 0].map((interval, index) => {
              const root = CT.pc(key + interval);
              const q = qualities[index][variant % qualities[index].length];
              const notes = GE.CH[q].map((degree, slot) => {
                const pitch = 48 + root + GE.DEG[degree][0];
                return { s: slot, f: 0, pitch, deg: degree, cls: degree === 'R' ? 'root' : ['3', 'b3', '7', 'b7', 'bb7'].includes(degree) ? 'guide' : '' };
              });
              return { root, q, name: GE.chordName(root, q), notes,
                outside: notes.filter((note) => !pent.includes(CT.pc(note.pitch))).length,
                guide: notes.filter((note) => note.cls === 'guide').length };
            });
            return { chords };
          }).filter((path) => path.chords.every((chord) => chord.guide >= tfNeedGuide && (!tfUsePent || chord.outside <= tfOutsideMax)));
          return { key, paths };
        });
      } else res = GE.search251({
        kind,
        lo,
        hi,
        variants: tfVariants,
        perKey: 3,
        needGuide: tfNeedGuide,
        outsideMax: tfUsePent ? tfOutsideMax : 99,
        pent: tfUsePent ? { root: tfProot, type: tfPtype } : null,
      });
      const ok = res.filter((k: any) => k.paths.length);
      setTfStatus(isKeyboard ? t('chords.keyboardTfResults', { count: ok.length }) : t('chords.tfResultStatus', { lo, hi, count: ok.length }));
      setTfFound({ keyboard: isKeyboard, kind, lo, hi, keys: ok });
      setTfKey((key) => ok.some((k: any) => k.key === key) ? key : ok[0]?.key ?? null);
      setTfP(0);
      setTfC(0);
    }, 20);
  }

  useEffect(() => {
    if (activeTab === 'tf') runTfSearch();
    return () => window.clearTimeout(tfTimer.current);
  }, [activeTab, isKeyboard]);

  const tfPaths: any[] = tfKeys.find((k: any) => k.key === tfKey)?.paths ?? [];
  const tfPath = tfPaths[Math.min(tfP, tfPaths.length - 1)];
  const tfKindName = (kind: TfKind) => t(kind === 'major' ? 'guided.major' : 'guided.minor');

  function changeTfKind(kind: TfKind) {
    setTfKind(kind);
    runTfSearch(kind);
  }

  function chooseTfKey(key: number | null) {
    pick(() => {
      setTfKey(key);
      setTfP(0);
      setTfC(0);
    });
  }

  function chooseTfChord(key: number, path: number, index: number, notes: any[]) {
    pick(() => {
      setTfKey(key);
      setTfP(path);
      setTfC(index);
    });
    loop.audition((when) => playInstrumentChord(pitchesOf(notes), when, 1.5));
  }

  function playTf() {
    let index = 0;
    loop.start(() => TF_CHORD_SECONDS, (when) => {
      const step = index;
      const chord = tfPath.chords[step];
      playInstrumentBass(chord.root, when, 1.5);
      playInstrumentChord(pitchesOf(chord.notes), when, 1.5);
      setTfC(step);
      index = (step + 1) % tfPath.chords.length;
      return { step, last: index === 0 };
    });
  }

  // ================= 7. 더블 스탑 연습 상태 =================
  const [dsRoot, setDsRoot] = useState<number>(0);
  const [dsScale, setDsScale] = useState<string>('major');
  const [dsInterval, setDsInterval] = useState<DoubleStopIntervalId>('3rd');
  const [dsPair, setDsPair] = useState<[number, number]>([4, 5]);
  const [dsDir, setDsDir] = useState<Direction>('round');
  const [dsSel, setDsSel] = useState<number>(0);

  const dsTuning = CT.TUNING_BY[guitarTuning];
  const dsPairOptions = getDoubleStopPairs(dsTuning.open.length, dsInterval);

  // PR #41 리뷰 반영: 줄 수와 음정에 맞는 유효한 줄 쌍을 렌더 때 바로 구한다
  const effectiveDsPair = useMemo(
    () => getSafeDoubleStopPair(dsTuning.open.length, dsInterval, dsPair),
    [dsTuning.open.length, dsInterval, dsPair]
  );

  const dsStepsList = useMemo(() => CT.doubleStops({
    rootPc: dsRoot,
    scaleId: dsScale,
    interval: dsInterval,
    pair: effectiveDsPair,
    open: dsTuning.open,
    lo: 0,
    hi: dsTuning.frets,
  }), [dsRoot, dsScale, dsInterval, effectiveDsPair, dsTuning]);
  const dsOrder = useMemo(() => ordered(dsStepsList.map((_, index) => index), dsDir), [dsStepsList, dsDir]);
  const dsCurrent = dsStepsList[dsSel];

  const dsBoardNotes = useMemo<DiagramNote[]>(() => {
    const keyOf = (n: { s: number; f: number }) => `${n.s}:${n.f}`;
    const played = new Set(dsStepsList.flatMap((step) => step.notes.map(keyOf)));
    const now = new Set(dsCurrent?.notes.map(keyOf));
    return CT.scaleOnBoard(dsRoot, dsScale, dsTuning.open, 0, dsTuning.frets).map((n) => ({
      ...n,
      cls: n.isRoot ? 'root' : 'other',
      ctx: !played.has(keyOf(n)),
      now: now.has(keyOf(n)),
    }));
  }, [dsRoot, dsScale, dsTuning, dsStepsList, dsCurrent]);

  /** 더블 스탑의 값을 바꾸면 첫 단계부터 */
  const pickDs = (change: () => void) => pick(() => {
    change();
    setDsSel(0);
  });

  function soundDs(index: number, when: number, dur: number) {
    const { notes } = dsStepsList[index];
    audioEngine.doubleStop([notes[0].pitch, notes[1].pitch], when, dur, false);
  }

  function chooseDsStep(index: number) {
    if (index < 0) return;
    pick(() => setDsSel(index));
    loop.audition((when) => soundDs(index, when, 1.1));
  }

  function playDs() {
    let next = 0;
    let beat = 0;
    loop.start(bpms.seconds('ds', 1), (when, seconds) => {
      const step = next;
      soundDs(dsOrder[step], when, seconds * 0.95);
      audioEngine.click(when, beat++ % 4 === 0);
      setDsSel(dsOrder[step]);
      next = (step + 1) % dsOrder.length;
      return { step, last: next === 0 };
    });
  }

  // ================= 8. 진행 연주 · 설정 =================
  const [progSettings, setProgSettings] = useState(PROG_SETTINGS);
  usePracticeRun(loop.playing && (activeTab !== 'prog' || progSettings.loop));
  const [scShowLegend, setScShowLegend] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // 재생 중에 바뀐 줌·위치를 다음 음이 바로 쓰게 한다
  const latest = useRef({ scaleAt });
  useLayoutEffect(() => {
    latest.current = { scaleAt };
  });

  const activeTabLabel = t(CHORD_TABS.find((tab) => tab.id === activeTab)!.labelKey);
  const flip = scHand === 'left';
  const view = { flip, labelMode: scLabel };

  // ── 계기판·조작줄 공통 ──
  const cycle = (label: string, value: string, onClick: () => void, spoken = value) =>
    <Counter label={label} value={value} text ariaLabel={t('guided.cycleAria', { label, value: spoken })} onClick={onClick} />;
  const rootCounter = (root: number, change: (root: number) => void) =>
    <Counter label={t('guided.root')} value={CT.NAMES[root]} ariaLabel={t('guided.rootAria', { root: CT.NAMES[root] })}
      onClick={() => pick(() => change(CT.pc(root + 7)))} />;
  const bpmCounter = (id: BpmId, inputId: string) =>
    <BpmCounter id={inputId} value={bpms.values[id]} invalid={!validBpm(bpms.values[id])} errorId="all-bpm-error"
      onStep={(direction) => bpms.change(id, stepBpm(bpms.values[id], direction, INITIAL_BPM[id]))}
      onInput={(value) => { loop.stop(); bpms.change(id, value); }} />;
  const problem = (id?: BpmId, blocked = '') => {
    const bad = !!id && !validBpm(bpms.values[id]);
    const text = loop.problem || blocked;
    return <>
      {bad && <p id="all-bpm-error" className={guided.error} role="alert">{t('guided.bpmError', BPM_RANGE)}</p>}
      {text && <p className={guided.error} role="status">{text}</p>}
    </>;
  };
  const transport = ({ playId, bpm, label, count, total, blocked = false, play }: {
    playId: string; bpm?: BpmId; label: string; count?: number; total: number; blocked?: boolean; play: () => void;
  }) => <PracticeTransport playId={playId} laps={loop.laps} countLabel={label} count={count ?? (loop.step ?? 0) + 1} total={total}
    playing={loop.playing} disabled={blocked || !total || (!!bpm && !validBpm(bpms.values[bpm]))}
    onPlay={() => loop.playing ? loop.stop() : play()} />;

  /** 지판에 실제로 그린 음만 적는다 */
  function legend(notes: ReadonlyArray<DiagramNote>, other: string, more: Array<readonly [LegendKind, string]> = []) {
    if (isKeyboard) return <BoardLegend items={[['guide', t('guided.legendKey')], ['now', t('guided.legendNow')]]} />;
    const shown = new Set(notes.map((note) => note.cls));
    const items: Array<readonly [LegendKind, string]> = [['root', t('guided.legendRoot')]];
    if (shown.has('guide')) items.push(['guide', t('guided.legendGuide')]);
    if (shown.has('other')) items.push(['other', other]);
    return <BoardLegend items={[...items, ...more, ['now', t('guided.legendNow')]]} />;
  }
  const noteOptions = (value: string, id: string, label: string, onChange: (root: number) => void) =>
    <SelectRow id={id} label={label} value={value} options={NOTE_OPTIONS} onChange={(v) => pick(() => onChange(+v))} />;

  const scaleTab = () => {
    const scaleItem = CT.SCALES.findIndex((s) => s.id === scType);
    const moved = scBoardNotes.some((n) => n.moved);
    const cell = (deg: string, name: string) => scLabel === 'name' ? name : scLabel === 'deg' ? deg : '';
    return <AllPane wide={wide} problem={problem('scale')}
      counters={<Counters stacked={wide}>
        {cycle(t('guided.scale'), CT.SCALES[scaleItem].name.replace(/ \(.*\)$/, ''),
          () => pick(() => setScType(CT.SCALES[(scaleItem + 1) % CT.SCALES.length].id)), CT.SCALES[scaleItem].name)}
        {rootCounter(scCurrentKey.root, (root) => { setScRoot(root); setScCi(0); })}
        {bpmCounter('scale', 'sc-bpm')}
      </Counters>}
      figure={<>
        <BoardScroller id="sc-board" label={t('chords.fretboardKeyLabel', { name: scCurrentKey.name })}
          active={scNow ? `${scCi}:${loop.step}` : null} view={scale}>
          {isKeyboard
            ? <KeyboardDiagramSvg label={scCurrentKey.name} onNoteClick={(pitch) => loop.audition((when) => playInstrumentNote(pitch, when))}
              notes={scSeqNotes.slice(0, Math.ceil(scSeqNotes.length / 2) + 1).filter((n) => !scRootOnly || n.isRoot || scNow?.f === n.f)
                .map((n) => ({ pitch: n.pitch, text: cell(n.deg, n.name), now: scNow?.f === n.f }))} />
            : <NeckSvg open={scTuning.open} isBass={scTuning.kind === 'bass'} lo={scWinLo} hi={scWinHi} {...view}
              block={scActiveForm ? { lo: scActiveForm.lo, hi: scActiveForm.hi } : null}
              label={t('chords.fretboardKeyLabel', { name: scCurrentKey.name })} notes={scBoardNotes}
              onNoteClick={(pitch) => loop.audition((when) => playInstrumentNote(pitch, when))} />}
        </BoardScroller>
        {!isKeyboard && <div className={styles.zoom}>
          <label htmlFor="sc-zoom">{t('chords.zoom')}</label>
          <input id="sc-zoom" type="range" min="0" max={Math.max(0, scTuning.frets + 1 - 4)} value={scZoom} onChange={(e) => setScZoom(+e.target.value)} />
          <label htmlFor="sc-pos">{t('chords.position')}</label>
          <input id="sc-pos" type="range" min="0" max={Math.max(0, scTuning.frets + 1 - scWindowCount)} value={scWinLo}
            disabled={scTuning.frets + 1 - scWindowCount <= 0} onChange={(e) => setScPos(+e.target.value)} />
        </div>}
        {scShowLegend && legend(scBoardNotes, t('guided.legendScale'), [
          ...(scBoardNotes.some((n) => n.lowestRoot) ? [['start', t('guided.legendStart')] as const] : []),
          ...(scActiveForm ? [['block', t(scNpsOn ? 'chords.legendNpsForm' : 'chords.legendBlockForm')] as const] : []),
          ...(moved ? [['moved', t('chords.legendPrevChanged')] as const] : []),
        ])}
      </>}
      choices={!isKeyboard && <div className={styles.choices}>
        {scNpsOn
          ? <Chips id="sc-nps" label={t('chords.npsSelectLab')} value={scEffNps} onChange={(v) => pick(() => setScNps(v))}
            options={NPS_CHIPS.map((v) => ({ value: v, label: v ? t('chords.npsChip', { num: v }) : t('chords.cagedShapeFull'), data: { 'data-nps': v } }))} />
          : <Chips id="sc-block" label={t('chords.cagedBlockSelectLab')} value={scEffBlock} onChange={(v) => pick(() => setScBlock(v))}
            options={CAGED_BLOCK_CHIPS.map((b) => ({ value: b.v, label: t(b.labelKey), disabled: scIsCagedUnsupported && b.v > 0 }))} />}
        {!scNpsOn && scIsCagedUnsupported && <p id="sc-block-msg" className={styles.note}>{t('chords.cagedMinorNotice')}</p>}
        {scNpsForm && <p id="sc-nps-info" className={styles.note}>
          {t('chords.npsInfo', { num: scNpsForm.position, deg: scNpsForm.startDegree, note: scNpsForm.notes[0]?.name ?? '', lo: scNpsForm.lo, hi: scNpsForm.hi })}
          {scNpsForm.octave === 'high' ? ` · ${t('chords.npsHigh')}` : ''}
        </p>}
        {scNpsForm?.wide && <p id="sc-nps-wide" className={styles.note} role="note">
          <b>{t('chords.npsWideTitle')}</b>
          {t('chords.npsWideDetail', {
            spans: scNpsForm.wideStrings.map((ws) => {
              const row = scNpsForm.notes.filter((n) => n.s === ws);
              return t('chords.npsWideSpan', { string: scTuning.open.length - ws, from: row[0]?.f ?? '', to: row[row.length - 1]?.f ?? '' });
            }).join(' · '),
          })}
        </p>}
      </div>}
      transport={transport({ playId: 'sc-play', bpm: 'scale', label: t('guided.note'), total: scSeqNotes.length, play: playScale })}
      extra={scMode === 'circle' && <div id="sc-circle" className={styles.wheelBlock}>
        <WheelRow id="sc-wheel" prevId="sc-prev" nextId="sc-nextb" onMove={(direction) => moveScaleKey(scCi + direction)}>
          <ScaleWheelSvg keys={scCircleList} idx={scCi} dir={scDir} onSelectKey={moveScaleKey} />
        </WheelRow>
        <p id="sc-change" className={styles.note}>
          {scCi === 0
            ? <><b>{scCurrentKey.rootName}</b>{t('chords.scCircleIntroPost')}</>
            : <>{scCircleList[scCi - 1].rootName} → <b>{scCurrentKey.rootName}</b> {t('chords.scChangedNotes')}:{' '}
              {scCurrentKey.added?.length ? scCurrentKey.added.join(', ') : t('chords.none')}</>}
        </p>
        <p id="sc-next" className={styles.note}>{t('chords.nextPrefix')}: {scCircleList[(scCi + 1) % 12].name}</p>
      </div>}
    />;
  };

  const toneTab = () => {
    const notes = tone.notes.map((n) => ({ ...n, now: n === toneNow }));
    return <AllPane wide={wide} problem={problem('tone')}
      counters={<Counters stacked={wide}>
        {cycle(t('chords.quality'), CT.QBY[toneQ].name, () => pick(() => setToneQ(CT.ARP_Q[(CT.ARP_Q.indexOf(toneQ) + 1) % CT.ARP_Q.length])))}
        {rootCounter(toneRoot, setToneRoot)}
        {bpmCounter('tone', 'tone-bpm')}
      </Counters>}
      figure={<>
        <BoardScroller id="tone-board" label={t('chords.fretboardKeyLabel', { name: toneName })} active={toneNow ? `${toneQ}:${loop.step}` : null} view={tone}>
          {isKeyboard
            ? <KeyboardDiagramSvg notes={notes.map((n) => ({ pitch: n.pitch, text: n.deg, now: n.now }))} labelMode={scLabel} label={toneName}
              onNoteClick={(pitch) => loop.audition((when) => playInstrumentNote(pitch, when))} />
            : <NeckSvg open={scTuning.open} isBass={scTuning.kind === 'bass'} lo={0} hi={Math.min(scTuning.frets, Math.max(15, ...tone.notes.map((n) => n.f + 1)))}
              {...view} notes={notes} label={t('chords.fretboardKeyLabel', { name: toneName })}
              onNoteClick={(pitch) => loop.audition((when) => playInstrumentNote(pitch, when))} />}
        </BoardScroller>
        {legend(notes, t('guided.legendFifth'))}
      </>}
      choices={<Chips id="tone-start" label={t('chords.toneStartPatternLab')} value={toneStart} onChange={(v) => pick(() => setToneStart(v))}
        options={START_PAT.map((p) => ({ value: p.v, label: t(p.labelKey) }))} />}
      transport={transport({ playId: 'tone-play', bpm: 'tone', label: t('guided.note'), total: tone.order.length, play: playTone })}
    />;
  };

  const matrixTab = () => {
    const drop = CT.DROPS.findIndex((d) => d.id === mxDrop);
    const sounding = loop.step != null;
    return <AllPane wide={wide} problem={problem('matrix', mxPlayable ? '' : t('chords.matrixImpossible'))}
      counters={<Counters stacked={wide}>
        {cycle(t('chords.drop'), CT.DROPS[drop].name, () => pick(() => setMxDrop(CT.DROPS[(drop + 1) % CT.DROPS.length].id)))}
        {rootCounter(mxRoot, setMxRoot)}
        {bpmCounter('matrix', 'mx-bpm')}
      </Counters>}
      figure={<div id="mx-strip" className={styles.forms}>
        {INVERSIONS.map((inversion) => {
          const { notes } = mxForms[inversion];
          return <DiagramCard key={inversion} title={t(INV_SHORT_KEYS[inversion])} selected={inversion === mxInv} data-inv={inversion}
            note={notes.length ? fretText(notes) : t('chords.matrixImpossible')} data-align-group="mxForms:top,height@1000"
            onClick={() => {
              pick(() => setMxInv(inversion));
              if (notes.length) loop.audition((when) => playInstrumentChord(pitchesOf(notes), when));
            }}>
            {notes.length > 0 && <ChordBoxSvg notes={lit(notes, sounding && inversion === mxInv)} {...view} label={`${mxName} ${t(INV_NAME_KEYS[inversion])}`} />}
          </DiagramCard>;
        })}
      </div>}
      choices={<Chips id="mx-q" label={t('chords.quality')} value={mxQ} onChange={(v) => pick(() => setMxQ(v))}
        options={CT.Q4.map((q) => ({ value: q.id, label: q.name }))} />}
      transport={transport({ playId: 'mx-play', bpm: 'matrix', label: t('chords.inversion'), total: 4, blocked: !mxPlayable, play: playMatrix })}
      extra={mxForm.notes.length > 0 && <>
        <h2 id="mx-btitle" className={styles.h3}>{mxName} · {t(INV_NAME_KEYS[mxInv])}</h2>
        <BoardScroller id="mx-board" label={t('chords.matrixFretboardLabel', { chord: mxName })} active={null} view={mxForm}>
          <ChordNeckSvg press={lit(mxForm.notes, sounding)} ctx={buildCtxNotes(mxRoot, q4Tones(mxQ))} {...view}
            label={t('chords.matrixFretboardLabel', { chord: mxName })} />
        </BoardScroller>
        {legend(mxForm.notes, t('guided.legendChord'))}
      </>}
    />;
  };

  const circleTab = () => {
    const top = CC_TOP_OPTIONS.findIndex((option) => option.value === String(ccIv));
    const stepName = (step: any) => step.q ? step.name : `${CT.NAMES[step.root]}7`;
    const press: DiagramNote[] = ccHintShown ? geNotesToDiagram(ccHintShown.v)
      : [{ s: ccStr, f: ccTopFret, deg: ccCurrentStep.deg.replace(/ .*/, ''), cls: noteClass(ccCurrentStep.topPc, ccCurrentStep.root) }];
    const label = t('chords.circleFretboardLabel', { name: stepName(ccCurrentStep) });
    return <AllPane wide={wide} problem={problem('circle')}
      counters={<Counters stacked={wide}>
        {cycle(t('chords.topNote'), CC_TOP_OPTIONS[top].label.replace(/ .*/, ''),
          () => pick(() => { setCcIv(+CC_TOP_OPTIONS[(top + 1) % CC_TOP_OPTIONS.length].value); setCcIdx(0); setCcHsel(0); }), CC_TOP_OPTIONS[top].label)}
        {rootCounter(ccRoot, (root) => { setCcRoot(root); setCcIdx(0); setCcHsel(0); })}
        {bpmCounter('circle', 'cc-bpm')}
      </Counters>}
      figure={<WheelRow id="cc-wheel" prevId="cc-prev" nextId="cc-nextb" onMove={(direction) => chooseStep(ccIdx + direction)}>
        <CircleWheelSvg steps={ccStepsList} idx={ccIdx} onSelectStep={chooseStep} />
      </WheelRow>}
      transport={transport({ playId: 'cc-play', bpm: 'circle', label: t('chords.rootCount'), count: ccIdx + 1, total: 12, play: playCircle })}
      extra={<>
        <h2 id="cc-name" className={styles.h3}>{stepName(ccCurrentStep)}</h2>
        <p id="cc-where" className={styles.note}>
          {CT.NAMES[ccCurrentStep.topPc]} ({ccCurrentStep.deg}) · {t('chords.circleTopFretFixed', { str: t('chords.stringNum', { n: 6 - ccStr }), fret: ccTopFret })}
        </p>
        {ccHintsList.length > 0 && <div id="cc-hints" className={styles.cards}>
          {ccHintsList.map((h, i) => (
            <DiagramCard key={i} title={h.kind} note={GE.fretStr(h.v)} selected={h === ccHintShown} onClick={() => {
              pick(() => setCcHsel(i));
              loop.audition((when) => playInstrumentChord(pitchesOf(h.v.notes), when));
            }}><ChordBoxSvg notes={geNotesToDiagram(h.v)} {...view} label={h.v.name} /></DiagramCard>
          ))}
        </div>}
        <BoardScroller id="cc-board" label={label} active={null} view={`${ccIdx}:${ccHsel}:${ccIv}:${ccRoot}:${ccStr}:${ccNear}`}>
          <ChordNeckSvg press={lit(press, loop.step != null)} ctx={ccCurrentStep.q ? buildCtxNotes(ccCurrentStep.root, geTones(ccCurrentStep.q)) : []} {...view} label={label} />
        </BoardScroller>
        {legend(press, t('guided.legendChord'))}
        <div id="cc-strip" className={styles.stepstrip}>
          {ccStepsList.map((s: any, i: number) => (
            <button key={i} type="button" className={styles.ccStep} aria-pressed={i === ccIdx} data-bad={!s.q || undefined} onClick={() => chooseStep(i)}>
              <b>{stepName(s)}</b>
              <span>{s.deg}</span>
            </button>
          ))}
        </div>
        <details id="cc-all">
          <summary>{t('chords.allDominantsSummary')}</summary>
          <div id="cc-alllist" />
        </details>
      </>}
    />;
  };

  const reintTab = () => {
    const press = (pitch: number) => loop.audition((when) => playInstrumentNote(pitch, when, 0.8));
    const pressCell = (s: number, f: number) => {
      const next = riFrets[s] === f ? -1 : f;
      changeShape(() => setRiFrets(riFrets.map((old, index) => index === s ? next : old)));
      if (next >= 0) press(CT.OPEN[s] + f);
    };
    return <AllPane wide={wide} problem={problem('reint', riBlocked)}
      counters={<Counters stacked={wide}>
        <Counter label={t('chords.reading')} value={riSelectedInterp?.name ?? '–'} text />
        <Counter label={t('chords.reintKey')} value={CT.NAMES[riKey]} ariaLabel={t('guided.cycleAria', { label: t('chords.reintKey'), value: CT.NAMES[riKey] })}
          onClick={() => pick(() => setRiKey(CT.pc(riKey + 7)))} />
      </Counters>}
      figure={<>
        <BoardScroller id="ri-board" label={t('chords.reintInputLabel')} active={null} view={riPreset}>
          {isKeyboard
            ? <KeyboardDiagramSvg notes={riNotes.map((note, index) => ({ pitch: note.pitch, text: riSelectedInterp?.degs[index], hand: index === 0 ? 'lh' : 'rh' }))} split handLegend={false} labelMode={scLabel} label={t('chords.reintInputLabel')} />
            : <NeckSvg lo={0} hi={15} {...view} notes={riDegNotes} label={t('chords.reintInputLabel')} onCellClick={pressCell} />}
        </BoardScroller>
        {isKeyboard && <BoardLegend items={[['root', 'LH'], ['guide', 'RH']]} />}
        {isKeyboard && <div className={styles.row}>
          <label id="ri-keyboard-note-lab" htmlFor="ri-keyboard-note">{t('chords.keyboardNote')}</label>
          <AppSelect id="ri-keyboard-note" className={styles.noteSelect} value={String(riInputPitch)} ariaLabelledBy="ri-keyboard-note-lab"
            options={RI_KEYBOARD_NOTE_OPTIONS} onChange={(v) => setRiInputPitch(+v)} />
          <button id="ri-keyboard-toggle" type="button" className={controls.ghost} aria-pressed={riKeyboardPitches.includes(riInputPitch)} onClick={() => {
            changeShape(() => setRiKeyboardPitches((pitches) => pitches.includes(riInputPitch)
              ? pitches.filter((pitch) => pitch !== riInputPitch) : [...pitches, riInputPitch].sort((a, b) => a - b)));
            press(riInputPitch);
          }}>{t('chords.keyboardToggleNote')}</button>
        </div>}
        <div className={styles.row}>
          <button id="ri-hear" type="button" className={controls.ghost} disabled={!riNotes.length}
            onClick={() => { loop.stop(); loop.audition((when) => playInstrumentChord(pitchesOf(riNotes), when)); }}>{t('chords.listen')}</button>
          <button id="ri-clear" type="button" className={controls.ghost} disabled={!riNotes.length}
            onClick={() => changeShape(() => { setRiFrets([-1, -1, -1, -1, -1, -1]); setRiKeyboardPitches([]); })}>{t('chords.clear')}</button>
        </div>
      </>}
      choices={<div className={styles.choices}>
        {riInterpretList.length > 0 && <Chips id="ri-list" label={t('chords.reading')} value={riPick}
          options={riInterpretList.map((interp: any, i: number) => ({ value: i, label: `${interp.name} · ${ROLE_KEY[interp.role] ? t(ROLE_KEY[interp.role]) : interp.role}` }))}
          onChange={(i) => {
            pick(() => setRiPick(i));
            loop.audition((when) => {
              playInstrumentBass(riInterpretList[i].root, when, 2);
              playInstrumentChord(pitchesOf(riNotes), when + 0.05, 2);
            });
          }} />}
        <Chips id="ri-presets" label={t('chords.preset')} value={riPreset}
          options={[
            ...REINT_PRESETS.map((p) => ({ value: p.id, label: p.labelKey ? t(p.labelKey) : p.label, title: isKeyboard ? undefined : t(p.hintKey) })),
            { value: 'custom', label: t('chords.btnManualPick') },
          ]}
          onChange={(id) => pick(() => {
            setRiPreset(id);
            const preset = REINT_PRESETS.find((p) => p.id === id);
            if (!preset) return;
            setRiFrets([...preset.frets]);
            setRiKeyboardPitches(preset.frets.flatMap((f, index) => f < 0 ? [] : [CT.OPEN[index] + f]));
            setRiPick(0);
          })} />
      </div>}
      transport={transport({ playId: 'ri-play', bpm: 'reint', label: t('guided.chord'), total: 4, blocked: !!riBlocked, play: playReint })}
      extra={<>
        <div id="ri-shape" className={styles.shape}>
          {riNotes.length
            ? <>
              {isKeyboard ? <KeyboardDiagramSvg notes={riNotes} labelMode={scLabel} label={t('chords.currentShapeLabel')} />
                : <ChordBoxSvg notes={riDegNotes} {...view} label={t('chords.currentShapeLabel')} />}
              <b>{isKeyboard ? riNotes.map((note) => octaveName(note.pitch)).join(' · ') : fretText(riNotes)}</b>
            </>
            : <p className={styles.note}>{t('chords.reintEmptyPrompt')}</p>}
        </div>
        <h2 className={styles.h3}>{t('chords.reintTwoFiveOneTitle')}</h2>
        <div id="ri-swap" className={isKeyboard ? styles.keyboardCards : styles.cards}>
          {riSwapPlan.map((p, i) => {
            const name = `${p.ro.r} ${p.name ?? ''}`;
            if (!p.notes) return <DiagramCard key={i} title={name} disabled>{t('chords.shapeImpossible')}</DiagramCard>;
            const notes = lit(withDegrees(p.notes as typeof riNotes, p.it.degs), i === riNow);
            return <DiagramCard key={i} title={name} selected={i === riNow} data-align-group="reintSequence:top,height@768"
              note={isKeyboard ? notes.map((note) => octaveName(note.pitch)).join(' · ') : fretText(notes)}
              onClick={() => { loop.stop(); loop.audition((when) => playInstrumentChord(pitchesOf(notes), when)); }}>
              {isKeyboard ? <KeyboardDiagramSvg notes={notes.map((note) => ({ ...note, text: note.deg }))} labelMode={scLabel} label={name} /> : <ChordBoxSvg notes={notes} {...view} label={name} />}
            </DiagramCard>;
          })}
        </div>
        {riShowQuiz && quizQuestion && <section className={styles.quiz}>
          <h2 className={styles.h3}>{t('chords.quizTitle')}</h2>
          <div id="qz-box" className={styles.shape}>
            {isKeyboard ? <KeyboardDiagramSvg notes={quizQuestion.notes} label={t('chords.quizShapeLabel')} /> : <ChordBoxSvg notes={quizQuestion.notes} flip={flip} label={t('chords.quizShapeLabel')} />}
          </div>
          <p id="qz-score" className={styles.note}>{quizScore.n ? `${quizScore.score} / ${quizScore.n}` : t('chords.noSolvedQuiz')}</p>
          <p id="qz-text" className={styles.lead}>{quizQuestion.text}</p>
          <div id="qz-opts" className={controls.chips}>
            {quizQuestion.opts.map((o, i) => (
              <button key={i} type="button" className={controls.chip} disabled={quizDone} onClick={() => {
                setQuizDone(true);
                setQuizScore((prev) => ({ score: prev.score + (o.ok ? 1 : 0), n: prev.n + 1 }));
                setQuizFeedback({ text: t(o.ok ? 'chords.quizCorrect' : 'chords.quizIncorrect') + quizQuestion.explain, good: o.ok });
              }}>{o.label}</button>
            ))}
          </div>
          {quizFeedback && <p id="qz-fb" className={styles.note} role="status">{quizFeedback.text}</p>}
          <div className={styles.row}>
            <button id="qz-hear" type="button" className={controls.ghost}
              onClick={() => { loop.stop(); loop.audition((when) => playInstrumentChord(pitchesOf(quizQuestion.notes), when)); }}>{t('chords.btnListenSound')}</button>
            <button id="qz-next" type="button" className={controls.ghost} onClick={startNewQuiz}>{t('chords.btnNextQuiz')}</button>
          </div>
        </section>}
      </>}
    />;
  };

  const tfTab = () => {
    const chord = tfPath?.chords[tfC];
    const notes: any[] = chord ? isKeyboard ? toneClass(chord.notes, chord.root) : geNotesToDiagram(chord) : [];
    const next = nextFifth(tfKey, tfKeys.map((k: any) => k.key));
    const shownKey = tfKey == null || !tfPath ? '–' : CT.NAMES[tfKey];
    return <AllPane wide={wide} problem={problem()}
      entry={<div className={styles.row}>
        <div id="a-kind" className={styles.selector} role="group" aria-label={t('chords.tfProgKindLabel')}>
          {(['major', 'minor'] as const).map((kind) => (
            <button key={kind} type="button" aria-pressed={tfKind === kind} onClick={() => { if (kind !== tfKind) changeTfKind(kind); }}>{tfKindName(kind)}</button>
          ))}
        </div>
        <button id="a-go" type="button" className={controls.ghost} onClick={() => runTfSearch()}>{t('chords.search')}</button>
        <span id="a-status" className={styles.note} role="status">{tfStatus}</span>
      </div>}
      counters={<Counters stacked={wide}>
        {cycle(t('guided.tonality'), tfKindName(tfKind), () => changeTfKind(tfKind === 'major' ? 'minor' : 'major'))}
        {next == null || !tfPath ? <Counter label={t('chords.key')} value="–" /> : <Counter label={t('chords.key')} value={shownKey}
          ariaLabel={t('guided.cycleAria', { label: t('chords.key'), value: shownKey })} onClick={() => chooseTfKey(next)} />}
        <Counter label={t('chords.pathCount')} value={String(tfPaths.length)} />
      </Counters>}
      figure={chord && <div id="a-view" className={styles.choices}>
        <ChordBar id="a-vchips" current={tfC} items={tfPath.chords.map((c: any, i: number) => ({ key: i, label: c.name, sub: ROMAN[tfFound.kind][i] }))}
          onPick={(i) => chooseTfChord(tfKey!, tfP, i, tfPath.chords[i].notes)} />
        <BoardScroller id="a-board" label={t('chords.tfFretboardLabel')} active={null} view={chord}>
          {isKeyboard
            ? <KeyboardDiagramSvg notes={lit(notes, loop.step != null).map((note) => ({ pitch: note.pitch, text: note.deg, now: note.now }))} labelMode={scLabel} label={t('chords.tfFretboardLabel')} />
            : <ChordNeckSvg press={lit(notes, loop.step != null)} ctx={buildCtxNotes(chord.root, geTones(chord.q))} {...view}
              block={{ lo: tfFound.lo, hi: tfFound.hi }} label={t('chords.tfFretboardLabel')} />}
        </BoardScroller>
        {legend(notes, t('guided.legendChord'))}
      </div>}
      choices={tfPaths.length > 0 && <Chips id="a-paths" label={t('chords.resultPaths')} value={Math.min(tfP, tfPaths.length - 1)}
        options={tfPaths.map((_, i) => ({ value: i, label: t('chords.pathNum', { n: i + 1 }) }))}
        onChange={(i) => pick(() => { setTfP(i); setTfC(0); })} />}
      transport={transport({ playId: 'a-vplay', label: t('guided.chord'), count: tfC + 1, total: tfPath?.chords.length ?? 0, play: playTf })}
      extra={tfKeys.length > 0 && <div id="a-out-list" className={styles.results}>
        {tfKeys.map((k: any) => (
          <article key={k.key}>
            <h2 className={styles.h3}>{CT.NAMES[k.key]} {tfKindName(tfFound.kind)} {t('chords.tfProgTitle')}</h2>
            <div className={isKeyboard ? styles.keyboardCards : styles.cards}>
              {k.paths[0].chords.map((c: any, ci: number) => (
                <DiagramCard key={ci} data-align-group={`tf-${k.key}:top,height`} title={c.name} selected={tfKey === k.key && tfP === 0 && tfC === ci}
                  note={isKeyboard ? c.notes.map((note: any) => CT.NAMES[CT.pc(note.pitch)]).join(' · ') : GE.fretStr(c)}
                  onClick={() => chooseTfChord(k.key, 0, ci, c.notes)}>
                  {isKeyboard ? <KeyboardDiagramSvg notes={c.notes} labelMode={scLabel} label={c.name} /> : <ChordBoxSvg notes={geNotesToDiagram(c)} {...view} label={c.name} />}
                </DiagramCard>
              ))}
            </div>
          </article>
        ))}
      </div>}
    />;
  };

  const dsTab = () => {
    const scaleItem = DOUBLE_STOP_SCALES.findIndex((s) => s.id === dsScale);
    const strings = dsTuning.open.length;
    return <AllPane wide={wide} problem={problem('ds', dsStepsList.length ? '' : t('guided.empty'))}
      counters={<Counters stacked={wide}>
        {cycle(t('guided.scale'), DOUBLE_STOP_SCALES[scaleItem].name.replace(/ \(.*\)$/, ''),
          () => pickDs(() => setDsScale(DOUBLE_STOP_SCALES[(scaleItem + 1) % DOUBLE_STOP_SCALES.length].id)), DOUBLE_STOP_SCALES[scaleItem].name)}
        {rootCounter(dsRoot, (root) => { setDsRoot(root); setDsSel(0); })}
        {bpmCounter('ds', 'ds-bpm')}
      </Counters>}
      figure={<>
        <BoardScroller id="ds-board" label={t('chords.dsFretboardLabel')} active={`${dsSel}`} view={dsStepsList}>
          <NeckSvg open={dsTuning.open} lo={0} hi={dsTuning.frets} {...view} label={t('chords.dsFretboardLabel')} notes={dsBoardNotes}
            onNoteClick={(_, note) => chooseDsStep(dsStepsList.findIndex((step) => step.notes.some((n) => n.s === note.s && n.f === note.f)))} />
        </BoardScroller>
        {legend(dsBoardNotes, t('guided.legendPair'))}
      </>}
      choices={<div className={styles.choices}>
        <Chips id="ds-interval" label={t('chords.dsIntervalLab')} value={dsInterval}
          options={CT.DOUBLE_STOP_INTERVALS.map((iv) => ({ value: iv.id, label: t(DS_NAME_KEY[iv.id]) }))}
          onChange={(id) => pickDs(() => {
            setDsInterval(id);
            setDsPair(getSafeDoubleStopPair(strings, id, dsPair));
          })} />
        <p id="ds-title" className={styles.note}>{t('chords.stringPairLabel', { high: strings - effectiveDsPair[1], low: strings - effectiveDsPair[0] })}</p>
      </div>}
      transport={transport({ playId: 'ds-play', bpm: 'ds', label: t('guided.note'), total: dsOrder.length, play: playDs })}
      extra={<div id="ds-steps" className={styles.strip}>
        {dsStepsList.map((step, index) => {
          const [low, high] = step.notes;
          return <DiagramCard key={step.step} title={step.label} selected={index === dsSel} onClick={() => chooseDsStep(index)}
            note={`${strings - low.s}·${low.f}f + ${strings - high.s}·${high.f}f`}>
            <span>{low.deg}+{high.deg}</span>
          </DiagramCard>;
        })}
      </div>}
    />;
  };

  const settings = () => <>
    <section className={guided.settingsSection}>
      <h3>{t('chords.settingsShared')}</h3>
      {!isKeyboard && <div className={guided.field}>
        <label id="instrument-tuning-lab" htmlFor="instrument-tuning">{t('chords.instrumentTuning')}</label>
        <AppSelect id="instrument-tuning" className={styles.tuningSelect} value={selectedTuning} ariaLabelledBy="instrument-tuning-lab"
          options={availableTunings.map((tuning) => ({ value: tuning.id, label: t(TUNING_NAME_KEY[tuning.id]) }))} onChange={(v) => changeTuning(v as TuningId)} />
      </div>}
      <ChipsRow id="sc-label" label={t('chords.noteLabelLab')} value={scLabel} onChange={setScLabel} options={[
        { value: 'deg', label: t('chords.labelDegree') }, { value: 'name', label: t('chords.labelNoteName') }, { value: 'none', label: t('chords.none') },
      ]} />
      {!isKeyboard && <ChipsRow id="sc-hand" label={t('chords.handednessLab')} value={scHand} onChange={setScHand}
        options={[{ value: 'right', label: t('chords.rightHand') }, { value: 'left', label: t('chords.leftHand') }]} />}
    </section>
    <section className={guided.settingsSection}>
      <h3>{t('chords.settingsTab')} · {activeTabLabel}</h3>
      {tabSettings[activeTab]()}
    </section>
  </>;

  const directionOptions = DIRECTIONS.map((d) => ({ value: d.value, label: t(d.labelKey) }));
  const tabSettings: Record<ChordTabId, () => React.ReactNode> = {
    scale: () => <>
      <SelectRow id="sc-type" label={t('chords.scaleTypeLabel')} value={scType} options={SCALE_OPTIONS} onChange={(v) => pick(() => setScType(v))} />
      {noteOptions(String(scRoot), 'sc-root', t(scMode === 'circle' ? 'chords.startRootLabel' : 'chords.rootNoteLabel'), (root) => { setScRoot(root); setScCi(0); })}
      <ChipsRow id="sc-mode" label={t('chords.practiceModeLab')} value={scMode} onChange={(v) => pick(() => { setScMode(v); setScCi(0); })}
        options={[{ value: 'simple', label: t('chords.modeSimpleScale') }, { value: 'circle', label: t('chords.modeCircleCycle') }]} />
      {scMode === 'circle' && <>
        <ChipsRow id="sc-dir" label={t('chords.cycleDirectionLab')} value={scDir} onChange={(v) => pick(() => { setScDir(v); setScCi(0); })}
          options={[{ value: 1, label: t('chords.fifthUp') }, { value: -1, label: t('chords.fourthUp') }]} />
        <SelectRow id="sc-bars" label={t('chords.barsPerKeyLabel')} value={String(scBars)} onChange={(v) => pick(() => setScBars(+v))} options={[
          { value: '0', label: t('chords.scaleOneCycle') },
          { value: '1', label: t('chords.barsOne') },
          { value: '2', label: t('chords.barsTwo') },
          { value: '4', label: t('chords.barsFour') },
        ]} />
      </>}
      <ChipsRow id="sc-range" label={t('chords.playRangeLab')} value={scRange} onChange={(v) => pick(() => setScRange(v))}
        options={[{ value: 'oct', label: t('chords.rangeOneOctave') }, { value: 'pos', label: t('chords.rangeVisibleAll') }]} />
      <CheckRow id="sc-rootonly" label={t('chords.rootOnlyMem')} checked={scRootOnly} onChange={setScRootOnly} />
      <CheckRow id="sc-show-legend" label={t('chords.showLegend')} checked={scShowLegend} onChange={setScShowLegend} />
    </>,
    tone: () => <>
      {noteOptions(String(toneRoot), 'tone-root', t('chords.rootNoteLabel'), setToneRoot)}
      {!isKeyboard && <StepRow id="tone-near" label={t('chords.startFretNearLabel')} min={1} max={12} value={toneNear} onChange={(v) => pick(() => setToneNear(v))} />}
      <ChipsRow id="tone-dir" label={t('chords.direction')} value={toneDir} options={directionOptions} onChange={(v) => pick(() => setToneDir(v))} />
      <CheckRow id="tone-auto" label={t('chords.toneAutoCycle')} checked={toneAuto} onChange={(v) => pick(() => setToneAuto(v))} />
    </>,
    matrix: () => <>
      <SelectRow id="mx-drop" label={t('chords.dropTypeLab')} value={mxDrop} options={CT.DROPS.map((d) => ({ value: d.id, label: d.name }))} onChange={(v) => pick(() => setMxDrop(v))} />
      {noteOptions(String(mxRoot), 'mx-root', t('chords.rootNoteLabel'), setMxRoot)}
      <StepRow id="mx-span" label={t('chords.handSpanFretLabel')} min={3} max={6} value={mxSpan} onChange={(v) => pick(() => setMxSpan(v))} />
      <StepRow id="mx-beats" label={t('chords.beatsPerChordLabel')} min={1} max={8} value={mxBeats} onChange={(v) => pick(() => setMxBeats(v))} />
      <ChipsRow id="mx-set" label={t('chords.stringComboLab')} value={mxForm.setKey} onChange={(v) => pick(() => setMxSetKey(v))}
        options={mxForm.sets.map((s) => ({ value: s.set.join(','), label: t('chords.stringNum', { n: s.label }) }))} />
      <ChipsRow id="mx-place" label={t('chords.positionSelectLab')} value={mxForm.place} onChange={(i) => pick(() => setMxNear(lowestFret(mxForm.placements[i])))}
        options={mxForm.placements.map((p, i) => ({ value: i, label: t('chords.fretNearCount', { n: lowestFret(p) }) }))} />
      <CheckRow id="mx-auto" label={t('chords.toneAutoCycle')} checked={mxAuto} onChange={(v) => pick(() => setMxAuto(v))} />
    </>,
    circle: () => <>
      <SelectRow id="cc-top" label={t('chords.topNoteIntervalLabel')} value={String(ccIv)} options={CC_TOP_OPTIONS} onChange={(v) => pick(() => { setCcIv(+v); setCcIdx(0); setCcHsel(0); })} />
      {noteOptions(String(ccRoot), 'cc-root', t('chords.startRootLabel'), (root) => { setCcRoot(root); setCcIdx(0); setCcHsel(0); })}
      <SelectRow id="cc-str" label={t('chords.topNoteStringLabel')} value={String(ccStr)} onChange={(v) => pick(() => { setCcStr(+v); setCcHsel(0); })}
        options={[5, 4, 3, 2, 1, 0].map((s) => ({ value: String(s), label: t('chords.stringNum', { n: 6 - s }) }))} />
      <StepRow id="cc-near" label={t('chords.nearFretLabel')} min={1} max={17} value={ccNear} onChange={(v) => pick(() => { setCcNear(v); setCcHsel(0); })} />
      <StepRow id="cc-beats" label={t('chords.beatsPerChordLabel')} min={1} max={8} value={ccBeats} onChange={(v) => pick(() => setCcBeats(v))} />
      <CheckRow id="cc-hint" label={t('chords.showRecomHint')} checked={ccHint} onChange={setCcHint} />
      <CheckRow id="cc-topsnd" label={t('chords.soundTopNote')} checked={ccTopSnd} onChange={setCcTopSnd} />
      <CheckRow id="cc-skip" label={t('chords.skipDissonant')} checked={ccSkip} onChange={setCcSkip} />
    </>,
    reint: () => <>
      {noteOptions(String(riKey), 'ri-key', t('chords.reintKey'), setRiKey)}
      <StepRow id="ri-bpm" label="BPM" min={BPM_RANGE.min} max={BPM_RANGE.max} step={BPM_RANGE.step} value={Number(bpms.values.reint)} onChange={(v) => bpms.change('reint', String(v))} />
      <CheckRow id="ri-show-quiz" label={t('chords.showQuiz')} checked={riShowQuiz} onChange={setRiShowQuiz} />
    </>,
    tf: () => <>
      {tfKeys.length > 0 && tfKey != null && <SelectRow id="a-key" label={t('chords.key')} value={String(tfKey)} onChange={(v) => chooseTfKey(+v)}
        options={tfKeys.map((k: any) => ({ value: String(k.key), label: CT.NAMES[k.key] }))} />}
      {!isKeyboard && <>
        <StepRow id="a-lo" label={t('chords.fretStartLabel')} min={0} max={15} value={tfLo} onChange={setTfLo} />
        <StepRow id="a-hi" label={t('chords.fretEndLabel')} min={3} max={20} value={tfHi} onChange={setTfHi} />
      </>}
      <ChipsRow id="a-guide" label={t('chords.tfGuideToneReq')} value={tfNeedGuide} onChange={setTfNeedGuide} options={[
        { value: 2, label: t('chords.tfBothThreeSevenReq') }, { value: 1, label: t('chords.tfOnlyOneReq') }, { value: 0, label: t('chords.tfNoLimit') },
      ]} />
      <CheckRow id="a-pent" label={t('chords.tfFilterPenta')} checked={tfUsePent} onChange={setTfUsePent} />
      {tfUsePent && <>
        <SelectRow id="a-proot" label={t('chords.tfPentaRootLabel')} value={String(tfProot)} options={NOTE_OPTIONS} onChange={(v) => setTfProot(+v)} />
        <ChipsRow id="a-ptype" label={t('chords.tfPentaTypeLabel')} value={tfPtype} onChange={setTfPtype}
          options={[{ value: 'min', label: t('chords.tfMinorPenta') }, { value: 'maj', label: t('chords.tfMajorPenta') }]} />
        <StepRow id="a-out" label={t('chords.tfMaxNotesOutPenta')} min={0} max={6} value={tfOutsideMax} onChange={setTfOutsideMax} />
      </>}
      <CheckRow id="a-var" label={t('chords.tfIncludeTension')} checked={tfVariants} onChange={setTfVariants} />
    </>,
    ds: () => <>
      <SelectRow id="ds-scale" label={t('chords.scaleTypeLabel')} value={dsScale} options={DS_SCALE_OPTIONS} onChange={(v) => pickDs(() => setDsScale(v))} />
      {noteOptions(String(dsRoot), 'ds-root', t('chords.rootNoteLabel'), (root) => { setDsRoot(root); setDsSel(0); })}
      <ChipsRow id="ds-pair" label={t('chords.dsStringPairLab')} value={effectiveDsPair.join('-')}
        options={dsPairOptions.map((option) => ({ value: option.key, label: option.label }))}
        onChange={(key) => pickDs(() => setDsPair(dsPairOptions.find((option) => option.key === key)!.pair))} />
      <ChipsRow id="ds-dir" label={t('chords.direction')} value={dsDir} options={directionOptions} onChange={(v) => pick(() => setDsDir(v))} />
    </>,
    prog: () => <ProgressionSettings hash={progHash} keyboard={isKeyboard} value={progSettings} onChange={(next) => pick(() => setProgSettings(next))} />,
  };

  return (
    <AppShell variant="default" activeNav="learn" showThemeToggle>
      <div className={guided.pane}>
        <div className={styles.top}>
          <PageHeader
            className={guided.innerHead}
            back={
              <IconButton
                className={pageBackClass}
                icon="back"
                label={t('guided.back')}
                onClick={() => {
                  loop.stop();
                  window.location.hash = '';
                }}
                data-align-group="head: center-y"
              />
            }
            title={t('guided.allCard')}
            titleAlignGroup="head: center-y"
            actions={
              <IconButton
                className={guided.icon}
                icon="settings"
                label={t('chords.settingsTitle')}
                onClick={() => {
                  loop.stop();
                  setSettingsOpen(true);
                }}
                data-align-group="head: center-y"
              />
            }
          />
          <div id="instrument-kind" className={styles.selector} role="group" aria-label={t('guided.instrument')}>
            {(['guitar', 'bass', 'keyboard'] as const).map((kind) => (
              <button key={kind} id={`instrument-${kind}`} type="button" data-align-group="instrumentButtons:top,height"
                aria-pressed={instrumentKind === kind} onClick={() => { if (kind !== instrumentKind) changeInstrument(kind); }}>
                {t(INSTRUMENT_NAME_KEY[kind])}
              </button>
            ))}
          </div>
          <AllTabs tabs={tabs} active={activeTab} onChange={handleTabChange} />
        </div>

        <section id="pane-scale" role="tabpanel" aria-labelledby="tab-scale" className={styles.tabPane} hidden={activeTab !== 'scale'}>{activeTab === 'scale' && scaleTab()}</section>
        <section id="pane-tone" role="tabpanel" aria-labelledby="tab-tone" className={styles.tabPane} hidden={activeTab !== 'tone'}>{activeTab === 'tone' && toneTab()}</section>
        {supportedTabs.includes('matrix') && <section id="pane-matrix" role="tabpanel" aria-labelledby="tab-matrix" className={styles.tabPane} hidden={activeTab !== 'matrix'}>{activeTab === 'matrix' && matrixTab()}</section>}
        {supportedTabs.includes('circle') && <section id="pane-circle" role="tabpanel" aria-labelledby="tab-circle" className={styles.tabPane} hidden={activeTab !== 'circle'}>{activeTab === 'circle' && circleTab()}</section>}
        {supportedTabs.includes('reint') && <section id="pane-reint" role="tabpanel" aria-labelledby="tab-reint" className={styles.tabPane} hidden={activeTab !== 'reint'}>{activeTab === 'reint' && reintTab()}</section>}
        {supportedTabs.includes('tf') && <section id="pane-tf" role="tabpanel" aria-labelledby="tab-tf" className={styles.tabPane} hidden={activeTab !== 'tf'}>{activeTab === 'tf' && tfTab()}</section>}
        {supportedTabs.includes('ds') && <section id="pane-ds" role="tabpanel" aria-labelledby="tab-ds" className={styles.tabPane} hidden={activeTab !== 'ds'}>{activeTab === 'ds' && dsTab()}</section>}
        {/* 진행 연주는 다른 탭에 다녀와도 고른 경로·보이싱을 지키려고 숨겨 둔다 */}
        {supportedTabs.includes('prog') && <section id="pane-prog" role="tabpanel" aria-labelledby="tab-prog" className={styles.tabPane} hidden={activeTab !== 'prog'}>
          <ProgressionPlayTab
            instrumentKind={isKeyboard ? 'keyboard' : 'guitar'}
            active={activeTab === 'prog'}
            wide={wide}
            labelMode={scLabel}
            flip={flip}
            hash={progHash}
            loop={loop}
            settings={progSettings}
            onSettings={setProgSettings}
            bpmSeconds={bpms.seconds('prog', 1)}
            bpmCounter={bpmCounter('prog', 'pp-bpm')}
            problem={problem('prog')}
            transport={transport}
            onNavigate={(h) => {
              window.location.hash = h;
            }}
            onOpenMatrix={(root, q) => {
              setMxRoot(root);
              setMxQ(q);
              handleTabChange('matrix');
            }}
            onOpenTone={(root, q) => {
              setToneRoot(root);
              setToneQ(q);
              handleTabChange('tone');
            }}
          />
        </section>}
        {settingsOpen && <Sheet id="chords-settings-dialog" title={t('chords.settingsTitle')} closeLabel={t('guided.closeSettings')} onClose={() => setSettingsOpen(false)}
          footer={<button type="button" className={controls.primary} onClick={() => setSettingsOpen(false)}>{t('guided.apply')}</button>}>
          {settings()}
        </Sheet>}
      </div>
    </AppShell>
  );
}
