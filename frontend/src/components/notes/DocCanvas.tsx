import React, { useEffect, useRef, useState } from 'react';
import { clearPageCanvas, type DocumentSurface } from '../../lib/pdfDoc';
import styles from './DocViewer.module.css';

interface Frame {
  number: number;
  width: number;
  canvas: HTMLCanvasElement;
  controller: AbortController;
  rendered: Promise<number>;
}

function renderFrame(source: DocumentSurface, number: number, width: number): Frame {
  const controller = new AbortController();
  const canvas = document.createElement('canvas');
  const rendered = source.getPage(number).then(async (page) => {
    await page.render(canvas, width, controller.signal);
    return page.height / page.width;
  });
  return { number, width, canvas, controller, rendered };
}

function release(frame: Frame | undefined) {
  if (!frame) return;
  frame.controller.abort();
  clearPageCanvas(frame.canvas);
}

interface Props {
  source: DocumentSurface;
  page: number;
  width: number;
  scale: number;
  onError(): void;
  children(ratio: number): React.ReactNode;
}

export function DocCanvas({ source, page, width, scale, onError, children }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const shown = useRef<Frame>();
  const ahead = useRef<Frame>();
  const [ready, setReady] = useState<{ page: number; ratio: number }>();

  useEffect(() => () => {
    release(shown.current);
    release(ahead.current);
    shown.current = ahead.current = undefined;
  }, []);

  useEffect(() => {
    if (!width) return;
    let frame = ahead.current;
    ahead.current = undefined;
    if (frame?.number !== page || frame.width !== width) {
      release(frame);
      frame = renderFrame(source, page, width);
    }
    const active = frame;
    if (shown.current?.number !== page) {
      host.current?.replaceChildren();
      release(shown.current);
      shown.current = undefined;
      setReady(undefined);
    }
    void active.rendered.then((ratio) => {
      if (active.controller.signal.aborted || !host.current) return;
      host.current.replaceChildren(active.canvas);
      release(shown.current);
      shown.current = active;
      setReady({ page, ratio });
      if (page < source.pages) {
        const next = renderFrame(source, page + 1, width);
        ahead.current = next;
        void next.rendered.catch(() => {
          if (ahead.current === next) {
            ahead.current = undefined;
            release(next);
          }
        });
      }
    }).catch(() => {
      if (!active.controller.signal.aborted) onError();
    });
    return () => {
      if (shown.current !== active) release(active);
    };
  }, [source, page, width]);

  const visible = shown.current?.number === page && ready?.page === page;
  return <div id="docPaper" className={styles.paper} data-page={visible ? page : undefined}
    ref={(paper) => {
      if (!paper) return;
      paper.style.width = `${width}px`;
      paper.style.aspectRatio = `1 / ${ready?.ratio ?? 1.414}`;
      paper.style.transform = `scale(${scale})`;
    }}>
    <div className={styles.canvas} ref={host} />
    {visible && children(ready.ratio)}
  </div>;
}
