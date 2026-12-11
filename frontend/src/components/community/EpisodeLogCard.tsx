// frontend/src/components/community/EpisodeLogCard.tsx
import React, { useState, useRef, useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import styles from './EpisodeLogCard.module.css';
import type { PublicEpisodeLogDto } from '../../lib/apiClient';
import { thumb, videoIdFrom } from '../../lib/security';
import { auth, useAuth } from '../../lib/auth';
import { apiClient } from '../../lib/apiClient';
import { buildEpisodePracticeUrl, classifyEpisodeError } from '../../lib/episode.mts';
import { fmtSec } from '../../lib/community.mts';
import { songAddErrorKey, songPickFields } from './QuickAddSheet';
import { EpisodeReportDialog } from './EpisodeReportDialog';
import { IconButton, NavIcon } from '../common/IconButton';
import { t } from '../../lib/i18n.mts';
import { cardAudio } from '../../lib/cardAudio';

export interface EpisodeLogCardProps {
  post: PublicEpisodeLogDto;
  onPostGone?: (postId: string) => void;
  onLikeChange?: (postId: string, liked: boolean, likeCount: number) => void;
}

/** YYYY-MM-DD -> YY.MM.DD */
function formatShortDate(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return '';
  const datePart = isoOrDate.split('T')[0];
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (!m) return datePart;
  return `${m[1].slice(2)}.${m[2]}.${m[3]}`;
}

/** 누적 연습 시간(초) -> N min (초 단위 제거) */
function formatPracticeMinutes(seconds: number | null | undefined): string {
  const mins = Math.floor(Math.max(0, Number(seconds) || 0) / 60);
  return `${mins} min`;
}

/** 영상 연습 구간만 1줄로 표기 (예: 31:42–32:05) */
function formatRangeOnly(a: number | null | undefined, b: number | null | undefined): string {
  if (typeof a === 'number' && typeof b === 'number' && Number.isFinite(a) && Number.isFinite(b) && b > a) {
    return `${fmtSec(a)}–${fmtSec(b)}`;
  }
  return '';
}

export function EpisodeLogCard({ post, onPostGone, onLikeChange }: EpisodeLogCardProps): React.ReactElement {
  const authState = useAuth();
  const currentUid = authState.user?.id || null;
  const isMine = Boolean(currentUid && post.owner?.id === currentUid);

  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reported, setReported] = useState(false);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const menuWrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // 메뉴는 가로 레일(overflow 숨김) 밖인 document.body 에 띄우므로 버튼 기준 고정 좌표를 쓴다.
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);

  // 좋아요: 낙관적 갱신 없이 응답 값으로만 반영한다. 언마운트·계정 전환·요청 번호 변경 시 늦은 응답은 버린다.
  const [likeBusy, setLikeBusy] = useState(false);
  const [likeError, setLikeError] = useState<string | null>(null);
  const likeBusyRef = useRef(false);
  const likeSeqRef = useRef(0);
  const aliveRef = useRef(false);
  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; likeSeqRef.current++; };
  }, []);
  useEffect(() => {
    // 계정이 바뀌면 진행 중 요청을 무효화하고 상태를 비운다.
    likeSeqRef.current++;
    likeBusyRef.current = false;
    setLikeBusy(false);
    setLikeError(null);
  }, [currentUid]);

  // CSP: 인라인 style 속성 대신 CSSOM 으로 위치를 지정한다(렌더 직후, 페인트 전).
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el || !menuPos) return;
    el.style.top = `${menuPos.top}px`;
    el.style.right = `${menuPos.right}px`;
  }, [menuPos, menuOpen]);

  useEffect(() => {
    if (!menuOpen) {
      setMenuPos(null);
      return;
    }
    const place = () => {
      const r = moreBtnRef.current?.getBoundingClientRect();
      if (r) setMenuPos({ top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) });
    };
    place();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuWrapRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMenuOpen(false);
        moreBtnRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [menuOpen]);

  const likedByMe = post.likedByMe === true;

  const handleLike = async () => {
    if (likeBusyRef.current) return;
    const mySeq = ++likeSeqRef.current;
    const myUid = auth.getUser()?.id || null;
    const target = !likedByMe;
    likeBusyRef.current = true;
    setLikeBusy(true);
    setLikeError(null);
    const isCurrent = () => aliveRef.current && mySeq === likeSeqRef.current && myUid === (auth.getUser()?.id || null);
    try {
      const res = await apiClient.community.setEpisodeLike(post.postId, target);
      if (!isCurrent()) return;
      if (typeof res?.liked !== 'boolean' || typeof res?.likeCount !== 'number') throw new Error('invalid like response');
      onLikeChange?.(post.postId, res.liked, res.likeCount);
    } catch (err: any) {
      if (!isCurrent()) return;
      if (classifyEpisodeError(err).type === 'not_found') {
        setLikeError(t('episode.err.gone'));
        onPostGone?.(post.postId);
      } else {
        setLikeError(t('episode.likeFailed'));
      }
    } finally {
      if (isCurrent()) { likeBusyRef.current = false; setLikeBusy(false); }
    }
  };

  const playHref = buildEpisodePracticeUrl(post.videoId, post.a, post.b, post.rate);
  const saveHref = playHref;

  const [thumbFailed, setThumbFailed] = useState(false);
  const validVideo = videoIdFrom(post.videoId);
  const thumbUrl = validVideo && !thumbFailed ? thumb(validVideo) : '';
  const [pick, setPick] = useState<{ uid: string; state: 'busy' | 'saved' | 'error'; error?: string } | null>(null);
  const pickRequest = useRef<object | null>(null);
  useEffect(() => () => {
    pickRequest.current = null;
  }, [currentUid, post.postId]);
  const currentPick = pick?.uid === currentUid ? pick : null;

  async function handlePick() {
    if (!currentUid || !validVideo || pickRequest.current || currentPick?.state === 'saved') return;
    if (auth.getUser()?.id !== currentUid) return;
    const request = {};
    pickRequest.current = request;
    const isCurrent = () => pickRequest.current === request && currentUid === auth.getUser()?.id;
    setPick({ uid: currentUid, state: 'busy' });
    setMenuOpen(false);
    try {
      await apiClient.community.pickSong({
        ...songPickFields({ videoId: validVideo, a: post.a, b: post.b, rate: post.rate }),
        sourceKind: 'episode',
        postId: post.postId,
      });
      if (isCurrent()) setPick({ uid: currentUid, state: 'saved' });
    } catch (err) {
      if (!isCurrent()) return;
      const msg = songAddErrorKey(err);
      const error = classifyEpisodeError(err).type === 'not_found'
        ? t('episode.err.gone') : t(msg.key as Parameters<typeof t>[0], msg.vars);
      setPick({ uid: currentUid, state: 'error', error });
    } finally {
      if (pickRequest.current === request) pickRequest.current = null;
    }
  }

  const coverage = typeof post.coveragePct === 'number' ? post.coveragePct : 0;

  // D2·D3: 첫 첨부만 재생한다. 상태는 단일 플레이어 구독으로만 읽는다(주소는 카드에 두지 않는다).
  const attachment = Array.isArray(post.attachments) && post.attachments.length > 0 ? post.attachments[0] : null;
  const audioSnap = useSyncExternalStore(cardAudio.subscribe, cardAudio.getSnapshot, cardAudio.getSnapshot);
  const mineTrack = Boolean(attachment && audioSnap.postId === post.postId && audioSnap.attachmentId === attachment.attachmentId);
  const playState = mineTrack ? audioSnap.status : 'idle';
  const playPressed = playState === 'loading' || playState === 'playing';
  const playError = mineTrack && audioSnap.status === 'error'
    ? t(audioSnap.error === 'gone' ? 'episode.err.gone' : 'episode.recordingError')
    : null;
  useEffect(() => () => cardAudio.stopPost(post.postId), [post.postId]);

  const handlePlay = async () => {
    if (!attachment) return;
    const result = await cardAudio.toggle(post.postId, attachment.attachmentId);
    if (result === 'gone' && aliveRef.current) onPostGone?.(post.postId);
  };

  const authorName = post.owner?.publicName || t('episode.authorDefault');
  const avatarInitial = Array.from(authorName.trim())[0]?.toUpperCase() || '?';
  const shortDate = formatShortDate(post.date || post.publishedAt);
  const shortPublishDate = formatShortDate(post.publishedAt || post.date);
  const practiceMinText = formatPracticeMinutes(post.seconds);
  const rangeText = formatRangeOnly(post.a, post.b);
  const rateText = typeof post.rate === 'number' && post.rate > 0 ? `${post.rate}x` : '';

  return (
    <article
      className={`card ${styles.card}`}
      data-post-id={post.postId}
      aria-labelledby={`epTitle-${post.postId}`}
    >
      <div className={styles.body}>
        <div
          className={styles.thumb}
          title={post.youtubeTitle || undefined}
        >
          {thumbUrl ? (
            <img
              src={thumbUrl}
              alt=""
              className={styles.thumbImg}
              loading="lazy"
              onError={() => setThumbFailed(true)}
            />
          ) : (
            <div className={styles.thumbPlaceholder}>NO VIDEO</div>
          )}
          {attachment && (
            <button
              type="button"
              className={styles.playBtn}
              data-episode-play={attachment.attachmentId}
              data-play-state={playState}
              aria-label={t('episode.playRecording', { duration: fmtSec(attachment.durationSec) })}
              aria-pressed={playPressed}
              title={playPressed ? t('episode.stopRecording') : undefined}
              onClick={handlePlay}
            >
              <span className={styles.playBadge} aria-hidden="true">
                {playState === 'playing' ? '■' : playState === 'loading' ? '…' : playState === 'error' ? '⟲' : '▶'}
              </span>
            </button>
          )}
        </div>

        <div className={styles.info}>
          <div className={styles.topGroup}>
            <div className={styles.head}>
              <h3 id={`epTitle-${post.postId}`} className={styles.dateTitle}>
                {shortDate}
              </h3>
              <div className={styles.headRight} ref={menuWrapRef} role="group" aria-label={t('episode.aria.actions')}>
                <button
                  type="button"
                  className={styles.likeBtn}
                  data-episode-like
                  role="switch"
                  aria-checked={likedByMe}
                  aria-label={t('episode.like')}
                  title={t('episode.like')}
                  disabled={likeBusy}
                  onClick={handleLike}
                >
                  <NavIcon icon="like" size={15} />
                </button>
                <span className={styles.avatar} title={authorName} aria-label={authorName}>
                  {avatarInitial}
                </span>
                <IconButton
                  ref={moreBtnRef}
                  icon="more"
                  size={32}
                  className={styles.moreBtn}
                  data-episode-more
                  label={t('episode.more')}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((prev) => !prev)}
                />
                {menuOpen && menuPos && createPortal(
                  <div
                    ref={menuRef}
                    className={styles.moreMenu}
                    role="menu"
                  >
                    <div className={styles.menuInfo} aria-label={t('episode.aria.meta')}>
                      <div>
                        {authorName} · {shortDate}
                        {shortPublishDate && shortPublishDate !== shortDate ? ` → ${shortPublishDate}` : ''}
                      </div>
                      <div>
                        {practiceMinText} · {t('episode.loopsCount', { count: post.loops })}
                        {rateText ? ` · ${rateText}` : ''}
                      </div>
                      {post.youtubeTitle && (
                        <strong className={styles.menuSongTitle} title={post.youtubeTitle}>
                          {post.youtubeTitle}
                        </strong>
                      )}
                    </div>
                    <div className={styles.menuDivider} />
                    <a
                      role="menuitem"
                      aria-disabled={!validVideo}
                      href={validVideo ? playHref : undefined}
                      className={styles.menuItem}
                      onClick={() => setMenuOpen(false)}
                    >
                      {t('episode.play')}
                    </a>
                    {isMine ? (
                      <a
                        role="menuitem"
                        aria-disabled={!validVideo}
                        href={validVideo ? saveHref : undefined}
                        className={styles.menuItem}
                        onClick={() => setMenuOpen(false)}
                      >
                        {t('episode.saveViaPlayer')}
                      </a>
                    ) : (
                      <button
                        type="button"
                        role="menuitem"
                        className={styles.menuItem}
                        data-episode-pick
                        disabled={!currentUid || !validVideo || currentPick?.state === 'busy' || currentPick?.state === 'saved'}
                        onClick={() => void handlePick()}
                      >
                        {t(currentPick?.state === 'saved' ? 'episode.pickedSong' : 'episode.pickSong')}
                      </button>
                    )}
                    {!isMine && (
                      <button
                        type="button"
                        role="menuitem"
                        className={`${styles.menuItem} ${styles.menuDanger}`}
                        disabled={reported}
                        onClick={() => {
                          setMenuOpen(false);
                          setReportOpen(true);
                        }}
                      >
                        {reported ? t('episode.reportedDone') : t('episode.report')}
                      </button>
                    )}
                  </div>,
                  document.body
                )}
              </div>
            </div>
            {post.comment && (
              <p className={styles.memo} title={post.comment} data-layout-ignore="G3: episode memo ellipsis">
                {post.comment}
              </p>
            )}
          </div>

          <div className={styles.progBlock}>
            <div className={styles.progLabels}>
              <span>{practiceMinText}</span>
              {rangeText && <span>{rangeText}</span>}
            </div>
            <div className={styles.coverageBarWrap}>
              <progress
                className={`${styles.coverageBar} ${coverage >= 100 ? styles.coverageComplete : ''}`}
                value={coverage}
                max={100}
                aria-label={t('episode.aria.coverage', { pct: coverage })}
              />
            </div>
            <span className={styles.coveragePct}>{coverage}%</span>
          </div>
        </div>
      </div>

      {playError && (
        <p className={styles.likeErr} role="alert" data-episode-play-error>{playError}</p>
      )}
      {currentPick?.error && (
        <p className={styles.likeErr} role="alert" data-episode-pick-error>{currentPick.error}</p>
      )}
      {likeError && (
        <p className={styles.likeErr} role="alert" data-episode-like-error>{likeError}</p>
      )}

      {reportOpen && (
        <EpisodeReportDialog
          postId={post.postId}
          triggerEl={moreBtnRef.current}
          onClose={() => setReportOpen(false)}
          onReported={() => setReported(true)}
          onPostGone={() => onPostGone?.(post.postId)}
        />
      )}
    </article>
  );
}
