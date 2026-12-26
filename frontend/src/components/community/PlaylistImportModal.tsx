// frontend/src/components/community/PlaylistImportModal.tsx
import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  apiClient,
  type CategoryDto,
  type PlaylistImportResultDto,
  type PlaylistPreviewDto,
} from '../../lib/apiClient';
import { usePlaylistDismiss } from './usePlaylistDismiss';
import { auth, type MeProfile } from '../../lib/auth';
import { communityErrorKey } from '../../lib/community.mts';
import { json } from '../../lib/security';
import { t } from '../../lib/i18n.mts';
import { AppSelect } from '../common/AppSelect';
import styles from './Community.module.css';

export interface PlaylistImportModalProps {
  url: string | null;
  reconnectCategory?: string | null;
  me: MeProfile | null;
  onClose: () => void;
  onImported: (result: PlaylistImportResultDto) => void;
  // restore: 모달이 계정 곡을 새로 만든 경우, 이 기기에 남아 있던 구간·배속·위치(연습 화면이 이 값으로 연다)
  onOnlyThis?: (videoId: string, restore?: PlaylistOnlyThisRestore) => void;
}

export interface PlaylistOnlyThisRestore {
  a: number | null;
  b: number | null;
  rate: number;
  t: number | null;
}

const finiteOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function extractVideoIdFromPlaylistUrl(rawUrl: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const u = new URL(rawUrl.trim());
    if (u.hostname.toLowerCase() === 'youtu.be') {
      const seg = u.pathname.replace(/^\/+/, '').split('/')[0] || '';
      return seg.trim() || null;
    }
    const v = (u.searchParams.get('v') ?? '').trim();
    return v || null;
  } catch {
    return null;
  }
}

export function PlaylistImportModal({
  url,
  reconnectCategory,
  me,
  onClose,
  onImported,
  onOnlyThis,
}: PlaylistImportModalProps) {
  const pvSeq = useRef(0);
  const busyRef = useRef(false);

  const [preview, setPreview] = useState<PlaylistPreviewDto | null>(null);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [choice, setChoice] = useState<'existing' | 'new'>('new');
  const [categoryId, setCategoryId] = useState<string>('');
  const [categoryName, setCategoryName] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PlaylistImportResultDto | null>(null);
  const [err, setErr] = useState<{ key: string; vars?: Record<string, string> } | null>(null);
  // WF-1: 사용자가 분류 선택·이름을 직접 바꿨는지. 바꿨으면 바깥 클릭으로 닫지 않고, "이 곡만 열기"도 그 분류를 따른다
  const [touched, setTouched] = useState(false);

  const [keepLinked, setKeepLinked] = useState(false);
  const help = useRef<HTMLDetailsElement>(null);
  const card = useRef<HTMLFormElement>(null);
  const generation = auth.getSessionGeneration();
  const afterClose = usePlaylistDismiss(Boolean(url), cancel);
  useLayoutEffect(() => {
    if (!url) return;
    const caller = document.activeElement;
    const off = auth.onChange(() => {
      if (auth.getSessionGeneration() !== generation) close();
    });
    return () => {
      off();
      ++pvSeq.current;
      if (caller instanceof HTMLElement) caller.focus({ preventScroll: true });
      if (document.activeElement === document.body) document.getElementById('libBtn')?.focus();
    };
  }, [url]);

  useLayoutEffect(() => {
    if (!url || busyRef.current) return;
    if (err?.key === 'playlist.err.notFound' && help.current) help.current.open = true;
    const selector = err ? '#playlistErrMsg' : preview && !result ? 'input:not(:disabled)' : '#playlistClose';
    card.current?.querySelector<HTMLElement>(selector)?.focus();
  }, [url, preview, result, err]);

  // S4 가져오기 모달 — 미리보기는 url별 seq, 가져오기는 busy 가드, 닫으면 둘 다 무효
  useLayoutEffect(() => {
    const my = ++pvSeq.current;
    busyRef.current = false;
    setBusy(false);
    setPreview(null);
    setResult(null);
    setErr(null);
    setTouched(false);
    setKeepLinked(Boolean(reconnectCategory));
    if (!url) {
      setLoading(false);
      return;
    }
    setLoading(true);
    Promise.all([
      apiClient.songs.importPreview(url),
      apiClient.categories.list().catch(() => [] as CategoryDto[]),
    ])
      .then(([pv, catList]) => {
        if (my !== pvSeq.current) return;
        const cats = Array.isArray(catList) ? catList : [];
        if (reconnectCategory && !cats.some(c => c.id === reconnectCategory)) {
          setErr({ key: 'playlist.error' });
          setLoading(false);
          return;
        }
        setPreview(pv);
        setCategories(cats);
        setCategoryName((pv.title || '').slice(0, 20));
        if (cats.length > 0) {
          setCategoryId(reconnectCategory ?? cats[0].id);
        }
        if (reconnectCategory || (pv.remainingCategorySlots === 0 && cats.length > 0)) {
          setChoice('existing');
        } else {
          setChoice('new');
        }
        setLoading(false);
      })
      .catch((e) => {
        if (my !== pvSeq.current) return;
        setLoading(false);
        setErr(communityErrorKey(e));
      });
  }, [url, reconnectCategory]);

  function cancel() {
    if (!busyRef.current && !result && (touched || keepLinked) && !window.confirm(t('notes.ws.discard'))) return false;
    close();
    return true;
  }

  function close() {
    ++pvSeq.current;
    busyRef.current = false;
    setBusy(false);
    setPreview(null);
    setResult(null);
    setErr(null);
    setLoading(false);
    setTouched(false);
    setKeepLinked(false);
    onClose();
  }

  // WF-1: "이 곡만 열기" — 분류를 직접 골랐으면 곡을 계정에 넣고 그 분류에 담은 뒤 연다. 손대지 않았으면 예전처럼 열기만 한다
  async function openOnlyThis(vid: string) {
    if (busyRef.current) return;
    // 가져오기를 이미 끝냈으면 분류는 그때 만들어졌다 — 다시 만들지 않고 열기만 한다
    if (!touched || !preview || result) {
      afterClose.current = () => {
        if (auth.getSessionGeneration() === generation) onOnlyThis?.(vid);
      };
      close();
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setErr(null);
    const my = pvSeq.current;
    // 취소·닫힘·다른 url로 바뀌면 남은 저장 요청을 보내지 않는다
    const alive = () => my === pvSeq.current;
    try {
      let restore: PlaylistOnlyThisRestore | undefined;
      let song = await apiClient.songs.byVideo(vid);
      if (!alive()) return;
      if (!song) {
        // 계정에 없던 곡: 이 기기의 구간·배속·위치가 서버 기본값에 덮이지 않게 함께 넘긴다
        const local = json.get<{ a?: unknown; b?: unknown; rate?: unknown; pos?: unknown } | null>(`ulp:v:${vid}`, null);
        const a = finiteOrNull(local?.a);
        const b = finiteOrNull(local?.b);
        const rate = finiteOrNull(local?.rate);
        if (local) restore = { a, b, rate: rate ?? 1, t: finiteOrNull(local.pos) };
        song = await apiClient.songs.create({
          videoId: vid,
          ...(rate != null ? { rate } : {}),
          ...(a != null ? { a } : {}),
          ...(b != null ? { b } : {}),
        });
        if (!song) throw new Error('song create failed');
        if (!alive()) return;
      }
      let catId = categoryId;
      if (choice === 'new') {
        const name = categoryName.trim() || (preview.title || '').slice(0, 20);
        const created = await apiClient.categories.create(name);
        if (!alive()) return;
        if (!created) throw new Error('category create failed');
        catId = created.id;
        // 뒤 단계가 실패해 다시 누를 때 같은 분류를 또 만들지 않게 기존 분류 선택으로 바꿔 둔다
        setCategories((prev) => [...prev, created]);
        setCategoryId(created.id);
        setChoice('existing');
      }
      const ids = song.categoryIds || [];
      if (catId && !ids.includes(catId)) {
        await apiClient.songs.update(song.id, { categoryIds: [...ids, catId] });
        if (!alive()) return;
      }
      afterClose.current = () => {
        if (auth.getSessionGeneration() === generation) onOnlyThis?.(vid, restore);
      };
      close();
    } catch (eObj) {
      if (alive()) setErr(communityErrorKey(eObj));
    } finally {
      // 닫힌 뒤 끝난 옛 작업이 새로 열린 모달의 busy를 풀지 않게 한다(닫을 때 close()가 이미 풀었다)
      if (alive()) {
        busyRef.current = false;
        setBusy(false);
      }
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busyRef.current || !preview || !url || result) return;
    busyRef.current = true;
    setBusy(true);
    setErr(null);
    const my = pvSeq.current;
    try {
      const name = categoryName.trim();   // 비우면 서버 기본 이름(재생목록 제목 앞 20자) — 빈 문자열은 400
      const r = await apiClient.songs.importPlaylist(
        choice === 'new'
          ? name ? { url, keepLinked, newCategory: true, categoryName: name } : { url, keepLinked, newCategory: true }
          : { url, keepLinked, categoryId },
      );
      if (my !== pvSeq.current || auth.getSessionGeneration() !== generation) return;
      setResult(r);
      onImported(r);
    } catch (eObj) {
      if (my === pvSeq.current && auth.getSessionGeneration() === generation) setErr(communityErrorKey(eObj));
    } finally {
      if (my === pvSeq.current) {
        busyRef.current = false;
        setBusy(false);
      }
    }
  }

  if (!url) return null;

  const singleVideoId = extractVideoIdFromPlaylistUrl(url);
  const noCatSlots = Boolean(preview && preview.remainingCategorySlots === 0);
  const isFree = !me || me.tier === 'free';

  return (
    <div
      id="playlistImportModal"
      className={styles.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="playlistModalTitle"
      onClick={(e) => {
        // WF-1: 입력을 바꿨거나 처리 중이면 바깥 클릭으로 닫지 않는다(취소 버튼으로만 닫힘)
        if (e.target === e.currentTarget && !touched && !keepLinked && !busy) close();
      }}
    >
      <form key={url} ref={card} className={styles.sheetCard} onSubmit={(e) => void submit(e)}>
        <h3 id="playlistModalTitle" className={styles.sheetTitle}>
          {t('playlist.title')}
        </h3>

        {loading ? <p className={styles.sheetMeta}>{t('playlist.loading')}</p> : null}

        {preview && !result ? (
          <>
            <p id="playlistSummary" className={styles.sheetDesc}>
              {t('playlist.summary', {
                title: preview.title,
                n: preview.itemCount,
                slots: preview.remainingSongSlots ?? 0,
              })}
            </p>

            {reconnectCategory && <p className={styles.sheetMeta}>{t('playlist.reconnectWarning')}</p>}
            <fieldset disabled={busy} className={styles.radioGroup}>
              {categories.length > 0 ? (
                <div className={styles.radioRow}>
                  <label data-align-group="playlist:left" className={styles.radioLabel} htmlFor="playlistChoiceExisting">
                    <input
                      id="playlistChoiceExisting"
                      type="radio"
                      name="playlistChoice"
                      value="existing"
                      checked={choice === 'existing'}
                      onChange={() => { setChoice('existing'); setTouched(true); }}
                    />
                    {t('playlist.toExisting')}
                  </label>
                  {choice === 'existing' ? (
                    <AppSelect
                      id="playlistCatSelect"
                      value={categoryId}
                      ariaLabel={t('playlist.toExisting')}
                      options={categories.map((c) => ({ value: c.id, label: c.name }))}
                      onChange={(v) => { setCategoryId(v); setTouched(true); }}
                    />
                  ) : null}
                </div>
              ) : null}

              <div className={styles.radioRow}>
                <label data-align-group="playlist:left" className={styles.radioLabel} htmlFor="playlistChoiceNew">
                  <input
                    id="playlistChoiceNew"
                    type="radio"
                    name="playlistChoice"
                    value="new"
                    disabled={noCatSlots}
                    checked={choice === 'new'}
                    onChange={() => { setChoice('new'); setTouched(true); }}
                  />
                  {t('playlist.toNew')}
                </label>
                {choice === 'new' && !noCatSlots ? (
                  <input
                    id="playlistCatName"
                    type="text"
                    className="inpField"
                    aria-label={t('playlist.newName')}
                    placeholder={t('playlist.newName')}
                    maxLength={20}
                    value={categoryName}
                    onChange={(e) => { setCategoryName(e.target.value); setTouched(true); }}
                  />
                ) : null}
                {noCatSlots ? (
                  <p id="playlistCatSlotNotice" role="alert" className="msg err">
                    {t('playlist.err.catUpgrade')}
                  </p>
                ) : null}
              </div>
              <label className={styles.keep} data-align-group="playlist:left">
                <input id="playlistKeepLinked" type="checkbox" checked={keepLinked}
                  onChange={e => setKeepLinked(e.target.checked)} />
                {t('playlist.keep')}
              </label>
            </fieldset>
            <details>
              <summary>{t('playlist.limits')}</summary>
              <p>{t('playlist.timing')}</p>
              <p>{t('playlist.conditions')}</p>
              {isFree && <p id="playlistFreeNotice" className={styles.freeNotice}>{t('playlist.freeNotice')}</p>}
            </details>
          </>
        ) : null}

        {err && <p id="playlistErrMsg" tabIndex={-1} role="alert" className="msg err">
          {t(err.key as any, err.vars)}
        </p>}
        {!result && (preview || err?.key === 'playlist.err.notFound') && (
          <details ref={help}>
            <summary>{t('playlist.help')}</summary>
            <p>{t('playlist.mobile')}</p>
            <p>{t('playlist.desktop')}</p>
            <p><strong>{t('playlist.privacy')}</strong> {t('playlist.later')}</p>
          </details>
        )}
        {result && <>
          <p id="playlistDoneMsg" role="status" className={styles.total}>
            {t('playlist.total', { n: result.imported })}{result.link && ' · ' + t('playlist.connected')}
          </p>
          <dl className={styles.counts}>
            <dt>{t('playlist.existing')}</dt><dd>{result.alreadyInLibrary.toLocaleString()}</dd>
            <dt>{t('playlist.unavailable')}</dt><dd>{result.skippedUnavailable.toLocaleString()}</dd>
            <dt>{t('playlist.skipped')}</dt><dd>{(result.skippedLimit - result.notRead).toLocaleString()}</dd>
            {result.notRead > 0 && <><dt>{t('playlist.unread')}</dt><dd>{result.notRead.toLocaleString()}</dd></>}
          </dl>
        </>}

        <div className={styles.modalFoot}>
          {!result && singleVideoId && onOnlyThis ? (
            <button
              type="button"
              id="playlistOnlyThis"
              className="ghostBtn"
              disabled={busy}
              onClick={() => void openOnlyThis(singleVideoId)}
            >
              {t('playlist.onlyThis')}
            </button>
          ) : null}
          <button type="button" id="playlistClose" className={result ? 'pillBtn' : 'ghostBtn'} onClick={cancel}>
            {t(result ? 'folder.close' : 'playlist.cancel')}
          </button>
          {preview && !result ? (
            <button
              type="submit"
              id="playlistSubmit"
              className="pillBtn"
              disabled={busy || (choice === 'new' && noCatSlots)}
            >
              {t('playlist.submit')}
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
