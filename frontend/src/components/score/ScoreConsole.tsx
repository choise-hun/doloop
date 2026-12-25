// DC-3 PLAYER · SCORES 계기판·메트로놈 조작줄·마디 구간 시트 — 화면계약_악보연습.md §7
// 그리기와 입력만 맡는다. 악보 상태는 ScoreCard, 영상 상태는 PracticePage가 가진다.
import React, { useState } from 'react';
import { t } from '../../lib/i18n.mts';
import { BPM_CYCLE } from '../../lib/score/scoreMetronome';
import { Sheet } from '../common/Sheet';
import controls from '../common/controls.module.css';
import {
  EndGlyph, MoveKey, PlayKey, RATE_CYCLE, StartGlyph, TransportFrame, nextRate, type RecKeyProps,
} from '../practice/PlayerConsole';
import consoleStyles from '../practice/PlayerConsole.module.css';
import sheetStyles from '../practice/PlayerSheets.module.css';
import { IconButton, NavIcon } from '../common/IconButton';
import type { ScoreTransport } from './ScoreCard';

export interface ScoreCellsProps {
  score: ScoreTransport;
  stacked: boolean;
  /** 영상 맞춤에서만 쓴다: 영상이 빠르기와 반복을 정한다 */
  video: { playing: boolean; rate: number; availRates: ReadonlyArray<number>; loops: number; countdownSec: number | null; onRate: (rate: number) => void };
  onMeasure: () => void;
}

export function ScoreCells({ score, stacked, video, onMeasure }: ScoreCellsProps): React.ReactElement {
  const sync = score.mode === 'sync';
  const live = sync ? video.playing : score.running;
  const bpm = Math.round(sync ? score.baseBpm * video.rate : score.bpm);
  const loops = sync ? video.loops : score.loops;
  return (
    <div className={consoleStyles.cells} id="scoreCells" data-stack={stacked || undefined}>
      <button type="button" className={consoleStyles.cell} id="scoreMeasureCell" aria-haspopup="dialog"
        aria-label={t(sync ? 'score.cell.measureSyncAria' : 'score.cell.measureAria', { n: score.cur, total: score.total })} onClick={onMeasure}>
        <small>{t('score.cell.measure')}</small>
        <b data-live={live || undefined} data-long={score.total > 99 || undefined}>{score.cur}<span>/{score.total}</span></b>
      </button>
      <button type="button" className={consoleStyles.cell} id="scoreBpmCell"
        aria-label={sync ? t('score.cell.bpmSyncAria', { bpm, rate: video.rate }) : t('score.cell.bpmAria', { bpm })}
        onClick={() => (sync ? video.onRate(nextRate(video.rate, video.availRates)) : score.act.nextBpm())}>
        <small>BPM</small>
        <b data-live>{bpm}</b>
        <span className={consoleStyles.ticks} aria-hidden="true">
          {sync ? RATE_CYCLE.map((r) => <i key={r} data-on={r === video.rate || undefined} />)
            : BPM_CYCLE.map((v) => <i key={v} data-on={v === bpm || undefined} />)}
        </span>
      </button>
      <div className={consoleStyles.cell} id="scoreLoopCount">
        <small>{sync && video.countdownSec != null ? t('practice.waitKey', { sec: video.countdownSec }) : t('practice.btnLoop')}</small>
        <b data-live={live || undefined} data-long={loops > 99 || undefined}>×{loops}</b>
      </div>
    </div>
  );
}

/** 메트로놈 조작줄. 이동 단위는 한 마디다 */
export function ScoreKeys({ score, onPlay, onStart, onNextSection, ...rec }: {
  score: ScoreTransport; onPlay: () => void; onStart: () => void; onNextSection: () => void;
} & RecKeyProps): React.ReactElement {
  const { act, sections } = score;
  const canStep = sections.length > 1 || (sections.length === 1 && score.sectionPicked === null);
  return (
    <TransportFrame side {...rec}
      read={<><b id="scoreBeatPos">{score.cur}.{score.beat + 1}</b><span> / {score.total}</span></>}
      tags={<>
        <button type="button" className={controls.key} id="scoreCountInKey" data-state={score.countIn ? 'on' : undefined}
          aria-pressed={score.countIn} onClick={act.toggleCountIn}>{t('score.key.countIn')}</button>
        <button type="button" className={controls.key} id="scoreClickKey" data-state={score.clickOn ? 'on' : undefined}
          aria-pressed={score.clickOn} onClick={act.toggleClick}>{t('score.key.click')}</button>
      </>}>
      <MoveKey id="startBtn" label={t(canStep ? 'score.tp.startOrPrev' : 'score.tp.toLoopStart')} onClick={onStart}><StartGlyph /></MoveKey>
      <MoveKey id="scorePrev" label={t('score.nav.prev')} disabled={score.cur <= 1} onClick={act.prev}><NavIcon icon="prev" size={24} /></MoveKey>
      <PlayKey playing={score.running} aria-pressed={score.running} label={t(score.running ? 'score.practice.stop' : 'score.practice.go')} onClick={onPlay} />
      <MoveKey id="scoreNext2" label={t('score.nav.next')} disabled={score.cur >= score.total} onClick={act.next}><NavIcon icon="disclosure" size={24} /></MoveKey>
      <MoveKey id="nextSectionBtn" label={t('score.nav.nextSection')} disabled={!canStep} onClick={onNextSection}><EndGlyph /></MoveKey>
    </TransportFrame>
  );
}

export const rangeText = (from: number, to: number) => (from === to ? t('score.section.one', { n: from }) : t('score.section.range', { from, to }));

/** 구간 이름과 범위. 녹음 시트의 문맥에도 쓴다 */
export function sectionText({ loop, total, sectionNow }: ScoreTransport): { name: string; range: string } {
  const on = loop.on && loop.a != null && loop.b != null;
  const [from, to] = on ? [loop.a, loop.b] : [1, total];
  return {
    name: sectionNow?.name ?? t(on ? 'score.section.current' : 'practice.fullSong'),
    range: rangeText(from as number, to as number),
  };
}

export function SectionSheet({ score, dialogRef, onClose, onNew, onUpdate, onDelete }: {
  score: ScoreTransport;
  dialogRef: React.RefObject<HTMLDialogElement>;
  onClose: () => void;
  onNew: () => void;
  /** 확인을 거쳐 저장한다. 실패하면 보여 줄 문구 */
  onUpdate: () => Promise<string | null>;
  onDelete: () => Promise<string | null>;
}): React.ReactElement {
  const { act, loop, total, sections, sectionNow, sectionPicked, sectionBlock } = score;
  const [error, setError] = useState('');
  const run = async (work: () => Promise<string | null>) => { setError(''); setError(await work() ?? ''); };
  const saved = loop.a != null && loop.b != null && sections.some((s) => s.from === loop.a && s.to === loop.b);
  // 시작·끝을 정했는데 저장한 구간 어디와도 다르면 `지금 구간` 줄이 따로 보이고, 새로 저장할 때도 그 범위를 쓴다
  const custom = loop.a != null && loop.b != null && !saved;
  const row = (key: string, name: string, from: number, to: number, current: boolean, tools?: React.ReactNode) => (
    <div key={key} className={sheetStyles.preset}>
      <button type="button" className={sheetStyles.pick} data-section={key} aria-current={current || undefined}
        onClick={() => { act.selectSection(key); onClose(); }}>
        <i aria-hidden="true" />
        <b title={name} data-layout-ignore={
          'G3: 구간 이름 말줄임(전체 이름은 title)' // i18n-keep: G3 레이아웃 무시 속성(DC-3b)
        }>{name}</b>
        <small>{t('score.section.detail', { range: rangeText(from, to), n: to - from + 1 })}</small>
      </button>
      {tools}
    </div>
  );
  return (
    <Sheet id="scoreSectionSheet" dialogRef={dialogRef} title={t('score.section.title')} closeLabel={t('practice.recPopClose')} onClose={onClose}
      footer={<>
        <button type="button" id="scoreLoopClear" className={controls.danger}
          disabled={loop.a == null && loop.b == null} onClick={act.clearLoop}>{t('practice.ariaClearLoop')}</button>
        <button type="button" id="scoreSectionNew" className={controls.primary} aria-disabled={sectionBlock !== null || undefined}
          onClick={() => {
            if (sectionBlock) { setError(t(sectionBlock === 'song' ? 'practice.presetNeedSong' : 'score.section.full')); return; }
            setError('');
            onNew();
          }}>{t(custom ? 'practice.presetSaveNew' : 'score.section.new')}</button>
      </>}>
      <div className={sheetStyles.presets}>
        {row('all', t('practice.fullSong'), 1, total, !loop.on)}
        {custom && row('loop', t('score.section.current'), loop.a as number, loop.b as number, loop.on)}
        {sections.map((s) => row(s.id, s.name, s.from, s.to, s.id === sectionNow?.id, s.id === sectionPicked && <>
          {!sectionNow && <IconButton icon="save" id="scoreSectionUpdate" label={t('practice.presetUpdate')} size={44} onClick={() => void run(onUpdate)} />}
          <IconButton icon="delete" id="scoreSectionDelete" label={t('score.section.delete')} size={44} onClick={() => void run(onDelete)} />
        </>))}
      </div>
      <p role="status" id="scoreSectionError" className={sheetStyles.error}>{error}</p>
      {(['a', 'b'] as const).map((point) => {
        const start = point === 'a';
        const n = loop[point];
        return (
          <div key={point} className={sheetStyles.point}>
            <small>{t(start ? 'practice.pointStart' : 'practice.pointEnd')}</small>
            <div className={sheetStyles.pointKeys} data-layout-ignore={
              'G9a: 시안의 −/+ 원 버튼과 사각 값 칸' // i18n-keep: G9a 레이아웃 무시 속성(DC-3b)
            }>
              <button type="button" className={`${controls.round} ${sheetStyles.step}`} aria-label={t(start ? 'score.tp.aEarlier' : 'score.tp.bEarlier')}
                onClick={() => act.nudgePoint(point, -1)}>−</button>
              <button type="button" className={sheetStyles.setPoint} id={start ? 'scoreSetA' : 'scoreSetB'}
                aria-label={`${t(start ? 'score.tp.setA' : 'score.tp.setB')} · ${n ?? '—'}`} onClick={() => act.setPoint(point)}>
                <b>{n ?? '—'}</b>
                <small>{t('score.section.setNow', { n: score.cur })}</small>
              </button>
              <button type="button" className={`${controls.round} ${sheetStyles.step}`} aria-label={t(start ? 'score.tp.aLater' : 'score.tp.bLater')}
                onClick={() => act.nudgePoint(point, 1)}>+</button>
            </div>
          </div>
        );
      })}
    </Sheet>
  );
}
