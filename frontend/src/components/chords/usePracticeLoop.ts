// DP-1b ALL 탭의 재생 반복 — 화면계약_악기연습실.md §6.3·§7.4
// 한 번에 한 탭만 재생한다. 빠르기는 칠 때마다 다시 읽어서 − / +가 다음 음부터 들린다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../../lib/i18n.mts';
import { audioEngine } from '../../lib/musicEngine';
import { validBpm } from './guidedMusic';

/** step: 조작줄에 보일 순서, last: 이 소리로 한 바퀴가 끝나는지 */
export type LoopTick = { step: number; last: boolean };

export function usePracticeLoop() {
  const [playing, setPlaying] = useState(false);
  const [laps, setLaps] = useState(0);
  const [step, setStep] = useState<number | null>(null);
  const [problem, setProblem] = useState('');
  const run = useRef({ token: 0, timer: undefined as number | undefined });

  const cancel = useCallback(() => {
    run.current.token++;
    window.clearTimeout(run.current.timer);
  }, []);
  useEffect(() => cancel, [cancel]);

  const stop = useCallback(() => {
    cancel();
    setPlaying(false);
    setStep(null);
    setProblem('');
  }, [cancel]);

  const reset = useCallback(() => {
    stop();
    setLaps(0);
  }, [stop]);

  /** seconds가 null이면 멈춘다(잘못된 BPM, 반복하지 않는 진행의 끝) */
  const start = useCallback((seconds: () => number | null, tick: (when: number, seconds: number) => LoopTick) => {
    cancel();
    const { token } = run.current;
    let finished = false;
    const beat = () => {
      if (run.current.token !== token) return;
      if (finished) setLaps((previous) => previous + 1);
      finished = false;
      const length = seconds();
      if (length === null) {
        stop();
        return;
      }
      const result = tick(audioEngine.now(), length);
      setStep(result.step);
      finished = result.last;
      run.current.timer = window.setTimeout(beat, length * 1000);
    };
    setProblem('');
    setPlaying(true);
    void audioEngine.resume().then(beat, () => {
      if (run.current.token !== token) return;
      stop();
      setProblem(t('guided.soundRetry'));
    });
  }, [cancel, stop]);

  /** 재생과 별개로 한 번 내는 소리. 그사이 재생이나 선택이 바뀌면 내지 않는다 */
  const audition = useCallback((play: (when: number) => void) => {
    const { token } = run.current;
    void audioEngine.resume().then(() => {
      if (run.current.token === token) play(audioEngine.now() + 0.02);
    }, () => {
      if (run.current.token === token) setProblem(t('guided.soundFailed'));
    });
  }, []);

  return { playing, laps, step, problem, start, stop, reset, audition };
}

export type PracticeLoop = ReturnType<typeof usePracticeLoop>;

/** 연습마다 따로 두는 BPM. 입력 중인 글자를 지우지 않으려고 문자열로 둔다 */
export function useBpms<K extends string>(initial: Record<K, string>) {
  const [values, setValues] = useState(initial);
  const latest = useRef(values);
  const change = (id: K, value: string) => {
    latest.current = { ...latest.current, [id]: value };
    setValues(latest.current);
  };
  /** 한 음의 길이(초). beats는 4분음표 몇 개인지 */
  const seconds = (id: K, beats: number) => () =>
    validBpm(latest.current[id]) ? (60 / Number(latest.current[id])) * beats : null;
  return { values, change, seconds };
}
