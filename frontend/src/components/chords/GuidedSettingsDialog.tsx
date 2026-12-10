import { t } from '../../lib/i18n.mts';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { startRowDrag } from '../../lib/listDrag';
import { CT } from '../../lib/musicEngine';
import { DialogCloseButton, NavIcon } from '../common/IconButton';
import { getDoubleStopPairs, getSafeDoubleStopPair } from './ChordDiagrams';
import { groupName, groupOrder, practiceName, supports, type Group, type PracticePreferences } from './practicePreferences';
import type { usePracticeSettings } from './usePracticeSettings';
import styles from './GuidedPractice.module.css';

const groups: Group[] = ['basics', 'advanced'];
const scaleNames = ['major', 'minor', 'dorian', 'mixolydian', 'pentMaj', 'pentMin'];
const tools = () => [
  ['scale', t('guided.scaleTool')], ['tone', t('guided.toneTool')], ['matrix', t('guided.matrixTool')],
  ['circle', t('guided.circleTool')], ['reint', t('guided.reintTool')], ['tf', t('guided.tfTool')],
  ['ds', t('guided.dsTool')], ['prog', t('chords.progPlayTitle')],
];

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

export function GuidedSettingsDialog({ settings, uid, restored, scaleId, onClose }: {
  settings: ReturnType<typeof usePracticeSettings>; uid: string | null; restored: boolean;
  scaleId: string; onClose: () => void;
}) {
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
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useLayoutEffect(() => {
    if (!prefs || enteredEditor.current) return;
    enteredEditor.current = true;
    firstField.current?.querySelector('select')?.focus();
  }, [prefs]);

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

  return <dialog ref={dialog} className={styles.dialog} aria-labelledby="guided-settings-title"
    onCancel={event => {
      if (event.target !== event.currentTarget) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }}>
    <header className={styles.dialogHeader}>
      <h2 id="guided-settings-title">{t('guided.settings')}</h2>
      <DialogCloseButton label={t('guided.closeSettings')} onClick={onClose} disabled={saving} />
    </header>
    <p ref={status} tabIndex={-1} className={styles.status} aria-live="polite">{message}</p>
    {unauthorized && <a href="/settings.html#account">{t('nav.loginAria')}</a>}
    <div className={styles.dialogBody}>
      {prefs && <fieldset ref={firstField} className={styles.editor} aria-label={t('guided.editor')} disabled={saving || issue?.type === 'uncertain'}>
        <div className={styles.instrumentFields}>
          <GuidedSelect label={t('guided.instrument')} field={field('instrument')} value={prefs.instrument}
            options={[[ 'guitar', t('chords.instrumentGuitar') ], [ 'bass', t('chords.instrumentBass') ], [ 'keyboard', t('chords.instrumentKeyboard') ]]}
            onChange={instrument => settings.change({ ...prefs, instrument })} />
          {prefs.instrument === 'guitar' && <GuidedSelect label={t('guided.tuning')} field={field('tunings.guitar')} value={prefs.tunings.guitar}
            options={[[ 'g6', t('chords.tuningGuitarSix') ], [ 'g7', t('chords.tuningGuitarSeven') ]]} onChange={guitar => {
              const { interval, stringPair } = prefs.doubleStop;
              settings.change({ ...prefs, tunings: { ...prefs.tunings, guitar },
                doubleStop: { ...prefs.doubleStop, stringPair: getSafeDoubleStopPair(CT.TUNING_BY[guitar].open.length, interval, stringPair) } });
            }} />}
          {prefs.instrument === 'bass' && <GuidedSelect label={t('guided.tuning')} field={field('tunings.bass')} value={prefs.tunings.bass}
            options={[[ 'b4', t('chords.tuningBassFour') ], [ 'b5', t('chords.tuningBassFive') ], [ 'b6', t('chords.tuningBassSix') ]]}
            onChange={bass => settings.change({ ...prefs, tunings: { ...prefs.tunings, bass } })} />}
        </div>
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
            <GuidedSelect label={t('guided.noteLabels')} field={field('scale.label')} value={prefs.scale.label} options={[[ 'deg', t('chords.labelDegree') ], [ 'name', t('chords.labelNoteName') ], [ 'none', t('chords.none') ]]}
              onChange={label => settings.change({ ...prefs, scale: { ...prefs.scale, label } })} />
            {prefs.instrument !== 'keyboard' && <GuidedSelect label={t('chords.handednessLab')} field={field('scale.hand')} value={prefs.scale.hand}
              options={[[ 'right', t('chords.rightHand') ], [ 'left', t('chords.leftHand') ]]} onChange={hand => settings.change({ ...prefs, scale: { ...prefs.scale, hand } })} />}
            <GuidedSelect label={t('chords.playRangeLab')} field={field('scale.range')} value={prefs.scale.range}
              options={[[ 'oct', t('chords.rangeOneOctave') ], [ 'pos', prefs.instrument === 'keyboard' ? t('guided.rangeTwo') : t('guided.position') ]]}
              onChange={range => settings.change({ ...prefs, scale: { ...prefs.scale, range } })} />
            <label className={styles.check}><input type="checkbox" data-settings-field={field('scale.rootOnly')} checked={prefs.scale.rootOnly}
              onChange={event => settings.change({ ...prefs, scale: { ...prefs.scale, rootOnly: event.currentTarget.checked } })} />{t('chords.rootOnlyMem')}</label>
            {prefs.instrument !== 'keyboard' && !['harmMinor', 'melMinor'].includes(scaleId) &&
              <GuidedSelect label="CAGED" field={field('scale.cagedBlock')} value={prefs.scale.cagedBlock}
                options={[t('guided.all'), 'A', 'G', 'E', 'D', 'C'].map((name, index) => [index, name])}
                onChange={cagedBlock => settings.change({ ...prefs, scale: { ...prefs.scale, cagedBlock } })} />}
            {prefs.instrument === 'guitar' && CT.nps3Supported(scaleId, prefs.tunings.guitar) &&
              <GuidedSelect label="3NPS" field={field('scale.npsPosition')} value={prefs.scale.npsPosition}
                options={Array.from({ length: 8 }, (_, i) => [i, i ? `P${i}` : t('guided.all')])}
                onChange={npsPosition => settings.change({ ...prefs, scale: { ...prefs.scale, npsPosition } })} />}
          </div>
        </section>
        {prefs.instrument !== 'bass' && <section className={styles.settingsSection}>
          <h3>2-5-1</h3>
          <GuidedSelect label={t('guided.tonality')} field={field('tf.kind')} value={prefs.tf.kind} options={[[ 'major', t('guided.major') ], [ 'minor', t('guided.minor') ]]}
            onChange={kind => settings.change({ ...prefs, tf: { kind } })} />
        </section>}
        {prefs.instrument === 'guitar' && <section className={styles.settingsSection}>
          <h3>{t('guided.doubleStop')}</h3>
          <div className={styles.fields}>
            <GuidedSelect label={t('guided.dsScale')} field={field('doubleStop.scale')} value={prefs.doubleStop.scale}
              options={CT.SCALES.filter(scale => scaleNames.includes(scale.id)).map(scale => [scale.id, scale.name])}
              onChange={scale => settings.change({ ...prefs, doubleStop: { ...prefs.doubleStop, scale } })} />
            <GuidedSelect label={t('guided.interval')} field={field('doubleStop.interval')} value={prefs.doubleStop.interval}
              options={[[ '3rd', t('guided.third') ], [ '6th', t('guided.sixth') ], [ '4th', t('guided.fourth') ]]}
              onChange={interval => settings.change({ ...prefs, doubleStop: { ...prefs.doubleStop, interval } })} />
            <GuidedSelect label={t('guided.pair')} field={field('doubleStop.stringPair')} value={prefs.doubleStop.stringPair.join('-')}
              options={getDoubleStopPairs(CT.TUNING_BY[prefs.tunings.guitar].open.length, prefs.doubleStop.interval)
                .map(pair => [pair.key, pair.label])}
              onChange={key => {
                const pair = getDoubleStopPairs(CT.TUNING_BY[prefs.tunings.guitar].open.length, prefs.doubleStop.interval).find(option => option.key === key);
                if (pair) settings.change({ ...prefs, doubleStop: { ...prefs.doubleStop, stringPair: pair.pair } });
              }} />
          </div>
        </section>}
      </fieldset>}
      {!saving && <details className={styles.settingsSection}>
        <summary>{t('guided.tools')}</summary>
        <ul className={styles.tools}>{tools().map(([hash, title]) => <li key={hash}><a href={`#${hash}`}>{title}</a></li>)}</ul>
      </details>}
    </div>
    <footer className={styles.actions}>
      {uid && !saving && !unauthorized && online && lookupFailed && <button type="button" onClick={() => void settings.refresh()}>{t('guided.retryGet')}</button>}
      {issue?.type === 'conflict' && <div className={styles.actions}>
        <button type="button" disabled={loading || !online} onClick={() => void settings.refresh('latest')}>{t('guided.latest')}</button>
        <button type="button" disabled={loading || !online} onClick={() => void settings.refresh('keep')}>{t('guided.keep')}</button>
      </div>}
      {issue?.type === 'uncertain' && <button type="button" disabled={saving || loading || lookupFailed || !online}
        onClick={() => void settings.save(true)}>{t('guided.retrySave')}</button>}
      <button type="button" className={styles.primary} disabled={!canSave} onClick={() => void settings.save()}>{t('guided.apply')}</button>
    </footer>
  </dialog>;
}
