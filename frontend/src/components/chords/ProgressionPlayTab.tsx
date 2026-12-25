// frontend/src/components/chords/ProgressionPlayTab.tsx
// CH-5b: 연습실 8번째 탭 "진행 연주" — chords.html#prog?c=&k=&t=&from= 로 받은 진행을 정석 폼 보이싱 경로로 연주
// 엔진: 개발산출물/결과/CH-2b_엔진퀄리티.md §2, 결과/CH-2c-2_정석폼.md §2. 화면: 화면계약_악기연습실.md §7 (DP-1b)
import React, { useEffect, useMemo, useState } from 'react';
import { t, type I18nKey } from '../../lib/i18n.mts';
import { SafeLink } from '../common/SafeLink';
import { Sheet } from '../common/Sheet';
import controls from '../common/controls.module.css';
import { audioEngine, CT, GE, loadChordForms, PATH } from '../../lib/musicEngine';
import type { FormTable, PathOptions, Voicing, VoicingPath } from '../../lib/musicEngine';
import { ChordBoxSvg, ChordNeckSvg, KeyboardDiagramSvg, buildCtxNotes, geNotesToDiagram, pitchesOf, type NoteLabelMode } from './ChordDiagrams';
import { AllPane, CheckRow, ChipsRow, ChordBar, Chips, DiagramCard, SelectRow, StepRow } from './AllParts';
import { fifthUpSemitones } from './allMusic';
import { BoardLegend, BoardScroller, Counter, Counters, type LegendKind } from './PracticeConsole';
import type { PracticeLoop } from './usePracticeLoop';
import { parseChord } from '../../lib/chords/symbol.mts';
import type { ChordOk } from '../../lib/chords/symbol.mts';
import {
  backHref,
  checkChord,
  computeRomans,
  parseProgHash,
  playHref,
  seedToDto,
  splitChordInput,
  transposeKey,
  transposeSymbol,
} from '../progressions/model.mts';
import { DEFAULT_ARCHIVE_PROGRESSIONS, DEFAULT_REFERENCE_PROGRESSIONS } from '../../lib/progressions';
import styles from '../../pages/ChordsPage.module.css';

/** 설정 `지금 탭`에서 바꾸는 값 */
export type ProgSettings = { semis: number; lo: number; hi: number; beats: number; loop: boolean };
export const PROG_SETTINGS: ProgSettings = { semis: 0, lo: 0, hi: 12, beats: 4, loop: true };

export interface ProgressionPlayTabProps {
  instrumentKind?: 'guitar' | 'keyboard';
  /** 이 탭이 보이는지 */
  active: boolean;
  wide: boolean;
  /** 공통 표시 설정: 음표 라벨 및 왼손잡이 반전 */
  labelMode?: NoteLabelMode;
  flip?: boolean;
  /** window.location.hash ("#prog?c=…") */
  hash: string;
  /** 재생·계기판·조작줄은 ALL 화면이 가진 것을 쓴다 */
  loop: PracticeLoop;
  settings: ProgSettings;
  onSettings: (settings: ProgSettings) => void;
  bpmSeconds: () => number | null;
  bpmCounter: React.ReactNode;
  problem: React.ReactNode;
  transport: (props: { playId: string; bpm: 'prog'; label: string; count: number; total: number; play: () => void }) => React.ReactNode;
  /** 진행을 고르거나 입력했을 때 새 해시로 */
  onNavigate: (hash: string) => void;
  onOpenMatrix: (root: number, quality: string) => void;
  onOpenTone: (root: number, quality: string) => void;
}

type PathMode = 'standard' | 'both' | 'wide' | 'none';

// 정석 폼(standard) → 없으면 재즈식 간단한 폼과 섞어(both) → 그래도 없으면 범위를 0~15로 넓혀서 (CH-2c-2 §2)
function computePaths(chords: ChordOk[], table: FormTable, lo: number, hi: number): { paths: VoicingPath[]; mode: PathMode } {
  if (!chords.length) return { paths: [], mode: 'none' };
  const base: PathOptions = { formTable: table, loop: true, lo, hi };
  let paths = PATH.bestPaths(chords, { ...base, shapes: 'standard' });
  if (paths.length) return { paths, mode: 'standard' };
  paths = PATH.bestPaths(chords, { ...base, shapes: 'both' });
  if (paths.length) return { paths, mode: 'both' };
  paths = PATH.bestPaths(chords, { ...base, shapes: 'both', lo: 0, hi: 15 });
  if (paths.length) return { paths, mode: 'wide' };
  return { paths: [], mode: 'none' };
}

const KIND_KEY: Record<string, I18nKey> = { table: 'chords.kindTable', rule: 'chords.kindRule', compact: 'chords.kindCompact' };

function voicingNotes(v: Voicing, chord: ChordOk): string[] {
  const out: string[] = [];
  const kind = v.kind || 'compact';
  out.push(KIND_KEY[kind] ? t(KIND_KEY[kind]) : kind);
  if (v.omit && v.omit.length) out.push(t('chords.omitNotes', { notes: v.omit.join('·') }));
  if (chord.bass !== undefined && v.notes.length && v.notes[0].pc !== chord.bass) out.push(t('chords.omitBass'));
  return out;
}

const bassMidi = (pc: number): number => 36 + pc + (pc < 4 ? 12 : 0);

const SEEDS = [...DEFAULT_REFERENCE_PROGRESSIONS, ...DEFAULT_ARCHIVE_PROGRESSIONS].map(seedToDto);
const SEMIS = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];
const semitoneLabel = (n: number) => n === 0 ? t('chords.originalKey') : `${n > 0 ? '+' : ''}${n}`;
const Q4_IDS = new Set(CT.Q4.map((q) => q.id));
const EMPTY_PROG = { chords: [] as string[], key: '', title: '', from: '', note: '' };

export function ProgressionSettings({ hash, keyboard, value, onChange }: {
  hash: string; keyboard: boolean; value: ProgSettings; onChange: (value: ProgSettings) => void;
}): React.ReactElement {
  const key = parseProgHash(hash)?.key;
  return <>
    <SelectRow id="pp-semis" label={t('chords.transposeLabel')} value={String(value.semis)} onChange={(v) => onChange({ ...value, semis: +v })}
      options={SEMIS.map((n) => ({ value: String(n), label: `${semitoneLabel(n)}${key ? ` · ${transposeKey(key, n)}` : ''}` }))} />
    {!keyboard && <>
      <StepRow id="pp-lo" label={t('chords.fretStartLabel')} min={0} max={15} value={value.lo} onChange={(lo) => onChange({ ...value, lo })} />
      <StepRow id="pp-hi" label={t('chords.fretEndLabel')} min={1} max={15} value={value.hi} onChange={(hi) => onChange({ ...value, hi })} />
    </>}
    <ChipsRow id="pp-beats" label={t('chords.beatsPerChordLabel')} value={value.beats} onChange={(beats) => onChange({ ...value, beats })}
      options={[1, 2, 4, 8].map((b) => ({ value: b, label: t('chords.beatsUnit', { b }) }))} />
    <CheckRow id="pp-loop" label={t('chords.repeatLabel')} checked={value.loop} onChange={(loop) => onChange({ ...value, loop })} />
  </>;
}

function SeedList({ id, onPick }: { id: string; onPick?: () => void }): React.ReactElement {
  return <div className={styles.seeds} id={id}>
    {SEEDS.map((s) => (
      <SafeLink key={s.id} href={playHref(s)} data-seed={s.id} onClick={onPick}>
        <b>{s.title}</b>
        <small>{s.chords.map((c) => c.symbol).join(' - ')}</small>
      </SafeLink>
    ))}
  </div>;
}

export function ProgressionPlayTab({ active, wide, hash, loop, settings, onSettings, bpmSeconds, bpmCounter, problem, transport,
  onNavigate, onOpenMatrix, onOpenTone, instrumentKind = 'guitar', labelMode, flip = false }: ProgressionPlayTabProps): React.ReactElement {
  const isKeyboard = instrumentKind === 'keyboard';
  const { semis, lo, hi, beats } = settings;
  const prog = useMemo(() => parseProgHash(hash) || EMPTY_PROG, [hash]);
  const written = prog.chords.join(' - ');

  const [table, setTable] = useState<FormTable | null>(null);
  const [tableErr, setTableErr] = useState('');
  const [pathIdx, setPathIdx] = useState(0);
  const [cur, setCur] = useState(0);
  const [overrides, setOverrides] = useState<Record<number, Voicing>>({});
  const [showAlt, setShowAlt] = useState(false);
  const [draft, setDraft] = useState(written);
  const [picking, setPicking] = useState(false);

  // 표는 이 탭을 처음 열 때만 받는다(첫 화면 번들에 안 넣음 — CH-2c-2 §1)
  useEffect(() => {
    if (!active || table || isKeyboard) return;
    let alive = true;
    loadChordForms()
      .then((t) => alive && setTable(t))
      .catch(() => alive && setTableErr(t('chords.tableErr')));
    return () => {
      alive = false;
    };
  }, [active, table, isKeyboard]);

  // 다른 진행이 들어오면 탐구 상태를 처음으로
  useEffect(() => {
    loop.reset();
    onSettings({ ...settings, semis: 0 });
    setPathIdx(0);
    setCur(0);
    setOverrides({});
    setShowAlt(false);
    setDraft(written);
    setPicking(false);
  }, [hash]);

  const targetKey = prog.key ? transposeKey(prog.key, semis) : '';
  const romans = useMemo(() => computeRomans(prog.chords, prog.key), [prog]);
  const items = useMemo(
    () =>
      prog.chords.map((sym, i) => {
        const shown = transposeSymbol(sym, semis, targetKey);
        const c = parseChord(shown);
        return { i, sym, shown, chord: c.ok ? c : null, warn: checkChord(sym).warning, roman: romans[i] || '' };
      }),
    [prog, semis, targetKey, romans]
  );
  const playable = useMemo(() => items.filter((x) => x.chord), [items]);
  const skipped = items.length - playable.length;
  const keyboardChords = useMemo(() => playable.map((item) => {
    const chord = item.chord!;
    const bass = { pitch: 36 + (chord.bass ?? chord.root), hand: 'lh' as const };
    const tones = chord.degrees.filter((degree) => GE.DEG[degree]).map((degree) => ({
      pitch: 48 + chord.root + GE.DEG[degree][0], text: degree, hand: 'rh' as const,
    }));
    return [bass, ...tones];
  }), [playable]);

  const { paths, mode } = useMemo(
    () => (table && !isKeyboard ? computePaths(playable.map((x) => x.chord!), table, lo, Math.max(lo, hi)) : { paths: [], mode: 'none' as PathMode }),
    [table, playable, lo, hi, isKeyboard]
  );
  const path = paths[Math.min(pathIdx, Math.max(0, paths.length - 1))] || null;
  const voicings: Voicing[] = path ? path.voicings.map((v, k) => overrides[k] || v) : [];
  const curK = Math.min(cur, Math.max(0, playable.length - 1));
  const curItem = playable[curK];
  const curV = voicings[curK];

  // 경로·범위·조가 바뀌면 직접 고른 보이싱은 버린다(같은 자리라도 다른 코드일 수 있음)
  useEffect(() => {
    setOverrides({});
  }, [pathIdx, lo, hi, semis, table]);

  const alts = useMemo(() => {
    if (!showAlt || !curItem || !table) return [];
    const shapes = mode === 'standard' ? 'standard' : 'both';
    const range = mode === 'wide' ? { lo: 0, hi: 15 } : { lo, hi: Math.max(lo, hi) };
    return PATH.chordCandidates(curItem.chord!, { shapes, formTable: table, ...range, topK: 8 }).voicings;
  }, [showAlt, curItem, table, mode, lo, hi]);

  const total = isKeyboard ? keyboardChords.length : voicings.length;
  const sounding = active && loop.step != null;

  const playChordAt = (k: number, when: number, dur: number) => {
    if (isKeyboard) {
      keyboardChords[k]?.forEach((note) => audioEngine.keyboard(note.pitch, when, dur));
      return;
    }
    const it = playable[k];
    const v = voicings[k];
    if (!it || !v) return;
    const c = it.chord!;
    audioEngine.bass(bassMidi(c.bass !== undefined ? c.bass : c.root), when, dur);
    audioEngine.chord(pitchesOf(v.notes), when + 0.01, dur * 0.9);
  };

  const play = () => {
    let index = 0;
    let beat = 0;
    let done = false;
    loop.start(() => done ? null : bpmSeconds(), (when, seconds) => {
      const step = index;
      audioEngine.click(when, beat === 0);
      if (beat === 0) {
        setCur(step);
        playChordAt(step, when, seconds * beats);
      }
      beat = (beat + 1) % beats;
      if (beat === 0) index = (index + 1) % total;
      const last = beat === 0 && index === 0;
      done = last && !settings.loop;
      return { step, last };
    });
  };

  const pickChord = (k: number) => {
    loop.reset();
    setCur(k);
    loop.audition((when) => playChordAt(k, when, 1.5));
  };

  const draftSymbols = splitChordInput(draft);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!draftSymbols.length) return;
    onNavigate(playHref({ chords: draftSymbols.map((symbol) => ({ symbol, roman: '' })) }).replace(/^chords\.html/, ''));
  };
  const archive = <SafeLink id="pp-back" className={styles.link} href={backHref(prog.from)}>{t('chords.backToProgressions')} →</SafeLink>;
  const input = <input id="pp-input" className={styles.progInput} aria-label={t('chords.inputDirectLabel')} placeholder={t('chords.inputDirectPh')}
    value={draft} maxLength={600} onChange={(e) => setDraft(e.target.value)} />;

  // ── 빈 상태: 기본 시드 고르기 + 직접 입력 ──
  if (!prog.chords.length) {
    return (
      <div className={styles.empty} id="pp-empty">
        <p className={styles.lead}>
          {t('chords.progPlayIntroPre')}<b>{t('chords.progPlayIntroBold')}</b>{t('chords.progPlayIntroPost')}
        </p>
        <form className={styles.entry} onSubmit={submit}>
          {input}
          <button type="submit" className={controls.primary} disabled={!draftSymbols.length}>{t('chords.btnPlayProg')}</button>
        </form>
        <SeedList id="pp-seeds" />
        {archive}
      </div>
    );
  }

  const status = !table
    ? tableErr || t('chords.tableLoading')
    : !playable.length
      ? t('chords.errNoReadableChord')
      : mode === 'none'
        ? t('chords.errNoVoicingPath')
        : mode === 'both'
          ? t('chords.warnFallbackCompact')
          : mode === 'wide'
            ? t('chords.warnExpandedFret')
            : '';
  const notice = isKeyboard ? playable.length ? '' : t('chords.errNoReadableChord') : status;
  const neck = curV ? geNotesToDiagram(curV) : [];
  const chordTones = curItem?.chord!.degrees.filter((d) => GE.DEG[d]).map((d) => ({ iv: GE.DEG[d][0], deg: d })) ?? [];
  const legend = (): Array<readonly [LegendKind, string]> => {
    if (isKeyboard) return [['root', 'LH'], ['guide', 'RH'], ['now', t('guided.legendNow')]];
    const shown = new Set(neck.map((note) => note.cls));
    return [
      ['root', t('guided.legendRoot')],
      ...(shown.has('guide') ? [['guide', t('guided.legendGuide')] as const] : []),
      ...(shown.has('other') ? [['other', t('guided.legendChord')] as const] : []),
      ['now', t('guided.legendNow')],
    ];
  };
  const boardLabel = curItem ? t('chords.selectedChordFretboard', { chord: curItem.shown }) : '';
  const nextSemis = fifthUpSemitones(semis);
  const shownKey = targetKey.replace(/ .*/, '') || semitoneLabel(semis);

  return <>
    <AllPane
      wide={wide}
      problem={<>{problem}{notice && <p className={styles.note} id="pp-status" role="status">{notice}</p>}</>}
      entry={<form className={styles.entry} onSubmit={submit}>
        {input}
        {draft !== written && <button type="submit" className={controls.primary} disabled={!draftSymbols.length}>{t('chords.btnPlayProg')}</button>}
        <button id="pp-pick" type="button" className={controls.ghost} onClick={() => { loop.stop(); setPicking(true); }}>{t('chords.pickProgression')}</button>
      </form>}
      counters={<Counters stacked={wide}>
        <Counter label={t('chords.key')} value={shownKey} text={shownKey.length > 3} ariaLabel={t('guided.cycleAria', { label: t('chords.key'), value: targetKey || shownKey })}
          onClick={() => { loop.reset(); onSettings({ ...settings, semis: nextSemis }); }} />
        {bpmCounter}
        <Counter label={t('chords.chordCount')} value={String(playable.length)} />
      </Counters>}
      figure={<>
        <ChordBar id="pp-chips" current={curItem ? items.indexOf(curItem) : -1} onPick={(i) => pickChord(playable.indexOf(items[i]))}
          items={items.map((it) => {
            const k = playable.indexOf(it);
            const v = voicings[k];
            const sub = [it.roman, it.chord ? '' : t('chords.chordUnreadable'), ...(it.warn && it.chord ? [t('chords.degreeDuplicate')] : [])].filter(Boolean).join(' · ');
            return {
              key: it.i, label: it.shown, sub, disabled: k < 0,
              title: [it.warn, ...(it.chord && v ? voicingNotes(v, it.chord) : [])].filter(Boolean).join(' · '),
              data: { 'data-chord': it.i, 'data-kind': v ? v.kind || 'compact' : '' },
            };
          })} />
        {skipped > 0 && <p className={styles.note} id="pp-skipped">{t('chords.skippedNotice', { skipped })}</p>}
        {curItem && (isKeyboard || curV) && <>
          <BoardScroller id="pp-board" label={boardLabel} active={null} view={isKeyboard ? keyboardChords[curK] : curV}>
            {isKeyboard
              ? <KeyboardDiagramSvg notes={keyboardChords[curK].map((note) => ({ ...note, now: sounding }))} split handLegend={false} labelMode={labelMode} label={boardLabel} />
              : <ChordNeckSvg press={neck.map((note) => ({ ...note, now: sounding }))} ctx={buildCtxNotes(curItem.chord!.root, chordTones)}
                flip={flip} labelMode={labelMode} label={boardLabel} />}
          </BoardScroller>
          <BoardLegend items={legend()} />
        </>}
      </>}
      transport={transport({ playId: 'pp-play', bpm: 'prog', label: t('guided.chord'), count: curK + 1, total, play })}
      extra={<>
        <div className={styles.headRow}>
          <h2 className={styles.h3} id="pp-title">{prog.title || t('chords.progDefaultTitle')}{targetKey && <small>{targetKey}</small>}</h2>
          {archive}
        </div>
        {paths.length > 0 && <Chips id="pp-paths" label={t('chords.voicingPathAria')} value={Math.min(pathIdx, paths.length - 1)}
          options={paths.map((p, i) => ({ value: i, label: `${t('chords.pathNum', { n: i + 1 })} · ${t('chords.pathCost', { cost: p.cost.toFixed(1) })}` }))}
          onChange={(i) => { loop.reset(); setPathIdx(i); }} />}
        {total > 0 && <div id="pp-boxes" className={isKeyboard ? styles.keyboardCards : styles.boxes}>
          {isKeyboard
            ? keyboardChords.map((notes, k) => <DiagramCard key={k} title={playable[k].shown} selected={k === curK} data-box={k} onClick={() => pickChord(k)}>
              <KeyboardDiagramSvg notes={notes} split labelMode={labelMode} label={playable[k].shown} /></DiagramCard>)
            : voicings.map((v, k) => <DiagramCard key={k} title={playable[k].shown} note={GE.fretStr(v)} selected={k === curK} data-box={k} onClick={() => pickChord(k)}>
              <ChordBoxSvg notes={geNotesToDiagram(v)} flip={flip} labelMode={labelMode} label={playable[k].shown} /></DiagramCard>)}
        </div>}
        {curItem && <h2 className={styles.h3} id="pp-cur">
          {t('chords.selectedChord')}: {curItem.shown}
          {curV && <small>{voicingNotes(curV, curItem.chord!).join(' · ')}</small>}
          {curItem.warn && <small>{curItem.warn}</small>}
        </h2>}
        {curItem && <div className={styles.row}>
          {curV && <button type="button" className={controls.ghost} id="pp-alt" aria-expanded={showAlt} onClick={() => setShowAlt((x) => !x)}>
            {showAlt ? t('chords.closeAltVoicing') : t('chords.showAltVoicing')}
          </button>}
          {!isKeyboard && Q4_IDS.has(curItem.chord!.quality) && <button type="button" className={controls.ghost} id="pp-open-matrix"
            onClick={() => onOpenMatrix(curItem.chord!.root, curItem.chord!.quality)}>{t('chords.openInMatrix')}</button>}
          {CT.ARP_Q.includes(curItem.chord!.quality) && <button type="button" className={controls.ghost} id="pp-open-tone"
            onClick={() => onOpenTone(curItem.chord!.root, curItem.chord!.quality)}>{t('chords.openInTone')}</button>}
        </div>}
        {showAlt && curV && <div className={styles.boxes} id="pp-alts">
          {alts.length === 0 && <p className={styles.note}>{t('chords.noOtherVoicing')}</p>}
          {alts.map((v, i) => <DiagramCard key={i} title={GE.fretStr(v)} note={t(KIND_KEY[v.kind || 'compact'])} selected={GE.fretStr(v) === GE.fretStr(curV)} data-alt={i}
            onClick={() => {
              loop.reset();
              setOverrides((o) => ({ ...o, [curK]: v }));
              loop.audition((when) => audioEngine.chord(pitchesOf(v.notes), when, 1.5));
            }}><ChordBoxSvg notes={geNotesToDiagram(v)} flip={flip} labelMode={labelMode} label={curItem!.shown} /></DiagramCard>)}
        </div>}
        <p className={styles.note} id="pp-note-hint">
          {!isKeyboard && `${t('chords.guitarNotice')} `}
          {prog.note
            ? <>
              {!isKeyboard && `${t('chords.originalNoteVoicingHint')} `}
              <SafeLink id="pp-note-link" href={`note.html?id=${encodeURIComponent(prog.note)}`}>{t('chords.viewVoicingInNote')}</SafeLink>
            </>
            : !isKeyboard && t('chords.keyboardVideoNotice')}
        </p>
      </>}
    />
    {picking && <Sheet id="pp-pick-dialog" title={t('chords.pickProgression')} closeLabel={t('folder.close')} onClose={() => setPicking(false)}>
      <SeedList id="pp-pick-seeds" onPick={() => setPicking(false)} />
      <SafeLink className={styles.link} href={backHref(prog.from)}>{t('chords.backToProgressions')} →</SafeLink>
    </Sheet>}
  </>;
}
