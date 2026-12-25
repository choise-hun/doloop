import { t } from '../../lib/i18n.mts';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { startRowDrag } from '../../lib/listDrag';
import { CT } from '../../lib/musicEngine';
import { NavIcon } from '../common/IconButton';
import { Sheet } from '../common/Sheet';
import controls from '../common/controls.module.css';
import { getDoubleStopPairs, getSafeDoubleStopPair } from './ChordDiagrams';
import { groupName, groupOrder, practiceName, supports, type Group, type PracticeId, type PracticePreferences } from './practicePreferences';
import type { usePracticeSettings } from './usePracticeSettings';
import styles from './GuidedPractice.module.css';

const groups: Group[] = ['basics', 'advanced'];
const scaleNames = ['major', 'minor', 'dorian', 'mixolydian', 'pentMaj', 'pentMin'];

export function GuidedSelect<V extends string | number>({ label, value, options, onChange, field }: {
  label: string; value: V; options: ReadonlyArray<readonly [V, ReactNode]>;
  onChange: (value: V) => void; field?: string;
}) {
  const id = useId();
  return <div className={styles.field}>
    <label htmlFor={id}>{label}</label>
    <select id={id} value={value} data-settings-field={field} data-align-group="guidedInputs:height" onChange={event => {
      const selected = options.find(([key]) => String(key) === event.currentTarget.value);
      if (selected) onChange(selected[0]);
    }}>
      {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select>
  </div>;
}

/** 선택지가 적으면 칩, 많으면 목록(화면 계약 §6.2) */
function Choice<V extends string | number>(props: Parameters<typeof GuidedSelect<V>>[0]) {
  const { label, value, options, onChange, field } = props;
  const id = useId();
  if (options.length > 4) return <GuidedSelect {...props} />;
  return <div className={styles.field}>
    <span id={id}>{label}</span>
    <div className={controls.chips} role="group" aria-labelledby={id}>
      {options.map(([key, text]) => <button key={key} type="button" className={controls.chip} aria-pressed={key === value}
        data-settings-field={key === value ? field : undefined} onClick={() => { if (key !== value) onChange(key); }}>{text}</button>)}
    </div>
  </div>;
}

/** 화면의 지금 항목. 계정에 저장하지 않고 `적용`할 때 화면에만 반영한다 */
export type CurrentItem = { id: PracticeId; scaleId: string; root: number };

export function GuidedSettingsDialog({ settings, uid, restored, kind, current, onCurrent, onClose }: {
  settings: ReturnType<typeof usePracticeSettings>; uid: string | null; restored: boolean;
  /** 화면에서 바꾼 메이저/마이너. 편집을 시작할 때 한 번 넣는다 */
  kind: PracticePreferences['tf']['kind'] | null;
  current: CurrentItem; onCurrent: (next: CurrentItem) => void; onClose: () => void;
}) {
  const { scaleId } = current;
  const dialog = useRef<HTMLDialogElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  // UR-1: 노트북 순서 바꾸기와 같은 줄 끌기(startRowDrag) + Alt+↑↓
  const drag = useRef<(() => void) | null>(null);
  const [draft, setDraft] = useState<{ group: Group; id: string; ids: string[] } | null>(null);
  useEffect(() => () => drag.current?.(), []);
  const firstField = useRef<HTMLFieldSetElement>(null);
  const enteredEditor = useRef(false);
  const { issue, edit, saving, loading, lookupFailed, online, unauthorized, overwrite } = settings;
  const prefs = edit?.preferences;

  useLayoutEffect(() => {
    if (!prefs || enteredEditor.current) return;
    enteredEditor.current = true;
    if (kind && kind !== prefs.tf.kind) settings.change({ ...prefs, tf: { kind } });
    firstField.current?.querySelector<HTMLElement>('select, button')?.focus();
  }, [kind, prefs, settings]);

  useLayoutEffect(() => {
    if (issue?.type === 'invalid' && issue.field) {
      const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>('[data-settings-field]') ?? []);
      const field = issue.field;
      const control = controls.find(el => field === el.dataset.settingsField ||
        field.startsWith(`${el.dataset.settingsField}[`));
      if (control) {
        control.closest('details')?.setAttribute('open', '');
        control.focus();
        return;
      }
    }
    if (issue || unauthorized) status.current?.focus();
  }, [issue, unauthorized]);

  const missingGroups = prefs ? groups.filter(group => groupOrder(prefs, group).length === 0) : [];
  const canSave = !!prefs && restored && !saving && !loading && !unauthorized && !missingGroups.length &&
    (!uid || (online && !lookupFailed)) && issue?.type !== 'conflict' && issue?.type !== 'uncertain';
  const field = (name: string) => `preferences.${name}`;

  function reorder(group: Group, ids: string[]) {
    if (!prefs) return;
    const entries = ids.map(id => prefs.groups[group].find(entry => entry.id === id)).filter(Boolean) as typeof prefs.groups[typeof group];
    if (entries.length !== prefs.groups[group].length) return;
    settings.change({ ...prefs, groups: { ...prefs.groups, [group]: entries } });
  }

  function move(group: Group, from: number, to: number) {
    if (!prefs || from === to || to < 0 || to >= prefs.groups[group].length) return;
    const ids = prefs.groups[group].map(entry => entry.id);
    const [item] = ids.splice(from, 1);
    ids.splice(to, 0, item);
    reorder(group, ids);
  }

  let message = uid ? '' : t('guided.guest');
  if (overwrite) message = t('guided.overwrite');
  if (issue?.type === 'error' || issue?.type === 'invalid') message = issue.message;
  if (issue?.type === 'uncertain') message = t('guided.uncertain');
  if (issue?.type === 'conflict') message = t('guided.conflict', { revision: issue.server.revision });
  if (uid && (!online || lookupFailed)) message = online ? t('guided.lookupFailed') : t('guided.offline');
  if (loading || !restored) message = t('guided.loading');
  if (unauthorized) message = t('guided.unauthorized');
  if (saving) message = t('guided.saving');

  return <Sheet title={t('guided.settings')} closeLabel={t('guided.closeSettings')} onClose={onClose} busy={saving} dialogRef={dialog}
    notice={<>
      <p ref={status} tabIndex={-1} className={`${styles.status} ${styles.notice}`} aria-live="polite">{message}</p>
      {unauthorized && <a href="/settings.html#account">{t('nav.loginAria')}</a>}
    </>}
    footer={<>
      {uid && !saving && !unauthorized && online && lookupFailed && <button type="button" className={controls.ghost} onClick={() => void settings.refresh()}>{t('guided.retryGet')}</button>}
      {issue?.type === 'conflict' && <div className={styles.actions}>
        <button type="button" className={controls.ghost} disabled={loading || !online} onClick={() => void settings.refresh('latest')}>{t('guided.latest')}</button>
        <button type="button" className={controls.ghost} disabled={loading || !online} onClick={() => void settings.refresh('keep')}>{t('guided.keep')}</button>
      </div>}
      {issue?.type === 'uncertain' && <button type="button" className={controls.ghost} disabled={saving || loading || lookupFailed || !online}
        onClick={() => void settings.save(true)}>{t('guided.retrySave')}</button>}
      <button type="button" className={controls.primary} disabled={!canSave} onClick={() => void settings.save()}>{t('guided.apply')}</button>
    </>}>
    {prefs && <fieldset ref={firstField} className={styles.editor} aria-label={t('guided.editor')} disabled={saving || issue?.type === 'uncertain'}>
      <div className={styles.fields}>
        <Choice label={t('guided.instrument')} field={field('instrument')} value={prefs.instrument}
          options={[[ 'guitar', t('chords.instrumentGuitar') ], [ 'bass', t('chords.instrumentBass') ], [ 'keyboard', t('chords.instrumentKeyboard') ]]}
          onChange={instrument => settings.change({ ...prefs, instrument })} />
        {prefs.instrument === 'guitar' && <Choice label={t('guided.tuning')} field={field('tunings.guitar')} value={prefs.tunings.guitar}
          options={[[ 'g6', t('chords.tuningGuitarSix') ], [ 'g7', t('chords.tuningGuitarSeven') ]]} onChange={guitar => {
            const { interval, stringPair } = prefs.doubleStop;
            settings.change({ ...prefs, tunings: { ...prefs.tunings, guitar },
              doubleStop: { ...prefs.doubleStop, stringPair: getSafeDoubleStopPair(CT.TUNING_BY[guitar].open.length, interval, stringPair) } });
          }} />}
        {prefs.instrument === 'bass' && <Choice label={t('guided.tuning')} field={field('tunings.bass')} value={prefs.tunings.bass}
          options={[[ 'b4', t('chords.tuningBassFour') ], [ 'b5', t('chords.tuningBassFive') ], [ 'b6', t('chords.tuningBassSix') ]]}
          onChange={bass => settings.change({ ...prefs, tunings: { ...prefs.tunings, bass } })} />}
      </div>
      <section className={styles.settingsSection}>
        <h3>{t('guided.currentItem')} · {practiceName(current.id)}</h3>
        <div className={styles.fields}>
          {current.id === 'scale' && <Choice label={t('guided.startScale')} value={scaleId} options={CT.SCALES.map(({ id, name }) => [id, name] as const)}
            onChange={next => onCurrent({ ...current, scaleId: next })} />}
          <Choice label={t('guided.root')} value={current.root} options={CT.NAMES.map((name, root) => [root, name] as const)}
            onChange={root => onCurrent({ ...current, root })} />
        </div>
      </section>
      {groups.map(group => <section key={group} className={styles.settingsSection}>
        <h3>{groupName(group)}</h3>
        <ul className={styles.order}>
          {(draft?.group === group
            ? draft.ids.map(id => prefs.groups[group].find(entry => entry.id === id)!).filter(Boolean)
            : prefs.groups[group]).map(({ id, enabled }, index) => {
            const available = supports(prefs.instrument, id);
            return <li key={id} data-guided-order-row={id} data-dragging={draft?.id === id || undefined}
              onPointerDown={event => {
                if (event.button !== 0 || saving || drag.current) return;
                const listEl = event.currentTarget.parentElement;
                if (!listEl) return;
                const base = prefs.groups[group].map(entry => entry.id);
                drag.current = startRowDrag(event, {
                  id, base,
                  rows: () => Array.from(listEl.querySelectorAll<HTMLElement>('[data-guided-order-row]'))
                    .filter(row => row.dataset.guidedOrderRow !== id),
                  scroll: null,
                  preview: ids => setDraft({ group, id, ids }),
                  finish: ids => {
                    drag.current = null;
                    setDraft(null);
                    if (ids) reorder(group, ids);
                  },
                });
              }}>
              <span className={styles.grip} aria-hidden="true"><NavIcon icon="reorder" size={16} /></span>
              <label>
                <input type="checkbox" checked={enabled} disabled={!available}
                  data-settings-field={field(`groups.${group}`)}
                  aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                  onKeyDown={event => {
                    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
                    event.preventDefault();
                    move(group, index, index + (event.key === 'ArrowUp' ? -1 : 1));
                  }}
                  onChange={event => {
                    const checked = event.currentTarget.checked;
                    settings.change({ ...prefs, groups: { ...prefs.groups, [group]: prefs.groups[group].map(entry =>
                      entry.id === id ? { id, enabled: checked } : entry) } });
                  }} />
                {practiceName(id)}{!available && ` (${t('guided.unavailable')})`}
              </label>
            </li>;
          })}
        </ul>
        {missingGroups.includes(group) && <p className={styles.error} role="alert">{t('guided.missing')}</p>}
      </section>)}
      <section className={styles.settingsSection}>
        <h3>{t('guided.scaleBoard')}</h3>
        <div className={styles.fields}>
          <Choice label={t('guided.noteLabels')} field={field('scale.label')} value={prefs.scale.label} options={[[ 'deg', t('chords.labelDegree') ], [ 'name', t('chords.labelNoteName') ], [ 'none', t('chords.none') ]]}
            onChange={label => settings.change({ ...prefs, scale: { ...prefs.scale, label } })} />
          {prefs.instrument !== 'keyboard' && <Choice label={t('chords.handednessLab')} field={field('scale.hand')} value={prefs.scale.hand}
            options={[[ 'right', t('chords.rightHand') ], [ 'left', t('chords.leftHand') ]]} onChange={hand => settings.change({ ...prefs, scale: { ...prefs.scale, hand } })} />}
          <Choice label={t('chords.playRangeLab')} field={field('scale.range')} value={prefs.scale.range}
            options={[[ 'oct', t('chords.rangeOneOctave') ], [ 'pos', prefs.instrument === 'keyboard' ? t('guided.rangeTwo') : t('guided.position') ]]}
            onChange={range => settings.change({ ...prefs, scale: { ...prefs.scale, range } })} />
          <label className={styles.check}><input type="checkbox" data-settings-field={field('scale.rootOnly')} checked={prefs.scale.rootOnly}
            onChange={event => settings.change({ ...prefs, scale: { ...prefs.scale, rootOnly: event.currentTarget.checked } })} />{t('chords.rootOnlyMem')}</label>
          {prefs.instrument !== 'keyboard' && !['harmMinor', 'melMinor'].includes(scaleId) &&
            <Choice label="CAGED" field={field('scale.cagedBlock')} value={prefs.scale.cagedBlock}
              options={[t('guided.all'), 'A', 'G', 'E', 'D', 'C'].map((name, index) => [index, name])}
              onChange={cagedBlock => settings.change({ ...prefs, scale: { ...prefs.scale, cagedBlock } })} />}
          {prefs.instrument === 'guitar' && CT.nps3Supported(scaleId, prefs.tunings.guitar) &&
            <Choice label="3NPS" field={field('scale.npsPosition')} value={prefs.scale.npsPosition}
              options={Array.from({ length: 8 }, (_, i) => [i, i ? `P${i}` : t('guided.all')])}
              onChange={npsPosition => settings.change({ ...prefs, scale: { ...prefs.scale, npsPosition } })} />}
        </div>
      </section>
      {prefs.instrument !== 'bass' && <section className={styles.settingsSection}>
        <h3>2-5-1</h3>
        <Choice label={t('guided.tonality')} field={field('tf.kind')} value={prefs.tf.kind} options={[[ 'major', t('guided.major') ], [ 'minor', t('guided.minor') ]]}
          onChange={kind => settings.change({ ...prefs, tf: { kind } })} />
      </section>}
      {prefs.instrument === 'guitar' && <section className={styles.settingsSection}>
        <h3>{t('guided.doubleStop')}</h3>
        <div className={styles.fields}>
          <Choice label={t('guided.dsScale')} field={field('doubleStop.scale')} value={prefs.doubleStop.scale}
            options={CT.SCALES.filter(scale => scaleNames.includes(scale.id)).map(scale => [scale.id, scale.name])}
            onChange={scale => settings.change({ ...prefs, doubleStop: { ...prefs.doubleStop, scale } })} />
          <Choice label={t('guided.interval')} field={field('doubleStop.interval')} value={prefs.doubleStop.interval}
            options={[[ '3rd', t('guided.third') ], [ '6th', t('guided.sixth') ], [ '4th', t('guided.fourth') ]]}
            onChange={interval => settings.change({ ...prefs, doubleStop: { ...prefs.doubleStop, interval } })} />
          <Choice label={t('guided.pair')} field={field('doubleStop.stringPair')} value={prefs.doubleStop.stringPair.join('-')}
            options={getDoubleStopPairs(CT.TUNING_BY[prefs.tunings.guitar].open.length, prefs.doubleStop.interval)
              .map(pair => [pair.key, pair.label])}
            onChange={key => {
              const pair = getDoubleStopPairs(CT.TUNING_BY[prefs.tunings.guitar].open.length, prefs.doubleStop.interval).find(option => option.key === key);
              if (pair) settings.change({ ...prefs, doubleStop: { ...prefs.doubleStop, stringPair: pair.pair } });
            }} />
        </div>
      </section>}
    </fieldset>}
  </Sheet>;
}
