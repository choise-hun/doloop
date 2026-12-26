// frontend/src/components/community/EpisodeLogFeed.tsx
import React, { useState, useLayoutEffect, useEffect, useRef, useCallback } from 'react';
import styles from './EpisodeLogFeed.module.css';
import { apiClient, type PublicEpisodeLogDto } from '../../lib/apiClient';
import { auth, useAuth } from '../../lib/auth';
import controls from '../common/controls.module.css';
import { RailScroller } from './CommunityParts';
import { EpisodeLogCard } from './EpisodeLogCard';
import { classifyEpisodeError } from '../../lib/episode.mts';
import { cardAudio } from '../../lib/cardAudio';
import { t } from '../../lib/i18n.mts';

export interface EpisodeLogFeedProps {
  initialScope?: 'all' | 'following';
  showScopeChips?: boolean;
  /** list = 세로 목록(기본), row = 가로 한 줄(첫 페이지만), masonry = 반응형 그리드 + 더보기 */
  layout?: 'list' | 'row' | 'masonry';
  onStatusChange?: (status: 'loading' | 'error' | 'empty' | 'ready') => void;
}

export function EpisodeLogFeed({
  initialScope = 'all',
  showScopeChips = true,
  layout = 'list',
  onStatusChange,
}: EpisodeLogFeedProps): React.ReactElement {
  const authState = useAuth();
  const currentUid = authState.user?.id || null;

  const [scope, setScope] = useState<'all' | 'following'>(initialScope);
  const [expanded, setExpanded] = useState<string | null>(null);
  const restoreFocus = useRef(false);
  const feed = useRef<HTMLDivElement>(null);
  const [posts, setPosts] = useState<PublicEpisodeLogDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [moreLoading, setMoreLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  const moreBusy = useRef(false);
  const reqSeqRef = useRef(0);
  const cursorRef = useRef<string | null>(null);

  const fetchFirstPage = useCallback(
    async (targetScope: 'all' | 'following', refresh?: { goneId?: string; message: string }) => {
      const mySeq = ++reqSeqRef.current;
      const myUid = currentUid;

      moreBusy.current = false;
      setMoreLoading(false);
      setMoreError(null);
      setNotice(refresh?.message ?? null);
      setLoading(true);
      setErrorMsg(null);
      setPosts([]);
      setNextCursor(null);
      cursorRef.current = null;

      try {
        // CMR-3 D24: DEV ?mock=1이면 첫 페이지만 mock(더보기 없음). D26: 프로덕션 빌드에서는 분기째 빠진다
        const res = import.meta.env.DEV && new URLSearchParams(window.location.search).get('mock') === '1'
          ? await import('../../lib/communityMock').then((m) => ({ posts: m.MOCK_POSTS, next: null }))
          : await apiClient.community.episodeLogs(targetScope, null);
        if (mySeq !== reqSeqRef.current || myUid !== (auth.getUser()?.id || null)) return;

        const items = res.posts.filter(post => post.postId !== refresh?.goneId);
        setPosts(items);
        if (!refresh) setExpanded(items.find(post => post.attachments?.[0]?.attachmentId)?.postId ?? null);
        else setExpanded(id => items.some(post => post.postId === id && post.attachments?.[0]) ? id : null);
        setNextCursor(res.next);
        cursorRef.current = res.next;
      } catch (err: any) {
        if (mySeq !== reqSeqRef.current || myUid !== (auth.getUser()?.id || null)) return;
        setErrorMsg(err?.message || t('episode.err.generic'));
      } finally {
        if (mySeq === reqSeqRef.current && myUid === (auth.getUser()?.id || null)) {
          setLoading(false);
        }
      }
    },
    [currentUid, authState.user?.id]
  );

  const fetchMore = useCallback(async () => {
    const currentCursor = cursorRef.current;
    if (!currentCursor || moreBusy.current || loading) return;

    const mySeq = ++reqSeqRef.current;
    const myUid = currentUid;

    moreBusy.current = true;
    setMoreError(null);
    setMoreLoading(true);

    try {
      const res = await apiClient.community.episodeLogs(scope, currentCursor);
      if (mySeq !== reqSeqRef.current || myUid !== (auth.getUser()?.id || null)) return;

      const newPosts = res.posts;
      setExpanded(id => {
        const update = newPosts.find(post => post.postId === id);
        return update && !update.attachments?.[0]?.attachmentId ? null : id;
      });
      setPosts((prev) => {
        // 중복 글은 기존 순서와 좋아요를 유지한다. 첨부 ID 변경은 재생 정리 대상이다.
        const incoming = new Map(newPosts.map(post => [post.postId, post]));
        const retained = prev.map(post => {
          const next = incoming.get(post.postId);
          incoming.delete(post.postId);
          return next ? { ...post, attachments: next.attachments } : post;
        });
        return [...retained, ...incoming.values()];
      });
      setNextCursor(res.next);
      cursorRef.current = res.next;
    } catch (err: any) {
      if (mySeq !== reqSeqRef.current || myUid !== (auth.getUser()?.id || null)) return;
      const { message } = classifyEpisodeError(err);
      if (err?.code === 'INVALID_CURSOR') {
        restoreFocus.current = true;
        await fetchFirstPage(scope, { message });
        return;
      }
      setMoreError(message);
      // 더보기 실패 시 기존 목록 유지
    } finally {
      if (mySeq === reqSeqRef.current && myUid === (auth.getUser()?.id || null)) {
        moreBusy.current = false;
        setMoreLoading(false);
      }
    }
  }, [loading, scope, currentUid, fetchFirstPage]);

  // scope 또는 사용자 변경 시 첫 페이지 조회
  useLayoutEffect(() => {
    restoreFocus.current = false;
    fetchFirstPage(scope);
    return () => { reqSeqRef.current++; };
  }, [scope, fetchFirstPage]);

  // S3b-4 D4: 피드 범위 전환·페이지 이탈(언마운트) 때 카드 녹음 재생을 멈춘다
  useLayoutEffect(() => {
    const stopHidden = () => { if (document.hidden) cardAudio.stop(); };
    document.addEventListener('visibilitychange', stopHidden);
    return () => {
      document.removeEventListener('visibilitychange', stopHidden);
      cardAudio.stop();
    };
  }, [scope, currentUid]);

  useLayoutEffect(() => {
    if (loading || !restoreFocus.current) return;
    restoreFocus.current = false;
    const target = feed.current?.querySelector<HTMLElement>('[data-episode-toggle], [data-episode-like], #episodeError button, #episodeEmpty a, #episodeEmpty button');
    (target ?? document.getElementById('chipAll'))?.focus({ preventScroll: true });
  }, [loading]);

  const status: 'loading' | 'error' | 'empty' | 'ready' = loading
    ? 'loading'
    : errorMsg
      ? 'error'
      : posts.length > 0
        ? 'ready'
        : 'empty';
  // 부모 콜백은 안정적이지 않을 수 있어 ref로 최신 값을 보관한다
  const statusCbRef = useRef(onStatusChange);
  statusCbRef.current = onStatusChange;
  useEffect(() => { statusCbRef.current?.(status); }, [status]);

  const handlePostGone = (gonePostId: string) => {
    restoreFocus.current = true;
    void fetchFirstPage(scope, { goneId: gonePostId, message: t('episode.err.gone') });
  };

  // 좋아요 응답(서버 확정값)만 해당 카드에 반영한다. 낙관적 갱신은 하지 않는다.
  const handleLikeChange = (postId: string, liked: boolean, likeCount: number) => {
    setPosts((prev) => prev.map((p) => (p.postId === postId ? { ...p, likedByMe: liked, likeCount } : p)));
  };

  const renderCard = (post: PublicEpisodeLogDto) => (
    <EpisodeLogCard key={post.postId} post={post} inRail={layout === 'row'}
      expanded={expanded === post.postId}
      onToggle={() => setExpanded(id => id === post.postId ? null : post.postId)}
      onPostGone={handlePostGone} onLikeChange={handleLikeChange} />
  );

  return (
    <div ref={feed} className={styles.feedContainer} id="episodeFeed">
      {showScopeChips && layout !== 'row' && (
          <div className={styles.scopeGroup} role="group" aria-label={t('episode.feedScopeLabel')}>
            <button
              type="button"
              id="episodeScopeAll"
              className={styles.scopeBtn}
              aria-pressed={scope === 'all'}
              data-align-group="scope:center-y"
              onClick={() => setScope('all')}
            >
              {t('community.scopeAll')}
            </button>
            <button
              type="button"
              id="episodeScopeFollowing"
              className={styles.scopeBtn}
              aria-pressed={scope === 'following'}
              data-align-group="scope:center-y"
              onClick={() => setScope('following')}
            >
              {t('community.scopeFollowing')}
            </button>
          </div>
      )}

      {notice && <p role="status">{notice}</p>}
      {loading && (
        <div id="episodeLoading" className={styles.loadingBox} aria-busy="true">
          <p>{t('episode.loading')}</p>
        </div>
      )}

      {!loading && errorMsg && (
        <div id="episodeError" className={styles.errorBox} role="alert">
          <p>{errorMsg}</p>
          <button
            type="button"
            className={controls.ghost}
            onClick={() => fetchFirstPage(scope)}
          >
            {t('episode.retry')}
          </button>
        </div>
      )}

      {!loading && !errorMsg && posts.length === 0 && layout !== 'row' && (
        <div id="episodeEmpty" className={styles.emptyBox}>
          <p>{scope === 'following' ? t('episode.emptyFollowing') : t('episode.emptyAll')}</p>
          {scope === 'following' ? (
            <button type="button" className={controls.ghost} onClick={() => setScope('all')}>
              {t('community.scopeAll')}
            </button>
          ) : (
            <a href="log.html">{t('nav.trails')}</a>
          )}
        </div>
      )}

      {!loading && !errorMsg && posts.length > 0 && layout === 'row' && (
        <RailScroller title={t('community.recentLogsHeading')} alignCards>
          {posts.map((post) => (
            <div key={post.postId} className={styles.postsRowItem} data-posts-rail-item data-align-group="postsRow:top">
              {renderCard(post)}
            </div>
          ))}
        </RailScroller>
      )}

      {!loading && !errorMsg && posts.length > 0 && layout !== 'row' && (
        <div className={styles.postsList}>
          <div className={layout === 'masonry' ? styles.postsGrid : styles.postsList} data-post-list>
            {posts.map(renderCard)}
          </div>

          {nextCursor && (
            <div className={styles.moreRow}>
              {moreError && <p id="episodeMoreError" role="alert">{moreError}</p>}
              <button
                type="button"
                id="episodeMore"
                className={controls.ghost}
                disabled={moreLoading}
                onClick={fetchMore}
              >
                {moreLoading ? t('episode.loading') : t('episode.more')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
