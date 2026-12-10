// SC-5: TAB 띠 — 자른 마디를 한 줄로 이어 붙여 가로 전체에 알맞은 만큼만 보여 준다(쪽 넘김). 지금 마디는 바탕색으로 표시.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../lib/i18n.mts';
import type { MeasureRef } from '../../lib/score/scoreLayout.mts';
import { alignGeo, alignScale, alignedCrop, type AlignGeo } from '../../lib/score/scoreAlign.mts';
import { drawAligned, drawCrop, measureCrop, type CropBox, type PageCache } from '../../lib/score/scorePageCache';
import { flipStart, groupScale, itemWidth, packEnd, prevStart, type StripItem } from '../../lib/score/scoreStrip.mts';
import { IconButton } from '../common/IconButton';
import styles from './ScoreStrip.module.css';

export interface ScoreStripProps {
  cache: PageCache | null;
  order: MeasureRef[];
  cur: number;
  /** 지금 마디의 박 점 표시: 현재 박(0부터)·박 수·켜짐 */
  beat: number;
  beats: number;
  beatOn: boolean;
  onEdit?: () => void;
  editRef?: React.Ref<HTMLButtonElement>;
  /** 마디를 눌러 그 마디로 이동 */
  onPick: (index: number) => void;
  /** TAB만 보기(오선보·코드 이름 위쪽을 잘라 세로를 줄인다) */
  tabOnly?: boolean;
  /** 보이는 묶음이 바뀔 때: 지금 쪽의 처음·끝(미포함)과 이전 쪽의 처음(쪽 넘김 버튼용) */
  onRange?: (range: StripRange) => void;
}

export interface StripRange { start: number; end: number; prev: number }

/** 띠용 크롭: 이어 붙였을 때 위아래 이웃 단이 삐져 보이지 않게 아래 여백은 단 상자 끝으로 자른다 */
function stripCrop(m: MeasureRef): CropBox {
  const box = measureCrop(m.system, m.measure);
  return { ...box, y1: Math.min(box.y1, m.system.box[3]) };
}

/** 마디 한 칸: 쪽 캔버스에서 그 마디만 잘라 그린다 */
function Cell({ cache, m, geo, width, current, onPick }: { cache: PageCache | null; m: MeasureRef; geo: AlignGeo | null; width: number; current: boolean; onPick: () => void }): React.ReactElement {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cellRef = useRef<HTMLButtonElement>(null);
  // CSP 때문에 style 속성 대신 CSSOM으로 폭을 쓴다
  useLayoutEffect(() => { if (cellRef.current) cellRef.current.style.width = width + 'px'; }, [width]);
  const [state, setState] = useState<'idle' | 'ready' | 'failed'>('idle');
  const tab = m.system.tab;
  const key = `${m.page.page}:${m.system.id}:${m.measure.x0}:${m.measure.x1}:${tab ? tab.b + ',' + tab.g : ''}:${geo ? geo.gRef + ',' + geo.up + ',' + geo.down : ''}`;
  useEffect(() => {
    if (!cache || !canvas.current) { setState('idle'); return; }
    let alive = true;
    const target = canvas.current;
    setState('idle');
    void cache.get(m.page.page).then((source) => {
      if (!alive) return;
      const aligned = alignedCrop(m, geo);
      setState((aligned ? drawAligned(source, target, aligned) : drawCrop(source, target, stripCrop(m))) ? 'ready' : 'failed');
    }).catch((error) => {
      if (alive && !(error instanceof DOMException && error.name === 'AbortError')) setState('failed');
    });
    return () => { alive = false; };
    // measure 객체는 layout이 바뀔 때마다 새로 만들어지므로 그림이 달라지는 값(key)으로만 다시 그린다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cache, key]);
  return <button type="button" className={styles.cell} ref={cellRef} data-current={current ? 'true' : undefined} data-measure={m.measure.id}
    id={current ? 'scoreNow' : undefined} aria-current={current ? 'true' : undefined} aria-label={t('score.strip.cell', { n: m.number })} onClick={onPick}>
    <span className={styles.num}>{m.number}</span>
    <canvas ref={canvas} className={styles.canvas} aria-hidden="true" data-state={state} />
    {state === 'failed' && <span role="alert" className={styles.fail}>{t('score.page.failed')}</span>}
  </button>;
}

export function ScoreStrip(props: ScoreStripProps): React.ReactElement {
  const { cache, order, cur, beat, beats, beatOn, onEdit, editRef, onPick, tabOnly = false, onRange } = props;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const startRef = useRef(0);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setWidth(el.clientWidth);
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // TAB 줄 간격을 모든 마디에서 같게 맞추므로 가로 폭도 같은 배율을 따른다
  const geo = useMemo(() => alignGeo(order, { tabOnly }), [order, tabOnly]);
  const items: StripItem[] = order.map((m) => ({ frac: (m.measure.x1 - m.measure.x0) * alignScale(m, geo) }));
  const start = flipStart(items, startRef.current, cur, width);
  startRef.current = start;
  const end = width > 0 ? packEnd(items, start, width) : start;
  const shown = order.slice(start, end);
  const scale = groupScale(items, start, end, width);
  const now = order[cur] ?? null;
  const prev = width > 0 ? prevStart(items, start, width) : Math.max(0, start - 1);
  // onRange는 부모가 useCallback으로 고정해 넘긴다
  useEffect(() => { onRange?.({ start, end, prev }); }, [start, end, prev, onRange]);

  return <div className={styles.strip} id="scoreStrip">
    <div className={styles.head}>
      <span className={styles.label} data-align-group="scoreStripHead:center-y">
        {now ? t('score.practice.now', { n: now.number, page: now.page.page }) : ''}
      </span>
      {onEdit && now && <IconButton ref={editRef} icon="edit" label={t('score.practice.fix', { n: now.number })} id="scoreFixBtn"
        data-align-group="scoreStripHead:center-y" onClick={onEdit} />}
      {beats > 0 && <span className={styles.beats} id="scoreBeats" role="img" data-align-group="scoreStripHead:center-y"
        aria-label={t('score.practice.beat', { beat: beat + 1, beats })}>
        {Array.from({ length: beats }, (_, i) => <span key={i} className={styles.dot} data-now={beatOn && i === beat ? 'true' : undefined} />)}
        <span className={styles.beatLabel}>{beatOn ? t('score.practice.beat', { beat: beat + 1, beats }) : t('score.practice.beats', { beats })}</span>
      </span>}
      <span className={styles.grow} />
      <span className={styles.range}>{shown.length > 0 ? t('score.strip.range', { from: shown[0].number, to: shown[shown.length - 1].number }) : ''}</span>
    </div>
    <div className={styles.row} ref={box}>
      {width > 0 && shown.map((m) => <Cell key={m.measure.id} cache={cache} m={m} geo={geo} width={Math.floor(itemWidth(items[m.number - 1], width) * scale)}
        current={m.number - 1 === cur} onPick={() => onPick(m.number - 1)} />)}
    </div>
  </div>;
}
