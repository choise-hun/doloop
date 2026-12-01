ALTER TABLE video_titles
  ADD COLUMN is_available BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN checked_at   TIMESTAMPTZ NOT NULL DEFAULT now();

UPDATE video_titles SET checked_at = fetched_at;

CREATE INDEX video_titles_checked_at_idx ON video_titles (checked_at ASC);

-- 2) verified_channels: owner가 SETTING에서 등록하는 검증 유튜브 채널 화이트리스트 (채널 영상 사전 DB 적재 금지)
CREATE TABLE verified_channels (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id           TEXT NOT NULL UNIQUE CHECK (channel_id ~ '^UC[A-Za-z0-9_-]{22}$'),
  uploads_playlist_id  TEXT NOT NULL CHECK (uploads_playlist_id ~ '^UU[A-Za-z0-9_-]{22}$'),
  title                TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  channel_url          TEXT NOT NULL CHECK (char_length(btrim(channel_url)) BETWEEN 1 AND 500),
  handle               TEXT CHECK (handle IS NULL OR (char_length(handle) BETWEEN 2 AND 100 AND handle ~ '^@[A-Za-z0-9_.-]+$')),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX verified_channels_created_idx ON verified_channels (created_at ASC);
CREATE TRIGGER verified_channels_updated BEFORE UPDATE ON verified_channels FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3) community_song_pick_logs: 커뮤니티 곡 단위 담기 이력 (추후 '담기 Top 5' 집계용 선반영, D2)
CREATE TABLE community_song_pick_logs (
  id                BIGSERIAL PRIMARY KEY,
  user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  video_id          TEXT NOT NULL CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  source_kind       TEXT NOT NULL CHECK (source_kind IN ('curated', 'monthly_pick', 'user_folder', 'episode')),
  source_folder_id  UUID REFERENCES shared_folders(id) ON DELETE SET NULL,
  source_card_id    UUID REFERENCES shared_practice_cards(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, video_id),
  CHECK (
    (source_kind IN ('curated', 'monthly_pick', 'user_folder') AND source_card_id IS NULL) OR
    (source_kind = 'episode' AND source_folder_id IS NULL)
  )
);

CREATE INDEX community_song_pick_logs_video_created_idx
  ON community_song_pick_logs (video_id, created_at DESC);
