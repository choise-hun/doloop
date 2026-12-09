-- SC-2: 악보(원본 파일 + 마디 자르기 결과 + 템포)와 곡 연결(맞춤점)
CREATE TABLE scores (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title        TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    storage_key  TEXT NOT NULL UNIQUE CHECK (char_length(storage_key) BETWEEN 5 AND 300),
    mime         TEXT NOT NULL CHECK (mime IN ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
    size_bytes   BIGINT NOT NULL CHECK (size_bytes > 0),
    page_count   INTEGER CHECK (page_count BETWEEN 1 AND 500),
    layout       JSONB CHECK (layout IS NULL OR jsonb_typeof(layout) = 'object'),
    tempo        JSONB NOT NULL DEFAULT '{"base":{"bpm":120,"num":4,"den":4},"changes":[]}'::jsonb
                   CHECK (jsonb_typeof(tempo) = 'object'),
    status       TEXT NOT NULL DEFAULT 'cutting' CHECK (status IN ('cutting', 'ready')),
    note_file_id UUID REFERENCES note_files(id) ON DELETE SET NULL,
    rev          INTEGER NOT NULL DEFAULT 1 CHECK (rev >= 1),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX scores_user_idx ON scores (user_id, updated_at DESC);
-- NOTES 파일 하나에서 만든 악보는 사용자당 하나(연습 모드 재진입 = 같은 악보)
CREATE UNIQUE INDEX scores_user_note_file_uq ON scores (user_id, note_file_id) WHERE note_file_id IS NOT NULL;

CREATE TABLE score_links (
    song_id    UUID PRIMARY KEY REFERENCES songs(id) ON DELETE CASCADE,   -- 곡당 악보 0~1개
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    score_id   UUID NOT NULL REFERENCES scores(id) ON DELETE CASCADE,
    anchors    JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(anchors) = 'array'),
    rev        INTEGER NOT NULL DEFAULT 1 CHECK (rev >= 1),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX score_links_score_idx ON score_links (score_id);

-- 연결을 삭제해도 같은 곡에 다시 연결할 때 이전 rev를 재사용하지 않는다.
CREATE TABLE score_link_revisions (
    song_id  UUID PRIMARY KEY REFERENCES songs(id) ON DELETE CASCADE,
    last_rev INTEGER NOT NULL CHECK (last_rev >= 1)
);

CREATE TRIGGER scores_updated BEFORE UPDATE ON scores FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER score_links_updated BEFORE UPDATE ON score_links FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE score_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE score_link_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON scores, score_links, score_link_revisions FROM PUBLIC;

DO $$
DECLARE role_name text;
BEGIN
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
            EXECUTE format('REVOKE ALL ON scores, score_links, score_link_revisions FROM %I', role_name);
        END IF;
    END LOOP;
END $$;
