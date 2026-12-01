// LB-2 Smart Paste 일괄 추가 확인 모달 — 명세 개발산출물/명세/LB_구현명세.md §2.2, 시안 LB_시안.html §1
// 여러 YouTube URL을 한 번에 붙여 넣으면 열린다. 미리보기는 지금 목록·/me 한도로 계산한 추정이고, 결과는 서버 응답이 정한다.
import React, { useEffect, useRef, useState } from 'react';
import { apiClient, type CategoryDto, type SongBatchBody, type SongBatchResultDto, type SongDto } from '../../lib/apiClient';
import { auth, type MeProfile } from '../../lib/auth';
import { communityErrorKey } from '../../lib/community.mts';
import { t, type I18nKey } from '../../lib/i18n.mts';
import { parseMultipleYoutubeUrls } from '../../lib/smartPaste.mts';
import { AppSelect } from '../common/AppSelect';
import { PlayerDialog } from './PlayerDialog';
import styles from '../../pages/PracticePage.module.css';

type CatChoice = 'existing' | 'new' | 'none';
type ItemState = 'new' | 'dup' | 'skip';

export interface SmartPasteModalProps {
  raw: string;
  /** 모달을 연 계정. 응답이 왔을 때 계정이 바뀌었으면 버린다 */
  uid: string | null;
  me: MeProfile | null;
  /** 지금 화면의 내 곡 목록(성공한 목록만). null이면 보관함 여부를 모른다 */
  songs: SongDto[] | null;
  categories: CategoryDto[];
  onClose: () => void;
  onImported: (result: SongBatchResultDto) => void;
}

const remaining = (limit: number | null | undefined, used: number): number =>
  limit == null ? Number.POSITIVE_INFINITY : Math.max(0, limit - used);

export function SmartPasteModal({ raw, uid, me, songs, categories, onClose, onImported }: SmartPasteModalProps): React.ReactElement {
  const parsed = parseMultipleYoutubeUrls(raw);
  const loggedIn = Boolean(uid) && apiClient.isLoggedIn();
  const sortedCats = [...categories].sort((a, b) => a.sortOrder - b.sortOrder);

  const [choice, setChoice] = useState<CatChoice>(sortedCats.length > 0 ? 'existing' : 'none');
  const [categoryId, setCategoryId] = useState<string>(sortedCats[0]?.id ?? '');
  const [categoryName, setCategoryName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ key: string; vars?: Record<string, string> } | null>(null);
  const busyRef = useRef(false);
  const seqRef = useRef(0);

  // 닫히면(언마운트) 진행 중 응답을 버린다
  useEffect(
    () => () => {
      seqRef.current++;
    },
    []
  );

  const inLibrary = new Set((songs || []).filter((s) => s.mediaType === 'youtube').map((s) => s.videoId));
  const usedSongs = songs ? songs.length : me?.usage?.songs ?? 0;
  const songsLeft = remaining(me?.limits?.songs, usedSongs);
  const catsLeft = remaining(me?.limits?.categories, categories.length);
  const noCatSlots = catsLeft === 0;
  const items: Array<{ videoId: string; state: ItemState }> = [];
  let newLeft = songsLeft;
  for (const videoId of parsed.videoIds) {
    if (inLibrary.has(videoId)) items.push({ videoId, state: 'dup' });
    else if (newLeft > 0) {
      items.push({ videoId, state: 'new' });
      newLeft--;
    } else items.push({ videoId, state: 'skip' });
  }
  const count = (st: ItemState) => items.filter((x) => x.state === st).length;
  const newCount = count('new');
  const dupCount = count('dup');
  const skipCount = count('skip');
  const effectiveChoice: CatChoice =
    choice === 'existing' && sortedCats.length === 0 ? 'none' : choice === 'new' && noCatSlots ? 'none' : choice;
  const selectedCatId = sortedCats.some((c) => c.id === categoryId) ? categoryId : sortedCats[0]?.id ?? '';
  // 신규 0곡이어도 분류에 담기는 의미가 있으면(기존 곡 연결) 제출할 수 있다
  const nameOk = effectiveChoice !== 'new' || categoryName.trim() !== '';
  const canSubmit =
    loggedIn && nameOk && parsed.videoIds.length > 0 && (newCount > 0 || (dupCount > 0 && effectiveChoice !== 'none'));
  // 분류 칸이 없을 때 안내: 다음 등급이 있으면 업그레이드, 최상위면 가득 참(communityErrorKey와 같은 구분)
  const catSlotKey: I18nKey = me?.tier === 'free' || me?.tier === 'pro' ? 'playlist.err.catUpgrade' : 'playlist.err.catFull';

  const submit = async () => {
    if (busyRef.current || !canSubmit) return;
    const name = categoryName.trim();
    const body: SongBatchBody =
      effectiveChoice === 'existing'
        ? { videoIds: parsed.videoIds, categoryId: selectedCatId }
        : effectiveChoice === 'new'
          ? { videoIds: parsed.videoIds, newCategory: true, categoryName: name }
          : { videoIds: parsed.videoIds };
    const my = ++seqRef.current;
    const alive = () => my === seqRef.current && (auth.getUser()?.id ?? null) === uid;
    busyRef.current = true;
    setBusy(true);
    setErr(null);
    try {
      const result = await apiClient.songs.batch(body);
      if (!alive()) return;
      onImported(result);
    } catch (e) {
      if (alive()) setErr(communityErrorKey(e));
    } finally {
      if (my === seqRef.current) {
        busyRef.current = false;
        setBusy(false);
      }
    }
  };

  const itemLabel: Record<ItemState, I18nKey> = {
    new: 'practice.smartPasteItemNew',
    dup: 'practice.smartPasteItemDup',
    skip: 'practice.smartPasteItemSkip',
  };

  if (!loggedIn) {
    return (
      <PlayerDialog
        id="smartPasteModal"
        title={t('practice.smartPasteTitle')}
        busy={false}
        small
        onCancel={onClose}
        onSubmit={onClose}
        footAlignGroup="smartPasteFoot:center-y"
        actions={
          <button type="button" className="ghostBtn" id="smartPasteCancel" data-align-group="smartPasteFoot:center-y" onClick={onClose}>
            {t('practice.dlgCancel')}
          </button>
        }
      >
        <p className={styles.modalDesc} id="smartPasteLoginReq">
          {t('practice.smartPasteLoginReq')}
        </p>
      </PlayerDialog>
    );
  }

  return (
    <PlayerDialog
      id="smartPasteModal"
      title={t('practice.smartPasteTitle')}
      busy={busy}
      onCancel={onClose}
      onSubmit={() => void submit()}
      footAlignGroup="smartPasteFoot:center-y"
      actions={
        <>
          <button
            type="button"
            className="ghostBtn"
            id="smartPasteCancel"
            data-align-group="smartPasteFoot:center-y"
            disabled={busy}
            onClick={onClose}
          >
            {t('practice.dlgCancel')}
          </button>
          <button
            type="submit"
            className={styles.smartPastePrimary}
            id="smartPasteSubmit"
            data-primary-cta="true"
            data-align-group="smartPasteFoot:center-y"
            disabled={busy || !canSubmit}
          >
            {t('practice.smartPasteSubmit', { n: newCount })}
          </button>
        </>
      }
    >
      <ul className={styles.smartPasteChips} id="smartPasteSummary" aria-live="polite">
        <li className={styles.smartPasteChip} data-chip="detected">
          {t('practice.smartPasteDetected', { n: parsed.videoIds.length })}
        </li>
        <li className={styles.smartPasteChip} data-chip="new">
          {t('practice.smartPasteNew', { n: newCount })}
        </li>
        {dupCount > 0 && (
          <li className={styles.smartPasteChip} data-chip="dup">
            {t('practice.smartPasteDup', { n: dupCount })}
          </li>
        )}
        {skipCount > 0 && (
          <li className={styles.smartPasteChip} data-chip="skip">
            {t('practice.smartPasteSkipLimit', { n: skipCount, left: Number.isFinite(songsLeft) ? songsLeft : 0 })}
          </li>
        )}
      </ul>
      {parsed.truncatedCount > 0 && (
        <p className={styles.modalDesc} id="smartPasteTruncated">
          {t('practice.smartPasteTruncated', { n: parsed.truncatedCount })}
        </p>
      )}
      <ol className={styles.smartPasteList} id="smartPasteList" tabIndex={0} aria-label={t('practice.smartPasteTitle')}>
        {items.map((x) => (
          <li key={x.videoId} className={styles.smartPasteRow} data-video-id={x.videoId} data-state={x.state}>
            <span className={styles.smartPasteVid}>{x.videoId}</span>
            <span className={styles.smartPasteState}>{t(itemLabel[x.state])}</span>
          </li>
        ))}
      </ol>
      <div className={styles.smartPasteCats} role="radiogroup" aria-label={t('practice.categoryLabel')}>
        {sortedCats.length > 0 && (
          <div className={styles.smartPasteCatRow}>
            <label className={styles.smartPasteRadio}>
              <input
                type="radio"
                name="smartPasteCat"
                id="smartPasteCatExisting"
                checked={effectiveChoice === 'existing'}
                disabled={busy}
                onChange={() => setChoice('existing')}
              />
              {t('practice.smartPasteExistingCat')}
            </label>
            {effectiveChoice === 'existing' && (
              <AppSelect
                id="smartPasteCatSelect"
                value={selectedCatId}
                ariaLabel={t('practice.smartPasteExistingCat')}
                disabled={busy}
                options={sortedCats.map((c) => ({ value: c.id, label: c.name }))}
                onChange={setCategoryId}
              />
            )}
          </div>
        )}
        <div className={styles.smartPasteCatRow}>
          <label className={styles.smartPasteRadio}>
            <input
              type="radio"
              name="smartPasteCat"
              id="smartPasteCatNew"
              checked={effectiveChoice === 'new'}
              disabled={busy || noCatSlots}
              onChange={() => setChoice('new')}
            />
            {t('practice.smartPasteNewCat')}
          </label>
          {effectiveChoice === 'new' && (
            <input
              id="smartPasteCatName"
              className="inpField"
              type="text"
              maxLength={20}
              autoComplete="off"
              aria-label={t('practice.catNewPh')}
              placeholder={t('practice.catNewPh')}
              value={categoryName}
              disabled={busy}
              onChange={(e) => {
                setCategoryName(e.target.value);
                setErr(null);
              }}
            />
          )}
          {noCatSlots && (
            <p className={styles.modalDesc} id="smartPasteCatSlotNotice">
              {t(catSlotKey)}
            </p>
          )}
        </div>
        <div className={styles.smartPasteCatRow}>
          <label className={styles.smartPasteRadio}>
            <input
              type="radio"
              name="smartPasteCat"
              id="smartPasteCatNone"
              checked={effectiveChoice === 'none'}
              disabled={busy}
              onChange={() => setChoice('none')}
            />
            {t('practice.smartPasteNoCat')}
          </label>
        </div>
      </div>
      <p className={styles.modalDesc} role="status" aria-live="polite" id="smartPasteMsg">
        {err ? <span className={styles.presetDialogErr}>{t(err.key as I18nKey, err.vars)}</span> : ''}
      </p>
    </PlayerDialog>
  );
}
