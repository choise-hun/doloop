// UR2-1 곡 추가 모달(링크 | TAB) — 개발산출물/명세/UR2_구현명세.md §3.4, 화면계약_내비_PLAYER.md §9.4
// 링크: songs.create(서버가 같은 영상이면 기존 곡을 돌려준다) → PLAYER. TAB: SCORES 카드와 같은 importScoreFile → PLAYER SCORES.
// 배경 클릭으로 닫지 않는다(S-04). 처리 중 X·Esc = 취소 후 닫힘(S-10). 하위 cancel 버블링 차단(frontend-state.md §7).
import React, { useEffect, useRef, useState } from 'react';
import { apiClient, type ScoreDto } from '../../lib/apiClient';
import { auth, type MeProfile } from '../../lib/auth';
import { t } from '../../lib/i18n.mts';
import { videoIdFrom } from '../../lib/security';
import { isMultiYoutubeInput } from '../../lib/smartPaste.mts';
import { playlistUrlFrom } from '../../lib/community.mts';
import {
  ImportError, SCORE_ACCEPT, classifyScoreError, cutExistingScore, importScoreFile, validateScoreFile, type ImportFail, type ImportPhase,
} from '../../lib/score/scoreImport';
import { DialogCloseButton } from '../common/IconButton';
import styles from './AddSongDialog.module.css';

type Tab = 'link' | 'score';

const FAIL_KEY = {
  type: 'score.fail.type', size: 'score.fail.size', tier: 'score.fail.tier', quota: 'score.fail.quota', format: 'score.fail.format',
  open: 'score.fail.open', detect: 'score.fail.detect', upload: 'score.fail.upload', save: 'score.fail.save',
  conflict: 'score.fail.conflict',
} as const satisfies Record<ImportFail, string>;

export interface AddSongDialogProps {
  me: MeProfile | null;
  /** 닫히면 돌아갈 포커스(상단 업로드 버튼) */
  trigger: HTMLElement | null;
  onClose: () => void;
}

export function AddSongDialog({ me, trigger, onClose }: AddSongDialogProps): React.ReactElement {
  const dialog = useRef<HTMLDialogElement>(null);
  const urlInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const job = useRef<AbortController | null>(null);
  // 링크 제출은 취소 신호를 못 받으므로 열림 단위 세대값으로 무효화한다(닫기·언마운트 때 +1)
  const linkGen = useRef(0);
  // 올라간 뒤 처리(마디 감지·저장)만 실패한 악보. 같은 파일로 다시 누르면 새로 올리지 않고 이어 처리한다
  const kept = useRef<{ file: File; score: ScoreDto } | null>(null);
  const [tab, setTab] = useState<Tab>('link');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<ImportPhase | null>(null);
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const scoresLocked = Boolean(me && me.limits?.scores === false);
  // 열 때의 계정·세션 세대. 응답이 와도 둘이 같을 때만 이동한다
  const opened = useRef({ uid: auth.getUser()?.id ?? null, generation: auth.getSessionGeneration() });

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open && typeof el.showModal === 'function') el.showModal();
    urlInput.current?.focus();
    return () => {
      linkGen.current += 1;
      job.current?.abort();
      el?.close();
      if (opened.current.generation === auth.getSessionGeneration() && trigger?.isConnected) trigger.focus();
    };
  }, [trigger]);

  const stillSame = () =>
    opened.current.uid === (auth.getUser()?.id ?? null) && opened.current.generation === auth.getSessionGeneration();

  const close = () => {
    linkGen.current += 1;
    job.current?.abort();
    onClose();
  };

  const pickTab = (next: Tab) => {
    if (busy) return;
    if (next === 'score' && scoresLocked) return;
    setTab(next);
    setError('');
  };

  const onTabKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const next: Tab = tab === 'link' ? 'score' : 'link';
    if (next === 'score' && scoresLocked) return;
    pickTab(next);
    document.getElementById(next === 'link' ? 'addSongTabLink' : 'addSongTabScore')?.focus();
  };

  const submitLink = async () => {
    const raw = url.trim();
    const videoId = videoIdFrom(raw);
    if (!videoId || playlistUrlFrom(raw) !== null || isMultiYoutubeInput(raw)) {
      setError(t('upload.errLink'));
      urlInput.current?.focus();
      return;
    }
    const gen = ++linkGen.current;
    setBusy(true);
    setError('');
    try {
      await apiClient.songs.create({ videoId });
      if (gen !== linkGen.current || !stillSame()) return;
      window.location.assign('practice.html?v=' + encodeURIComponent(videoId));
    } catch (err) {
      if (gen !== linkGen.current || !stillSame() || !dialog.current?.isConnected) return;
      setError(err instanceof Error && err.message ? err.message : t('score.fail.upload'));
      setBusy(false);
    }
  };

  const submitScore = async () => {
    if (!file) return;
    const bad = validateScoreFile(file);
    if (bad) {
      setError(t(FAIL_KEY[bad]));
      return;
    }
    job.current?.abort();
    const ctl = new AbortController();
    job.current = ctl;
    setBusy(true);
    setError('');
    setPhase({ kind: 'uploading' });
    try {
      const onPhase = (p: ImportPhase) => { if (!ctl.signal.aborted) setPhase(p); };
      const keep = kept.current;
      const score = keep && keep.file === file
        ? await cutExistingScore(keep.score, ctl.signal, onPhase)
        : await importScoreFile(file, ctl.signal, onPhase);
      if (ctl.signal.aborted || !stillSame()) return;
      window.location.assign('practice.html?view=score&score=' + encodeURIComponent(score.id));
    } catch (err) {
      if (ctl.signal.aborted || !stillSame()) return;
      const fail = err instanceof ImportError ? err.fail : classifyScoreError(err);
      if (err instanceof ImportError && err.score) kept.current = { file, score: err.score };
      setError(t(FAIL_KEY[fail]));
      setPhase(null);
      setBusy(false);
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    void (tab === 'link' ? submitLink() : submitScore());
  };

  const chooseFile = (next: File | null) => {
    kept.current = null;
    setFile(next);
    setError('');
  };

  const submitLabel = !busy
    ? t('upload.submit')
    : tab === 'link'
      ? t('upload.adding')
      : phase?.kind === 'cutting'
        ? t('score.phase.cutting', { done: phase.done, total: phase.total })
        : t('score.phase.uploading');
  const canSubmit = !busy && (tab === 'link' ? Boolean(url.trim()) : Boolean(file));

  return (
    <dialog
      ref={dialog}
      id="addSongDialog"
      className={styles.dialog}
      aria-labelledby="addSongTitle"
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <form className={styles.form} onSubmit={submit} noValidate>
        <div className={styles.head}>
          <h2 id="addSongTitle">{t('upload.songTitle')}</h2>
          <DialogCloseButton label={t('notes.ws.close')} onClick={close} />
        </div>
        <div className={styles.tabs} role="tablist" aria-label={t('upload.songTitle')} onKeyDown={onTabKey}>
          <button type="button" role="tab" id="addSongTabLink" className={styles.tab}
            aria-selected={tab === 'link'} aria-controls="addSongPanel" tabIndex={tab === 'link' ? 0 : -1}
            onClick={() => pickTab('link')}>
            {t('upload.tabLink')}
          </button>
          <button type="button" role="tab" id="addSongTabScore" className={styles.tab}
            aria-selected={tab === 'score'} aria-controls="addSongPanel" tabIndex={tab === 'score' ? 0 : -1}
            aria-disabled={scoresLocked || undefined} title={scoresLocked ? t('score.tabs.locked') : undefined}
            onClick={() => pickTab('score')}>
            {t('upload.tabScore')}
          </button>
        </div>
        <div id="addSongPanel" role="tabpanel" className={styles.panel}
          aria-labelledby={tab === 'link' ? 'addSongTabLink' : 'addSongTabScore'}>
          {tab === 'link' ? (
            <>
              <input
                ref={urlInput}
                id="addSongUrl"
                type="url"
                inputMode="url"
                className={styles.urlInput}
                value={url}
                placeholder={t('home.phYoutubeUrl')}
                aria-label={t('home.ariaYoutubeUrl')}
                aria-invalid={Boolean(error) || undefined}
                aria-describedby={error ? 'addSongErr' : undefined}
                disabled={busy}
                autoComplete="off"
                onChange={(e) => { setUrl(e.target.value); if (error) setError(''); }}
              />
              <p className={styles.hint}>{t('upload.linkHint')}</p>
            </>
          ) : (
            <>
              <input ref={fileInput} id="addSongFile" type="file" accept={SCORE_ACCEPT} hidden
                onChange={(e) => chooseFile(e.target.files?.[0] ?? null)} />
              <div
                id="addSongDrop"
                className={styles.drop}
                data-drag={dragOver || undefined}
                onClick={(e) => {
                  // 영역 어디를 눌러도 파일 고르기(안의 버튼이 키보드 경로)
                  if (!busy && !(e.target instanceof HTMLButtonElement)) fileInput.current?.click();
                }}
                onDragOver={(e) => { if (busy) return; e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  if (busy) return;
                  chooseFile(e.dataTransfer.files?.[0] ?? null);
                }}
              >
                <button type="button" className="ghostBtn" disabled={busy} onClick={() => fileInput.current?.click()}>
                  {t('upload.drop')}
                </button>
                {file && <span className={styles.fileName} id="addSongFileName">{file.name}</span>}
              </div>
              <p className={styles.hint}>{t('upload.scoreHint')}</p>
            </>
          )}
          {error && <p id="addSongErr" className={styles.error} role="alert">{error}</p>}
        </div>
        <div className={styles.foot}>
          <button type="submit" id="addSongSubmit" className={styles.submit} disabled={!canSubmit}
            aria-busy={busy || undefined}>
            {submitLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
