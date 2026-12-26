ALTER TABLE playlist_links
  ADD COLUMN last_refresh_at TIMESTAMPTZ,
  ADD COLUMN expired_at TIMESTAMPTZ;
