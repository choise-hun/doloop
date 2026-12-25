import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SongPresetDto } from '../../lib/apiClient';
import { t } from '../../lib/i18n.mts';
import { IconButton } from '../common/IconButton';
import { Sheet } from '../common/Sheet';
import controls from '../common/controls.module.css';
import styles from './PlayerSheets.module.css';

type FormatTime = (seconds: number | null, tenths?: boolean) => string;

export function LoopSheet({ a, b, format, onClose, onSet, onNudge, onClear, onArm, error, dialogRef }: {
  a: number | null;
  b: number | null;
  format: FormatTime;
  onClose: () => void;
  onSet: (point: 'a' | 'b') => void;
  onNudge: (point: 'a' | 'b', amount: number) => void;
  onClear: () => void;
  onArm: () => void;
  error: string;
  dialogRef: React.RefObject<HTMLDialogElement>;
}) {
  return (
    <Sheet id="loopSheet" dialogRef={dialogRef} title={t('practice.loopBox')} closeLabel={t('practice.recPopClose')} onClose={onClose}
      footer={<>
        <button type="button" id="clearBtn" className={controls.danger} onClick={onClear}>{t('practice.ariaClearLoop')}</button>
        <button type="button" id="armLoop" className={controls.primary} onClick={onArm}>{t('practice.armLoop')}</button>
      </>}>
      {(['a', 'b'] as const).map((point) => {
        const start = point === 'a';
        const label = t(start ? 'practice.pointStart' : 'practice.pointEnd');
        return (
          <div key={point} className={styles.point}>
            <small>{label}</small>
            <div className={styles.pointKeys}>
              <button type="button" className={`${controls.round} ${styles.step}`} aria-label={t(start ? 'practice.ariaStepForwardA' : 'practice.ariaStepForwardB')}
                data-pt={point} data-d="-0.2" onClick={() => onNudge(point, -0.2)}>−</button>
              <button type="button" className={styles.setPoint} id={start ? 'setA' : 'setB'} aria-label={`${label} · ${t('practice.setNow')}`}
                onClick={() => onSet(point)}>
                <b id={start ? 'aTime' : 'bTime'}>{format(start ? a : b, true)}</b>
                <small>{t('practice.setNow')}</small>
              </button>
              <button type="button" className={`${controls.round} ${styles.step}`} aria-label={t(start ? 'practice.ariaStepBackA' : 'practice.ariaStepBackB')}
                data-pt={point} data-d="0.2" onClick={() => onNudge(point, 0.2)}>+</button>
            </div>
          </div>
        );
      })}
      <p role="status" className={styles.error}>{error}</p>
    </Sheet>
  );
}

export function PresetSheet({ presets, selected, format, canSave, hint, onClose, onSelect, onSave, onUpdate, onDelete, dialogRef }: {
  presets: SongPresetDto[];
  selected: string;
  format: FormatTime;
  canSave: boolean;
  hint: string;
  onClose: () => void;
  onSelect: (id: string) => void;
  onSave: () => void;
  onUpdate: () => void;
  onDelete: () => void;
  dialogRef: React.RefObject<HTMLDialogElement>;
}) {
  const [query, setQuery] = useState('');
  const filtered = presets.length >= 6
    ? presets.filter((preset) => preset.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    : presets;

  return (
    <Sheet id="presetSheet" dialogRef={dialogRef} title={t('practice.presetSheet')} closeLabel={t('practice.recPopClose')} onClose={onClose}
      footer={<button type="button" id="btnSavePreset" className={controls.primary}
        aria-disabled={!canSave || undefined} onClick={onSave}>{t('practice.presetSaveNew')}</button>}>
      {presets.length >= 6 && <input type="search" className={styles.search} value={query}
        aria-label={t('practice.presetSearch')} placeholder={t('practice.presetSearch')}
        onChange={(event) => setQuery(event.target.value)} />}
      <div id="presetSelect-list" className={styles.presets}>
        {filtered.map((preset) => {
          const current = preset.id === selected;
          return (
            <div className={styles.preset} key={preset.id}>
              <button type="button" className={styles.pick} data-value={preset.id} aria-current={current || undefined}
                onClick={() => onSelect(preset.id)}>
                <i aria-hidden="true" />
                <b title={preset.name}>{preset.name}</b>
                <small>{format(preset.a, true)}–{format(preset.b, true)} · {preset.rate}× · {preset.waitSec > 0 ? t('practice.waitKey', { sec: preset.waitSec }) : t('practice.waitLeadNone')}</small>
              </button>
              {current && <>
                <IconButton icon="save" id="btnUpdatePreset" label={t('practice.presetUpdate')} size={44}
                  aria-disabled={!canSave || undefined} onClick={onUpdate} />
                <IconButton icon="delete" id="btnDeletePreset" label={t('practice.presetDeleteLabel')} size={44} onClick={onDelete} />
              </>}
            </div>
          );
        })}
        {filtered.length === 0 && <p className={styles.muted}>{t('practice.presetEmpty')}</p>}
      </div>
      <p id="presetHint" role="status" className={styles.error}>{hint}</p>
    </Sheet>
  );
}

export function RecordingSheet({ stream, time, context, driveNotice, onDiscard, onStop }: {
  stream: MediaStream | null;
  time: string;
  context: string;
  driveNotice?: string;
  onDiscard: () => void;
  onStop: () => void;
}) {
  const sheet = useRef<HTMLElement>(null);
  const wave = useRef<SVGSVGElement>(null);
  const stop = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const panel = sheet.current;
    const previous = document.activeElement;
    stop.current?.focus({ preventScroll: true });
    return () => {
      if (panel?.contains(document.activeElement) && previous instanceof HTMLElement) {
        previous.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    if (!stream || !wave.current || typeof AudioContext === 'undefined') return;
    const bars = Array.from(wave.current.querySelectorAll('rect'));
    let audio: AudioContext | undefined;
    let timer: number | undefined;
    try {
      audio = new AudioContext();
      const analyser = audio.createAnalyser();
      audio.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const span = Math.floor(samples.length / bars.length);
      timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        bars.forEach((bar, index) => {
          let peak = 0;
          for (let i = index * span; i < (index + 1) * span; i++) peak = Math.max(peak, Math.abs(samples[i]));
          const height = Math.max(0.5, Math.min(100, peak * 100));
          bar.setAttribute('y', String((100 - height) / 2));
          bar.setAttribute('height', String(height));
        });
      }, 80);
      void audio.resume().catch(() => { /* 입력 파형 없이 녹음은 계속된다 */ });
    } catch {
      // 분석기를 제공하지 않는 환경에서도 녹음과 정지는 계속 동작한다.
    }
    return () => {
      window.clearInterval(timer);
      if (audio) void audio.close().catch(() => { /* 이미 닫힌 분석기 */ });
    };
  }, [stream]);

  return (
    <section ref={sheet} id="recordingSheet" className={styles.recording} aria-label={t('practice.recordingNow')}>
      <small>{t('practice.recordingNow')} · {context}</small>
      <b className={styles.elapsed} id="recT">{time}</b>
      <svg ref={wave} className={styles.wave} viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true">
        {Array.from({ length: 40 }, (_, index) => <rect key={index} x={index * 10} y="49.75" width="7" height="0.5" />)}
      </svg>
      <div className={styles.scale} aria-hidden="true"><span>−24 dB</span><span>−12</span><span>0</span></div>
      {driveNotice && <small>{driveNotice}</small>}
      <div className={styles.recordActions}>
        <button type="button" id="discardRecording" onClick={onDiscard}>{t('practice.discardRecording')}</button>
        <button type="button" ref={stop} id="stopRecording" className={styles.stop}
          aria-label={t('practice.ariaStopRecUpload')} onClick={onStop}><i aria-hidden="true" /></button>
        <small>{t('practice.stopSavesTake')}</small>
      </div>
    </section>
  );
}
