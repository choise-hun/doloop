// SC-4: 연습 화면의 마디 한 칸 — 쪽 캔버스 캐시에서 그 마디만 잘라 그린다(화면 계약 §2 마디 표시·박 진행 점·연필).
import React, { useEffect, useRef, useState } from 'react';
import { t } from '../../lib/i18n.mts';
import type { MeasureRef } from '../../lib/score/scoreLayout.mts';
import { drawCrop, measureCrop, type PageCache } from '../../lib/score/scorePageCache';
import { IconButton } from '../common/IconButton';
import styles from './ScoreMeasureView.module.css';

export interface ScoreMeasureViewProps {
  cache: PageCache | null;
  measure: MeasureRef | null;
  /** now 지금 · next 다음 · later/peek: 넓은 화면에서만 보이는 3번째·4번째(4번째는 절반만 보이고 흐림) */
  kind: 'now' | 'next' | 'later' | 'peek';
  /** 지금 마디만: 현재 박(0부터), 박 수. 박 점 표시용 */
  beat?: number;
  beats?: number;
  /** 연습 중에만 박 점을 켠다 */
  beatOn?: boolean;
  /** 지금 마디만: 연필 */
  onEdit?: () => void;
  editRef?: React.Ref<HTMLButtonElement>;
}

export function ScoreMeasureView(props: ScoreMeasureViewProps): React.ReactElement {
  const { cache, measure, kind, beat = 0, beats = 0, beatOn = false, onEdit, editRef } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<'idle' | 'ready' | 'failed'>('idle');
  const measureId = measure?.measure.id;
  const key = measure ? `${measure.page.page}:${measure.system.id}:${measure.measure.x0}:${measure.measure.x1}` : '';

  useEffect(() => {
    if (!cache || !measure || !canvas.current) { setState('idle'); return; }
    let alive = true;
    const target = canvas.current;
    setState('idle');
    void cache.get(measure.page.page).then((source) => {
      if (!alive) return;
      setState(drawCrop(source, target, measureCrop(measure.system, measure.measure)) ? 'ready' : 'failed');
    }).catch((error) => {
      if (alive && !(error instanceof DOMException && error.name === 'AbortError')) setState('failed');
    });
    return () => { alive = false; };
    // measure 객체는 layout이 바뀔 때마다 새로 만들어지므로 그림이 달라지는 값(key)으로만 다시 그린다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cache, key]);

  if (!measure) {
    return <div className={styles.box} data-kind={kind} data-empty="true">
      <p className={styles.empty} role="status">{t('score.practice.last')}</p>
    </div>;
  }
  const label = kind === 'now'
    ? t('score.practice.now', { n: measure.number, page: measure.page.page })
    : kind === 'next'
      ? t('score.practice.next', { n: measure.number, page: measure.page.page })
      : t('score.practice.later', { n: measure.number });
  const id = kind === 'now' ? 'scoreNow' : kind === 'next' ? 'scoreNext' : undefined;
  return <div className={styles.box} data-kind={kind} data-measure={measureId} id={id} aria-hidden={kind === 'peek' ? 'true' : undefined}>
    <div className={styles.top} data-align-group={`measureTop-${kind}:center-y`}>
      <span className={styles.label} data-align-group={`measureTop-${kind}:center-y`}>{label}</span>
      {kind === 'now' && onEdit && <IconButton ref={editRef} icon="edit" label={t('score.practice.fix', { n: measure.number })} id="scoreFixBtn"
        data-align-group={`measureTop-${kind}:center-y`} onClick={onEdit} />}
    </div>
    <div className={styles.paper}>
      <canvas ref={canvas} className={styles.canvas} aria-hidden="true" data-state={state} />
      {state === 'failed' && <p role="alert" className={styles.fail}>{t('score.page.failed')}</p>}
    </div>
    {kind === 'now' && beats > 0 && <div className={styles.beats} id="scoreBeats" role="img"
      aria-label={t('score.practice.beat', { beat: beat + 1, beats })}>
      {Array.from({ length: beats }, (_, i) => <span key={i} className={styles.dot} data-now={beatOn && i === beat ? 'true' : undefined} />)}
      <span className={styles.beatLabel}>{beatOn ? t('score.practice.beat', { beat: beat + 1, beats }) : t('score.practice.beats', { beats })}</span>
    </div>}
  </div>;
}
