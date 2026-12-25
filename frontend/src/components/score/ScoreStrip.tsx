// DC-3a: 지금 마디와 다음 마디 두 개를 나란히 보여 준다. 지금은 진하게 + 박자 점·진행선, 다음은 옅게(화면계약_악보연습.md §7.3)
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../lib/i18n.mts';
import type { MeasureRef } from '../../lib/score/scoreLayout.mts';
import { alignGeo, alignScale, alignedCrop, type AlignGeo } from '../../lib/score/scoreAlign.mts';
import { drawAligned, drawCrop, measureCrop, type CropBox, type PageCache } from '../../lib/score/scorePageCache';
import { pairWidths } from '../../lib/score/scoreStrip.mts';
import styles from './ScoreStrip.module.css';

export interface ScoreStripProps {
  cache: PageCache | null;
  order: MeasureRef[];
  cur: number;
  /** 지금 마디의 박 점 표시: 현재 박(0부터)·박 수·켜짐 */
  beat: number;
  beats: number;
  beatOn: boolean;
  /** 마디를 눌러 그 마디로 이동 */
  onPick: (index: number) => void;
  /** TAB만 보기(오선보·코드 이름 위쪽을 잘라 세로를 줄인다) */
  tabOnly?: boolean;
}

/** 띠용 크롭: 이어 붙였을 때 위아래 이웃 단이 삐져 보이지 않게 아래 여백은 단 상자 끝으로 자른다 */
function stripCrop(m: MeasureRef): CropBox {
  const box = measureCrop(m.system, m.measure);
  return { ...box, y1: Math.min(box.y1, m.system.box[3]) };
}

/** 마디 한 칸: 쪽 캔버스에서 그 마디만 잘라 그린다 */
function Cell({ cache, m, geo, width, current, onPick, children }: { cache: PageCache | null; m: MeasureRef; geo: AlignGeo | null; width: number; current: boolean; onPick: () => void; children?: React.ReactNode }): React.ReactElement {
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
    <span className={styles.label}><b>{m.number}</b><small>{t(current ? 'score.strip.now' : 'score.strip.next')}</small></span>
    <canvas ref={canvas} className={styles.canvas} aria-hidden="true" data-state={state} />
    {state === 'failed' && <span role="alert" className={styles.fail}>{t('score.page.failed')}</span>}
    {children}
  </button>;
}

export function ScoreStrip({ cache, order, cur, beat, beats, beatOn, onPick, tabOnly = false }: ScoreStripProps): React.ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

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
  const frac = (m: MeasureRef) => (m.measure.x1 - m.measure.x0) * alignScale(m, geo);
  const now = order[cur];
  const next = order[cur + 1];
  const widths = now ? pairWidths(frac(now), next ? frac(next) : null, width) : { now: 0, next: 0 };

  return <div className={styles.pair} id="scoreStrip" ref={box}>
    {width > 0 && now && <Cell key={now.measure.id} cache={cache} m={now} geo={geo} width={widths.now} current onPick={() => onPick(cur)}>
      {beats > 0 && <span className={styles.beats} id="scoreBeats" role="img"
        aria-label={beatOn ? t('score.practice.beat', { beat: beat + 1, beats }) : t('score.practice.beats', { beats })}>
        {Array.from({ length: beats }, (_, i) => <i key={i} data-now={beatOn && i === beat ? 'true' : undefined} />)}
      </span>}
    </Cell>}
    {width > 0 && next && <Cell key={next.measure.id} cache={cache} m={next} geo={geo} width={widths.next} current={false} onPick={() => onPick(cur + 1)} />}
  </div>;
}
