import { usePracticeRun } from './usePracticeRun';
import { t } from '../../lib/i18n.mts';
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { auth, useAuth } from '../../lib/auth';
import { audioEngine, CT } from '../../lib/musicEngine';
import { AppShell } from '../layout/AppShell';
import { PageHeader, pageBackClass } from '../layout/PageHeader';
import { IconButton } from '../common/IconButton';
import { AllTabs } from './AllParts';
import { useMedia } from '../practice/PlayerConsole';
import { KeyboardDiagramSvg, NeckSvg, type DiagramNote } from './ChordDiagrams';
import { GuidedSettingsDialog, type CurrentItem } from './GuidedSettingsDialog';
import { BPM_RANGE, initialBpm, nextPosition, practiceFrame, qualities, searchGuided251, stepBpm, tuningFor, validBpm, type Position } from './guidedMusic';
import { BoardLegend, BoardScroller, BpmCounter, Counter, Counters, FifthsPath, PracticeTransport, type LegendKind } from './PracticeConsole';
import { defaultPreferences, groupName, groupOrder, practiceName, type Group, type PracticeId, type PracticePreferences } from './practicePreferences';
import { usePracticeSettings } from './usePracticeSettings';
import styles from './GuidedPractice.module.css';

const descriptions = {
  basics: 'guided.basicsDescription',
  advanced: 'guided.advancedDescription',
} as const;
const patternKeys = ['guided.rootStart', 'guided.thirdStart', 'guided.fifthStart', 'guided.seventhStart'] as const;
const intervalKeys = { '3rd': 'guided.third', '6th': 'guided.sixth', '4th': 'guided.fourth' } as const;
const otherKeys = { scale: 'guided.legendScale', tone: 'guided.legendFifth', tf: 'guided.legendChord', ds: 'guided.legendPair' } as const;
const initialPosition = (id: PracticeId, root: number): Position => ({ id, root, rootsDone: 0, quality: 0 });
const noteKey = (note: DiagramNote) => `${note.s}:${note.f}`;

export function GuidedPractice() {
  const state = useAuth();
  const gear = useRef<HTMLButtonElement>(null);
  const restoreGear = useRef(false);
  const generation = auth.getSessionGeneration();
  const uid = state.user?.id ?? null;
  return <AppShell variant="default" activeNav="learn" showThemeToggle>
    <PracticeSession key={`${generation}:${uid ?? ''}`} uid={uid} generation={generation} restored={state.restored}
      accessToken={state.session?.access_token} gear={gear} restoreGear={restoreGear} />
  </AppShell>;
}

function PracticeSession({ uid, generation, restored, accessToken, gear, restoreGear }: {
  uid: string | null; generation: number; restored: boolean; accessToken?: string;
  gear: RefObject<HTMLButtonElement>; restoreGear: { current: boolean };
}) {
  const [saved, setSaved] = useState(defaultPreferences);
  /** 진행 칸으로 바꾼 메이저/마이너. `적용` 전에는 이 화면에만 쓴다 */
  const [tfKind, setTfKind] = useState<PracticePreferences['tf']['kind'] | null>(null);
  const preferences = useMemo(() => tfKind ? { ...saved, tf: { kind: tfKind } } : saved, [saved, tfKind]);
  const [group, setGroup] = useState<Group | null>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const [root, setRoot] = useState(0);
  const [scaleId, setScaleId] = useState('pentMaj');
  const [toneStart, setToneStart] = useState(0);
  const [bpms, setBpms] = useState(initialBpm);
  const bpmsRef = useRef(bpms);
  const [laps, setLaps] = useState(0);
  const [draftItem, setDraftItem] = useState<CurrentItem | null>(null);
  const wide = useMedia('(min-width: 1000px)');
  const [playing, setPlaying] = useState(false);
  usePracticeRun(playing);
  const [activeStep, setActiveStep] = useState<number | null>(null);
  const [problem, setProblem] = useState('');
  const sectionTitle = useRef<HTMLHeadingElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const entered = useRef(false);
  const entryHash = useRef(window.location.hash);
  const transport = useRef({ token: 0, timer: undefined as number | undefined });

  const clearTransport = useCallback(() => {
    const run = transport.current;
    run.token++;
    window.clearTimeout(run.timer);
    run.timer = undefined;
  }, []);

  const stop = useCallback(() => {
    clearTransport();
    setPlaying(false);
    setActiveStep(null);
    setProblem('');
  }, [clearTransport]);

  const apply = useCallback((next: PracticePreferences) => {
    stop();
    setLaps(0);
    setSaved(next);
    setTfKind(null);
  }, [stop]);
  const settings = usePracticeSettings({ uid, generation, restored, accessToken, onApply: apply, onSaved: () => {
    setTfKind(null);
    if (!draftItem || !current || (draftItem.scaleId === scaleId && draftItem.root === current.root)) return;
    setScaleId(draftItem.scaleId);
    restart(current.id, draftItem.root);
  } });

  useLayoutEffect(() => {
    document.title = t('chords.pageTitle');
    if (restoreGear.current) {
      restoreGear.current = false;
      gear.current?.focus();
    }
    return clearTransport;
  }, [clearTransport, gear, restoreGear]);

  useLayoutEffect(() => {
    if (settings.open) restoreGear.current = true;
    else if (restoreGear.current) {
      restoreGear.current = false;
      gear.current?.focus();
    }
  }, [settings.open, gear, restoreGear]);

  useLayoutEffect(() => {
    if (group) sectionTitle.current?.focus();
    else if (entered.current) title.current?.focus();
    entered.current = !!group;
  }, [group]);

  const order = useMemo(() => group ? groupOrder(preferences, group) : [], [preferences, group]);
  const current = useMemo(
    () => position && order.includes(position.id) ? position : order.length ? initialPosition(order[0], root) : null,
    [order, position, root],
  );
  useLayoutEffect(() => {
    if (position !== current) setPosition(current);
  }, [current, position]);
  const has251 = order.includes('tf');
  const paths = useMemo(() => has251 ? searchGuided251(preferences) : null, [has251, preferences]);
  const frame = useMemo(
    () => current && practiceFrame(current, preferences, scaleId, toneStart, paths),
    [current, preferences, scaleId, toneStart, paths],
  );

  /** 고른 값이 바뀌면 멈추고 그 근음의 첫 음부터 다시 시작할 수 있게 둔다 */
  function restart(id: PracticeId, from: number) {
    stop();
    setLaps(0);
    setRoot(from);
    setPosition(initialPosition(id, from));
  }

  function choose(next: Group | null) {
    if (next) restart(groupOrder(preferences, next)[0], current?.root ?? root);
    else stop();
    setGroup(next);
  }

  function changeBpm(id: PracticeId, value: string) {
    bpmsRef.current = { ...bpmsRef.current, [id]: value };
    setBpms(bpmsRef.current);
  }

  function openSettings() {
    if (!current) return;
    stop();
    setDraftItem({ id: current.id, scaleId, root: current.root });
    settings.show();
  }

  function playPitch(pitch: number, when?: number, duration = 0.6) {
    if (preferences.instrument === 'keyboard') audioEngine.keyboard(pitch, when, duration);
    else if (preferences.instrument === 'bass') audioEngine.bassPluck(pitch, when, duration);
    else audioEngine.pluck(pitch, when, duration);
  }

  function togglePlayback() {
    if (playing) {
      stop();
      return;
    }
    if (!current || !validBpm(bpms[current.id])) return;
    clearTransport();
    const run = transport.current;
    const token = run.token;
    const isCurrent = () => run.token === token && auth.getSessionGeneration() === generation
      && window.location.hash === entryHash.current;
    // 화면에 보이는 근음에서 이어 간다
    let cursor = current;
    let step = 0;
    let finished = false;
    let music = practiceFrame(cursor, preferences, scaleId, toneStart, paths);

    const tick = () => {
      if (!isCurrent()) return;
      if (cursor.id === 'tf' && !paths?.some(chords => chords.length)) {
        stop();
        setPosition(cursor);
        setProblem(t('guided.noVoicings'));
        return;
      }
      while (cursor.id === 'tf' && !music.steps.length) {
        cursor = nextPosition(cursor, order, root);
        music = practiceFrame(cursor, preferences, scaleId, toneStart, paths);
      }

      setPosition(cursor);
      if (!validBpm(bpmsRef.current[cursor.id]) || !music.steps.length) {
        stop();
        setProblem(!music.steps.length ? t('guided.empty') : '');
        return;
      }

      const when = audioEngine.now();
      const beats = cursor.id === 'tf' ? 4 : cursor.id === 'ds' ? 1 : 0.5;
      const seconds = 60 / Number(bpmsRef.current[cursor.id]) * beats;
      const pitches = music.steps[step].flatMap(note => note.pitch === undefined ? [] : [note.pitch]);
      // Strike every note at this tick. The legacy strum also schedules later attacks.
      pitches.forEach(pitch => playPitch(pitch, when, seconds * 0.9));
      setActiveStep(step);
      if (finished) setLaps(previous => previous + 1);
      finished = false;

      step++;
      if (step === music.steps.length) {
        cursor = nextPosition(cursor, order, root);
        music = practiceFrame(cursor, preferences, scaleId, toneStart, paths);
        step = 0;
        finished = true;
      }
      run.timer = window.setTimeout(tick, seconds * 1000);
    };

    setProblem('');
    setPlaying(true);
    void audioEngine.resume().then(tick, () => {
      if (!isCurrent()) return;
      stop();
      setProblem(t('guided.soundRetry'));
    });
  }

  function audition(pitch: number) {
    const token = transport.current.token;
    const active = () => transport.current.token === token && auth.getSessionGeneration() === generation
      && window.location.hash === entryHash.current;
    void audioEngine.resume().then(() => {
      if (active()) playPitch(pitch);
    }, () => {
      if (active()) setProblem(t('guided.soundFailed'));
    });
  }

  const bpm = current ? bpms[current.id] : '';
  const bpmError = !!current && !validBpm(bpm);
  const tuning = CT.TUNING_BY[tuningFor(preferences)];
  const keyboard = preferences.instrument === 'keyboard';
  const active = activeStep != null ? frame?.steps[activeStep] : undefined;
  const activeKeys = new Set(active?.map(noteKey));
  const renderedNotes = (current?.id === 'tf' && active ? active : frame?.notes ?? []).map(note => {
    const now = activeKeys.has(noteKey(note));
    return { ...note, now, ctx: !now && note.ctx };
  }).filter(note => current?.id !== 'scale' || !preferences.scale.rootOnly || note.cls === 'root' || note.now);
  const next = current && nextPosition(current, order, root);
  const kindText = preferences.tf.kind === 'major' ? t('guided.major') : t('guided.minor');
  const stateText = !current ? '' : current.id === 'tone' ? `${CT.NAMES[current.root]}${qualities[current.quality]}` :
    current.id === 'tf' ? `${CT.NAMES[current.root]} ${kindText}` : CT.NAMES[current.root];
  const boardLabel = keyboard ? t('chords.instrumentKeyboard') : preferences.instrument === 'bass' ? t('guided.bassBoard') : t('guided.guitarBoard');

  function hint(): string {
    if (problem || !current || !next || !frame) return problem;
    if (!playing) {
      if (current.id === 'tf' && !frame.steps.length) return t('guided.skipRoot');
      return t(order.length > 1 ? 'guided.untilNext' : 'guided.untilRepeat');
    }
    if (next.id !== current.id) return t('guided.nextExercise', { name: practiceName(next.id) });
    if (next.root === current.root && next.quality !== current.quality) {
      return t('guided.nextQuality', { chord: `${CT.NAMES[next.root]}${qualities[next.quality]}` });
    }
    return t('guided.nextRoot', { root: CT.NAMES[next.root] });
  }

  function legend(id: PracticeId): Array<readonly [LegendKind, string]> {
    const now = ['now', t('guided.legendNow')] as const;
    if (keyboard) return [['guide', t('guided.legendKey')], now];
    const shown = new Set((frame?.steps.flat() ?? []).concat(frame?.notes ?? []).map(note => note.cls));
    const onlyRoot = id === 'scale' && preferences.scale.rootOnly;
    const items: Array<readonly [LegendKind, string]> = [['root', t('guided.legendRoot')]];
    if (!onlyRoot && shown.has('guide')) items.push(['guide', t('guided.legendGuide')]);
    if (!onlyRoot && shown.has('other')) items.push(['other', t(otherKeys[id])]);
    if (frame?.notes.some(note => note.lowestRoot)) items.push(['start', t('guided.legendStart')]);
    return [...items, now];
  }

  function run(now: Position, music: NonNullable<typeof frame>) {
    const { id } = now;
    const cycle = (label: string, value: string, spoken: string, onClick: () => void) =>
      <Counter label={label} value={value} text ariaLabel={t('guided.cycleAria', { label, value: spoken })} onClick={onClick} />;
    const scale = CT.SCALES.findIndex(item => item.id === scaleId);
    const counters = <div className={styles.counterBlock}>
      <Counters stacked={wide}>
        {id === 'scale' && cycle(t('guided.startScale'), CT.SCALES[scale].name.replace(/ \(.*\)$/, ''), CT.SCALES[scale].name, () => {
          setScaleId(CT.SCALES[(scale + 1) % CT.SCALES.length].id);
          restart(id, now.root);
        })}
        {id === 'tf' && cycle(t('guided.tonality'), kindText, kindText, () => {
          setTfKind(preferences.tf.kind === 'major' ? 'minor' : 'major');
          restart(id, now.root);
        })}
        {id === 'tone' && cycle(t('guided.startPattern'), t(patternKeys[toneStart]), t(patternKeys[toneStart]), () => {
          setToneStart((toneStart + 1) % patternKeys.length);
          restart(id, now.root);
        })}
        <Counter label={t('guided.root')} value={CT.NAMES[now.root]} ariaLabel={t('guided.rootAria', { root: CT.NAMES[now.root] })}
          onClick={() => restart(id, CT.pc(now.root + 7))} />
        <BpmCounter value={bpm} invalid={bpmError} errorId="guided-bpm-error"
          onStep={direction => changeBpm(id, stepBpm(bpm, direction, initialBpm[id]))}
          onInput={value => { stop(); changeBpm(id, value); }} />
        {id === 'ds' && <Counter label={t('guided.interval')} value={t(intervalKeys[preferences.doubleStop.interval])} text />}
      </Counters>
      {bpmError && <p id="guided-bpm-error" className={styles.error} role="alert">{t('guided.bpmError', BPM_RANGE)}</p>}
    </div>;
    const path = <FifthsPath root={now.root} done={now.rootsDone} />;
    const board = <>
      <BoardScroller label={boardLabel} active={activeStep == null ? null : `${now.id}:${now.root}:${now.quality}:${activeStep}`}
        view={music}>
        {keyboard ? <KeyboardDiagramSvg label={boardLabel} notes={renderedNotes.flatMap(note =>
          note.pitch === undefined ? [] : [{ pitch: note.pitch, text: note.text ?? note.deg, now: note.now }])}
          onNoteClick={audition} />
          : <NeckSvg label={boardLabel} notes={renderedNotes} open={tuning.open} isBass={preferences.instrument === 'bass'} showStringLabels
            lo={music.lo} hi={music.hi} flip={id === 'scale' && preferences.scale.hand === 'left'} onNoteClick={audition} />}
      </BoardScroller>
      <BoardLegend items={legend(id)} />
    </>;
    const actions = <PracticeTransport laps={laps} countLabel={t(id === 'tf' ? 'guided.chord' : 'guided.note')}
      count={(activeStep ?? 0) + 1} total={music.steps.length} playing={playing} disabled={bpmError} onPlay={togglePlayback} />;
    return wide
      ? <div className={styles.columns}><div>{board}{path}</div><div>{counters}{actions}</div></div>
      : <>{counters}{path}{board}{actions}</>;
  }

  if (!group) return <div className={styles.hubPage}>
    <p className={styles.label}>{t('nav.practice')}</p>
    <PageHeader title={t('guided.hubTitle')} titleRef={title} titleTabIndex={-1} />
    <div className={styles.hub}>
      {(['basics', 'advanced'] as const).map(id => <button key={id} type="button" className={styles.entry} onClick={() => choose(id)}
        data-align-group="guidedCards:top,height@821">
        <strong>{groupName(id)}</strong><span>{t(descriptions[id])}<i aria-hidden="true">→</i></span>
      </button>)}
      <a href="#scale" className={styles.entry} data-testid="guided-all-card" onClick={() => stop()}>
        <strong>{t('guided.allCard')}</strong><span>{t('guided.allDescription')}<i aria-hidden="true">→</i></span>
      </a>
    </div>
  </div>;

  return <div className={styles.pane}>
    <div className={styles.head}>
      <PageHeader className={styles.innerHead}
        back={<IconButton className={pageBackClass} icon="back" label={t('guided.back')} onClick={() => choose(null)}
          data-align-group="guidedHeader:center-y" />}
        title={groupName(group)} titleId="guided-group-heading" titleRef={sectionTitle} titleTabIndex={-1}
        titleAlignGroup="guidedHeader:center-y"
        actions={<IconButton ref={gear} className={styles.icon} icon="settings" label={t('guided.settings')}
          data-align-group="guidedHeader:center-y" onClick={openSettings} />} />
      {current && <AllTabs tabs={order.map(id => ({ id, label: practiceName(id) }))}
        label={t('guided.exercises')} panelId="guided-panel" active={current.id}
        onChange={id => { if (id !== current.id) restart(id, current.root); }} />}
      {current && <p className={styles.current}>
        <b data-testid="guided-position">{practiceName(current.id)} · {stateText}
          {current.id === 'tf' && frame?.chordNames?.length ? ` · ${frame.chordNames[activeStep ?? 0]}` : ''}</b>
        <span data-problem={!!problem || undefined} aria-live="polite">{hint()}</span>
      </p>}
    </div>
    {current && frame && <div id="guided-panel" className={styles.pane} role="tabpanel" aria-labelledby={`tab-${current.id}`}>
      {run(current, frame)}
    </div>}
    {settings.open && draftItem && <GuidedSettingsDialog settings={settings} uid={uid} restored={restored} kind={tfKind}
      current={draftItem} onCurrent={setDraftItem} onClose={settings.close} />}
  </div>;
}
