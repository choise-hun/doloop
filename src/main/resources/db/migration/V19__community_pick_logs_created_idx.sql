-- V19__community_pick_logs_created_idx.sql
-- CV-4: '담기 Top 5' 30일 롤링 집계용 (WHERE created_at >= ? GROUP BY video_id)
-- 기존 인덱스는 (video_id, created_at)뿐이라 기간 필터에 맞지 않는다. 테이블·컬럼은 바꾸지 않는다.
CREATE INDEX community_song_pick_logs_created_idx
  ON community_song_pick_logs (created_at DESC);
