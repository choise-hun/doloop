// SC-3: 악보 올리기 → 쪽마다 마디 찾기 → 결과 저장. PLAYER 카드·NOTES 연습 모드·전체 화면이 함께 쓴다.
import { apiClient, type ScoreDto } from '../apiClient';
import type { ApiClientError } from '../auth';
import { cutScore, fetchScoreBytes, openScoreSource, ScoreCutError } from './scoreCut';

/** 악보 파일 한도(서버 SC-2와 같음: 파일당 20MB) */
export const SCORE_MAX_BYTES = 20 * 1024 * 1024;
export const SCORE_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp';
const EXT_MIME: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };

export type ImportFail = 'type' | 'size' | 'tier' | 'quota' | 'format' | 'open' | 'detect' | 'upload' | 'save' | 'conflict';
export type ImportPhase = { kind: 'uploading' } | { kind: 'cutting'; done: number; total: number };

export class ImportError extends Error {
  constructor(readonly fail: ImportFail, readonly score?: ScoreDto) { super(fail); }
}

export function scoreMimeOf(file: { name: string; type: string }): string | null {
  const ext = file.name.toLowerCase().split('.').pop() ?? '';
  return EXT_MIME[ext] ?? null;
}

/** 올리기 전에 브라우저에서 거를 수 있는 문제(형식·20MB) */
export function validateScoreFile(file: File): ImportFail | null {
  if (!scoreMimeOf(file)) return 'type';
  if (file.size > SCORE_MAX_BYTES) return 'size';
  return null;
}

/** 서버 오류 → 화면 문구 종류(화면 계약 §4: 형식·용량·읽기 실패 문구) */
export function classifyScoreError(error: unknown): ImportFail {
  const e = error as ApiClientError | undefined;
  if (e?.code === 'TIER_UPGRADE_REQUIRED' || e?.status === 403) return 'tier';
  if (e?.code === 'FILE_QUOTA_EXCEEDED') return 'quota';
  if (e?.code === 'SCORE_FILE_TOO_LARGE') return 'size';
  if (e?.code === 'INVALID_SCORE_FILE' || e?.status === 400) return 'format';
  if (e?.code === 'SCORE_REV_CONFLICT' || e?.status === 409) return 'conflict';
  return 'upload';
}

async function cutAndSave(
  score: ScoreDto, bytes: ArrayBuffer, signal: AbortSignal, onPhase: (p: ImportPhase) => void,
): Promise<ScoreDto> {
  const life = new AbortController();
  const stop = () => life.abort();
  signal.addEventListener('abort', stop, { once: true });
  try {
    let layout;
    try {
      const source = await openScoreSource(bytes, score.mime, life.signal);
      onPhase({ kind: 'cutting', done: 0, total: source.pages });
      layout = await cutScore(source, life.signal, (done, total) => onPhase({ kind: 'cutting', done, total }));
    } catch (error) {
      if (signal.aborted) throw error;
      throw new ImportError(error instanceof ScoreCutError && error.kind === 'detect' ? 'detect' : 'open', score);
    }
    signal.throwIfAborted();
    try {
      const saved = await apiClient.scores.putLayout(score.id, { rev: score.rev, layout, status: 'ready' }, signal);
      return saved.score;
    } catch (error) {
      if (signal.aborted) throw error;
      throw new ImportError(classifyScoreError(error) === 'conflict' ? 'conflict' : 'save', score);
    }
  } finally {
    signal.removeEventListener('abort', stop);
    life.abort(); // PDF 작업 정리
  }
}

/** 새 파일: 올리기 → 마디 찾기 → 저장. 실패해도 이미 만든 악보는 error.score로 돌려줘 다시 시도할 수 있다 */
export async function importScoreFile(file: File, signal: AbortSignal, onPhase: (p: ImportPhase) => void): Promise<ScoreDto> {
  const bad = validateScoreFile(file);
  if (bad) throw new ImportError(bad);
  onPhase({ kind: 'uploading' });
  let score: ScoreDto;
  try {
    score = await apiClient.scores.upload(file, signal);
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ImportError(classifyScoreError(error));
  }
  signal.throwIfAborted();
  return await cutAndSave(score, await file.arrayBuffer(), signal, onPhase);
}

/** 이미 있는 악보(NOTES에서 복사했거나 중간에 끊긴 것)에 자르기 결과가 없으면 내려받아 자른다 */
export async function cutExistingScore(score: ScoreDto, signal: AbortSignal, onPhase: (p: ImportPhase) => void): Promise<ScoreDto> {
  onPhase({ kind: 'uploading' });
  let bytes: ArrayBuffer;
  try {
    const { url } = await apiClient.scores.getUrl(score.id, signal);
    bytes = await fetchScoreBytes(url, signal);
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ImportError('open', score);
  }
  return await cutAndSave(score, bytes, signal, onPhase);
}
