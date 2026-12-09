// SC-3: 쪽 목록(썸네일·쪽 번호·상태). 좁은 폭은 위 가로 레일: 스크롤바 숨김 + 가로 스크롤 안 좌·우 끝 원형 `<` `>`(전역 가로 스크롤 규칙).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../../lib/i18n.mts';
import type { DocumentSurface } from '../../lib/pdfDoc';
import { pageStatus, type ScoreLayout } from '../../lib/score/scoreLayout.mts';
import { IconButton } from '../common/IconButton';
import styles from './ScorePage.module.css';

function PageThumb({ source, page, delay }: { source: DocumentSurface; page: number; delay: number }): React.ReactElement {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void source.getPage(page).then((surface) => surface.render(canvas.current as HTMLCanvasElement, 64, controller.signal)).catch(() => undefined);
    }, delay);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [source, page, delay]);
  return <canvas ref={canvas} className={styles.thumb} aria-hidden="true" />;
}

export function ScorePageRail(props: {
  source: DocumentSurface; layout: ScoreLayout; current: number; onPick: (page: number) => void;
}): React.ReactElement {
  const { source, layout, current, onPick } = props;
  const scroller = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    setEdge({ left: el.scrollLeft > 1, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 });
  }, []);
  useEffect(() => {
    measure();
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure, layout.pages.length]);
  useEffect(() => {
    scroller.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [current]);
  const by = (dir: -1 | 1) => scroller.current?.scrollBy({ left: dir * (scroller.current.clientWidth * 0.8), behavior: 'smooth' });

  return (
    <nav className={styles.rail} aria-label={t('score.rail.aria')} id="scorePageRail">
      {edge.left && <IconButton icon="prev" label={t('score.rail.prev')} className={`${styles.railBtn} ${styles.railLeft}`} onClick={() => by(-1)} />}
      <div className={styles.railScroll} ref={scroller} onScroll={measure}>
        {layout.pages.map((page, index) => {
          const info = pageStatus(layout, page);
          const text = info.status === 'excluded' ? t('score.rail.excluded')
            : info.status === 'review' ? t('score.rail.review', { n: info.review })
            : info.status === 'fixed' ? t('score.rail.fixed')
            : info.status === 'empty' ? t('score.rail.empty')
            : t('score.rail.measures', { n: info.measures });
          return (
            <button key={page.page} type="button" className={styles.railItem} data-status={info.status}
              aria-current={current === page.page ? 'page' : undefined}
              data-align-group="railItems:top"
              onClick={() => onPick(page.page)}>
              <PageThumb source={source} page={page.page} delay={index * 40} />
              <span className={styles.railNum}>{t('score.rail.page', { n: page.page })}</span>
              <span className={styles.railState}>{text}</span>
            </button>
          );
        })}
      </div>
      {edge.right && <IconButton icon="disclosure" label={t('score.rail.next')} className={`${styles.railBtn} ${styles.railRight}`} onClick={() => by(1)} />}
    </nav>
  );
}
