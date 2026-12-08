import React, { useEffect, useRef, useState } from 'react';
import {
  annotationId, distanceToSegmentSquared, simplifyStroke,
  type AnnotationData, type AnnotationOp, type PenColor, type Pin, type Point, type Stroke,
} from '../../lib/annotations.mts';
import { t } from '../../lib/i18n.mts';
import styles from './DocViewer.module.css';

export type DocTool = 'view' | 'pen' | 'hl' | 'erase' | 'pin';

interface Gesture {
  id: number;
  pointerType: string;
  tool: DocTool;
  points: Point[];
  erased: Set<string>;
}

interface Props {
  id?: string;
  onGesture?(active: boolean): void;
  ratio: number;
  tool: DocTool;
  color: PenColor;
  finger: boolean;
  penDown: React.MutableRefObject<boolean>;
  enabled: boolean;
  data: AnnotationData;
  edit(ops: AnnotationOp[]): boolean;
}

function path(points: number[], ratio: number) {
  let value = '';
  for (let index = 0; index < points.length; index += 2) {
    value += (index === 0 ? 'M' : 'L') + points[index] + ' ' + points[index + 1] * ratio;
  }
  if (points.length === 2) value += 'h0.00001';
  return value;
}

function StrokePath({ stroke, ratio }: { stroke: Stroke; ratio: number }) {
  return <path className={styles.stroke} data-color={stroke.c} data-highlight={stroke.t === 'hl'}
    d={path(stroke.p, ratio)} strokeWidth={stroke.w} />;
}

export function AnnotationLayer({ id = 'docAnnotationLayer', onGesture, ratio, tool, color, finger, penDown, enabled, data, edit }: Props) {
  const gesture = useRef<Gesture>();
  const [preview, setPreview] = useState<Stroke>();
  const [erased, setErased] = useState<ReadonlySet<string>>();
  const [memo, setMemo] = useState<Pin>();
  const gestureCallback = useRef(onGesture);
  gestureCallback.current = onGesture;
  useEffect(() => () => {
    if (gesture.current) gestureCallback.current?.(false);
  }, []);
  const point = (element: SVGSVGElement, event: Pick<PointerEvent, 'clientX' | 'clientY'>): Point => {
    const rect = element.getBoundingClientRect();
    const coordinate = (value: number) => Math.round(Math.max(0, Math.min(1, value)) * 10000) / 10000;
    return [coordinate((event.clientX - rect.left) / rect.width), coordinate((event.clientY - rect.top) / rect.height)];
  };
  const drawing = (points: number[], mode: DocTool, id: string): Stroke => ({
    id,
    t: mode === 'hl' ? 'hl' : 'pen',
    c: mode === 'hl' ? 'yellow' : color,
    w: mode === 'hl' ? 0.018 : 0.004,
    p: points,
  });
  const collect = (current: Gesture, location: Point) => {
    if (current.tool === 'erase') {
      const position: Point = [location[0], location[1] * ratio];
      for (const stroke of data.strokes) {
        if (current.erased.has(stroke.id)) continue;
        const hit = (0.012 + stroke.w / 2) ** 2;
        let from: Point = [stroke.p[0], stroke.p[1] * ratio];
        for (let index = 0; index < stroke.p.length; index += 2) {
          const to: Point = [stroke.p[index], stroke.p[index + 1] * ratio];
          if (distanceToSegmentSquared(position, from, to) <= hit) {
            current.erased.add(stroke.id);
            break;
          }
          from = to;
        }
      }
      setErased(new Set(current.erased));
    } else if (current.tool === 'pen' || current.tool === 'hl') {
      const last = current.points[current.points.length - 1];
      if (last?.[0] !== location[0] || last?.[1] !== location[1]) current.points.push(location);
      setPreview(drawing(current.points.flatMap((p) => [...p]), current.tool, ''));
    }
  };
  const finish = (event: React.PointerEvent<SVGSVGElement>, commit: boolean) => {
    const current = gesture.current;
    if (!current || current.id !== event.pointerId) return;
    gesture.current = undefined;
    if (current.pointerType === 'pen') penDown.current = false;
    if (commit) {
      const location = point(event.currentTarget, event);
      collect(current, location);
      if (current.tool === 'pin') {
        setMemo({ id: annotationId('n'), x: location[0], y: location[1], text: '' });
      } else if (current.tool === 'erase') {
        edit([...current.erased].map((id) => ({ type: 'removeStroke', id })));
      } else {
        edit([{ type: 'addStroke', stroke: drawing(simplifyStroke(current.points), current.tool, annotationId('s')) }]);
      }
    }
    setPreview(undefined);
    setErased(undefined);
    onGesture?.(false);
  };
  const pinIndex = memo ? data.pins.findIndex((pin) => pin.id === memo.id) : -1;
  return <>
    <svg id={id || undefined} className={styles.layer} data-finger={finger && tool !== 'view'}
      data-tool={tool} viewBox={`0 0 1 ${ratio}`} preserveAspectRatio="none" aria-hidden="true"
      onPointerDown={(event) => {
        if (!enabled || tool === 'view' || gesture.current || event.button !== 0) return;
        if (event.pointerType === 'touch' && (!finger || penDown.current)) return;
        if (!['pen', 'mouse', 'touch'].includes(event.pointerType)) return;
        event.preventDefault();
        const current: Gesture = {
          id: event.pointerId, pointerType: event.pointerType, tool, points: [], erased: new Set(),
        };
        gesture.current = current;
        onGesture?.(true);
        if (event.pointerType === 'pen') penDown.current = true;
        // Synthetic PointerEvents have no native capture and still exercise the handlers.
        if (event.nativeEvent.isTrusted) event.currentTarget.setPointerCapture(event.pointerId);
        collect(current, point(event.currentTarget, event));
      }}
      onPointerMove={(event) => {
        const current = gesture.current;
        if (!current || current.id !== event.pointerId) return;
        const samples = event.nativeEvent.getCoalescedEvents?.();
        for (const sample of samples?.length ? samples : [event.nativeEvent]) {
          collect(current, point(event.currentTarget, sample));
        }
      }}
      onPointerUp={(event) => finish(event, true)}
      onPointerCancel={(event) => finish(event, false)}
      onLostPointerCapture={(event) => finish(event, false)}
    >
      {data.strokes.filter((stroke) => !erased?.has(stroke.id)).map((stroke) =>
        <StrokePath key={stroke.id} stroke={stroke} ratio={ratio} />)}
      {preview && <StrokePath stroke={preview} ratio={ratio} />}
    </svg>
    {data.pins.map((pin, index) => <button type="button" key={pin.id} className={styles.pin}
      ref={(button) => {
        if (!button) return;
        button.style.left = `${pin.x * 100}%`;
        button.style.top = `${pin.y * 100}%`;
      }}
      aria-label={t('notes.viewer.pinNumber', { n: index + 1 })}
      aria-expanded={memo?.id === pin.id} onClick={() => { if (enabled && !penDown.current) setMemo(pin); }}
    >{index + 1}</button>)}
    {memo && <form className={styles.memo}
      ref={(form) => { if (form) form.style.top = `${Math.min(memo.y * 100, 72)}%`; }}
      onSubmit={(event) => {
        event.preventDefault();
        const text = memo.text.trim();
        if (text && edit([{ type: 'upsertPin', pin: { ...memo, text } }])) setMemo(undefined);
      }}
      onKeyDown={(event) => { if (event.key === 'Escape') setMemo(undefined); }}
    >
      <label>{t('notes.viewer.pinNumber', { n: pinIndex < 0 ? data.pins.length + 1 : pinIndex + 1 })}
        <textarea autoFocus maxLength={500} value={memo.text} onChange={(event) => setMemo({ ...memo, text: event.target.value })} />
      </label>
      <div className={styles.actions}>
        {pinIndex >= 0 && <button type="button" onClick={() => {
          if (edit([{ type: 'removePin', id: memo.id }])) setMemo(undefined);
        }}>{t('notes.ws.delete')}</button>}
        <button type="button" onClick={() => setMemo(undefined)}>{t('notes.ws.cancel')}</button>
        <button type="submit" disabled={!memo.text.trim()}>{t('notes.viewer.done')}</button>
      </div>
    </form>}
  </>;
}
