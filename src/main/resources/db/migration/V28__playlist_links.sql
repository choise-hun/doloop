CREATE TABLE playlist_links (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  playlist_id     TEXT NOT NULL CHECK (playlist_id ~ '^[A-Za-z0-9_-]{2,64}$'),
  category_id     UUID NOT NULL UNIQUE,   -- 분류 하나에 재생목록 하나
  status          TEXT NOT NULL DEFAULT 'ok'
                    CHECK (status IN ('ok', 'limit', 'shared', 'not_found', 'too_large', 'error')),
  pending_count   INTEGER NOT NULL DEFAULT 0 CHECK (pending_count >= 0),
  needs_walk      BOOLEAN NOT NULL DEFAULT false,  -- 다음 확인 때 반드시 전체 조회. status(화면 표시)와 별개
  last_item_count INTEGER NOT NULL, -- 마지막 전체 조회 직전 확인한 항목 수
  last_probed_at  TIMESTAMPTZ,      -- 확인을 잡은 시각(간격 계산용). NULL = 바로 잡을 수 있음
  claim_id        UUID,             -- 확인을 잡을 때마다 새 값. 늦은 결과를 버리는 기준
  last_started_at TIMESTAMPTZ,      -- 전체 조회를 마지막으로 시작한 시각(처리 순서용)
  last_walked_at  TIMESTAMPTZ NOT NULL, -- 전체 조회를 반영한 시각. 연결할 때의 가져오기도 포함
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, playlist_id),
  FOREIGN KEY (user_id, category_id) REFERENCES categories (user_id, id) ON DELETE CASCADE
);
CREATE INDEX playlist_links_walked_idx ON playlist_links (last_walked_at);

CREATE TABLE playlist_link_items (
  link_id      UUID NOT NULL REFERENCES playlist_links(id) ON DELETE CASCADE,
  video_id     TEXT NOT NULL CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),  -- 끝까지 읽은 조회에서 마지막으로 본 시각
  misses       SMALLINT NOT NULL DEFAULT 0,         -- 만료 작업(하루 1회)이 끝까지 읽고도 못 본 횟수. 보이면 0
  PRIMARY KEY (link_id, video_id)
);
CREATE INDEX playlist_link_items_seen_idx ON playlist_link_items (last_seen_at);

CREATE TRIGGER playlist_links_updated BEFORE UPDATE ON playlist_links FOR EACH ROW EXECUTE FUNCTION set_updated_at();
ALTER TABLE playlist_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE playlist_link_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON playlist_links, playlist_link_items FROM PUBLIC;

DO $$
DECLARE role_name text;
BEGIN
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
            EXECUTE format('REVOKE ALL ON playlist_links, playlist_link_items FROM %I', role_name);
        END IF;
    END LOOP;
END $$;
