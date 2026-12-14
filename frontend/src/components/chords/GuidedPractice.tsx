import { t } from '../../lib/i18n.mts';
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { auth, useAuth } from '../../lib/auth';
import { audioEngine, CT } from '../../lib/musicEngine';
import { AppShell } from '../layout/AppShell';
import { PageHeader, pageBackClass } from '../layout/PageHeader';
import { IconButton } from '../common/IconButton';
import { KeyboardDiagramSvg, NeckSvg, type DiagramNote } from './ChordDiagrams';
import { GuidedSelect, GuidedSettingsDialog } from './GuidedSettingsDialog';
import { nextPosition, practiceFrame, qualities, searchGuided251, tempos, tuningFor, type Position } from './guidedMusic';
import { defaultPreferences, groupName, groupOrder, practiceName, type Group, type PracticeId, type PracticePreferences } from './practicePreferences';
import { usePracticeSettings } from './usePracticeSettings';
import styles from './GuidedPractice.module.css';

const descriptions = {
  basics: 'guided.basicsDescription',
  advanced: 'guided.advancedDescription',
} as const;
const rootOptions = CT.NAMES.map((name, root) => [root, name] as const);
const scaleOptions = CT.SCALES.map(({ id, name }) => [id, name] as const);
const toneOptions = () => [t('guided.rootStart'), t('guided.thirdStart'), t('guided.fifthStart'), t('guided.seventhStart')].map((name, index) => [index, name] as const);
const defaults = { scale: tempos.scale.initial, tf: tempos.tf.initial, tone: tempos.tone.initial, ds: tempos.ds.initial };
const initialPosition = (id: PracticeId, root: number): Position => ({ id, root, rootsDone: 0, quality: 0 });
const validBpm = (value: string, id: PracticeId) =>
  /^\d+$/.test(value) && Number(value) >= tempos[id].min && Number(value) <= tempos[id].max;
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
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [group, setGroup] = useState<Group | null>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const [root, setRoot] = useState(0);
  const [scaleId, setScaleId] = useState('pentMaj');
  const [toneStart, setToneStart] = useState(0);
  const [bpms, setBpms] = useState(defaults);
  const [playing, setPlaying] = useState(false);
  const [activeStep, setActiveStep] = useState<number | null>(null);
  const [problem, setProblem] = useState('');
  const sectionTitle = useRef<HTMLHeadingElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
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
    setPreferences(next);
  }, [stop]);
  const settings = usePracticeSettings({ uid, generation, restored, accessToken, onApply: apply });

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

  function choose(next: Group | null) {
    stop();
    setGroup(next);
    setPosition(next ? initialPosition(groupOrder(preferences, next)[0], root) : null);
    if (!next) title.current?.focus();
  }

  function changeStart(update: () => void) {
    stop();
    if (current) setPosition(initialPosition(current.id, root));
    update();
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
    if (!current || !validBpm(bpms[current.id], current.id)) return;
    clearTransport();
    const run = transport.current;
    const token = run.token;
    const isCurrent = () => run.token === token && auth.getSessionGeneration() === generation
      && window.location.hash === entryHash.current;
    let cursor = initialPosition(current.id, root);
    let step = 0;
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
      if (!validBpm(bpms[cursor.id], cursor.id) || !music.steps.length) {
        stop();
        setProblem(!music.steps.length ? t('guided.empty') : '');
        return;
      }

      const when = audioEngine.now();
      const beats = cursor.id === 'tf' ? 4 : cursor.id === 'ds' ? 1 : 0.5;
      const seconds = 60 / Number(bpms[cursor.id]) * beats;
      const pitches = music.steps[step].flatMap(note => note.pitch === undefined ? [] : [note.pitch]);
      // Strike every note at this tick. The legacy strum also schedules later attacks.
      pitches.forEach(pitch => playPitch(pitch, when, seconds * 0.9));
      setActiveStep(step);

      step++;
      if (step === music.steps.length) {
        cursor = nextPosition(cursor, order, root);
        music = practiceFrame(cursor, preferences, scaleId, toneStart, paths);
        step = 0;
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

  const tempo = current && tempos[current.id];
  const bpmError = current && !validBpm(bpms[current.id], current.id);
  const tuning = CT.TUNING_BY[tuningFor(preferences)];
  const keyboard = preferences.instrument === 'keyboard';
  const active = activeStep != null ? frame?.steps[activeStep] : undefined;
  const activeKeys = new Set(active?.map(noteKey));
  const renderedNotes = (current?.id === 'tf' && active ? active : frame?.notes ?? []).map(note => {
    const now = activeKeys.has(noteKey(note));
    return { ...note, now, ctx: !now && note.ctx };
  }).filter(note => current?.id !== 'scale' || !preferences.scale.rootOnly || note.cls === 'root' || note.now);
  const next = current && nextPosition(current, order, root);
  const stateText = !current ? '' : current.id === 'tone' ? `${CT.NAMES[current.root]}${qualities[current.quality]}` :
    current.id === 'tf' ? `${CT.NAMES[current.root]} ${preferences.tf.kind === 'major' ? t('guided.major') : t('guided.minor')}` : CT.NAMES[current.root];
  const boardLabel = keyboard ? t('chords.instrumentKeyboard') : preferences.instrument === 'bass' ? t('guided.bassBoard') : t('guided.guitarBoard');

  return <div className={styles.pane}>
    {group ? <PageHeader
      back={<IconButton className={pageBackClass} icon="back" label={t('guided.back')} onClick={() => choose(null)}
        data-align-group="guidedHeader:center-y" />}
      title={groupName(group)} titleId="guided-group-heading" titleRef={sectionTitle} titleTabIndex={-1}
      titleAlignGroup="guidedHeader:center-y"
      actions={<IconButton ref={gear} className={styles.icon} icon="settings" label={t('guided.settings')}
        data-align-group="guidedHeader:center-y" onClick={() => { stop(); settings.show(); }} />} />
      : <PageHeader title={t('nav.practice')} sub={t('guided.pageSub')} titleRef={title} titleTabIndex={-1}
        titleAlignGroup="guidedHeader:center-y"
        actions={<IconButton ref={gear} className={styles.icon} icon="settings" label={t('guided.settings')}
          data-align-group="guidedHeader:center-y" onClick={() => { stop(); settings.show(); }} />} />}
    {!group && <div className={styles.cards}>
      {(['basics', 'advanced'] as const).map(id => <button key={id} className={styles.card} onClick={() => choose(id)}
        data-align-group="guidedCards:top,height@601">
        <strong>{groupName(id)}</strong><span>{t(descriptions[id])}</span>
      </button>)}
      <a href="#scale" className={`${styles.card} ${styles.cardFull}`} data-testid="guided-all-card"
        onClick={() => stop()}>
        <strong>{t('guided.allCard')}</strong><span>{t('guided.allDescription')}</span>
      </a>
    </div>}
    {group && current && frame && tempo && <section className={styles.run} aria-labelledby="guided-group-heading">
      <header className={styles.runHeader}>
        <p data-testid="guided-position">{practiceName(current.id)} · {stateText}
          {current.id === 'tf' && frame.chordNames?.length ? ` · ${frame.chordNames[activeStep ?? 0]}` : ''}
        </p>
      </header>
      <div className={styles.fields}>
        {current.id === 'scale' && <GuidedSelect label={t('guided.startScale')} value={scaleId} options={scaleOptions}
          onChange={value => changeStart(() => setScaleId(value))} />}
        {current.id === 'tone' && <GuidedSelect label={t('guided.startPattern')} value={toneStart} options={toneOptions()}
          onChange={value => changeStart(() => setToneStart(value))} />}
        <GuidedSelect label={t('guided.root')} value={root} options={rootOptions} onChange={value => {
          stop();
          setRoot(value);
          setPosition(initialPosition(current.id, value));
        }} />
        <label className={styles.field}><span>BPM</span>
          <input type="number" min={tempo.min} max={tempo.max} step={1} value={bpms[current.id]}
            data-align-group="guidedInputs:height" aria-invalid={!!bpmError} aria-describedby={bpmError ? 'guided-bpm-error' : undefined}
            onChange={event => {
              const value = event.currentTarget.value;
              changeStart(() => setBpms(previous => ({ ...previous, [current.id]: value })));
            }} />
        </label>
        {bpmError && <span id="guided-bpm-error" className={styles.error} role="alert">{t('guided.bpmError', { min: tempo.min, max: tempo.max })}</span>}
      </div>
      <div className={styles.board} data-testid="guided-board" role="region" aria-label={t('guided.scrollBoard', { board: boardLabel })} tabIndex={0}>
        {keyboard ? <KeyboardDiagramSvg label={boardLabel} notes={renderedNotes.flatMap(note =>
          note.pitch === undefined ? [] : [{ pitch: note.pitch, text: note.text ?? note.deg, now: note.now }])}
          onNoteClick={audition} />
          : <NeckSvg label={boardLabel} notes={renderedNotes} open={tuning.open} isBass={preferences.instrument === 'bass'}
            lo={frame.lo} hi={frame.hi} flip={current.id === 'scale' && preferences.scale.hand === 'left'} onNoteClick={audition} />}
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={!!bpmError} onClick={togglePlayback}>{playing ? t('guided.stop') : t('guided.play')}</button>
        <p className={problem ? styles.error : styles.status} aria-live="polite">
          {problem || (current.id === 'tf' && !frame.steps.length && !playing
            ? t('guided.skipRoot')
            : !next ? '' : next.id !== current.id ? t('guided.nextExercise', { name: practiceName(next.id) })
              : next.root === current.root && next.quality !== current.quality
                ? t('guided.nextQuality', { chord: `${CT.NAMES[next.root]}${qualities[next.quality]}` }) : t('guided.nextRoot', { root: CT.NAMES[next.root] }))}
        </p>
      </div>
    </section>}
    {settings.open && <GuidedSettingsDialog settings={settings} uid={uid} restored={restored} scaleId={scaleId} onClose={settings.close} />}
  </div>;
}
