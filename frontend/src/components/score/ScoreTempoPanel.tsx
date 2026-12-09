// SC-3: `박자·템포` 탭 — 기본 BPM·박자와 마디 n부터 바뀌는 변경 목록(화면 계약 §2). 값이 맞을 때마다 바로 저장 요청을 올린다.
import React, { useMemo, useState } from 'react';
import { t } from '../../lib/i18n.mts';
import { TEMPO_DENS, measureOrder, validateTempoField, type ScoreLayout, type ScoreTempo, type TempoChange } from '../../lib/score/scoreLayout.mts';
import { IconButton } from '../common/IconButton';
import styles from './ScorePage.module.css';

interface Row { n: string; bpm: string; num: string; den: string }

function rowsFrom(tempo: ScoreTempo, order: string[]): Row[] {
  return tempo.changes
    .map((c) => ({ at: order.indexOf(c.measureId), c }))
    .filter((r) => r.at >= 0)
    .map(({ at, c }) => ({ n: String(at + 1), bpm: c.bpm === undefined ? '' : String(c.bpm), num: c.num === undefined ? '' : String(c.num), den: c.den === undefined ? '' : String(c.den) }));
}

/** 입력 행 → 서버 모양. 문제가 있으면 오류 문구 키 */
function toChanges(rows: Row[], order: string[]): { changes: TempoChange[] } | { error: 'range' | 'dup' | 'empty' | 'meter' } {
  const seen = new Set<number>();
  const changes: TempoChange[] = [];
  for (const r of rows) {
    const n = Number(r.n);
    if (!Number.isInteger(n) || n < 1 || n > order.length) return { error: 'range' };
    if (seen.has(n)) return { error: 'dup' };
    seen.add(n);
    const change: TempoChange = { measureId: order[n - 1] };
    if (r.bpm.trim() !== '') {
      const bpm = Math.round(Number(r.bpm) * 10) / 10;
      if (validateTempoField('bpm', bpm)) return { error: 'range' };
      change.bpm = bpm;
    }
    const hasNum = r.num.trim() !== '', hasDen = r.den.trim() !== '';
    if (hasNum !== hasDen) return { error: 'meter' };
    if (hasNum) {
      if (validateTempoField('num', Number(r.num)) || validateTempoField('den', Number(r.den))) return { error: 'range' };
      change.num = Number(r.num); change.den = Number(r.den);
    }
    if (change.bpm === undefined && change.num === undefined) return { error: 'empty' };
    changes.push(change);
  }
  changes.sort((a, b) => order.indexOf(a.measureId) - order.indexOf(b.measureId));
  return { changes };
}

export function ScoreTempoPanel(props: { layout: ScoreLayout; tempo: ScoreTempo; onChange: (tempo: ScoreTempo) => void }): React.ReactElement {
  const { layout, tempo, onChange } = props;
  const order = useMemo(() => measureOrder(layout).map((m) => m.measure.id), [layout]);
  const [base, setBase] = useState({ bpm: String(tempo.base.bpm), num: String(tempo.base.num), den: String(tempo.base.den) });
  const [rows, setRows] = useState<Row[]>(() => rowsFrom(tempo, order));
  const [error, setError] = useState<string>();

  const emit = (nextBase: typeof base, nextRows: Row[]) => {
    const bpm = Math.round(Number(nextBase.bpm) * 10) / 10, num = Number(nextBase.num), den = Number(nextBase.den);
    if (validateTempoField('bpm', bpm) || validateTempoField('num', num) || validateTempoField('den', den)) { setError(t('score.tempo.err')); return; }
    const parsed = toChanges(nextRows, order);
    if ('error' in parsed) {
      setError(parsed.error === 'dup' ? t('score.tempoTab.dup') : parsed.error === 'empty' ? t('score.tempoTab.empty') : parsed.error === 'meter' ? t('score.tempoTab.meter') : t('score.tempoTab.range', { max: order.length }));
      return;
    }
    setError(undefined);
    onChange({ base: { bpm, num, den }, changes: parsed.changes });
  };
  const editBase = (patch: Partial<typeof base>) => { const next = { ...base, ...patch }; setBase(next); emit(next, rows); };
  const editRow = (index: number, patch: Partial<Row>) => { const next = rows.map((r, i) => (i === index ? { ...r, ...patch } : r)); setRows(next); emit(base, next); };
  const addRow = () => {
    const last = rows.reduce((m, r) => Math.max(m, Number(r.n) || 1), 1);
    const next = [...rows, { n: String(Math.min(order.length, last + 1)), bpm: '', num: '', den: '' }];
    setRows(next);
    setError(t('score.tempoTab.empty'));
  };
  const removeRow = (index: number) => { const next = rows.filter((_, i) => i !== index); setRows(next); emit(base, next); };

  return (
    <section className={styles.tempoPanel} id="scoreTempoPanel" aria-label={t('score.tab.tempo')}>
      <div className={styles.tempoBase}>
        <label>{t('score.tempo.bpm')}
          <input type="number" inputMode="decimal" min={20} max={400} step={0.1} value={base.bpm} onChange={(e) => editBase({ bpm: e.target.value })} />
        </label>
        <label>{t('score.tempo.meter')}
          <span className={styles.meterRow}>
            <input type="number" min={1} max={32} step={1} value={base.num} aria-label={t('score.tempo.num')} onChange={(e) => editBase({ num: e.target.value })} />
            <span aria-hidden="true">/</span>
            <select value={base.den} aria-label={t('score.tempo.den')} onChange={(e) => editBase({ den: e.target.value })}>
              {TEMPO_DENS.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </span>
        </label>
      </div>
      <h2 className={styles.sectionTitle}>{t('score.tempoTab.changes')}</h2>
      <ul className={styles.changeList}>
        {rows.map((row, index) => (
          <li key={index} className={styles.changeRow} data-align-group={`chg${index}:center-y`}>
            <label>{t('score.tempoTab.from')}
              <input type="number" min={1} max={order.length} step={1} value={row.n} onChange={(e) => editRow(index, { n: e.target.value })} />
            </label>
            <label>{t('score.tempo.bpm')}
              <input type="number" inputMode="decimal" min={20} max={400} step={0.1} value={row.bpm} placeholder="—" onChange={(e) => editRow(index, { bpm: e.target.value })} />
            </label>
            <label>{t('score.tempo.meter')}
              <span className={styles.meterRow}>
                <input type="number" min={1} max={32} step={1} value={row.num} placeholder="—" aria-label={t('score.tempo.num')} onChange={(e) => editRow(index, { num: e.target.value })} />
                <span aria-hidden="true">/</span>
                <select value={row.den} aria-label={t('score.tempo.den')} onChange={(e) => editRow(index, { den: e.target.value })}>
                  <option value="">—</option>
                  {TEMPO_DENS.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </span>
            </label>
            <IconButton icon="delete" label={t('score.tempoTab.remove')} onClick={() => removeRow(index)} />
          </li>
        ))}
      </ul>
      <button type="button" className={styles.outlineBtn} id="scoreTempoAdd" onClick={addRow}>{t('score.tempoTab.add')}</button>
      {error && <p role="alert" className={styles.tempoErr}>{error}</p>}
    </section>
  );
}
