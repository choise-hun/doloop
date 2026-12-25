ALTER TABLE score_links
    ADD COLUMN sections JSONB NOT NULL DEFAULT '[]'::jsonb
        CHECK (CASE WHEN jsonb_typeof(sections) = 'array'
                    THEN jsonb_array_length(sections) BETWEEN 0 AND 100
                    ELSE FALSE END);

ALTER TABLE song_presets
    ADD COLUMN wait_sec INTEGER NOT NULL DEFAULT 0 CHECK (wait_sec IN (0, 3));
