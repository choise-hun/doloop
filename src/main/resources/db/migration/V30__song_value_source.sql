ALTER TABLE songs
  ADD COLUMN title_source     TEXT CHECK (title_source IN ('youtube', 'user')), -- NULL = 아직 모름
  ADD COLUMN artist_confirmed BOOLEAN NOT NULL DEFAULT false;                   -- true = artist는 사용자 값(빈 값 포함)
CREATE INDEX songs_video_idx ON songs (video_id);

-- 1) 유튜브 제목과 같으면 유튜브 값
UPDATE songs s SET title_source = 'youtube'
  FROM video_titles v WHERE v.video_id = s.video_id AND v.is_available AND s.title = v.title;
-- 2) 아티스트가 채널명과 같으면 비운다
UPDATE songs s SET artist = '', artist_confirmed = true
  FROM video_titles v WHERE v.video_id = s.video_id AND v.is_available
   AND btrim(v.author) <> '' AND btrim(s.artist) = btrim(v.author);
