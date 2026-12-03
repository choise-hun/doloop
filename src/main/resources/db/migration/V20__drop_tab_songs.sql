-- TX-2: TAB 곡 폐기(개발산출물/진행_TX_TAB폐기_NOTES형식.md, 결과/UX0-T_TAB존폐검토.md §4.3 정책 ② 즉시 삭제)
-- 2026-12-03 운영 조회: media_type='tab' 행 0건(count 0, sum NULL). 남은 행이 있어도 곡·세션·녹음이 CASCADE로 함께 지워진다.
-- 버킷 'takes'의 tabs/ 객체는 SQL로 지우지 않는다(스토리지 API로 정리 — 진행 파일 참고)
DELETE FROM songs WHERE media_type = 'tab';

ALTER TABLE songs DROP CONSTRAINT songs_media_shape_check;
DROP INDEX songs_tab_storage_key_uq;

-- video_id NOT NULL 복구. 형식 CHECK(11자)와 부분 유니크 인덱스 songs_user_video_uq는 그대로 둔다
-- (조건 video_id IS NOT NULL은 NOT NULL 칸에선 전체 행과 같다)
ALTER TABLE songs ALTER COLUMN video_id SET NOT NULL;

ALTER TABLE songs
  DROP COLUMN media_type,
  DROP COLUMN tab_storage_key,
  DROP COLUMN tab_file_name,
  DROP COLUMN tab_file_size,
  DROP COLUMN tab_format;
