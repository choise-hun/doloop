-- V18__user_pinned_folders.sql
-- LB-1 (D1-A): 사용자 커뮤니티 폴더 참조(핀) 테이블. categories 쿼터를 차감하지 않는다.
-- folder_id는 원본 삭제 후에도 참조 행을 유지해 안내 + [참조 해제]를 보여주기 위해 FK를 두지 않는다.
CREATE TABLE user_pinned_folders (
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  folder_id      UUID NOT NULL,
  title_snapshot TEXT NOT NULL DEFAULT '' CHECK (char_length(title_snapshot) <= 100),
  sort_order     INTEGER NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, folder_id)
);

CREATE INDEX user_pinned_folders_user_order_idx
  ON user_pinned_folders (user_id, sort_order ASC, created_at DESC);
