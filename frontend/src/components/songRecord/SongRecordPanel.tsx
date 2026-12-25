// frontend/src/components/songRecord/SongRecordPanel.tsx
// PLAYER 아래의 이 곡 테이크 목록(DCR_구현명세.md §5)
import React, { useEffect, useRef, useState } from 'react';
import { SafeLink } from '../common/SafeLink';
import { auth, useAuth } from '../../lib/auth';
import { apiClient, SongDetailResponse, SongSessionDto, TakeDto } from '../../lib/apiClient';
import { fmtSec } from '../../lib/community.mts';
import { fromSongSession } from '../../lib/episode.mts';
import { t } from '../../lib/i18n.mts';
import { PlayerSessionSheet } from './PlayerSessionSheet';
import { CompareArea, CompareButton, fmtDuration, TakeItemRow, takeNumbers, useTakePicks } from './SongRecordParts';
import { fmtTrailDay } from './TakeCompare';
import styles from './SongRecordParts.module.css';

/** 처음에 보이는 줄 수. 나머지는 더 보기 */
const FIRST_ROWS = 5;

export interface SongRecordPanelProps {
  songId: string | null;
  loggedIn: boolean;
  reloadKey: number;
  /** 악보 보기처럼 이 구역이 숨은 동안 false. 숨은 채로 소리가 나지 않게 접는다 */
  visible: boolean;
  headerActions?: React.ReactNode;
  /** SL-2 ⑩: 세션을 지운 뒤 부모(곡 목록 메타 다시 읽기)에 알린다 */
  onSessionDeleted?: () => void;
}

export function SongRecordPanel(props: SongRecordPanelProps): React.ReactElement {
  const state = useAuth();
  return <OwnedSongRecordPanel key={`${state.user?.id}:${props.songId}`} {...props} />;
}

type Row = { at: number; take: TakeDto; session?: SongSessionDto } | { at: number; take?: undefined; session: SongSessionDto };

function OwnedSongRecordPanel({
  songId, loggedIn, reloadKey, visible, headerActions, onSessionDeleted,
}: SongRecordPanelProps): React.ReactElement {
  const activeUid = useAuth().user?.id ?? null;
  const [detail, setDetail] = useState<SongDetailResponse | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [openTake, setOpenTake] = useState<string | null>(null);
  const [sheetSession, setSheetSession] = useState<string | null>(null);
  const sheetOpener = useRef<HTMLElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const sessionGone = useRef(false);
  const takes = detail?.takes ?? [];
  const sessions = detail?.sessions ?? [];
  const picks = useTakePicks(takes);

  // 비동기 요청 레이스 컨디션 방어 (docs/rules/frontend-state.md §1)
  const reqSeqRef = useRef(0);
  const load = async () => {
    if (!songId || !activeUid || !apiClient.isLoggedIn()) return;
    const mine = ++reqSeqRef.current;
    const isCurrent = () => mine === reqSeqRef.current && auth.getUser()?.id === activeUid;
    setLoadErr(false);
    try {
      const data = await apiClient.songs.get(songId);
      if (isCurrent()) setDetail(data);
    } catch {
      if (isCurrent()) setLoadErr(true);
    }
  };
  useEffect(() => {
    if (loggedIn) void load();
    return () => { reqSeqRef.current++; };
  }, [loggedIn, reloadKey]);
  useEffect(() => {
    if (visible) return;
    setOpenTake(null);
    picks.reset();
  }, [visible]);

  // 지운 세션의 ⋯는 없어졌다. 시트가 닫힌 뒤에야 바깥으로 포커스를 옮길 수 있다
  useEffect(() => {
    if (sheetSession || !sessionGone.current) return;
    sessionGone.current = false;
    titleRef.current?.querySelector('a')?.focus();
  }, [sheetSession]);

  if (!loggedIn || !songId) {
    return (
      <div data-align-group="sr-left:left">
        {headerActions}
        <p className={`empty ${styles.empty}`}>{t('record.loginPrompt')}</p>
      </div>
    );
  }

  const patchTakes = (change: (list: TakeDto[]) => TakeDto[]) => setDetail((prev) => (prev ? { ...prev, takes: change(prev.takes) } : prev));
  const removeSession = (id: string) => {
    setDetail((prev) => (prev ? {
      ...prev, sessions: prev.sessions.filter((it) => it.id !== id), takes: prev.takes.filter((it) => it.sessionId !== id),
    } : prev));
    setSheetSession(null);
    sessionGone.current = true;
    // 누적 시간·마지막 연습일을 다시 읽는다
    void load();
    onSessionDeleted?.();
  };
  const openSheet = (id: string, opener: HTMLElement) => {
    sheetOpener.current = opener;
    setSheetSession(id);
  };

  // 녹음이 한 줄씩이고, 녹음이 없는 세션도 메모·공유를 열 수 있게 한 줄을 차지한다
  const rows: Row[] = [
    ...takes.map((take) => ({ at: Date.parse(take.recordedAt), take, session: sessions.find((it) => it.id === take.sessionId) })),
    ...sessions.filter((it) => !takes.some((take) => take.sessionId === it.id)).map((it) => ({ at: Date.parse(`${it.date}T00:00:00`), session: it })),
  ].sort((x, y) => y.at - x.at);
  const listed = picks.on ? rows.filter((row) => row.take) : rows;
  const shown = showAll ? listed : listed.slice(0, FIRST_ROWS);
  const numbers = takeNumbers(takes);
  const song = detail?.song;
  const selected = sessions.find((it) => it.id === sheetSession);

  return (
    <div className={styles.record}>
      <div className={styles.recordHead} data-align-group="sr-left:left">
        <h2 ref={titleRef}>
          <SafeLink id="srTitle" href={`log.html?song=${encodeURIComponent(songId)}`} title={t('record.linkLog')}>
            {detail ? t('practice.takeCount', { total: takes.length }) : t('practice.takeName')}<span aria-hidden="true">›</span>
          </SafeLink>
        </h2>
        <CompareButton id="srCompareBtn" picks={picks} count={takes.length} onToggle={() => setOpenTake(null)} />
      </div>
      {headerActions}
      {song && (
        <p className={styles.note}>
          {song.lastDate
            ? t('record.summaryRecent', { duration: fmtDuration(song.totalSeconds), date: song.lastDate })
            : t('record.summaryNoRecent', { duration: fmtDuration(song.totalSeconds) })}
        </p>
      )}
      {loadErr && (
        <p className={styles.note} role="alert">
          {t('record.loadErr')}{' '}
          <button type="button" className={styles.textBtn} onClick={() => void load()}>{t('record.retry')}</button>
        </p>
      )}
      {visible && <CompareArea picks={picks} numbers={numbers} />}

      <div id="srTimeline">
        {!detail ? !loadErr && <p className={`empty ${styles.empty}`} role="status">{t('record.loading')}</p>
          : rows.length === 0 ? <p className={`empty ${styles.empty}`}>{t('record.emptySessions')}</p>
          : shown.map((row) => row.take ? (
            <TakeItemRow
              key={row.take.id}
              take={row.take}
              no={numbers.get(row.take.id) ?? 1}
              open={visible && openTake === row.take.id}
              onToggle={(id) => setOpenTake((cur) => (cur === id ? null : id))}
              picks={picks}
              onMore={row.session && ((opener) => openSheet(row.session!.id, opener))}
              onCompleted={(take) => patchTakes((list) => list.map((it) => (it.id === take.id ? take : it)))}
              onDeleted={(id) => patchTakes((list) => list.filter((it) => it.id !== id))}
            />
          ) : (
            <div key={row.session.id} className={styles.takeRow}>
              <button type="button" className={`session-row ${styles.takeHead}`} aria-haspopup="dialog"
                onClick={(event) => openSheet(row.session.id, event.currentTarget)}>
                <span>
                  <b>{t('episode.defaultTitle')}</b>
                  <small>{fmtTrailDay(row.session.date)} · {t('episode.loopsCount', { count: row.session.loops })}</small>
                </span>
                <em>{fmtSec(row.session.seconds)}</em>
              </button>
            </div>
          ))}
      </div>
      {shown.length < listed.length && (
        <button type="button" className={styles.textBtn} onClick={() => setShowAll(true)}>{t('record.btnMore')}</button>
      )}

      {selected && (
        <PlayerSessionSheet
          key={selected.id}
          session={fromSongSession(selected, song, takes)}
          songId={songId}
          onClose={() => { setSheetSession(null); sheetOpener.current?.focus(); }}
          onMemoSaved={(id, memo) => setDetail((prev) => (prev
            ? { ...prev, sessions: prev.sessions.map((it) => (it.id === id ? { ...it, memo } : it)) } : prev))}
          onSessionDeleted={removeSession}
        />
      )}
    </div>
  );
}
